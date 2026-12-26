import { NextResponse } from "next/server";
import crypto from "crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { checkPlanLimit } from "@/lib/billing/mpesa";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { recordAuditLog } from "@/lib/security";
import { slugify } from "@/lib/utils";
import { apiErrorResponse } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);

    const branches = await withUserDb(user.id, async (client) => {
      const res = await client.query(
        `SELECT b.*,
                q.id AS queue_id, q.status AS queue_status,
                q.virtual_queue_enabled, q.walk_in_enabled, q.qr_enabled,
                q.allow_duplicate_active_tickets, q.enforce_opening_hours,
                q.notify_threshold_primary, q.notify_threshold_final,
                q.arrival_grace_minutes, q.allocation_mode,
                (SELECT COUNT(*)::int FROM public.barbers br WHERE br.branch_id = b.id AND br.deleted_at IS NULL) AS barber_count,
                (SELECT COUNT(*)::int FROM public.services s WHERE s.branch_id = b.id AND s.deleted_at IS NULL) AS service_count
         FROM public.branches b
         LEFT JOIN public.queues q ON q.branch_id = b.id
         WHERE b.organization_id = $1 AND b.deleted_at IS NULL
         ORDER BY b.created_at ASC`,
        [membership.organizationId]
      );

      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const enriched = await Promise.all(
        res.rows.map(async (b) => {
          const hoursRes = await client.query(
            `SELECT day_of_week, open_time, close_time, is_closed
             FROM public.business_hours
             WHERE branch_id = $1 ORDER BY day_of_week ASC`,
            [b.id]
          );
          const qrJoinUrl = `${appUrl}/shops/${b.slug}/join?source=qr`;
          const qrDataUrl = await QRCode.toDataURL(qrJoinUrl, {
            width: 240,
            margin: 2,
            color: { dark: "#123B2A", light: "#FFFFFF" },
          });
          return {
            ...b,
            hours: hoursRes.rows,
            qrJoinUrl,
            qrDataUrl,
          };
        })
      );

      return enriched;
    });

    const limit = await checkPlanLimit(membership.organizationId, "branch");
    return NextResponse.json({ branches, limit });
  } catch (err) {
    return apiErrorResponse(err, "owner_branches_get");
  }
}

