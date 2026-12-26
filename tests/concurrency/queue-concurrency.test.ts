import fs from "fs";
import path from "path";
import crypto from "crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { withServiceDb } from "@/lib/db/pool";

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

describe("PostgreSQL Concurrency Protection Tests", () => {
  let orgId: string;
  let branchId: string;
  let queueId: string;
  let barberAId: string;
  let barberBId: string;
  let serviceId: string;
  let userId: string;

  beforeAll(async () => {
    const suffix = crypto.randomBytes(3).toString("hex");
    await withServiceDb(async (client) => {
      const u = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password) VALUES ($1, 'h') RETURNING id`,
        [`conc-${suffix}@barberq.test`]
      );
      userId = u.rows[0]!.id;
      await client.query(
        `INSERT INTO public.profiles (id, full_name, email) VALUES ($1, 'Conc Owner', $2)`,
        [userId, `conc-${suffix}@barberq.test`]
      );
      const o = await client.query<{ id: string }>(
        `INSERT INTO public.organizations (name, slug, status, owner_user_id)
         VALUES ($1, $2, 'active', $3) RETURNING id`,
        [`Conc Shop ${suffix}`, `conc-shop-${suffix}`, userId]
      );
      orgId = o.rows[0]!.id;
      const b = await client.query<{ id: string }>(
        `INSERT INTO public.branches (organization_id, name, slug, town)
         VALUES ($1, 'Conc Branch', $2, 'Nairobi') RETURNING id`,
        [orgId, `conc-branch-${suffix}`]
      );
      branchId = b.rows[0]!.id;
      const q = await client.query<{ id: string }>(
        `INSERT INTO public.queues (organization_id, branch_id, status)
         VALUES ($1, $2, 'open') RETURNING id`,
        [orgId, branchId]
      );
      queueId = q.rows[0]!.id;

      const br1 = await client.query<{ id: string }>(
        `INSERT INTO public.barbers (organization_id, branch_id, display_name, availability_status)
         VALUES ($1, $2, 'Barber A', 'available') RETURNING id`,
        [orgId, branchId]
      );
      barberAId = br1.rows[0]!.id;

      const br2 = await client.query<{ id: string }>(
        `INSERT INTO public.barbers (organization_id, branch_id, display_name, availability_status)
         VALUES ($1, $2, 'Barber B', 'available') RETURNING id`,
        [orgId, branchId]
      );
      barberBId = br2.rows[0]!.id;

      const sv = await client.query<{ id: string }>(
        `INSERT INTO public.services (organization_id, branch_id, name, price_kes, duration_minutes)
         VALUES ($1, $2, 'Fade', 600, 30) RETURNING id`,
        [orgId, branchId]
      );
      serviceId = sv.rows[0]!.id;
    });
  });

  afterAll(async () => {
    await withServiceDb(async (client) => {
      await client.query(`DELETE FROM public.organizations WHERE id = $1`, [orgId]);
      await client.query(`DELETE FROM auth.users WHERE id = $1`, [userId]);
    });
  });

  it("allocates strictly unique sequential ticket numbers when 10 customers join simultaneously", async () => {
    const joins = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        withServiceDb(async (client) => {
          const phone = `+2547190001${String(idx).padStart(2, "0")}`;
          const r = await client.query<{
            res: { ticket_id: string; ticket_number: string; sequence_number: number };
          }>(
            `SELECT public.join_queue_atomic($1, $2, $3, $4, NULL, 'virtual', true, 'sms', NULL, '127.0.0.1') AS res`,
            [branchId, serviceId, `Customer ${idx + 1}`, phone]
          );
          return r.rows[0]!.res;
        })
      )
    );

    const seqNumbers = joins.map((j) => j.sequence_number).sort((a, b) => a - b);
    expect(seqNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const uniqueTicketNumbers = new Set(joins.map((j) => j.ticket_number));
    expect(uniqueTicketNumbers.size).toBe(10);
  });

  it("never permits two barbers calling next simultaneously to claim the same ticket", async () => {
    // Cancel all waiting except the first ticket so only 1 waiting ticket remains
    await withServiceDb(async (client) => {
      await client.query(
        `UPDATE public.queue_tickets SET status = 'cancelled'
         WHERE queue_id = $1 AND sequence_number > 1`,
        [queueId]
      );
    });

    const results = await Promise.allSettled([
      withServiceDb(async (client) => {
        const r = await client.query<{ res: { ticket_id: string; ticket_number: string } }>(
          `SELECT public.call_next_ticket_atomic($1, $2, $3) AS res`,
          [queueId, barberAId, userId]
        );
        return r.rows[0]!.res;
      }),
      withServiceDb(async (client) => {
        const r = await client.query<{ res: { ticket_id: string; ticket_number: string } }>(
          `SELECT public.call_next_ticket_atomic($1, $2, $3) AS res`,
          [queueId, barberBId, userId]
        );
        return r.rows[0]!.res;
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it("safely serializes simultaneous cancellation and start_service on the same ticket", async () => {
    const join = await withServiceDb(async (client) => {
      const r = await client.query<{ res: { ticket_id: string } }>(
        `SELECT public.join_queue_atomic($1, $2, 'Race Customer', '+254719999999', NULL, 'virtual', true, 'sms', NULL, '127.0.0.1') AS res`,
        [branchId, serviceId]
      );
      return r.rows[0]!.res;
    });

    // Put ticket in called state via available barber
    await withServiceDb(async (client) => {
      await client.query(
        `UPDATE public.queue_tickets SET status = 'completed' WHERE queue_id = $1 AND status = 'called'`,
        [queueId]
      );
      await client.query(
        `SELECT public.call_next_ticket_atomic($1, $2, $3)`,
        [queueId, barberBId, userId]
      );
    });

    const race = await Promise.allSettled([
      withServiceDb((client) =>
        client.query(
          `SELECT public.transition_ticket_atomic($1, 'start_service', $2, NULL)`,
          [join.ticket_id, userId]
        )
      ),
      withServiceDb((client) =>
        client.query(
          `SELECT public.transition_ticket_atomic($1, 'cancel', NULL, 'Customer left')`,
          [join.ticket_id]
        )
      ),
    ]);

    // Final ticket status must be deterministic (either cancelled or in_service, never corrupted)
    const finalRes = await withServiceDb((client) =>
      client.query<{ status: string }>(
        `SELECT status FROM public.queue_tickets WHERE id = $1`,
        [join.ticket_id]
      )
    );
    expect(["in_service", "cancelled"]).toContain(finalRes.rows[0]?.status);
    expect(race.some((r) => r.status === "fulfilled")).toBe(true);
  });
});
