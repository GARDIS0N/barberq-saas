import { NextResponse } from "next/server";
import { z } from "zod";
import { withAnonDb, withServiceDb } from "@/lib/db/pool";
import { processNotificationOutbox } from "@/lib/notifications/providers";
import { apiErrorResponse } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;

    // Strictly executes as anon calling sanitized SECURITY DEFINER view
    const ticket = await withAnonDb(async (client) => {
      const res = await client.query<{ ticket: Record<string, unknown> | null }>(
        `SELECT public.get_public_ticket_view($1) AS ticket`,
        [token]
      );
      return res.rows[0]?.ticket ?? null;
    });

    if (!ticket) {
      return NextResponse.json(
        { error: "Queue ticket not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ ticket });
  } catch (err) {
    return apiErrorResponse(err, "public_ticket_get");
  }
}

const cancelSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = cancelSchema.parse(raw);

    const updated = await withServiceDb(async (client) => {
      const lookup = await client.query<{ id: string }>(
        `SELECT id FROM public.queue_tickets WHERE public_token = $1`,
        [token]
      );
      const row = lookup.rows[0];
      if (!row) return null;

      const res = await client.query<{ result: Record<string, unknown> }>(
        `SELECT public.transition_ticket_atomic($1, 'cancel', NULL, $2) AS result`,
        [row.id, parsed.reason || "Cancelled by customer"]
      );
      return res.rows[0]?.result ?? null;
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Queue ticket not found" },
        { status: 404 }
      );
    }

    await processNotificationOutbox(10);
    return NextResponse.json({ result: updated });
  } catch (err) {
    return apiErrorResponse(err, "public_ticket_cancel");
  }
}