const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  town: z.string().trim().min(2).max(80),
  area: z.string().trim().max(100).optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  phone: z.string().trim().optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);

    const limit = await checkPlanLimit(membership.organizationId, "branch");
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Your ${limit.planName} plan allows up to ${limit.maxAllowed} branch(es). Upgrade your subscription to add more branches.`,
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createBranchSchema.parse(body);
    const phoneE164 = parsed.phone ? normalizeKenyanPhone(parsed.phone) : null;
    const slug = `${slugify(parsed.name)}-${crypto.randomBytes(2).toString("hex")}`;

    const branch = await withUserDb(user.id, async (client) => {
      const ins = await client.query(
        `INSERT INTO public.branches (
           organization_id, name, slug, town, area, address, phone, description, cover_image_url
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '/images/hero-shop.jpg')
         RETURNING *`,
        [
          membership.organizationId,
          parsed.name,
          slug,
          parsed.town,
          parsed.area,
          parsed.address,
          phoneE164,
          parsed.description,
        ]
      );
      const created = ins.rows[0]!;

      await client.query(
        `INSERT INTO public.queues (organization_id, branch_id, name, status)
         VALUES ($1, $2, 'Main Queue', 'open')`,
        [membership.organizationId, created.id]
      );

      for (let dow = 0; dow <= 6; dow++) {
        await client.query(
          `INSERT INTO public.business_hours (organization_id, branch_id, day_of_week, open_time, close_time, is_closed)
           VALUES ($1, $2, $3, '08:00', '20:00', false)`,
          [membership.organizationId, created.id, dow]
        );
      }

      return created;
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "branch_created",
      entityType: "branch",
      entityId: branch.id,
      metadata: { name: parsed.name, town: parsed.town },
    });

    return NextResponse.json({ branch }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "owner_branches_post");
  }
}

const updateBranchSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  town: z.string().trim().min(2).max(80).optional(),
  area: z.string().trim().max(100).optional(),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().optional(),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
  queueSettings: z
    .object({
      status: z.enum(["open", "paused", "closed"]).optional(),
      virtualQueueEnabled: z.boolean().optional(),
      walkInEnabled: z.boolean().optional(),
      qrEnabled: z.boolean().optional(),
      allowDuplicateActiveTickets: z.boolean().optional(),
      enforceOpeningHours: z.boolean().optional(),
      notifyThresholdPrimary: z.number().int().min(1).max(20).optional(),
      notifyThresholdFinal: z.number().int().min(0).max(10).optional(),
      arrivalGraceMinutes: z.number().int().min(2).max(60).optional(),
      allocationMode: z
        .enum(["fifo_fair", "least_busy", "preferred_first"])
        .optional(),
    })
    .optional(),
  hours: z
    .array(
      z.object({
        day_of_week: z.number().int().min(0).max(6),
        open_time: z.string(),
        close_time: z.string(),
        is_closed: z.boolean(),
      })
    )
    .optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = updateBranchSchema.parse(body);

    const updated = await withUserDb(user.id, async (client) => {
      const phoneE164 =
        parsed.phone && parsed.phone.length > 0
          ? normalizeKenyanPhone(parsed.phone)
          : undefined;

      const bRes = await client.query(
        `UPDATE public.branches
         SET name = COALESCE($3, name),
             town = COALESCE($4, town),
             area = COALESCE($5, area),
             address = COALESCE($6, address),
             phone = COALESCE($7, phone),
             description = COALESCE($8, description),
             is_active = COALESCE($9, is_active)
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
         RETURNING *`,
        [
          parsed.id,
          membership.organizationId,
          parsed.name ?? null,
          parsed.town ?? null,
          parsed.area ?? null,
          parsed.address ?? null,
          phoneE164 ?? null,
          parsed.description ?? null,
          parsed.isActive ?? null,
        ]
      );
      const branch = bRes.rows[0];
      if (!branch) throw new Error("Branch not found");

      if (parsed.queueSettings) {
        const qs = parsed.queueSettings;
        await client.query(
          `UPDATE public.queues
           SET status = COALESCE($3, status),
               virtual_queue_enabled = COALESCE($4, virtual_queue_enabled),
               walk_in_enabled = COALESCE($5, walk_in_enabled),
               qr_enabled = COALESCE($6, qr_enabled),
               allow_duplicate_active_tickets = COALESCE($7, allow_duplicate_active_tickets),
               enforce_opening_hours = COALESCE($8, enforce_opening_hours),
               notify_threshold_primary = COALESCE($9, notify_threshold_primary),
               notify_threshold_final = COALESCE($10, notify_threshold_final),
               arrival_grace_minutes = COALESCE($11, arrival_grace_minutes),
               allocation_mode = COALESCE($12, allocation_mode)
           WHERE branch_id = $1 AND organization_id = $2`,
          [
            parsed.id,
            membership.organizationId,
            qs.status ?? null,
            qs.virtualQueueEnabled ?? null,
            qs.walkInEnabled ?? null,
            qs.qrEnabled ?? null,
            qs.allowDuplicateActiveTickets ?? null,
            qs.enforceOpeningHours ?? null,
            qs.notifyThresholdPrimary ?? null,
            qs.notifyThresholdFinal ?? null,
            qs.arrivalGraceMinutes ?? null,
            qs.allocationMode ?? null,
          ]
        );
      }

      if (parsed.hours) {
        for (const h of parsed.hours) {
          await client.query(
            `INSERT INTO public.business_hours (organization_id, branch_id, day_of_week, open_time, close_time, is_closed)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (branch_id, day_of_week)
             DO UPDATE SET open_time = EXCLUDED.open_time, close_time = EXCLUDED.close_time, is_closed = EXCLUDED.is_closed`,
            [
              membership.organizationId,
              parsed.id,
              h.day_of_week,
              h.open_time,
              h.close_time,
              h.is_closed,
            ]
          );
        }
      }

      return branch;
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "branch_updated",
      entityType: "branch",
      entityId: parsed.id,
    });

    return NextResponse.json({ branch: updated });
  } catch (err) {
    return apiErrorResponse(err, "owner_branches_patch");
  }
}
