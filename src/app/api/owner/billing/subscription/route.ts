import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const subActionSchema = z.object({
  action: z.enum(["cancel_at_period_end", "resume_renewal"]),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, ["owner"]);
    const body = await request.json();
    const parsed = subActionSchema.parse(body);

    const sub = await withServiceDb(async (client) => {
      const cancelAtEnd = parsed.action === "cancel_at_period_end";
      const res = await client.query(
        `UPDATE public.subscriptions
         SET cancel_at_period_end = $2,
             canceled_at = CASE WHEN $2 THEN now() ELSE NULL END
         WHERE organization_id = $1
         RETURNING *`,
        [membership.organizationId, cancelAtEnd]
      );
      return res.rows[0];
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: `subscription_${parsed.action}`,
      entityType: "subscription",
      entityId: sub?.id ?? null,
    });

    return NextResponse.json({ subscription: sub });
  } catch (err) {
    return apiErrorResponse(err, "owner_billing_subscription");
  }
}
