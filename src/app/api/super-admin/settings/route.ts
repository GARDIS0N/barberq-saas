import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const settingSchema = z.object({
  key: z.string().trim().min(2).max(80),
  value: z.unknown(),
  description: z.string().trim().max(300).optional(),
});

export async function PATCH(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const body = await request.json();
    const parsed = settingSchema.parse(body);

    const setting = await withServiceDb(async (client) => {
      const res = await client.query(
        `INSERT INTO public.platform_settings (key, value, description, updated_by, updated_at)
         VALUES ($1, $2::jsonb, COALESCE($3, ''), $4, now())
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value,
             description = COALESCE(NULLIF(EXCLUDED.description, ''), public.platform_settings.description),
             updated_by = EXCLUDED.updated_by,
             updated_at = now()
         RETURNING *`,
        [
          parsed.key,
          JSON.stringify(parsed.value),
          parsed.description ?? "",
          admin.id,
        ]
      );
      return res.rows[0];
    });

    await recordAuditLog({
      actorUserId: admin.id,
      action: "super_admin_setting_updated",
      entityType: "platform_setting",
      entityId: parsed.key,
      ipAddress: getClientIp(request),
      metadata: { value: parsed.value },
    });

    return NextResponse.json({ setting });
  } catch (err) {
    return apiErrorResponse(err, "super_admin_settings_patch");
  }
}
