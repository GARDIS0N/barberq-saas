import fs from "fs";
import path from "path";
import crypto from "crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { withAnonDb, withServiceDb, withUserDb } from "@/lib/db/pool";

function loadEnv() {
  const full = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(full)) {
    for (const line of fs.readFileSync(full, "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      const k = trimmed.slice(0, idx).trim();
      const v = trimmed.slice(idx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadEnv();

describe("Security & Multi-Tenant PostgreSQL RLS Isolation Tests", () => {
  let userAId: string;
  let userBId: string;
  let orgAId: string;
  let orgBId: string;
  let branchAId: string;
  let ticketAPublicToken: string;

  beforeAll(async () => {
    const s = crypto.randomBytes(3).toString("hex");
    await withServiceDb(async (client) => {
      // Tenant A
      const ua = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password) VALUES ($1, 'h') RETURNING id`,
        [`rls-a-${s}@barberq.test`]
      );
      userAId = ua.rows[0]!.id;
      await client.query(
        `INSERT INTO public.profiles (id, full_name, email, is_platform_admin) VALUES ($1, 'Owner A', $2, false)`,
        [userAId, `rls-a-${s}@barberq.test`]
      );
      const oa = await client.query<{ id: string }>(
        `INSERT INTO public.organizations (name, slug, status, owner_user_id)
         VALUES ('Tenant Alpha', $1, 'active', $2) RETURNING id`,
        [`tenant-alpha-${s}`, userAId]
      );
      orgAId = oa.rows[0]!.id;
      const ba = await client.query<{ id: string }>(
        `INSERT INTO public.branches (organization_id, name, slug, town)
         VALUES ($1, 'Alpha Branch', $2, 'Nairobi') RETURNING id`,
        [orgAId, `alpha-branch-${s}`]
      );
      branchAId = ba.rows[0]!.id;
      await client.query(
        `INSERT INTO public.memberships (organization_id, branch_id, user_id, role, status)
         VALUES ($1, $2, $3, 'owner', 'active')`,
        [orgAId, branchAId, userAId]
      );
      await client.query(
        `INSERT INTO public.queues (organization_id, branch_id, status) VALUES ($1, $2, 'open')`,
        [orgAId, branchAId]
      );
      const sv = await client.query<{ id: string }>(
        `INSERT INTO public.services (organization_id, branch_id, name, price_kes, duration_minutes)
         VALUES ($1, $2, 'Alpha Cut', 500, 25) RETURNING id`,
        [orgAId, branchAId]
      );
      const joined = await client.query<{ res: { public_token: string } }>(
        `SELECT public.join_queue_atomic($1, $2, 'Private Alpha Client', '+254711998877', NULL, 'virtual', true, 'sms', NULL, '127.0.0.1') AS res`,
        [branchAId, sv.rows[0]!.id]
      );
      ticketAPublicToken = joined.rows[0]!.res.public_token;

      // Tenant B
      const ub = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password) VALUES ($1, 'h') RETURNING id`,
        [`rls-b-${s}@barberq.test`]
      );
      userBId = ub.rows[0]!.id;
      await client.query(
        `INSERT INTO public.profiles (id, full_name, email, is_platform_admin) VALUES ($1, 'Owner B', $2, false)`,
        [userBId, `rls-b-${s}@barberq.test`]
      );
      const ob = await client.query<{ id: string }>(
        `INSERT INTO public.organizations (name, slug, status, owner_user_id)
         VALUES ('Tenant Beta', $1, 'active', $2) RETURNING id`,
        [`tenant-beta-${s}`, userBId]
      );
      orgBId = ob.rows[0]!.id;
      await client.query(
        `INSERT INTO public.memberships (organization_id, user_id, role, status)
         VALUES ($1, $2, 'owner', 'active')`,
        [orgBId, userBId]
      );
    });
  });

  afterAll(async () => {
    await withServiceDb(async (client) => {
      await client.query(`DELETE FROM public.organizations WHERE id IN ($1, $2)`, [orgAId, orgBId]);
      await client.query(`DELETE FROM auth.users WHERE id IN ($1, $2)`, [userAId, userBId]);
    });
  });

  it("blocks Tenant B from reading Tenant A's customers, tickets, notifications, and events via RLS", async () => {
    const leaked = await withUserDb(userBId, async (client) => {
      const [cust, tickets, events, notifs] = await Promise.all([
        client.query(`SELECT * FROM public.customers WHERE organization_id = $1`, [orgAId]),
        client.query(`SELECT * FROM public.queue_tickets WHERE organization_id = $1`, [orgAId]),
        client.query(`SELECT * FROM public.queue_events WHERE organization_id = $1`, [orgAId]),
        client.query(`SELECT * FROM public.notifications WHERE organization_id = $1`, [orgAId]),
      ]);
      return {
        customers: cust.rowCount ?? 0,
        tickets: tickets.rowCount ?? 0,
        events: events.rowCount ?? 0,
        notifs: notifs.rowCount ?? 0,
      };
    });

    expect(leaked).toEqual({ customers: 0, tickets: 0, events: 0, notifs: 0 });
  });

  it("allows Tenant A to read its own customers and tickets via RLS", async () => {
    const own = await withUserDb(userAId, async (client) => {
      const cust = await client.query(
        `SELECT full_name FROM public.customers WHERE organization_id = $1`,
        [orgAId]
      );
      const tickets = await client.query(
        `SELECT ticket_number FROM public.queue_tickets WHERE organization_id = $1`,
        [orgAId]
      );
      return { customers: cust.rowCount ?? 0, tickets: tickets.rowCount ?? 0 };
    });

    expect(own.customers).toBe(1);
    expect(own.tickets).toBe(1);
  });

  it("blocks Tenant B from inserting or modifying Tenant A's branches or services via RLS", async () => {
    await expect(
      withUserDb(userBId, (client) =>
        client.query(
          `INSERT INTO public.services (organization_id, branch_id, name, price_kes, duration_minutes)
           VALUES ($1, $2, 'Injected Service', 100, 15)`,
          [orgAId, branchAId]
        )
      )
    ).rejects.toThrow(/row-level security/i);
  });

  it("blocks normal business owners from elevating themselves to platform administrator", async () => {
    await expect(
      withUserDb(userAId, (client) =>
        client.query(
          `UPDATE public.profiles SET is_platform_admin = true WHERE id = $1`,
          [userAId]
        )
      )
    ).rejects.toThrow();

    const check = await withServiceDb((client) =>
      client.query<{ is_platform_admin: boolean }>(
        `SELECT is_platform_admin FROM public.profiles WHERE id = $1`,
        [userAId]
      )
    );
    expect(check.rows[0]?.is_platform_admin).toBe(false);
  });

  it("prevents anon role from querying raw queue_tickets/customers and guarantees zero PII in public ticket view", async () => {
    const anonDirect = await withAnonDb(async (client) => {
      const t = await client.query(`SELECT * FROM public.queue_tickets`);
      const c = await client.query(`SELECT * FROM public.customers`);
      const v = await client.query<{ view: Record<string, unknown> }>(
        `SELECT public.get_public_ticket_view($1) AS view`,
        [ticketAPublicToken]
      );
      return {
        rawTickets: t.rowCount ?? 0,
        rawCustomers: c.rowCount ?? 0,
        publicView: v.rows[0]!.view,
      };
    });

    expect(anonDirect.rawTickets).toBe(0);
    expect(anonDirect.rawCustomers).toBe(0);

    const serialized = JSON.stringify(anonDirect.publicView);
    expect(serialized).not.toContain("+254711998877");
    expect(serialized).not.toContain("711998877");
    expect(serialized).not.toContain("Private Alpha Client");
    expect(anonDirect.publicView.ticket_number).toBe("Q-001");
  });
});
