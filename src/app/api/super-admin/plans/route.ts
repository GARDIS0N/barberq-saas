import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const createPlanSchema = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""),
  priceKes: z.number().int().min(0).max(1_000_000),
  maxBranches: z.number().int().min(1).max(500),
  maxBarbers: z.number().int().min(1).max(2000),
  includesNotifications: z.boolean().optional().default(true),
  includesAnalytics: z.boolean().optional().default(true),
  includesAdvancedReports: z.boolean().optional().default(false),
  isCustom: z.boolean().optional().default(false),
  features: z.array(z.string()).optional().default([]),
});

export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const body = await request.json();
    const parsed = createPlanSchema.parse(body);

    const plan = await withServiceDb(async (client) => {
      const res = await client.query(
        `INSERT INTO public.subscription_plans (
           code, name, description, price_kes, max_branches, max_barbers,
           includes_notifications, includes_analytics, includes_advanced_reports,
           is_custom, features, sort_order
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, 10)
         RETURNING *`,
        [
          parsed.code,
          parsed.name,
          parsed.description,
          parsed.priceKes,
          parsed.maxBranches,
          parsed.maxBarbers,
          parsed.includesNotifications,
          parsed.includesAnalytics,
          parsed.includesAdvancedReports,
          parsed.isCustom,
          JSON.stringify(parsed.features),
        ]
      );
      return res.rows[0];
    });

    await recordAuditLog({
      actorUserId: admin.id,
      action: "super_admin_plan_created",
      entityType: "subscription_plan",
      entityId: plan.id,
      ipAddress: getClientIp(request),
      metadata: { code: parsed.code, priceKes: parsed.priceKes },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "super_admin_plans_post");
  }
}

const updatePlanSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  priceKes: z.number().int().min(0).max(1_000_000).optional(),
  maxBranches: z.number().int().min(1).max(500).optional(),
  maxBarbers: z.number().int().min(1).max(2000).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const body = await request.json();
    const parsed = updatePlanSchema.parse(body);

    const plan = await withServiceDb(async (client) => {
      const res = await client.query(
        `UPDATE public.subscription_plans
         SET name = COALESCE($2, name),
             description = COALESCE($3, description),
             price_kes = COALESCE($4, price_kes),
             max_branches = COALESCE($5, max_branches),
             max_barbers = COALESCE($6, max_barbers),
             is_active = COALESCE($7, is_active)
         WHERE id = $1
         RETURNING *`,
        [
          parsed.id,
          parsed.name ?? null,
          parsed.description ?? null,
          parsed.priceKes ?? null,
          parsed.maxBranches ?? null,
          parsed.maxBarbers ?? null,
          parsed.isActive ?? null,
        ]
      );
      if (!res.rows[0]) throw new Error("Plan not found");
      return res.rows[0];
    });

    await recordAuditLog({
      actorUserId: admin.id,
      action: "super_admin_plan_updated",
      entityType: "subscription_plan",
      entityId: parsed.id,
      ipAddress: getClientIp(request),
      metadata: parsed as unknown as Record<string, unknown>,
    });

    return NextResponse.json({ plan });
  } catch (err) {
    return apiErrorResponse(err, "super_admin_plans_patch");
  }
}
