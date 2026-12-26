import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { initiateMpesaStkPush } from "@/lib/billing/mpesa";
import { checkRateLimit, getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const stkSchema = z.object({
  planCode: z.string().trim().min(2).max(50),
  phone: z.string().trim().min(9, "Enter a valid M-Pesa Kenyan phone number"),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, ["owner"]);
    const ip = getClientIp(request);

    const rate = checkRateLimit(`stk:${membership.organizationId}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many payment attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = stkSchema.parse(body);
    const idempotencyKey = request.headers.get("x-idempotency-key") ?? undefined;

    const result = await initiateMpesaStkPush({
      organizationId: membership.organizationId,
      planCode: parsed.planCode,
      phone: parsed.phone,
      actorUserId: user.id,
      idempotencyKey,
    });

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "mpesa_stk_initiated",
      entityType: "mpesa_transaction",
      entityId: result.checkoutRequestId,
      ipAddress: ip,
      metadata: {
        planCode: parsed.planCode,
        amountKes: result.amountKes,
        isSandbox: result.isSandbox,
      },
    });

    return NextResponse.json({ payment: result }, { status: 202 });
  } catch (err) {
    return apiErrorResponse(err, "owner_billing_stk_push");
  }
}
