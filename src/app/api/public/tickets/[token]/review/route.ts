import { NextResponse } from "next/server";
import { z } from "zod";
import { withServiceDb } from "@/lib/db/pool";
import { apiErrorResponse } from "@/lib/http";

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().default(""),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = await request.json();
    const parsed = reviewSchema.parse(body);

    const review = await withServiceDb(async (client) => {
      const ticketRes = await client.query<{
        id: string;
        organization_id: string;
        branch_id: string;
        assigned_barber_id: string | null;
        customer_id: string;
        status: string;
      }>(
        `SELECT id, organization_id, branch_id, assigned_barber_id, customer_id, status
         FROM public.queue_tickets
         WHERE public_token = $1`,
        [token]
      );

      const ticket = ticketRes.rows[0];
      if (!ticket) {
        throw new Error("Ticket not found");
      }
      if (ticket.status !== "completed") {
        throw new Error("Reviews can only be submitted after your service is completed");
      }

      const ins = await client.query(
        `INSERT INTO public.reviews (
           organization_id, branch_id, ticket_id, barber_id, customer_id, rating, comment, is_public
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, true)
         RETURNING id, rating, comment, created_at`,
        [
          ticket.organization_id,
          ticket.branch_id,
          ticket.id,
          ticket.assigned_barber_id,
          ticket.customer_id,
          parsed.rating,
          parsed.comment,
        ]
      );

      return ins.rows[0];
    });

    return NextResponse.json({ review }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.includes("completed")) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return apiErrorResponse(err, "public_ticket_review");
  }
}
