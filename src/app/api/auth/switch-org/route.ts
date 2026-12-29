import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import {
  ACTIVE_ORG_COOKIE_NAME,
  requireAuth,
  resolveAuthorizedMembership,
} from "@/lib/auth/session";
import { apiErrorResponse } from "@/lib/http";

const switchSchema = z.object({
  organizationId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const { organizationId } = switchSchema.parse(body);

    // Strictly verify the user holds an active membership in the requested org
    const membership = resolveAuthorizedMembership(user, organizationId);

    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_ORG_COOKIE_NAME, membership.organizationId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return NextResponse.json({
      ok: true,
      activeOrganizationId: membership.organizationId,
      organizationName: membership.organizationName,
    });
  } catch (err) {
    return apiErrorResponse(err, "auth_switch_org");
  }
}
