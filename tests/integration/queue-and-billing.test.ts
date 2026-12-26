import fs from "fs";
import path from "path";
import crypto from "crypto";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { withServiceDb } from "@/lib/db/pool";
import {
  processNotificationOutbox,
  SandboxTestNotificationProvider,
} from "@/lib/notifications/providers";
import {
  initiateMpesaStkPush,
  processMpesaCallback,
} from "@/lib/billing/mpesa";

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

describe("Database Integration: Unified Queue, Notifications & M-Pesa Callbacks", () => {
  let orgId: string;
  let branchId: string;
  let queueId: string;
  let barber1Id: string;
  let serviceId: string;
  let ownerUserId: string;

  beforeAll(async () => {
    const suffix = crypto.randomBytes(3).toString("hex");
    await withServiceDb(async (client) => {
      const u = await client.query<{ id: string }>(
        `INSERT INTO auth.users (email, encrypted_password) VALUES ($1, 'hash') RETURNING id`,
        [`int-${suffix}@barberq.test`]
      );
      ownerUserId = u.rows[0]!.id;
      await client.query(
        `INSERT INTO public.profiles (id, full_name, email) VALUES ($1, 'Integration Owner', $2)`,
        [ownerUserId, `int-${suffix}@barberq.test`]
      );
      const o = await client.query<{ id: string }>(
        `INSERT INTO public.organizations (name, slug, status, owner_user_id)
         VALUES ($1, $2, 'trial', $3) RETURNING id`,
        [`Int Shop ${suffix}`, `int-shop-${suffix}`, ownerUserId]
      );
      orgId = o.rows[0]!.id;

      const plan = await client.query<{ id: string }>(
        `SELECT id FROM public.subscription_plans WHERE code = 'starter'`
      );
      await client.query(
        `INSERT INTO public.subscriptions (organization_id, plan_id, status) VALUES ($1, $2, 'trialing')`,
        [orgId, plan.rows[0]!.id]
      );

      const b = await client.query<{ id: string }>(
        `INSERT INTO public.branches (organization_id, name, slug, town)
         VALUES ($1, 'Integration Branch', $2, 'Nairobi') RETURNING id`,
        [orgId, `int-branch-${suffix}`]
      );
      branchId = b.rows[0]!.id;

      const q = await client.query<{ id: string }>(
        `INSERT INTO public.queues (organization_id, branch_id, status, notify_threshold_primary, notify_threshold_final)
         VALUES ($1, $2, 'open', 3, 1) RETURNING id`,
        [orgId, branchId]
      );
      queueId = q.rows[0]!.id;

      const br = await client.query<{ id: string }>(
        `INSERT INTO public.barbers (organization_id, branch_id, display_name, availability_status)
         VALUES ($1, $2, 'Barber One', 'available') RETURNING id`,
        [orgId, branchId]
      );
      barber1Id = br.rows[0]!.id;

      const sv = await client.query<{ id: string }>(
        `INSERT INTO public.services (organization_id, branch_id, name, price_kes, duration_minutes)
         VALUES ($1, $2, 'Skin Fade', 700, 30) RETURNING id`,
        [orgId, branchId]
      );
      serviceId = sv.rows[0]!.id;
    });
  });

  afterAll(async () => {
    await withServiceDb(async (client) => {
      await client.query(`DELETE FROM public.organizations WHERE id = $1`, [orgId]);
      await client.query(`DELETE FROM auth.users WHERE id = $1`, [ownerUserId]);
    });
  });

  it("unifies virtual and walk-in tickets in FIFO order, prevents duplicates, and triggers approaching-turn notifications", async () => {
    // Customer A joins remotely
    const joinA = await withServiceDb(async (client) => {
      const r = await client.query<{ res: Record<string, unknown> }>(
        `SELECT public.join_queue_atomic($1, $2, 'Customer A', '+254712100001', NULL, 'virtual', true, 'sms', NULL, '127.0.0.1') AS res`,
        [branchId, serviceId]
      );
      return r.rows[0]!.res;
    });
    expect(joinA.ticket_number).toBe("Q-001");
    expect(joinA.entry_source).toBe("virtual");

    // Duplicate active ticket for Customer A is rejected
    await expect(
      withServiceDb((client) =>
        client.query(
          `SELECT public.join_queue_atomic($1, $2, 'Customer A', '+254712100001', NULL, 'virtual', true, 'sms', NULL, '127.0.0.1')`,
          [branchId, serviceId]
        )
      )
    ).rejects.toThrow(/already have an active queue ticket/i);

    // Customer B joins physically as walk-in
    const joinB = await withServiceDb(async (client) => {
      const r = await client.query<{ res: Record<string, unknown> }>(
        `SELECT public.join_queue_atomic($1, $2, 'Customer B', '+254712100002', NULL, 'walk_in', true, 'sms', $3, '127.0.0.1') AS res`,
        [branchId, serviceId, ownerUserId]
      );
      return r.rows[0]!.res;
    });
    expect(joinB.ticket_number).toBe("Q-002");
    expect(joinB.entry_source).toBe("walk_in");
    expect(joinB.customers_ahead).toBe(1);

    // Barber calls next -> must get Q-001 (Customer A)
    const called = await withServiceDb(async (client) => {
      const r = await client.query<{ res: Record<string, unknown> }>(
        `SELECT public.call_next_ticket_atomic($1, $2, $3) AS res`,
        [queueId, barber1Id, ownerUserId]
      );
      return r.rows[0]!.res;
    });
    expect(called.ticket_number).toBe("Q-001");
    expect(called.status).toBe("called");

    // Flush outbox with test provider
    const outboxStats = await processNotificationOutbox(
      20,
      new SandboxTestNotificationProvider()
    );
    expect(outboxStats.dispatched).toBeGreaterThanOrEqual(3);

    // Customer B should now have 0 ahead and an approaching-turn notification ('one_ahead')
    const publicB = await withServiceDb(async (client) => {
      const r = await client.query<{ view: Record<string, unknown> }>(
        `SELECT public.get_public_ticket_view($1) AS view`,
        [joinB.public_token]
      );
      return r.rows[0]!.view;
    });
    expect(publicB.customers_ahead).toBe(0);
    expect(publicB.position).toBe(1);
    expect(publicB.status).toBe("notified");

    // Start & complete Q-001
    await withServiceDb(async (client) => {
      await client.query(
        `SELECT public.transition_ticket_atomic($1, 'start_service', $2, NULL)`,
        [joinA.ticket_id, ownerUserId]
      );
      await client.query(
        `SELECT public.transition_ticket_atomic($1, 'complete_service', $2, NULL)`,
        [joinA.ticket_id, ownerUserId]
      );
    });

    const visitsRes = await withServiceDb((client) =>
      client.query<{ total_visits: number }>(
        `SELECT total_visits FROM public.customers WHERE organization_id = $1 AND phone_e164 = '+254712100001'`,
        [orgId]
      )
    );
    expect(visitsRes.rows[0]?.total_visits).toBe(1);
  });

  it("verifies M-Pesa STK Push does not activate before callback, rejects invalid secret, and processes verified callback idempotently", async () => {
    const init = await initiateMpesaStkPush({
      organizationId: orgId,
      planCode: "growth",
      phone: "0712345678",
      actorUserId: ownerUserId,
      idempotencyKey: `test-stk-${orgId}`,
    });

    expect(init.status).toBe("pending");
    expect(init.amountKes).toBe(999);

    // Subscription MUST still be trialing before callback!
    const preSub = await withServiceDb((client) =>
      client.query<{ status: string }>(
        `SELECT status FROM public.subscriptions WHERE organization_id = $1`,
        [orgId]
      )
    );
    expect(preSub.rows[0]?.status).toBe("trialing");

    const callbackPayload = {
      Body: {
        stkCallback: {
          MerchantRequestID: init.merchantRequestId,
          CheckoutRequestID: init.checkoutRequestId,
          ResultCode: 0,
          ResultDesc: "The service request is processed successfully.",
          CallbackMetadata: {
            Item: [
              { Name: "Amount", Value: 999 },
              { Name: "MpesaReceiptNumber", Value: `QKT${Date.now().toString().slice(-6)}` },
            ],
          },
        },
      },
    };

    // Invalid secret must be rejected
    await expect(
      processMpesaCallback({
        payload: callbackPayload,
        webhookSecretHeader: "wrong-secret",
      })
    ).rejects.toThrow(/Invalid M-Pesa webhook/i);

    // Clear the rejected webhook log row so valid secret can be tested for the same event key
    await withServiceDb((client) =>
      client.query(
        `DELETE FROM public.payment_webhooks WHERE checkout_request_id = $1`,
        [init.checkoutRequestId]
      )
    );

    // Verified callback activates subscription
    const cb1 = await processMpesaCallback({
      payload: callbackPayload,
      webhookSecretHeader: process.env.MPESA_WEBHOOK_SECRET || "",
    });
    expect(cb1.status).toBe("completed");
    expect(cb1.duplicate).toBe(false);

    // Duplicate callback is safely ignored (idempotent)
    const cb2 = await processMpesaCallback({
      payload: callbackPayload,
      webhookSecretHeader: process.env.MPESA_WEBHOOK_SECRET || "",
    });
    expect(cb2.duplicate).toBe(true);

    // Subscription is now active on Growth plan
    const postSub = await withServiceDb((client) =>
      client.query<{ status: string; code: string }>(
        `SELECT s.status, sp.code FROM public.subscriptions s JOIN public.subscription_plans sp ON sp.id = s.plan_id WHERE s.organization_id = $1`,
        [orgId]
      )
    );
    expect(postSub.rows[0]?.status).toBe("active");
    expect(postSub.rows[0]?.code).toBe("growth");
  });
});
