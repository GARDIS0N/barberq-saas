import { NextResponse } from "next/server";
import { withServiceDb } from "@/lib/db/pool";
import { apiErrorResponse } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;

    const shop = await withServiceDb(async (client) => {
      const branchRes = await client.query(
        `SELECT
           b.id, b.organization_id, b.slug, b.name AS branch_name,
           o.name AS organization_name, o.slug AS organization_slug,
           b.town, b.area, b.address, b.phone, b.description,
           COALESCE(b.cover_image_url, o.cover_image_url, '/images/hero-shop.jpg') AS cover_image_url,
           q.id AS queue_id,
           COALESCE(q.status, 'closed') AS queue_status,
           COALESCE(q.virtual_queue_enabled, true) AS virtual_queue_enabled,
           COALESCE(q.walk_in_enabled, true) AS walk_in_enabled,
           COALESCE(q.qr_enabled, true) AS qr_enabled,
           COALESCE(q.arrival_grace_minutes, 10) AS arrival_grace_minutes,
           COALESCE(q.notify_threshold_primary, 3) AS notify_threshold_primary,
           COALESCE(q.notify_threshold_final, 1) AS notify_threshold_final
         FROM public.branches b
         JOIN public.organizations o ON o.id = b.organization_id
         LEFT JOIN public.queues q ON q.branch_id = b.id
         WHERE b.slug = $1
           AND b.is_active = true
           AND b.deleted_at IS NULL
           AND o.status IN ('active', 'trial')
           AND o.deleted_at IS NULL`,
        [slug]
      );

      const branch = branchRes.rows[0];
      if (!branch) return null;

      const [barbersRes, servicesRes, hoursRes, statsRes, reviewsRes] =
        await Promise.all([
          client.query(
            `SELECT id, display_name, specialty, bio, avatar_url, availability_status, average_service_minutes,
                    (
                      SELECT COUNT(*)::int FROM public.queue_tickets qt
                      WHERE qt.branch_id = b.branch_id
                        AND qt.preferred_barber_id = b.id
                        AND qt.status IN ('waiting', 'notified')
                    ) AS waiting_for_barber
             FROM public.barbers b
             WHERE branch_id = $1 AND is_active = true AND deleted_at IS NULL
             ORDER BY display_name ASC`,
            [branch.id]
          ),
          client.query(
            `SELECT id, name, description, category, price_kes, duration_minutes
             FROM public.services
             WHERE branch_id = $1 AND is_active = true AND deleted_at IS NULL
             ORDER BY sort_order ASC, price_kes ASC`,
            [branch.id]
          ),
          client.query(
            `SELECT day_of_week, open_time, close_time, is_closed
             FROM public.business_hours
             WHERE branch_id = $1
             ORDER BY day_of_week ASC`,
            [branch.id]
          ),
          client.query(
            `SELECT
               COUNT(*) FILTER (WHERE status IN ('waiting', 'notified'))::int AS waiting_count,
               COUNT(*) FILTER (WHERE status = 'in_service')::int AS in_service_count,
               COALESCE(MAX(estimated_wait_minutes) FILTER (WHERE status IN ('waiting', 'notified')), 0)::int AS max_wait_minutes
             FROM public.queue_tickets
             WHERE branch_id = $1 AND status IN ('waiting', 'notified', 'called', 'in_service')`,
            [branch.id]
          ),
          client.query(
            `SELECT r.id, r.rating, r.comment, r.created_at,
                    br.display_name AS barber_name
             FROM public.reviews r
             LEFT JOIN public.barbers br ON br.id = r.barber_id
             WHERE r.branch_id = $1 AND r.is_public = true
             ORDER BY r.created_at DESC
             LIMIT 10`,
            [branch.id]
          ),
        ]);

      return {
        ...branch,
        barbers: barbersRes.rows,
        services: servicesRes.rows,
        hours: hoursRes.rows,
        queueStats: statsRes.rows[0] ?? {
          waiting_count: 0,
          in_service_count: 0,
          max_wait_minutes: 0,
        },
        reviews: reviewsRes.rows,
      };
    });

    if (!shop) {
      return NextResponse.json(
        { error: "Barbershop branch not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ shop });
  } catch (err) {
    return apiErrorResponse(err, "public_shop_detail");
  }
}
