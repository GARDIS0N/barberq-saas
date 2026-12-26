import { NextResponse } from "next/server";
import { z } from "zod";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);

    const data = await withUserDb(user.id, async (client) => {
      const [orgRes, subRes, invoicesRes, paymentsRes, plansRes] =
        await Promise.all([
          client.query(`SELECT * FROM public.organizations WHERE id = $1`, [
            membership.organizationId,
          ]),
          client.query(
            `SELECT s.*, sp.code AS plan_code, sp.name AS plan_name, sp.price_kes,
                    sp.max_branches, sp.max_barbers, sp.features
             FROM public.subscriptions s
             JOIN public.subscription_plans sp ON sp.id = s.plan_id
             WHERE s.organization_id = $1`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT * FROM public.subscription_invoices
             WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 20`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT * FROM public.payments
             WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 20`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT * FROM public.subscription_plans WHERE is_active = true ORDER BY sort_order ASC`
          ),
        ]);

      return {
        organization: orgRes.rows[0] ?? null,
        subscription: subRes.rows[0] ?? null,
        invoices: invoicesRes.rows,
        payments: paymentsRes.rows,
        plans: plansRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, "owner_organization_get");
  }
}

const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  logoUrl: z.string().trim().max(500).optional(),
  coverImageUrl: z.string().trim().max(500).optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const body = await request.json();
    const parsed = updateOrgSchema.parse(body);
    const phoneE164 =
      parsed.phone && parsed.phone.length > 0
        ? normalizeKenyanPhone(parsed.phone)
        : undefined;

    const org = await withUserDb(user.id, async (client) => {
      const res = await client.query(
        `UPDATE public.organizations
         SET name = COALESCE($2, name),
             description = COALESCE($3, description),
             phone = COALESCE($4, phone),
             email = COALESCE($5, email),
             logo_url = COALESCE($6, logo_url),
             cover_image_url = COALESCE($7, cover_image_url)
         WHERE id = $1
         RETURNING *`,
        [
          membership.organizationId,
          parsed.name ?? null,
          parsed.description ?? null,
          phoneE164 ?? null,
          parsed.email ?? null,
          parsed.logoUrl ?? null,
          parsed.coverImageUrl ?? null,
        ]
      );
      return res.rows[0];
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "organization_updated",
      entityType: "organization",
      entityId: membership.organizationId,
    });

    return NextResponse.json({ organization: org });
  } catch (err) {
    return apiErrorResponse(err, "owner_organization_patch");
  }
}
