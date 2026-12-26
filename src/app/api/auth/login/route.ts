import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import {
  loadSessionUserById,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth/session";
import { checkRateLimit, getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`login:${ip}`, 25, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute and retry." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const authUser = await withServiceDb(async (client) => {
      const res = await client.query<{
        id: string;
        email: string;
        encrypted_password: string;
      }>(
        `SELECT id, email, encrypted_password FROM auth.users WHERE lower(email) = $1`,
        [parsed.email]
      );
      return res.rows[0] ?? null;
    });

    if (
      !authUser ||
      !verifyPassword(parsed.password, authUser.encrypted_password)
    ) {
      await recordAuditLog({
        action: "login_failed",
        entityType: "auth",
        ipAddress: ip,
        metadata: { email: parsed.email },
      });
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const user = await loadSessionUserById(authUser.id);
    if (!user) {
      return NextResponse.json(
        { error: "User profile is inactive or deleted" },
        { status: 403 }
      );
    }

    await setSessionCookie(user.id);
    await recordAuditLog({
      organizationId: user.memberships[0]?.organizationId ?? null,
      actorUserId: user.id,
      action: "login_succeeded",
      entityType: "auth",
      entityId: user.id,
      ipAddress: ip,
    });

    let redirectTo = "/explore";
    if (user.isPlatformAdmin) {
      redirectTo = "/super-admin";
    } else if (
      user.memberships.some((m) => m.role === "owner" || m.role === "manager")
    ) {
      redirectTo = "/owner";
    } else if (user.memberships.length > 0) {
      redirectTo = "/workspace";
    }

    return NextResponse.json({ user, redirectTo });
  } catch (err) {
    return apiErrorResponse(err, "auth_login");
  }
}
