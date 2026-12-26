import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { normalizeKenyanPhone } from "@/lib/queue/phone";
import { processNotificationOutbox } from "@/lib/notifications/providers";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const publicJoinSchema = z.object({
  branchId: z.string().uuid("Invalid branch"),
  serviceId: z.string().uuid("Please select a service"),
  customerName: z.string().trim().min(2, "Please enter your name").max(100),
  phone: z.string().trim().min(9, "Please enter a valid Kenyan phone number"),
  preferredBarberId: z.string().uuid().nullable().optional().default(null),
  entrySource: z.enum(["virtual", "qr"]).optional().default("virtual"),
  consentGranted: z
    .boolean()
    .refine((v) => v === true, "Communication consent is required to join the queue"),
  preferredChannel: z.enum(["sms", "whatsapp"]).optional().default("sms"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`queue_join:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many queue requests from this network. Please wait a moment." },
        { status: 429 }
      );
    }

    const idempotencyKey = request.headers.get("x-idempotency-key")?.trim();
    const body = await request.json();
    const parsed = publicJoinSchema.parse(body);
    const phoneE164 = normalizeKenyanPhone(parsed.phone);

    const ticket = await withServiceDb(async (client) => {
      if (idempotencyKey) {
        const cached = await client.query<{ response_body: unknown }>(
          `SELECT response_body FROM public.idempotency_keys
           WHERE scope = 'public_queue_join' AND idempotency_key = $1 AND expires_at > now()`,
          [idempotencyKey]
        );
        if (cached.rows[0]?.response_body) {
          return cached.rows[0].response_body;
        }
      }

      const res = await client.query<{ result: Record<string, unknown> }>(
        `SELECT public.join_queue_atomic(
           $1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, $6::text, $7::boolean, $8::text, NULL::uuid, $9::text
         ) AS result`,
        [
          parsed.branchId,
          parsed.serviceId,
          parsed.customerName,
          phoneE164,
          parsed.preferredBarberId ?? null,
          parsed.entrySource,
          parsed.consentGranted,
          parsed.preferredChannel,
          ip,
        ]
      );

      const result = res.rows[0]?.result;
      if (!result) {
        throw new Error("Failed to join queue");
      }

      if (idempotencyKey) {
        await client.query(
          `INSERT INTO public.idempotency_keys (scope, idempotency_key, response_status, response_body)
           VALUES ('public_queue_join', $1, 201, $2)
           ON CONFLICT (scope, idempotency_key) DO NOTHING`,
          [idempotencyKey, JSON.stringify(result)]
        );
      }

      return result;
    });

    // Dispatch queued notifications immediately (safe sandbox provider by default)
    await processNotificationOutbox(10);

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, "public_queue_join");
  }
}
