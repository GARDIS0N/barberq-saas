import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Pool } from "pg";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.join(process.cwd(), file);
    if (fs.existsSync(full)) {
      for (const line of fs.readFileSync(full, "utf8").split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const idx = trimmed.indexOf("=");
        if (idx === -1) continue;
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim();
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

async function seed() {
  loadEnv();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Seed Platform Super Admin
    const adminEmail = "admin@barberq.co.ke";
    let adminId: string;
    const existingAdmin = await client.query<{ id: string }>(
      `SELECT id FROM auth.users WHERE email = $1`,
      [adminEmail]
    );
    if (existingAdmin.rows[0]) {
      adminId = existingAdmin.rows[0].id;
    } else {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password, raw_user_meta_data)
         VALUES ($1, $2, '{"full_name":"BarberQ Platform Admin"}'::jsonb)
         RETURNING id`,
        [adminEmail, hashPassword("BarberQAdmin!2026")]
      );
      adminId = ins.rows[0]!.id;
    }

    await client.query(
      `INSERT INTO public.profiles (id, full_name, email, phone, is_platform_admin)
       VALUES ($1, 'BarberQ Platform Admin', $2, '+254700000001', true)
       ON CONFLICT (id) DO UPDATE SET is_platform_admin = true`,
      [adminId, adminEmail]
    );

    // 2. Seed Demo Nairobi Barbershop Owner ("Kilimani Sharp Studio")
    const ownerEmail = "owner@kilimanisharp.co.ke";
    let ownerId: string;
    const existingOwner = await client.query<{ id: string }>(
      `SELECT id FROM auth.users WHERE email = $1`,
      [ownerEmail]
    );
    if (existingOwner.rows[0]) {
      ownerId = existingOwner.rows[0].id;
    } else {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password, raw_user_meta_data)
         VALUES ($1, $2, '{"full_name":"Brian Kamau"}'::jsonb)
         RETURNING id`,
        [ownerEmail, hashPassword("DemoShop!2026")]
      );
      ownerId = ins.rows[0]!.id;
    }

    await client.query(
      `INSERT INTO public.profiles (id, full_name, email, phone, is_platform_admin)
       VALUES ($1, 'Brian Kamau', $2, '+254712345001', false)
       ON CONFLICT (id) DO NOTHING`,
      [ownerId, ownerEmail]
    );

    // Organization
    const orgRes = await client.query<{ id: string }>(
      `INSERT INTO public.organizations (
         name, slug, description, phone, email, cover_image_url, status, owner_user_id
       ) VALUES (
         'Kilimani Sharp Studio',
         'kilimani-sharp-studio',
         'Modern grooming studio in Kilimani offering precision fades, beard sculpting, and zero-wait virtual queues.',
         '+254712345001',
         'hello@kilimanisharp.co.ke',
         '/images/hero-shop.jpg',
         'active',
         $1
       )
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [ownerId]
    );
    const orgId = orgRes.rows[0]!.id;

    // Growth subscription for demo org
    const growthPlan = await client.query<{ id: string }>(
      `SELECT id FROM public.subscription_plans WHERE code = 'growth'`
    );
    if (growthPlan.rows[0]) {
      await client.query(
        `INSERT INTO public.subscriptions (organization_id, plan_id, status, current_period_start, current_period_end)
         VALUES ($1, $2, 'active', now(), now() + interval '30 days')
         ON CONFLICT (organization_id) DO NOTHING`,
        [orgId, growthPlan.rows[0].id]
      );
    }

    // Branch
    const branchRes = await client.query<{ id: string }>(
      `INSERT INTO public.branches (
         organization_id, name, slug, town, area, address, phone,
         description, cover_image_url, is_active, is_public
       ) VALUES (
         $1,
         'Kilimani Sharp — Yaya Road',
         'kilimani-sharp-yaya',
         'Nairobi',
         'Kilimani',
         'Argwings Kodhek Rd, near Yaya Centre, Nairobi',
         '+254712345001',
         'Flagship studio with precision fade specialists and real-time virtual queue.',
         '/images/hero-shop.jpg',
         true,
         true
       )
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [orgId]
    );
    const branchId = branchRes.rows[0]!.id;

    // Owner membership
    await client.query(
      `INSERT INTO public.memberships (organization_id, branch_id, user_id, role, status)
       VALUES ($1, $2, $3, 'owner', 'active')
       ON CONFLICT (organization_id, user_id) DO NOTHING`,
      [orgId, branchId, ownerId]
    );

    // Queue
    await client.query(
      `INSERT INTO public.queues (organization_id, branch_id, name, status)
       VALUES ($1, $2, 'Main Chair Queue', 'open')
       ON CONFLICT (branch_id) DO NOTHING`,
      [orgId, branchId]
    );

    // Business hours (Mon-Sun 08:00 - 20:00)
    for (let dow = 0; dow <= 6; dow++) {
      await client.query(
        `INSERT INTO public.business_hours (organization_id, branch_id, day_of_week, open_time, close_time, is_closed)
         VALUES ($1, $2, $3, '08:00', '20:00', false)
         ON CONFLICT (branch_id, day_of_week) DO NOTHING`,
        [orgId, branchId, dow]
      );
    }

    // Barbers (only insert if none exist for branch)
    const existingBarbers = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.barbers WHERE branch_id = $1`,
      [branchId]
    );
    if ((existingBarbers.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        `INSERT INTO public.barbers (organization_id, branch_id, display_name, specialty, bio, availability_status, average_service_minutes)
         VALUES
           ($1, $2, 'Dennis Ochieng', 'Skin Fades & Lineups', '7 years specializing in clean tapers and razor-sharp hairlines.', 'available', 30),
           ($1, $2, 'Kelvin Mwangi', 'Beard Sculpting & Classic Cuts', 'Precision scissor work, hot towel shaves, and executive grooming.', 'available', 25)`,
        [orgId, branchId]
      );
    }

    // Services (only insert if none exist for branch)
    const existingServices = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.services WHERE branch_id = $1`,
      [branchId]
    );
    if ((existingServices.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        `INSERT INTO public.services (organization_id, branch_id, name, description, category, price_kes, duration_minutes, sort_order)
         VALUES
           ($1, $2, 'Executive Skin Fade', 'Precision fade with razor lineup and hot towel finish.', 'Haircut', 800, 30, 1),
           ($1, $2, 'Classic Haircut', 'Clean scissor and clipper cut tailored to your style.', 'Haircut', 500, 25, 2),
           ($1, $2, 'Beard Trim & Hot Towel Shave', 'Detailed beard shaping with steamed towel and soothing balm.', 'Shave', 400, 20, 3),
           ($1, $2, 'Full Grooming Combo', 'Skin fade, beard sculpting, wash, and scalp massage.', 'Combo', 1200, 45, 4)`,
        [orgId, branchId]
      );
    }

    // Second demo shop in Mombasa so /explore town filtering works meaningfully
    const msaOrgRes = await client.query<{ id: string }>(
      `INSERT INTO public.organizations (
         name, slug, description, phone, email, cover_image_url, status, owner_user_id
       ) VALUES (
         'Nyali Crown Barbers',
         'nyali-crown-barbers',
         'Coastal executive grooming lounge in Nyali with transparent wait times and seamless QR queue check-in.',
         '+254722111222',
         'desk@nyalicrown.co.ke',
         '/images/craft-fade.jpg',
         'active',
         $1
       )
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [ownerId]
    );
    const msaOrgId = msaOrgRes.rows[0]!.id;

    if (growthPlan.rows[0]) {
      await client.query(
        `INSERT INTO public.subscriptions (organization_id, plan_id, status, current_period_start, current_period_end)
         VALUES ($1, $2, 'active', now(), now() + interval '30 days')
         ON CONFLICT (organization_id) DO NOTHING`,
        [msaOrgId, growthPlan.rows[0].id]
      );
    }

    const msaBranchRes = await client.query<{ id: string }>(
      `INSERT INTO public.branches (
         organization_id, name, slug, town, area, address, phone,
         description, cover_image_url, is_active, is_public
       ) VALUES (
         $1,
         'Nyali Crown — Links Road',
         'nyali-crown-links-road',
         'Mombasa',
         'Nyali',
         'Links Road, Nyali Centre, Mombasa',
         '+254722111222',
         'Air-conditioned studio with expert fade barbers and live digital queue.',
         '/images/craft-fade.jpg',
         true,
         true
       )
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [msaOrgId]
    );
    const msaBranchId = msaBranchRes.rows[0]!.id;

    await client.query(
      `INSERT INTO public.queues (organization_id, branch_id, name, status)
       VALUES ($1, $2, 'Main Queue', 'open')
       ON CONFLICT (branch_id) DO NOTHING`,
      [msaOrgId, msaBranchId]
    );

    for (let dow = 0; dow <= 6; dow++) {
      await client.query(
        `INSERT INTO public.business_hours (organization_id, branch_id, day_of_week, open_time, close_time, is_closed)
         VALUES ($1, $2, $3, '08:30', '20:30', false)
         ON CONFLICT (branch_id, day_of_week) DO NOTHING`,
        [msaOrgId, msaBranchId, dow]
      );
    }

    const msaBarbers = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.barbers WHERE branch_id = $1`,
      [msaBranchId]
    );
    if ((msaBarbers.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        `INSERT INTO public.barbers (organization_id, branch_id, display_name, specialty, bio, availability_status, average_service_minutes)
         VALUES
           ($1, $2, 'Hassan Bakari', 'Taper Fades & Razor Work', 'Detail-oriented coastal fade specialist.', 'available', 30),
           ($1, $2, 'Samuel Kiprop', 'Kids & Classic Cuts', 'Calm, fast, and precise grooming for all ages.', 'available', 25)`,
        [msaOrgId, msaBranchId]
      );
    }

    const msaServices = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.services WHERE branch_id = $1`,
      [msaBranchId]
    );
    if ((msaServices.rows[0]?.cnt ?? 0) === 0) {
      await client.query(
        `INSERT INTO public.services (organization_id, branch_id, name, description, category, price_kes, duration_minutes, sort_order)
         VALUES
           ($1, $2, 'Signature Taper Fade', 'Clean fade with razor finish.', 'Haircut', 700, 30, 1),
           ($1, $2, 'Beard Shape & Steam', 'Sharp beard trim with warm towel.', 'Shave', 350, 20, 2)`,
        [msaOrgId, msaBranchId]
      );
    }

    await client.query("COMMIT");
    console.log("[db:seed] Seeded platform admin and Kenya demo barbershops successfully.");
    console.log("  Super Admin: admin@barberq.co.ke / BarberQAdmin!2026");
    console.log("  Demo Owner:  owner@kilimanisharp.co.ke / DemoShop!2026");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error("[db:seed] Failed:", err);
  process.exit(1);
});
