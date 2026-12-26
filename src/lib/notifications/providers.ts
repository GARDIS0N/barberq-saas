import crypto from "crypto";
import { withServiceDb } from "@/lib/db/pool";
import { logStructured } from "@/lib/security";

export interface NotificationDispatchInput {
  recipientPhone: string;
  channel: "sms" | "whatsapp" | "sandbox_test";
  eventType: string;
  templateName: string;
  templateParams: Record<string, unknown>;
  messageBody: string;
}

export interface NotificationDispatchResult {
  provider: string;
  channel: "sms" | "whatsapp" | "sandbox_test";
  success: boolean;
  providerMessageId?: string;
  httpStatus?: number;
  costKes?: number;
  responsePayload: Record<string, unknown>;
  errorMessage?: string;
}

export interface NotificationProvider {
  name: string;
  send(input: NotificationDispatchInput): Promise<NotificationDispatchResult>;
}

/**
 * Safe Sandbox/Test provider used in development, automated tests, and whenever
 * live external messaging credentials or approval flags are not enabled.
 */
export class SandboxTestNotificationProvider implements NotificationProvider {
  name = "sandbox_test";

  async send(
    input: NotificationDispatchInput
  ): Promise<NotificationDispatchResult> {
    const id = `sbx_${crypto.randomBytes(8).toString("hex")}`;
    return {
      provider: this.name,
      channel: input.channel === "whatsapp" ? "whatsapp" : "sandbox_test",
      success: true,
      providerMessageId: id,
      httpStatus: 200,
      costKes: 0,
      responsePayload: {
        sandbox: true,
        recipient: input.recipientPhone,
        template: input.templateName,
        preview: input.messageBody,
        deliveredAt: new Date().toISOString(),
      },
    };
  }
}

/**
 * Africa's Talking SMS Provider (Kenya).
 * Live dispatch requires AFRICAS_TALKING_USERNAME, AFRICAS_TALKING_API_KEY,
 * and ALLOW_LIVE_NOTIFICATIONS=true.
 */
export class AfricasTalkingSmsProvider implements NotificationProvider {
  name = "africas_talking_sms";

  async send(
    input: NotificationDispatchInput
  ): Promise<NotificationDispatchResult> {
    const username = process.env.AFRICAS_TALKING_USERNAME;
    const apiKey = process.env.AFRICAS_TALKING_API_KEY;
    const senderId = process.env.AFRICAS_TALKING_SENDER_ID || "BarberQ";
    const allowLive = process.env.ALLOW_LIVE_NOTIFICATIONS === "true";

    if (!username || !apiKey || !allowLive) {
      return new SandboxTestNotificationProvider().send(input);
    }

    const endpoint =
      username === "sandbox"
        ? "https://api.sandbox.africastalking.com/version1/messaging"
        : "https://api.africastalking.com/version1/messaging";

    const form = new URLSearchParams({
      username,
      to: input.recipientPhone,
      message: input.messageBody,
      from: senderId,
    });

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          apiKey,
        },
        body: form.toString(),
      });

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        return {
          provider: this.name,
          channel: "sms",
          success: false,
          httpStatus: res.status,
          responsePayload: data,
          errorMessage: `Africa's Talking HTTP ${res.status}`,
        };
      }

      return {
        provider: this.name,
        channel: "sms",
        success: true,
        providerMessageId: `at_${Date.now()}`,
        httpStatus: res.status,
        costKes: 0.8,
        responsePayload: data,
      };
    } catch (err) {
      return {
        provider: this.name,
        channel: "sms",
        success: false,
        responsePayload: {},
        errorMessage: err instanceof Error ? err.message : "Network error",
      };
    }
  }
}

/**
 * Meta WhatsApp Cloud API Provider using approved business-initiated templates.
 * Falls back to SMS where configured and permitted.
 */
export class WhatsAppCloudProvider implements NotificationProvider {
  name = "whatsapp_cloud";

