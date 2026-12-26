import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { checkRateLimit, getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const forgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`forgot:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many reset requests. Please try again later." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { email } = forgotSchema.parse(body);

    const token = crypto.randomBytes(24).toString("hex");
    await withServiceDb(async (client) => {
      await client.query(
        `UPDATE auth.users
         SET reset_token = $2, reset_token_expires_at = now() + interval '1 hour'
         WHERE lower(email) = $1`,
        [email, token]
      );
    });

    await recordAuditLog({
      action: "password_reset_requested",
      entityType: "auth",
      ipAddress: ip,
      metadata: { email },
    });

    // Always return identical success message to prevent email enumeration
    return NextResponse.json({
      message:
        "If an account exists for that email address, password reset instructions have been prepared.",
    });
  } catch (err) {
    return apiErrorResponse(err, "auth_forgot_password");
  }
}
