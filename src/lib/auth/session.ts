import crypto from "crypto";
import { cookies } from "next/headers";
import { withServiceDb } from "@/lib/db/pool";

export const SESSION_COOKIE_NAME = "barberq_session";
export const ACTIVE_ORG_COOKIE_NAME = "barberq_active_org";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type OrgRole = "owner" | "manager" | "barber" | "receptionist";

export interface SessionMembership {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: string;
  branchId: string | null;
  role: OrgRole;
}

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  isPlatformAdmin: boolean;
  memberships: SessionMembership[];
}

function getSessionSecret(): string {
  return (
    process.env.BARBERQ_SESSION_SECRET ||
    "barberq-fallback-dev-secret-change-in-production"
  );
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp })).toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { userId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { sub?: string; exp?: number };
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { userId: parsed.sub };
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string): Promise<void> {
  const token = createSessionToken(userId);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(ACTIVE_ORG_COOKIE_NAME);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const verified = verifySessionToken(token);
  if (!verified) return null;

  const user = await loadSessionUserById(verified.userId);
  if (!user) return null;

  const activeOrgId = cookieStore.get(ACTIVE_ORG_COOKIE_NAME)?.value;
  if (
    activeOrgId &&
    user.memberships.length > 1 &&
    user.memberships.some((m) => m.organizationId === activeOrgId)
  ) {
    user.memberships = [
      ...user.memberships.filter((m) => m.organizationId === activeOrgId),
      ...user.memberships.filter((m) => m.organizationId !== activeOrgId),
    ];
  }

  return user;
}

export async function loadSessionUserById(
  userId: string
): Promise<SessionUser | null> {
  return withServiceDb(async (client) => {
    const profileRes = await client.query<{
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
      is_platform_admin: boolean;
    }>(
      `SELECT id, email, full_name, phone, is_platform_admin
       FROM public.profiles
       WHERE id = $1 AND deleted_at IS NULL`,
      [userId]
    );

    const profile = profileRes.rows[0];
    if (!profile) return null;

    const memRes = await client.query<{
      organization_id: string;
      organization_name: string;
      organization_slug: string;
      organization_status: string;
      branch_id: string | null;
      role: OrgRole;
    }>(
      `SELECT m.organization_id, o.name AS organization_name, o.slug AS organization_slug,
              o.status AS organization_status, m.branch_id, m.role
       FROM public.memberships m
       JOIN public.organizations o ON o.id = m.organization_id
       WHERE m.user_id = $1 AND m.status = 'active' AND o.deleted_at IS NULL
       ORDER BY m.created_at ASC`,
      [userId]
    );

    return {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      phone: profile.phone,
      isPlatformAdmin: profile.is_platform_admin,
      memberships: memRes.rows.map((r) => ({
        organizationId: r.organization_id,
        organizationName: r.organization_name,
        organizationSlug: r.organization_slug,
        organizationStatus: r.organization_status,
        branchId: r.branch_id,
        role: r.role,
      })),
    };
  });
}

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode: number = 401
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export async function requireAuth(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AuthError("Authentication required", 401);
  }
  return user;
}

export async function requirePlatformAdmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (!user.isPlatformAdmin) {
    throw new AuthError("Platform administrator access required", 403);
  }
  return user;
}

/**
 * Resolves and verifies the user's authorized organization membership on the server.
 * NEVER trusts an organizationId from the client unless the user holds an active membership.
 */
export function resolveAuthorizedMembership(
  user: SessionUser,
  requestedOrgId?: string | null,
  allowedRoles?: OrgRole[]
): SessionMembership {
  const candidates = user.memberships;
  const target = requestedOrgId
    ? candidates.find((m) => m.organizationId === requestedOrgId)
    : candidates[0];

  if (!target) {
    throw new AuthError("You do not belong to this organization", 403);
  }

  if (target.organizationStatus === "suspended" && !user.isPlatformAdmin) {
    throw new AuthError(
      "This organization is currently suspended. Please contact BarberQ support.",
      403
    );
  }

  if (allowedRoles && !allowedRoles.includes(target.role)) {
    throw new AuthError(
      `Insufficient permissions. Required role: ${allowedRoles.join(" or ")}`,
      403
    );
  }

  return target;
}
