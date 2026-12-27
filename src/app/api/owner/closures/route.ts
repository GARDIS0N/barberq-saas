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

    const closures = await withUserDb(user.id, async (client) => {
      const params: unknown[] = [membership.organizationId];
      let clause = "";
      if (branchId) {
        params.push(branchId);
        clause = ` AND sc.branch_id = $${params.length}`;
      }
      const res = await client.query(
        `SELECT sc.id, sc.branch_id, sc.closure_date::text AS closure_date, sc.reason, b.name AS branch_name
         FROM public.special_closures sc
         JOIN public.branches b ON b.id = sc.branch_id
         WHERE sc.organization_id = $1${clause}
         ORDER BY sc.closure_date ASC`,
        params
      );
      return res.rows;
    });

    return NextResponse.json({ closures });
  } catch (err) {
    return apiErrorResponse(err, "owner_closures_get");
  }
}

const createClosureSchema = z.object({
  branchId: z.string().uuid(),
  closureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
  reason: z.string().trim().min(2).max(200),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = createClosureSchema.parse(body);

    const closure = await withUserDb(user.id, async (client) => {
      const res = await client.query(
        `INSERT INTO public.special_closures (organization_id, branch_id, closure_date, reason)
         VALUES ($1, $2, $3::date, $4)
         ON CONFLICT (branch_id, closure_date) DO UPDATE SET reason = EXCLUDED.reason
         RETURNING id, branch_id, closure_date::text AS closure_date, reason`,
        [
          membership.organizationId,
          parsed.branchId,
          parsed.closureDate,
          parsed.reason,
        ]
      );
      return res.rows[0];
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "special_closure_created",
      entityType: "special_closure",
      entityId: closure?.id ?? null,
      metadata: parsed,
    });

    return NextResponse.json({ closure }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "owner_closures_post");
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
      return NextResponse.json({ error: "Closure id required" }, { status: 400 });
    }

    await withUserDb(user.id, async (client) => {
      await client.query(
        `DELETE FROM public.special_closures WHERE id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "owner_closures_delete");
  }
}