  async send(
    input: NotificationDispatchInput
  ): Promise<NotificationDispatchResult> {
    const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID;
    const version = process.env.WHATSAPP_CLOUD_API_VERSION || "v21.0";
    const allowLive = process.env.ALLOW_LIVE_NOTIFICATIONS === "true";

    if (!token || !phoneNumberId || !allowLive) {
      return new SandboxTestNotificationProvider().send(input);
    }

    const toDigits = input.recipientPhone.replace(/^\+/, "");
    const params = Object.values(input.templateParams).map((v) => ({
      type: "text",
      text: String(v ?? ""),
    }));

    try {
      const res = await fetch(
        `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: toDigits,
            type: "template",
            template: {
              name: input.templateName,
              language: { code: "en" },
              components: params.length
                ? [{ type: "body", parameters: params }]
                : [],
            },
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        return {
          provider: this.name,
          channel: "whatsapp",
          success: false,
          httpStatus: res.status,
          responsePayload: data,
          errorMessage: `WhatsApp Cloud HTTP ${res.status}`,
        };
      }

      return {
        provider: this.name,
        channel: "whatsapp",
        success: true,
        providerMessageId: `wa_${Date.now()}`,
        httpStatus: res.status,
        costKes: 1.5,
        responsePayload: data,
      };
    } catch (err) {
      return {
        provider: this.name,
        channel: "whatsapp",
        success: false,
        responsePayload: {},
        errorMessage: err instanceof Error ? err.message : "Network error",
      };
    }
  }
}

export function resolveNotificationProvider(
  channel: string
): NotificationProvider {
  const mode = process.env.NOTIFICATION_PROVIDER_MODE || "sandbox_test";
  if (mode === "sandbox_test" || process.env.ALLOW_LIVE_NOTIFICATIONS !== "true") {
    return new SandboxTestNotificationProvider();
  }
  if (channel === "whatsapp") {
    return new WhatsAppCloudProvider();
  }
  return new AfricasTalkingSmsProvider();
}

/**
 * Processes pending rows in notification_outbox with retry & SMS fallback.
 * Never skips or cancels queue tickets when notification delivery fails.
 */
export async function processNotificationOutbox(
  limit = 25,
  providerOverride?: NotificationProvider
): Promise<{ processed: number; dispatched: number; failed: number }> {
  const rows = await withServiceDb(async (client) => {
    const res = await client.query<{
      id: string;
      organization_id: string;
      notification_id: string | null;
      event_type: string;
      channel: string;
      recipient_phone: string;
      template_name: string;
      template_params: Record<string, unknown>;
      attempts_count: number;
      max_attempts: number;
      message_body: string | null;
    }>(
      `SELECT o.id, o.organization_id, o.notification_id, o.event_type, o.channel,
              o.recipient_phone, o.template_name, o.template_params,
              o.attempts_count, o.max_attempts, n.message_body
       FROM public.notification_outbox o
       LEFT JOIN public.notifications n ON n.id = o.notification_id
       WHERE o.status IN ('queued', 'failed')
         AND o.next_retry_at <= now()
         AND o.attempts_count < o.max_attempts
       ORDER BY o.created_at ASC
       LIMIT $1
       FOR UPDATE OF o SKIP LOCKED`,
      [limit]
    );

    if (res.rows.length > 0) {
      const ids = res.rows.map((r) => r.id);
      await client.query(
        `UPDATE public.notification_outbox SET status = 'processing' WHERE id = ANY($1::uuid[])`,
        [ids]
      );
    }

    return res.rows;
  });

  let dispatched = 0;
  let failed = 0;

  for (const row of rows) {
    const attemptNumber = row.attempts_count + 1;
    const provider =
      providerOverride ?? resolveNotificationProvider(row.channel);
    const channel =
      row.channel === "whatsapp"
        ? "whatsapp"
        : row.channel === "sms"
          ? "sms"
          : "sandbox_test";

    let result = await provider.send({
      recipientPhone: row.recipient_phone,
      channel,
      eventType: row.event_type,
      templateName: row.template_name,
      templateParams: row.template_params || {},
      messageBody:
        row.message_body ||
        `BarberQ update (${row.event_type}): Check your live ticket status.`,
    });

    // Fallback to SMS when WhatsApp fails and SMS fallback is enabled
    if (!result.success && channel === "whatsapp" && !providerOverride) {
      const smsFallback = new AfricasTalkingSmsProvider();
      result = await smsFallback.send({
        recipientPhone: row.recipient_phone,
        channel: "sms",
        eventType: row.event_type,
        templateName: row.template_name,
        templateParams: row.template_params || {},
        messageBody:
          row.message_body ||
          `BarberQ update (${row.event_type}): Check your live ticket status.`,
      });
    }

    await withServiceDb(async (client) => {
      await client.query(
        `INSERT INTO public.notification_attempts (
           organization_id, outbox_id, provider, channel, attempt_number,
           success, provider_message_id, http_status, cost_kes, response_payload, error_message
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          row.organization_id,
          row.id,
          result.provider,
          result.channel,
          attemptNumber,
          result.success,
          result.providerMessageId ?? null,
          result.httpStatus ?? null,
          result.costKes ?? 0,
          JSON.stringify(result.responsePayload ?? {}),
          result.errorMessage ?? null,
        ]
      );

      if (result.success) {
        dispatched += 1;
        await client.query(
          `UPDATE public.notification_outbox
           SET status = 'dispatched', attempts_count = $2, last_error = NULL
           WHERE id = $1`,
          [row.id, attemptNumber]
        );
        if (row.notification_id) {
          await client.query(
            `UPDATE public.notifications
             SET status = 'delivered', channel = $2, sent_at = now()
             WHERE id = $1`,
            [row.notification_id, result.channel]
          );
        }
      } else {
        failed += 1;
        const exhausted = attemptNumber >= row.max_attempts;
        const backoffMinutes = Math.pow(2, attemptNumber);
        await client.query(
          `UPDATE public.notification_outbox
           SET status = $2,
               attempts_count = $3,
               last_error = $4,
               next_retry_at = now() + ($5 || ' minutes')::interval
           WHERE id = $1`,
          [
            row.id,
            exhausted ? "dead_letter" : "failed",
            attemptNumber,
            result.errorMessage ?? "Delivery failed",
            String(backoffMinutes),
          ]
        );
        if (row.notification_id) {
          await client.query(
            `UPDATE public.notifications SET status = 'failed' WHERE id = $1`,
            [row.notification_id]
          );
        }
      }
    });
  }

  if (rows.length > 0) {
    logStructured("info", "notification_outbox_processed", {
      processed: rows.length,
      dispatched,
      failed,
    });
  }

  return { processed: rows.length, dispatched, failed };
}
