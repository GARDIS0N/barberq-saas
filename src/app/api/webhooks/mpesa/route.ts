import { NextResponse } from "next/server";
import { z } from "zod";
import {
  processMpesaCallback,
  type DarajaCallbackPayload,
} from "@/lib/billing/mpesa";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

const callbackSchema = z.object({
  Body: z.object({
    stkCallback: z.object({
      MerchantRequestID: z.string().optional(),
      CheckoutRequestID: z.string().min(4),
      ResultCode: z.number().int(),
      ResultDesc: z.string(),
      CallbackMetadata: z
        .object({
          Item: z.array(
            z.object({
              Name: z.string(),
              Value: z.union([z.string(), z.number()]).optional(),
            })
          ),
        })
        .optional(),
    }),
  }),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`mpesa_webhook:${ip}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: "Rate limited" }, { status: 429 });
    }

    const body = await request.json();
    const parsed = callbackSchema.parse(body) as DarajaCallbackPayload;

    const secretHeader =
      request.headers.get("x-barberq-webhook-secret") ||
      new URL(request.url).searchParams.get("token");

    const result = await processMpesaCallback({
      payload: parsed,
      webhookSecretHeader: secretHeader,
    });

    return NextResponse.json({
      ResultCode: 0,
      ResultDesc: "Accepted",
      ...result,
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes("Invalid M-Pesa webhook")) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return apiErrorResponse(err, "mpesa_webhook");
  }
}
