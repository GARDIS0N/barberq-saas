import { NextResponse } from "next/server";
import { z } from "zod";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);
    const { searchParams } = new URL(request.url);
    const branchId = searchParams.get("branchId");

    const services = await withUserDb(user.id, async (client) => {
      const params: unknown[] = [membership.organizationId];
      let branchFilter = "";
      if (branchId) {
        params.push(branchId);
        branchFilter = ` AND s.branch_id = $${params.length}`;
      }

      const res = await client.query(
        `SELECT s.*, b.name AS branch_name
         FROM public.services s
         JOIN public.branches b ON b.id = s.branch_id
         WHERE s.organization_id = $1 AND s.deleted_at IS NULL${branchFilter}
         ORDER BY s.sort_order ASC, s.created_at ASC`,
        params
      );
      return res.rows;
    });

    return NextResponse.json({ services });
  } catch (err) {
    return apiErrorResponse(err, "owner_services_get");
  }
}

const createServiceSchema = z.object({
  branchId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(""),
  category: z.string().trim().max(60).optional().default("Haircut"),
  priceKes: z.number().int().min(0).max(500_000),
  durationMinutes: z.number().int().min(5).max(240),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = createServiceSchema.parse(body);

    const service = await withUserDb(user.id, async (client) => {
      const bCheck = await client.query<{ id: string }>(
        `SELECT id FROM public.branches WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [parsed.branchId, membership.organizationId]
      );
      if (!bCheck.rows[0]) throw new Error("Branch not found");

      const ins = await client.query(
        `INSERT INTO public.services (
           organization_id, branch_id, name, description, category, price_kes, duration_minutes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          membership.organizationId,
          parsed.branchId,
          parsed.name,
          parsed.description,
          parsed.category,
          parsed.priceKes,
          parsed.durationMinutes,
        ]
      );
      return ins.rows[0]!;
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "service_created",
      entityType: "service",
      entityId: service.id,
      metadata: { name: parsed.name, priceKes: parsed.priceKes },
    });

    return NextResponse.json({ service }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "owner_services_post");
  }
}

const updateServiceSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  category: z.string().trim().max(60).optional(),
  priceKes: z.number().int().min(0).max(500_000).optional(),
  durationMinutes: z.number().int().min(5).max(240).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = updateServiceSchema.parse(body);

    const service = await withUserDb(user.id, async (client) => {
      const res = await client.query(
        `UPDATE public.services
         SET name = COALESCE($3, name),
             description = COALESCE($4, description),
             category = COALESCE($5, category),
             price_kes = COALESCE($6, price_kes),
             duration_minutes = COALESCE($7, duration_minutes),
             is_active = COALESCE($8, is_active)
         WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
         RETURNING *`,
        [
          parsed.id,
          membership.organizationId,
          parsed.name ?? null,
          parsed.description ?? null,
          parsed.category ?? null,
          parsed.priceKes ?? null,
          parsed.durationMinutes ?? null,
          parsed.isActive ?? null,
        ]
      );
      if (!res.rows[0]) throw new Error("Service not found");
      return res.rows[0];
    });

    return NextResponse.json({ service });
  } catch (err) {
    return apiErrorResponse(err, "owner_services_patch");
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
      return NextResponse.json({ error: "Service id required" }, { status: 400 });
    }

    await withUserDb(user.id, async (client) => {
      await client.query(
        `UPDATE public.services SET deleted_at = now(), is_active = false
         WHERE id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "owner_services_delete");
  }
}
