import crypto from "crypto";
import { withServiceDb } from "@/lib/db/pool";
import { formatMpesaPhone, normalizeKenyanPhone } from "@/lib/queue/phone";
import { logStructured, recordAuditLog } from "@/lib/security";

export interface PlanLimitCheck {
  allowed: boolean;
  currentCount: number;
  maxAllowed: number;
  planName: string;
  planCode: string;
}

export async function checkPlanLimit(
  organizationId: string,
  resource: "branch" | "barber"
): Promise<PlanLimitCheck> {
  return withServiceDb(async (client) => {
    const planRes = await client.query<{
      plan_name: string;
      plan_code: string;
      max_branches: number;
      max_barbers: number;
      status: string;
    }>(
      `SELECT sp.name AS plan_name, sp.code AS plan_code,
              sp.max_branches, sp.max_barbers, s.status
       FROM public.subscriptions s
       JOIN public.subscription_plans sp ON sp.id = s.plan_id
       WHERE s.organization_id = $1`,
      [organizationId]
    );

    const plan = planRes.rows[0] ?? {
      plan_name: "Starter",
      plan_code: "starter",
      max_branches: 1,
      max_barbers: 1,
      status: "trialing",
    };

    const countQuery =
      resource === "branch"
        ? `SELECT COUNT(*)::int AS cnt FROM public.branches WHERE organization_id = $1 AND deleted_at IS NULL`
        : `SELECT COUNT(*)::int AS cnt FROM public.barbers WHERE organization_id = $1 AND deleted_at IS NULL`;

    const countRes = await client.query<{ cnt: number }>(countQuery, [
      organizationId,
    ]);
    const currentCount = countRes.rows[0]?.cnt ?? 0;
    const maxAllowed =
      resource === "branch" ? plan.max_branches : plan.max_barbers;

    return {
      allowed: currentCount < maxAllowed,
      currentCount,
      maxAllowed,
      planName: plan.plan_name,
      planCode: plan.plan_code,
    };
  });
}

export interface StkPushInitiationResult {
  transactionId: string;
  invoiceId: string;
  invoiceNumber: string;
  checkoutRequestId: string;
  merchantRequestId: string;
  amountKes: number;
  phoneE164: string;
  isSandbox: boolean;
  status: string;
  message: string;
}

/**
 * Initiates a Safaricom Daraja M-Pesa STK Push for a BarberQ subscription invoice.
 * NEVER activates a subscription immediately; activation happens ONLY upon verified backend callback.
 */
