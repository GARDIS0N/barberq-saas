import { NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import {
  hashPassword,
  loadSessionUserById,
  setSessionCookie,
} from "@/lib/auth/session";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { checkRateLimit, getClientIp, recordAuditLog } from "@/lib/security";
import { slugify } from "@/lib/utils";
import { apiErrorResponse } from "@/lib/http";

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  phone: z.string().trim().min(9, "Enter a valid Kenyan phone number"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100),
  shopName: z.string().trim().min(2, "Barbershop name is required").max(120),
  town: z.string().trim().min(2, "Town or city is required").max(80),
  area: z.string().trim().max(100).optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`register:${ip}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsed = registerSchema.parse(body);
    const phoneE164 = normalizeKenyanPhone(parsed.phone);
    const passwordHash = hashPassword(parsed.password);

    const created = await withServiceDb(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM auth.users WHERE lower(email) = $1`,
        [parsed.email]
      );
      if (existing.rows[0]) {
        throw new Error("An account with this email already exists");
      }

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password, raw_user_meta_data)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [
          parsed.email,
          passwordHash,
          JSON.stringify({ full_name: parsed.fullName }),
        ]
      );
      const userId = userRes.rows[0]!.id;

      await client.query(
        `INSERT INTO public.profiles (id, full_name, email, phone, is_platform_admin)
         VALUES ($1, $2, $3, $4, false)`,
        [userId, parsed.fullName, parsed.email, phoneE164]
      );

      const baseSlug = slugify(parsed.shopName) || "barbershop";
      const suffix = crypto.randomBytes(2).toString("hex");
      const orgSlug = `${baseSlug}-${suffix}`;
      const branchSlug = `${baseSlug}-${slugify(parsed.area || parsed.town) || "main"}-${suffix}`;

      const orgRes = await client.query<{ id: string; slug: string }>(
        `INSERT INTO public.organizations (
           name, slug, description, phone, email, cover_image_url, status, owner_user_id
         ) VALUES ($1, $2, $3, $4, $5, '/images/hero-shop.jpg', 'trial', $6)
         RETURNING id, slug`,
        [
          parsed.shopName,
          orgSlug,
          `${parsed.shopName} in ${parsed.town} — powered by BarberQ live virtual queues.`,
          phoneE164,
          parsed.email,
          userId,
        ]
      );
      const org = orgRes.rows[0]!;

      const branchRes = await client.query<{ id: string; slug: string }>(
        `INSERT INTO public.branches (
           organization_id, name, slug, town, area, address, phone,
           description, cover_image_url, is_active, is_public
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '/images/hero-shop.jpg', true, true)
         RETURNING id, slug`,
        [
          org.id,
          parsed.area ? `${parsed.shopName} — ${parsed.area}` : `${parsed.shopName} Main`,
          branchSlug,
          parsed.town,
          parsed.area,
          parsed.address || `${parsed.area ? `${parsed.area}, ` : ""}${parsed.town}`,
          phoneE164,
          `Live virtual & walk-in queue for ${parsed.shopName}.`,
        ]
      );
      const branch = branchRes.rows[0]!;

      await client.query(
        `INSERT INTO public.memberships (organization_id, branch_id, user_id, role, status)
         VALUES ($1, $2, $3, 'owner', 'active')`,
        [org.id, branch.id, userId]
      );

      await client.query(
        `INSERT INTO public.queues (organization_id, branch_id, name, status)
         VALUES ($1, $2, 'Main Queue', 'open')`,
        [org.id, branch.id]
      );

      // Default Kenya barbershop hours (Mon-Sun 08:00 - 20:00)
      for (let dow = 0; dow <= 6; dow++) {
        await client.query(
          `INSERT INTO public.business_hours (organization_id, branch_id, day_of_week, open_time, close_time, is_closed)
           VALUES ($1, $2, $3, '08:00', '20:00', false)`,
          [org.id, branch.id, dow]
        );
      }

      // Assign 14-day Growth trial subscription so shop can onboard up to 5 barbers immediately
      const planRes = await client.query<{ id: string }>(
        `SELECT id FROM public.subscription_plans WHERE code = 'growth' LIMIT 1`
      );
      if (planRes.rows[0]) {
        await client.query(
          `INSERT INTO public.subscriptions (
             organization_id, plan_id, status, trial_ends_at, current_period_start, current_period_end
           ) VALUES ($1, $2, 'trialing', now() + interval '14 days', now(), now() + interval '14 days')`,
          [org.id, planRes.rows[0].id]
        );
      }

      return {
        userId,
        organizationId: org.id,
        organizationSlug: org.slug,
        branchId: branch.id,
        branchSlug: branch.slug,
      };
    });

    await setSessionCookie(created.userId);
    await recordAuditLog({
      organizationId: created.organizationId,
      actorUserId: created.userId,
      action: "organization_registered",
      entityType: "organization",
      entityId: created.organizationId,
      ipAddress: ip,
      metadata: { shopName: parsed.shopName, town: parsed.town },
    });

    const user = await loadSessionUserById(created.userId);

    return NextResponse.json(
      {
        user,
        organizationId: created.organizationId,
        branchId: created.branchId,
        branchSlug: created.branchSlug,
        redirectTo: "/owner",
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes("already exists")) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return apiErrorResponse(err, "auth_register");
  }
}
