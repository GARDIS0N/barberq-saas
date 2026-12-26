import { NextResponse } from "next/server";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();

    const data = await withUserDb(user.id, async (client) => {
      const params: unknown[] = [membership.organizationId];
      let searchClause = "";
      if (q) {
        params.push(`%${q}%`);
        searchClause = ` AND (c.full_name ILIKE $${params.length} OR c.phone_e164 ILIKE $${params.length})`;
      }

      const [customersRes, reviewsRes] = await Promise.all([
        client.query(
          `SELECT c.id, c.full_name, c.phone_e164, c.total_visits, c.last_visit_at, c.created_at,
                  br.display_name AS preferred_barber_name,
                  (
                    SELECT COUNT(*)::int FROM public.queue_tickets qt
                    WHERE qt.customer_id = c.id
                  ) AS total_tickets,
                  EXISTS (
                    SELECT 1 FROM public.customer_consents cc
                    WHERE cc.customer_id = c.id AND cc.consented = true AND cc.revoked_at IS NULL
                  ) AS has_consent
           FROM public.customers c
           LEFT JOIN public.barbers br ON br.id = c.preferred_barber_id
           WHERE c.organization_id = $1 AND c.deleted_at IS NULL${searchClause}
           ORDER BY COALESCE(c.last_visit_at, c.created_at) DESC
           LIMIT 100`,
          params
        ),
        client.query(
          `SELECT r.id, r.rating, r.comment, r.created_at,
                  c.full_name AS customer_name,
                  br.display_name AS barber_name,
                  b.name AS branch_name
           FROM public.reviews r
           LEFT JOIN public.customers c ON c.id = r.customer_id
           LEFT JOIN public.barbers br ON br.id = r.barber_id
           LEFT JOIN public.branches b ON b.id = r.branch_id
           WHERE r.organization_id = $1
           ORDER BY r.created_at DESC
           LIMIT 30`,
          [membership.organizationId]
        ),
      ]);

      return {
        customers: customersRes.rows,
        reviews: reviewsRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, "owner_customers_get");
  }
}