export async function initiateMpesaStkPush(params: {
  organizationId: string;
  planCode: string;
  phone: string;
  actorUserId: string;
  idempotencyKey?: string;
}): Promise<StkPushInitiationResult> {
  const phoneE164 = normalizeKenyanPhone(params.phone);
  const mpesaPhone = formatMpesaPhone(phoneE164);

  return withServiceDb(async (client) => {
    // Check idempotency key if supplied
    if (params.idempotencyKey) {
      const existingKey = await client.query<{
        response_body: StkPushInitiationResult;
      }>(
        `SELECT response_body FROM public.idempotency_keys
         WHERE scope = 'mpesa_stk_push' AND idempotency_key = $1 AND expires_at > now()`,
        [params.idempotencyKey]
      );
      if (existingKey.rows[0]?.response_body) {
        return existingKey.rows[0].response_body;
      }
    }

    const planRes = await client.query<{
      id: string;
      code: string;
      name: string;
      price_kes: number;
      is_custom: boolean;
    }>(
      `SELECT id, code, name, price_kes, is_custom
       FROM public.subscription_plans
       WHERE code = $1 AND is_active = true`,
      [params.planCode]
    );
    const plan = planRes.rows[0];
    if (!plan) {
      throw new Error("Selected subscription plan was not found");
    }
    if (plan.is_custom || plan.price_kes <= 0) {
      throw new Error("Enterprise plans require custom sales invoicing");
    }

    const subRes = await client.query<{ id: string }>(
      `SELECT id FROM public.subscriptions WHERE organization_id = $1`,
      [params.organizationId]
    );
    let subscriptionId = subRes.rows[0]?.id;
    if (!subscriptionId) {
      const insSub = await client.query<{ id: string }>(
        `INSERT INTO public.subscriptions (organization_id, plan_id, status)
         VALUES ($1, $2, 'trialing') RETURNING id`,
        [params.organizationId, plan.id]
      );
      subscriptionId = insSub.rows[0]!.id;
    }

    const invoiceNumber = `BQ-INV-${Date.now().toString().slice(-6)}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const invRes = await client.query<{ id: string }>(
      `INSERT INTO public.subscription_invoices (
         organization_id, subscription_id, plan_id, invoice_number,
         amount_kes, status, period_start, period_end, due_at
       ) VALUES (
         $1, $2, $3, $4, $5, 'pending', now(), now() + interval '30 days', now() + interval '3 days'
       ) RETURNING id`,
      [
        params.organizationId,
        subscriptionId,
        plan.id,
        invoiceNumber,
        plan.price_kes,
      ]
    );
    const invoiceId = invRes.rows[0]!.id;

    const payRes = await client.query<{ id: string }>(
      `INSERT INTO public.payments (
         organization_id, invoice_id, subscription_id, amount_kes,
         currency, provider, phone_e164, status
       ) VALUES ($1, $2, $3, $4, 'KES', 'mpesa_daraja', $5, 'pending')
       RETURNING id`,
      [
        params.organizationId,
        invoiceId,
        subscriptionId,
        plan.price_kes,
        phoneE164,
      ]
    );
    const paymentId = payRes.rows[0]!.id;

    const consumerKey = process.env.MPESA_CONSUMER_KEY;
    const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
    const passkey = process.env.MPESA_PASSKEY;
    const shortcode = process.env.MPESA_SHORTCODE || "174379";
    const callbackUrl = process.env.MPESA_CALLBACK_URL;
    const allowLive = process.env.ALLOW_LIVE_MPESA === "true";
    const env = process.env.MPESA_ENVIRONMENT || "sandbox";

    let merchantRequestId = `MR_${crypto.randomBytes(8).toString("hex")}`;
    let checkoutRequestId = `ws_CO_${Date.now()}_${crypto
      .randomBytes(6)
      .toString("hex")}`;
    let isSandbox = true;
    let rawRequest: Record<string, unknown> = {
      mode: "sandbox_local",
      BusinessShortCode: shortcode,
      Amount: plan.price_kes,
      PartyA: mpesaPhone,
      AccountReference: invoiceNumber,
      TransactionDesc: `BarberQ ${plan.name} Subscription`,
    };

    if (consumerKey && consumerSecret && passkey && callbackUrl && allowLive) {
      const baseUrl =
        env === "production"
          ? "https://api.safaricom.co.ke"
          : "https://sandbox.safaricom.co.ke";

      const basicAuth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString(
        "base64"
      );
      const oauthRes = await fetch(
        `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        { headers: { Authorization: `Basic ${basicAuth}` } }
      );
      const oauthData = (await oauthRes.json()) as { access_token?: string };
      if (!oauthRes.ok || !oauthData.access_token) {
        throw new Error("Failed to authenticate with Safaricom Daraja API");
      }

      const timestamp = new Date()
        .toISOString()
        .replace(/[-:TZ.]/g, "")
        .slice(0, 14);
      const password = Buffer.from(
        `${shortcode}${passkey}${timestamp}`
      ).toString("base64");

      const stkBody = {
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: plan.price_kes,
        PartyA: mpesaPhone,
        PartyB: shortcode,
        PhoneNumber: mpesaPhone,
        CallBackURL: callbackUrl,
        AccountReference: invoiceNumber,
        TransactionDesc: `BarberQ ${plan.name}`,
      };

      const stkRes = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${oauthData.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(stkBody),
      });
      const stkData = (await stkRes.json()) as {
        MerchantRequestID?: string;
        CheckoutRequestID?: string;
        errorMessage?: string;
      };
      if (!stkRes.ok || !stkData.CheckoutRequestID) {
        throw new Error(stkData.errorMessage || "Daraja STK Push request failed");
      }

      merchantRequestId = stkData.MerchantRequestID || merchantRequestId;
      checkoutRequestId = stkData.CheckoutRequestID;
      isSandbox = env !== "production";
      rawRequest = { ...stkBody, Password: "[REDACTED]" };
    }

    const txRes = await client.query<{ id: string }>(
      `INSERT INTO public.mpesa_transactions (
         organization_id, invoice_id, payment_id, plan_id, phone_e164,
         amount_kes, merchant_request_id, checkout_request_id,
         status, is_sandbox, raw_request
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10)
       RETURNING id`,
      [
        params.organizationId,
        invoiceId,
        paymentId,
        plan.id,
        phoneE164,
        plan.price_kes,
        merchantRequestId,
        checkoutRequestId,
        isSandbox,
        JSON.stringify(rawRequest),
      ]
    );

    const result: StkPushInitiationResult = {
      transactionId: txRes.rows[0]!.id,
      invoiceId,
      invoiceNumber,
      checkoutRequestId,
      merchantRequestId,
      amountKes: plan.price_kes,
      phoneE164,
      isSandbox,
      status: "pending",
      message: isSandbox
        ? "Sandbox M-Pesa STK Push initiated. Awaiting verified Daraja callback before subscription activation."
        : "M-Pesa prompt sent to your phone. Enter your PIN to complete payment.",
    };

    if (params.idempotencyKey) {
      await client.query(
        `INSERT INTO public.idempotency_keys (
           organization_id, scope, idempotency_key, response_status, response_body
         ) VALUES ($1, 'mpesa_stk_push', $2, 200, $3)
         ON CONFLICT (scope, idempotency_key) DO NOTHING`,
        [params.organizationId, params.idempotencyKey, JSON.stringify(result)]
      );
    }

    return result;
  });
}

