import { NextResponse } from "next/server";
import { withServiceDb } from "@/lib/db/pool";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const town = (searchParams.get("town") || "").trim();

    const data = await withServiceDb(async (client) => {
      const params: unknown[] = [];
      const where: string[] = [
        "b.is_active = true",
        "b.is_public = true",
        "b.deleted_at IS NULL",
        "o.status IN ('active', 'trial')",
        "o.deleted_at IS NULL",
      ];

      if (q) {
        params.push(`%${q}%`);
        where.push(
          `(b.name ILIKE $${params.length} OR o.name ILIKE $${params.length} OR b.area ILIKE $${params.length} OR b.town ILIKE $${params.length})`
        );
      }

      if (town && town.toLowerCase() !== "all") {
        params.push(town);
        where.push(`lower(b.town) = lower($${params.length})`);
      }

      const res = await client.query(
        `SELECT
           b.id,
           b.slug,
           b.name AS branch_name,
           o.name AS organization_name,
           b.town,
           b.area,
           b.address,
           b.description,
           COALESCE(b.cover_image_url, o.cover_image_url, '/images/hero-shop.jpg') AS cover_image_url,
           COALESCE(q.status, 'closed') AS queue_status,
           COALESCE(q.virtual_queue_enabled, false) AS virtual_queue_enabled,
           (
             SELECT COUNT(*)::int FROM public.queue_tickets qt
             WHERE qt.branch_id = b.id AND qt.status IN ('waiting', 'notified')
           ) AS waiting_count,
           (
             SELECT COUNT(*)::int FROM public.barbers br
             WHERE br.branch_id = b.id AND br.is_active = true AND br.deleted_at IS NULL
               AND br.availability_status IN ('available', 'busy')
           ) AS active_barbers_count,
           (
             SELECT MIN(s.price_kes)::int FROM public.services s
             WHERE s.branch_id = b.id AND s.is_active = true AND s.deleted_at IS NULL
           ) AS min_price_kes,
           (
             SELECT COALESCE(MAX(qt.estimated_wait_minutes), 0)::int
             FROM public.queue_tickets qt
             WHERE qt.branch_id = b.id AND qt.status IN ('waiting', 'notified')
           ) AS estimated_wait_minutes,
           (
             SELECT ROUND(AVG(r.rating)::numeric, 1) FROM public.reviews r
             WHERE r.branch_id = b.id AND r.is_public = true
           ) AS average_rating,
           (
             SELECT COUNT(*)::int FROM public.reviews r
             WHERE r.branch_id = b.id AND r.is_public = true
           ) AS review_count
         FROM public.branches b
         JOIN public.organizations o ON o.id = b.organization_id
         LEFT JOIN public.queues q ON q.branch_id = b.id
         WHERE ${where.join(" AND ")}
         ORDER BY (CASE WHEN q.status = 'open' THEN 0 ELSE 1 END), waiting_count ASC, b.created_at DESC`,
        params
      );

      const townsRes = await client.query<{ town: string }>(
        `SELECT DISTINCT b.town
         FROM public.branches b
         JOIN public.organizations o ON o.id = b.organization_id
         WHERE b.is_active = true AND b.is_public = true AND b.deleted_at IS NULL
           AND o.status IN ('active', 'trial') AND o.deleted_at IS NULL
         ORDER BY b.town ASC`
      );

      return {
        shops: res.rows,
        towns: townsRes.rows.map((r) => r.town),
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, "public_shops_list");
  }
}
