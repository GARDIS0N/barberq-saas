import { NextResponse } from "next/server";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user);
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") || "30d";
    const intervalSql =
      range === "today"
        ? "1 day"
        : range === "7d"
          ? "7 days"
          : "30 days";

    const analytics = await withUserDb(user.id, async (client) => {
      const [summaryRes, todayRes, servicesRes, barbersRes, dailyRes, retentionRes, notificationsRes] =
        await Promise.all([
          client.query(
            `SELECT
               COUNT(*)::int AS total_joined,
               COUNT(*) FILTER (WHERE status = 'completed')::int AS total_served,
               COUNT(*) FILTER (WHERE status IN ('waiting', 'notified'))::int AS currently_waiting,
               COUNT(*) FILTER (WHERE status = 'cancelled')::int AS total_cancelled,
               COUNT(*) FILTER (WHERE status = 'skipped')::int AS total_skipped,
               COUNT(*) FILTER (WHERE entry_source = 'virtual')::int AS virtual_joins,
               COUNT(*) FILTER (WHERE entry_source = 'walk_in')::int AS walk_in_joins,
               COUNT(*) FILTER (WHERE entry_source = 'qr')::int AS qr_joins,
               COALESCE(
                 ROUND(AVG(EXTRACT(EPOCH FROM (COALESCE(service_started_at, called_at) - created_at)) / 60.0)
                   FILTER (WHERE COALESCE(service_started_at, called_at) IS NOT NULL))::int,
                 0
               ) AS avg_wait_minutes,
               COALESCE(
                 ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)
                   FILTER (WHERE status = 'completed' AND completed_at IS NOT NULL AND service_started_at IS NOT NULL))::int,
                 0
               ) AS avg_service_minutes,
               COALESCE(SUM(service_price_kes) FILTER (WHERE status = 'completed'), 0)::int AS estimated_service_value_kes
             FROM public.queue_tickets
             WHERE organization_id = $1
               AND created_at >= now() - ($2)::interval`,
            [membership.organizationId, intervalSql]
          ),
          client.query(
            `SELECT
               COUNT(*)::int AS joined_today,
               COUNT(*) FILTER (WHERE status = 'completed')::int AS served_today,
               COUNT(*) FILTER (WHERE status IN ('waiting', 'notified'))::int AS waiting_now,
               COALESCE(SUM(service_price_kes) FILTER (WHERE status = 'completed'), 0)::int AS estimated_value_today_kes
             FROM public.queue_tickets
             WHERE organization_id = $1
               AND service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT s.id, s.name, s.price_kes,
                    COUNT(qt.id)::int AS ticket_count,
                    COUNT(qt.id) FILTER (WHERE qt.status = 'completed')::int AS completed_count,
                    COALESCE(SUM(qt.service_price_kes) FILTER (WHERE qt.status = 'completed'), 0)::int AS estimated_value_kes
             FROM public.services s
             LEFT JOIN public.queue_tickets qt
               ON qt.service_id = s.id AND qt.created_at >= now() - ($2)::interval
             WHERE s.organization_id = $1 AND s.deleted_at IS NULL
             GROUP BY s.id, s.name, s.price_kes
             ORDER BY completed_count DESC, ticket_count DESC
             LIMIT 10`,
            [membership.organizationId, intervalSql]
          ),
          client.query(
            `SELECT br.id, br.display_name, br.availability_status,
                    COUNT(qt.id) FILTER (WHERE qt.status = 'completed')::int AS completed_services,
                    COALESCE(
                      ROUND(AVG(EXTRACT(EPOCH FROM (qt.completed_at - qt.service_started_at)) / 60.0)
                        FILTER (WHERE qt.status = 'completed' AND qt.completed_at IS NOT NULL AND qt.service_started_at IS NOT NULL))::int,
                      0
                    ) AS avg_service_minutes,
                    COALESCE(SUM(qt.service_price_kes) FILTER (WHERE qt.status = 'completed'), 0)::int AS estimated_service_value_kes,
                    (SELECT ROUND(AVG(r.rating)::numeric, 1) FROM public.reviews r WHERE r.barber_id = br.id) AS avg_rating
             FROM public.barbers br
             LEFT JOIN public.queue_tickets qt
               ON qt.assigned_barber_id = br.id AND qt.created_at >= now() - ($2)::interval
             WHERE br.organization_id = $1 AND br.deleted_at IS NULL
             GROUP BY br.id, br.display_name, br.availability_status
             ORDER BY completed_services DESC`,
            [membership.organizationId, intervalSql]
          ),
          client.query(
            `SELECT service_date::text AS date,
                    COUNT(*)::int AS joined,
                    COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
                    COALESCE(
                      ROUND(AVG(EXTRACT(EPOCH FROM (COALESCE(service_started_at, called_at) - created_at)) / 60.0)
                        FILTER (WHERE COALESCE(service_started_at, called_at) IS NOT NULL))::int,
                      0
                    ) AS avg_wait_minutes
             FROM public.queue_tickets
             WHERE organization_id = $1
               AND created_at >= now() - interval '14 days'
             GROUP BY service_date
             ORDER BY service_date ASC`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT
               COUNT(*)::int AS total_customers,
               COUNT(*) FILTER (WHERE total_visits >= 2)::int AS returning_customers
             FROM public.customers
             WHERE organization_id = $1 AND deleted_at IS NULL`,
            [membership.organizationId]
          ),
          client.query(
            `SELECT
               COUNT(*)::int AS total_notifications,
               COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
               COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
             FROM public.notifications
             WHERE organization_id = $1 AND created_at >= now() - ($2)::interval`,
            [membership.organizationId, intervalSql]
          ),
        ]);

      const summary = summaryRes.rows[0] ?? {
        total_joined: 0,
        total_served: 0,
        currently_waiting: 0,
        total_cancelled: 0,
        total_skipped: 0,
        virtual_joins: 0,
        walk_in_joins: 0,
        qr_joins: 0,
        avg_wait_minutes: 0,
        avg_service_minutes: 0,
        estimated_service_value_kes: 0,
      };

      const abandonmentRate =
        summary.total_joined > 0
          ? Math.round((summary.total_cancelled / summary.total_joined) * 100)
          : 0;
      const noShowRate =
        summary.total_joined > 0
          ? Math.round((summary.total_skipped / summary.total_joined) * 100)
          : 0;

      return {
        range,
        summary: {
          ...summary,
          abandonment_rate_pct: abandonmentRate,
          no_show_rate_pct: noShowRate,
          revenue_note:
            "Estimated service value is computed from completed queue tickets; BarberQ does not process point-of-sale haircut cash directly.",
        },
        today: todayRes.rows[0] ?? {
          joined_today: 0,
          served_today: 0,
          waiting_now: 0,
          estimated_value_today_kes: 0,
        },
        popularServices: servicesRes.rows,
        barberPerformance: barbersRes.rows,
        dailyTrend: dailyRes.rows,
        retention: retentionRes.rows[0] ?? {
          total_customers: 0,
          returning_customers: 0,
        },
        notifications: notificationsRes.rows[0] ?? {
          total_notifications: 0,
          delivered: 0,
          failed: 0,
        },
      };
    });

    return NextResponse.json(analytics);
  } catch (err) {
    return apiErrorResponse(err, "owner_analytics_get");
  }
}
