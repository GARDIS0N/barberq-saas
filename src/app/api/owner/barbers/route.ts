import { NextResponse } from "next/server";
import { z } from "zod";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { checkPlanLimit } from "@/lib/billing/mpesa";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId");

    const barbers = await withUserDb(user.id, async (client) => {
      const params: unknown[] = [membership.organizationId];
      let branchFilter = "";
      if (branchId) {
        params.push(branchId);
        branchFilter = ` AND br.branch_id = $${params.length}`;
      }

      const res = await client.query(
        `SELECT br.*, b.name AS branch_name,
                (
                  SELECT COUNT(*)::int FROM public.queue_tickets qt
                  WHERE qt.assigned_barber_id = br.id AND qt.status = 'completed'
                ) AS total_completed,
                (
                  SELECT ROUND(AVG(r.rating)::numeric, 1) FROM public.reviews r
                  WHERE r.barber_id = br.id
                ) AS avg_rating,
                COALESCE(
                  (
                    SELECT array_agg(bs.service_id)
                    FROM public.barber_services bs
                    WHERE bs.barber_id = br.id
                  ),
                  ARRAY[]::uuid[]
                ) AS service_ids
         FROM public.barbers br
         JOIN public.branches b ON b.id = br.branch_id
         WHERE br.organization_id = $1 AND br.deleted_at IS NULL${branchFilter}
         ORDER BY br.created_at ASC`,
        params
      );
      return res.rows;
    });

    const limit = await checkPlanLimit(membership.organizationId, "barber");
    return NextResponse.json({ barbers, limit });
  } catch (err) {
    return apiErrorResponse(err, "owner_barbers_get");
  }
}

const createBarberSchema = z.object({
  branchId: z.string().uuid(),
  displayName: z.string().trim().min(2).max(100),
  specialty: z.string().trim().max(120).optional().default("Master Barber"),
  bio: z.string().trim().max(400).optional().default(""),
  phone: z.string().trim().optional().default(""),
  averageServiceMinutes: z.number().int().min(5).max(240).optional().default(30),
  serviceIds: z.array(z.string().uuid()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);

    const limit = await checkPlanLimit(membership.organizationId, "barber");
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Your ${limit.planName} plan allows up to ${limit.maxAllowed} barber(s). Upgrade your plan to add more barbers.`,
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createBarberSchema.parse(body);
    const phoneE164 = parsed.phone ? normalizeKenyanPhone(parsed.phone) : null;

    const barber = await withUserDb(user.id, async (client) => {
      const bCheck = await client.query<{ id: string }>(
        `SELECT id FROM public.branches WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [parsed.branchId, membership.organizationId]
      );
      if (!bCheck.rows[0]) throw new Error("Branch not found in your organization");

      const ins = await client.query(
        `INSERT INTO public.barbers (
           organization_id, branch_id, display_name, specialty, bio, phone,
           availability_status, average_service_minutes
         ) VALUES ($1, $2, $3, $4, $5, $6, 'available', $7)
         RETURNING *`,
        [
          membership.organizationId,
          parsed.branchId,
          parsed.displayName,
          parsed.specialty,
          parsed.bio,
          phoneE164,
          parsed.averageServiceMinutes,
        ]
      );
      const created = ins.rows[0]!;

      if (parsed.serviceIds?.length) {
        for (const sid of parsed.serviceIds) {
          await client.query(
            `INSERT INTO public.barber_services (organization_id, barber_id, service_id)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
            [membership.organizationId, created.id, sid]
          );
        }
      }

      return created;
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "barber_created",
      entityType: "barber",
      entityId: barber.id,
      metadata: { displayName: parsed.displayName },
    });

    return NextResponse.json({ barber }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "owner_barbers_post");
  }
}

const updateBarberSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string().trim().min(2).max(100).optional(),
  specialty: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(400).optional(),
  availabilityStatus: z
    .enum(["available", "busy", "on_break", "unavailable"])
    .optional(),
  isActive: z.boolean().optional(),
  averageServiceMinutes: z.number().int().min(5).max(240).optional(),
  serviceIds: z.array(z.string().uuid()).optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = updateBarberSchema.parse(body);

    const barber = await withUserDb(user.id, async (client) => {
      const res = await client.query(
        `UPDATE public.barbers
         SET display_name = COALESCE($3, display_name),
             specialty = COALESCE($4, specialty),
             bio = COALESCE($5, bio),
             availability_status = COALESCE($6, availability_status),
             is_active = COALESCE($7, is_active),
             average_service_minutes = COALESCE($8, average_service_minutes)
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
         RETURNING *`,
        [
          parsed.id,
          membership.organizationId,
          parsed.displayName ?? null,
          parsed.specialty ?? null,
          parsed.bio ?? null,
          parsed.availabilityStatus ?? null,
          parsed.isActive ?? null,
          parsed.averageServiceMinutes ?? null,
        ]
      );
      if (!res.rows[0]) throw new Error("Barber not found");

      if (parsed.serviceIds !== undefined) {
        await client.query(
          `DELETE FROM public.barber_services WHERE barber_id = $1 AND organization_id = $2`,
          [parsed.id, membership.organizationId]
        );
        for (const sid of parsed.serviceIds) {
          await client.query(
            `INSERT INTO public.barber_services (organization_id, barber_id, service_id)
             VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
            [membership.organizationId, parsed.id, sid]
          );
        }
      }

      return res.rows[0];
    });

    return NextResponse.json({ barber });
  } catch (err) {
    return apiErrorResponse(err, "owner_barbers_patch");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Barber id required" }, { status: 400 });
    }

    await withUserDb(user.id, async (client) => {
      await client.query(
        `UPDATE public.barbers SET deleted_at = now(), is_active = false
         WHERE id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "owner_barbers_delete");
  }
}