export interface DarajaCallbackPayload {
  Body: {
    stkCallback: {
      MerchantRequestID?: string;
      CheckoutRequestID: string;
      ResultCode: number;
      ResultDesc: string;
      CallbackMetadata?: {
        Item: Array<{ Name: string; Value?: string | number }>;
      };
    };
  };
}

/**
 * Verifies and processes an M-Pesa Daraja callback idempotently.
 * Only a verified ResultCode === 0 callback activates the subscription.
 */
export async function processMpesaCallback(params: {
  payload: DarajaCallbackPayload;
  webhookSecretHeader: string | null;
}): Promise<{ processed: boolean; duplicate: boolean; status: string }> {
  const expectedSecret = process.env.MPESA_WEBHOOK_SECRET;
  const signatureValid = Boolean(
    expectedSecret &&
      params.webhookSecretHeader &&
      params.webhookSecretHeader.length === expectedSecret.length &&
      crypto.timingSafeEqual(
        Buffer.from(params.webhookSecretHeader),
        Buffer.from(expectedSecret)
      )
  );

  const cb = params.payload.Body.stkCallback;
  const eventKey = `${cb.CheckoutRequestID}:${cb.ResultCode}`;

  const outcome = await withServiceDb(async (client) => {
    // Deduplicate webhook via unique event_key
    const existing = await client.query<{ id: string; processed: boolean }>(
      `SELECT id, processed FROM public.payment_webhooks WHERE event_key = $1`,
      [eventKey]
    );
    if (existing.rows[0]) {
      return { processed: true, duplicate: true, status: "duplicate_ignored" };
    }

    const whInsert = await client.query<{ id: string }>(
      `INSERT INTO public.payment_webhooks (
         provider, event_key, checkout_request_id, signature_valid, processed, payload
       ) VALUES ('mpesa_daraja', $1, $2, $3, false, $4)
       RETURNING id`,
      [eventKey, cb.CheckoutRequestID, signatureValid, JSON.stringify(params.payload)]
    );
    const webhookId = whInsert.rows[0]!.id;

    if (!signatureValid) {
      await client.query(
        `UPDATE public.payment_webhooks SET processing_error = 'Invalid webhook secret' WHERE id = $1`,
        [webhookId]
      );
      throw new Error("Invalid M-Pesa webhook verification secret");
    }

    const txRes = await client.query<{
      id: string;
      organization_id: string;
      invoice_id: string | null;
      payment_id: string | null;
      plan_id: string | null;
      amount_kes: number;
      status: string;
    }>(
      `SELECT id, organization_id, invoice_id, payment_id, plan_id, amount_kes, status
       FROM public.mpesa_transactions
       WHERE checkout_request_id = $1
       FOR UPDATE`,
      [cb.CheckoutRequestID]
    );

    const tx = txRes.rows[0];
    if (!tx) {
      await client.query(
        `UPDATE public.payment_webhooks SET processing_error = 'Unknown CheckoutRequestID' WHERE id = $1`,
        [webhookId]
      );
      return { processed: false, duplicate: false, status: "unknown_checkout" };
    }

    if (tx.status === "completed") {
      await client.query(
        `UPDATE public.payment_webhooks SET processed = true WHERE id = $1`,
        [webhookId]
      );
      return { processed: true, duplicate: true, status: "already_completed" };
    }

    const metaItems = cb.CallbackMetadata?.Item ?? [];
    const receipt = String(
      metaItems.find((i) => i.Name === "MpesaReceiptNumber")?.Value ??
        `MP${Date.now().toString().slice(-8)}`
    );

    if (cb.ResultCode === 0) {
      await client.query(
        `UPDATE public.mpesa_transactions
         SET status = 'completed',
             result_code = 0,
             result_desc = $2,
             mpesa_receipt_number = $3,
             raw_callback = $4
         WHERE id = $1`,
        [tx.id, cb.ResultDesc, receipt, JSON.stringify(params.payload)]
      );

      if (tx.payment_id) {
        await client.query(
          `UPDATE public.payments
           SET status = 'succeeded', provider_reference = $2, verified_at = now()
           WHERE id = $1`,
          [tx.payment_id, receipt]
        );
      }

      if (tx.invoice_id) {
        await client.query(
          `UPDATE public.subscription_invoices
           SET status = 'paid', paid_at = now()
           WHERE id = $1`,
          [tx.invoice_id]
        );
      }

      if (tx.plan_id) {
        await client.query(
          `UPDATE public.subscriptions
           SET plan_id = $2,
               status = 'active',
               current_period_start = now(),
               current_period_end = now() + interval '30 days',
               grace_period_ends_at = NULL,
               canceled_at = NULL
           WHERE organization_id = $1`,
          [tx.organization_id, tx.plan_id]
        );
      }

      await client.query(
        `UPDATE public.organizations
         SET status = 'active'
         WHERE id = $1 AND status = 'trial'`,
        [tx.organization_id]
      );

      await client.query(
        `UPDATE public.payment_webhooks SET processed = true WHERE id = $1`,
        [webhookId]
      );

      return {
        processed: true,
        duplicate: false,
        status: "completed",
        organizationId: tx.organization_id,
        receipt,
      };
    }

    // Payment failed or cancelled by user
    const failStatus = cb.ResultCode === 1032 ? "cancelled" : "failed";
    await client.query(
      `UPDATE public.mpesa_transactions
       SET status = $2, result_code = $3, result_desc = $4, raw_callback = $5
       WHERE id = $1`,
      [
        tx.id,
        failStatus,
        cb.ResultCode,
        cb.ResultDesc,
        JSON.stringify(params.payload),
      ]
    );

    if (tx.payment_id) {
      await client.query(
        `UPDATE public.payments SET status = 'failed' WHERE id = $1`,
        [tx.payment_id]
      );
    }

    if (tx.invoice_id) {
      await client.query(
        `UPDATE public.subscription_invoices SET status = 'failed' WHERE id = $1`,
        [tx.invoice_id]
      );
    }

    await client.query(
      `UPDATE public.payment_webhooks SET processed = true WHERE id = $1`,
      [webhookId]
    );

    return {
      processed: true,
      duplicate: false,
      status: failStatus,
      organizationId: tx.organization_id,
    };
  });

  if ("organizationId" in outcome && outcome.organizationId) {
    await recordAuditLog({
      organizationId: outcome.organizationId,
      action: `mpesa_payment_${outcome.status}`,
      entityType: "mpesa_transaction",
      entityId: cb.CheckoutRequestID,
      metadata: { resultCode: cb.ResultCode, resultDesc: cb.ResultDesc },
    });
  }

  logStructured("info", "mpesa_callback_handled", {
    checkoutRequestId: cb.CheckoutRequestID,
    resultCode: cb.ResultCode,
    status: outcome.status,
    duplicate: outcome.duplicate,
  });

  return {
    processed: outcome.processed,
    duplicate: outcome.duplicate,
    status: outcome.status,
  };
}
