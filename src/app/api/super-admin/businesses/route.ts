import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const updateBusinessSchema = z.object({
  organizationId: z.string().uuid(),
  status: z.enum(["active", "trial", "suspended"]),
  reason: z.string().trim().max(300).optional(),
});

export async function PATCH(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const body = await request.json();
    const parsed = updateBusinessSchema.parse(body);

    const org = await withServiceDb(async (client) => {
      const res = await client.query(
        `UPDATE public.organizations
         SET status = $2,
             suspended_reason = CASE WHEN $2 = 'suspended' THEN COALESCE($3, 'Suspended by platform administration') ELSE NULL END
         WHERE id = $1
         RETURNING id, name, status, suspended_reason`,
        [parsed.organizationId, parsed.status, parsed.reason ?? null]
      );
      if (!res.rows[0]) throw new Error("Organization not found");
      return res.rows[0];
    });

    await recordAuditLog({
      organizationId: parsed.organizationId,
      actorUserId: admin.id,
      action: `super_admin_org_${parsed.status}`,
      entityType: "organization",
      entityId: parsed.organizationId,
      ipAddress: getClientIp(request),
      metadata: { reason: parsed.reason ?? null },
    });

    return NextResponse.json({ organization: org });
  } catch (err) {
    return apiErrorResponse(err, "super_admin_businesses_patch");
  }
}
