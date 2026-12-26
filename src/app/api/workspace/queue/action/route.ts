import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb, withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { processNotificationOutbox } from "@/lib/notifications/providers";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("call_next"),
    branchId: z.string().uuid(),
    barberId: z.string().uuid(),
  }),
  z.object({
    action: z.enum([
      "start_service",
      "complete_service",
      "skip",
      "recall",
      "cancel",
      "expire",
    ]),
    ticketId: z.string().uuid(),
    reason: z.string().trim().max(200).optional(),
  }),
  z.object({
    action: z.literal("reassign"),
    ticketId: z.string().uuid(),
    newBarberId: z.string().uuid().nullable(),
  }),
  z.object({
    action: z.literal("add_walk_in"),
    branchId: z.string().uuid(),
    serviceId: z.string().uuid(),
    customerName: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(9),
    preferredBarberId: z.string().uuid().nullable().optional().default(null),
    consentGranted: z.boolean().optional().default(true),
  }),
  z.object({
    action: z.enum(["pause_queue", "resume_queue", "open_queue", "close_queue"]),
    branchId: z.string().uuid(),
    reason: z.string().trim().max(200).optional(),
  }),
  z.object({
    action: z.literal("set_barber_status"),
    barberId: z.string().uuid(),
    status: z.enum(["available", "unavailable", "on_break"]),
  }),
]);

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);
    const body = await request.json();
    const parsed = actionSchema.parse(body);
    const ip = getClientIp(request);

    // Helper: verify branch or ticket belongs to user's verified organization via RLS
    const result = await withUserDb(user.id, async (client) => {
      if (parsed.action === "call_next") {
        const qRes = await client.query<{ id: string }>(
          `SELECT id FROM public.queues WHERE branch_id = $1 AND organization_id = $2`,
          [parsed.branchId, membership.organizationId]
        );
        const queue = qRes.rows[0];
        if (!queue) throw new Error("Branch queue not found in your organization");

        const res = await client.query<{ result: Record<string, unknown> }>(
          `SELECT public.call_next_ticket_atomic($1, $2, $3) AS result`,
          [queue.id, parsed.barberId, user.id]
        );
        return res.rows[0]?.result;
      }

      if (
        parsed.action === "start_service" ||
        parsed.action === "complete_service" ||
        parsed.action === "skip" ||
        parsed.action === "recall" ||
        parsed.action === "cancel" ||
        parsed.action === "expire"
      ) {
        const tRes = await client.query<{ id: string }>(
          `SELECT id FROM public.queue_tickets WHERE id = $1 AND organization_id = $2`,
          [parsed.ticketId, membership.organizationId]
        );
        if (!tRes.rows[0]) {
          throw new Error("Ticket not found in your organization");
        }
        const res = await client.query<{ result: Record<string, unknown> }>(
          `SELECT public.transition_ticket_atomic($1, $2, $3, $4) AS result`,
          [parsed.ticketId, parsed.action, user.id, parsed.reason ?? null]
        );
        return res.rows[0]?.result;
      }

      if (parsed.action === "reassign") {
        const tRes = await client.query<{ id: string }>(
          `SELECT id FROM public.queue_tickets WHERE id = $1 AND organization_id = $2`,
          [parsed.ticketId, membership.organizationId]
        );
        if (!tRes.rows[0]) {
          throw new Error("Ticket not found in your organization");
        }
        const res = await client.query<{ result: Record<string, unknown> }>(
          `SELECT public.reassign_ticket_atomic($1, $2, $3) AS result`,
          [parsed.ticketId, parsed.newBarberId, user.id]
        );
        return res.rows[0]?.result;
      }

      if (parsed.action === "add_walk_in") {
        const bRes = await client.query<{ id: string }>(
          `SELECT id FROM public.branches WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
          [parsed.branchId, membership.organizationId]
        );
        if (!bRes.rows[0]) {
          throw new Error("Branch not found in your organization");
        }
        const phoneE164 = normalizeKenyanPhone(parsed.phone);
        const res = await client.query<{ result: Record<string, unknown> }>(
          `SELECT public.join_queue_atomic(
             $1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, 'walk_in', $6::boolean, 'sms', $7::uuid, $8::text
           ) AS result`,
          [
            parsed.branchId,
            parsed.serviceId,
            parsed.customerName,
            phoneE164,
            parsed.preferredBarberId ?? null,
            parsed.consentGranted,
            user.id,
            ip,
          ]
        );
        return res.rows[0]?.result;
      }

      if (
        parsed.action === "pause_queue" ||
        parsed.action === "resume_queue" ||
        parsed.action === "open_queue" ||
        parsed.action === "close_queue"
      ) {
        const targetStatus =
          parsed.action === "pause_queue"
            ? "paused"
            : parsed.action === "close_queue"
              ? "closed"
              : "open";
        const eventType =
          parsed.action === "pause_queue"
            ? "queue_paused"
            : parsed.action === "resume_queue"
              ? "queue_resumed"
              : parsed.action === "close_queue"
                ? "queue_closed"
                : "queue_opened";

        const qRes = await client.query<{ id: string; status: string }>(
          `UPDATE public.queues
           SET status = $3,
               paused_reason = CASE WHEN $3 = 'paused' THEN $4 ELSE NULL END,
               opened_at = CASE WHEN $3 = 'open' THEN now() ELSE opened_at END,
               closed_at = CASE WHEN $3 = 'closed' THEN now() ELSE NULL END
           WHERE branch_id = $1 AND organization_id = $2
           RETURNING id, status`,
          [
            parsed.branchId,
            membership.organizationId,
            targetStatus,
            parsed.reason ?? null,
          ]
        );
        const queue = qRes.rows[0];
        if (!queue) throw new Error("Branch queue not found");

        await client.query(
          `INSERT INTO public.queue_events (
             organization_id, branch_id, queue_id, actor_user_id, event_type, to_status, payload
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            membership.organizationId,
            parsed.branchId,
            queue.id,
            user.id,
            eventType,
            targetStatus,
            JSON.stringify({ reason: parsed.reason ?? null }),
          ]
        );

        await client.query(
          `SELECT pg_notify('barberq_queue', $1)`,
          [
            JSON.stringify({
              event: eventType,
              branch_id: parsed.branchId,
              queue_id: queue.id,
              status: targetStatus,
            }),
          ]
        );

        return { queueId: queue.id, status: queue.status };
      }

      if (parsed.action === "set_barber_status") {
        const bRes = await client.query<{
          id: string;
          branch_id: string;
          display_name: string;
          availability_status: string;
        }>(
          `UPDATE public.barbers
           SET availability_status = $3
           WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
           RETURNING id, branch_id, display_name, availability_status`,
          [parsed.barberId, membership.organizationId, parsed.status]
        );
        const barber = bRes.rows[0];
        if (!barber) throw new Error("Barber not found in your organization");

        const qRes = await client.query<{ id: string }>(
          `SELECT id FROM public.queues WHERE branch_id = $1`,
          [barber.branch_id]
        );
        const queueId = qRes.rows[0]?.id;

        if (queueId) {
          await client.query(
            `SELECT public.recalculate_queue_estimates($1)`,
            [queueId]
          );
          await client.query(
            `INSERT INTO public.queue_events (
               organization_id, branch_id, queue_id, actor_user_id, event_type, to_status, payload
             ) VALUES ($1, $2, $3, $4, 'barber_status_changed', $5, $6)`,
            [
              membership.organizationId,
              barber.branch_id,
              queueId,
              user.id,
              parsed.status,
              JSON.stringify({
                barber_id: barber.id,
                barber_name: barber.display_name,
              }),
            ]
          );
          await client.query(`SELECT pg_notify('barberq_queue', $1)`, [
            JSON.stringify({
              event: "barber_status_changed",
              branch_id: barber.branch_id,
              barber_id: barber.id,
              status: parsed.status,
            }),
          ]);
        }

        // Track break timestamps in staff_shifts
        await withServiceDb(async (svc) => {
          if (parsed.status === "on_break") {
            await svc.query(
              `INSERT INTO public.staff_shifts (organization_id, branch_id, barber_id, break_started_at, status)
               VALUES ($1, $2, $3, now(), 'on_break')`,
              [membership.organizationId, barber.branch_id, barber.id]
            );
          } else if (parsed.status === "available") {
            await svc.query(
              `UPDATE public.staff_shifts
               SET break_ended_at = now(), status = 'active'
               WHERE barber_id = $1 AND status = 'on_break' AND break_ended_at IS NULL`,
              [barber.id]
            );
          }
        });

        return barber;
      }

      return null;
    });

    await processNotificationOutbox(15);

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: `queue_${parsed.action}`,
      entityType: "queue",
      ipAddress: ip,
      metadata: parsed as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return apiErrorResponse(err, "workspace_queue_action");
  }
}
