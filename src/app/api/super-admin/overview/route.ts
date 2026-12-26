import { NextResponse } from "next/server";
import { withServiceDb } from "@/lib/db/pool";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    await requirePlatformAdmin();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();

    const data = await withServiceDb(async (client) => {
      const [
        kpisRes,
        mrrRes,
        notifStatsRes,
        businessesRes,
        plansRes,
        paymentsRes,
        auditRes,
        settingsRes,
      ] = await Promise.all([
        client.query(`
          SELECT
            (SELECT COUNT(*)::int FROM public.organizations WHERE deleted_at IS NULL) AS total_businesses,
            (SELECT COUNT(*)::int FROM public.organizations WHERE status = 'active' AND deleted_at IS NULL) AS active_businesses,
            (SELECT COUNT(*)::int FROM public.organizations WHERE status = 'trial' AND deleted_at IS NULL) AS trial_businesses,
            (SELECT COUNT(*)::int FROM public.organizations WHERE status = 'suspended' AND deleted_at IS NULL) AS suspended_businesses,
            (SELECT COUNT(*)::int FROM public.branches WHERE deleted_at IS NULL) AS total_branches,
            (SELECT COUNT(*)::int FROM public.barbers WHERE deleted_at IS NULL) AS total_barbers,
            (SELECT COUNT(*)::int FROM public.customers WHERE deleted_at IS NULL) AS total_customers,
            (SELECT COUNT(*)::int FROM public.queue_tickets) AS total_tickets,
            (SELECT COUNT(*)::int FROM public.payments WHERE status = 'failed') AS failed_payments,
            (SELECT COUNT(*)::int FROM public.subscriptions WHERE status = 'expired') AS expired_subscriptions
        `),
        client.query(`
          SELECT
            COALESCE(SUM(sp.price_kes) FILTER (WHERE s.status = 'active'), 0)::int AS mrr_kes,
            COALESCE((SELECT SUM(amount_kes) FROM public.payments WHERE status = 'succeeded'), 0)::int AS verified_collected_kes
          FROM public.subscriptions s
          JOIN public.subscription_plans sp ON sp.id = s.plan_id
        `),
        client.query(`
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
            COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
            COALESCE((SELECT SUM(cost_kes)::numeric(10,2) FROM public.notification_attempts), 0) AS total_cost_kes
          FROM public.notifications
        `),
        client.query(
          `SELECT o.id, o.name, o.slug, o.status, o.suspended_reason, o.phone, o.email, o.created_at,
                  s.status AS subscription_status, s.current_period_end,
                  sp.name AS plan_name, sp.code AS plan_code, sp.price_kes,
                  (SELECT COUNT(*)::int FROM public.branches b WHERE b.organization_id = o.id AND b.deleted_at IS NULL) AS branch_count,
                  (SELECT COUNT(*)::int FROM public.barbers br WHERE br.organization_id = o.id AND br.deleted_at IS NULL) AS barber_count,
                  (SELECT COUNT(*)::int FROM public.queue_tickets qt WHERE qt.organization_id = o.id) AS ticket_count
           FROM public.organizations o
           LEFT JOIN public.subscriptions s ON s.organization_id = o.id
           LEFT JOIN public.subscription_plans sp ON sp.id = s.plan_id
           WHERE o.deleted_at IS NULL
             AND ($1 = '' OR o.name ILIKE '%' || $1 || '%' OR o.slug ILIKE '%' || $1 || '%' OR COALESCE(o.email,'') ILIKE '%' || $1 || '%')
           ORDER BY o.created_at DESC
           LIMIT 100`,
          [q]
        ),
        client.query(
          `SELECT * FROM public.subscription_plans ORDER BY sort_order ASC`
        ),
        client.query(
          `SELECT p.id, p.amount_kes, p.status, p.provider, p.provider_reference,
                  p.phone_e164, p.verified_at, p.created_at,
                  o.name AS organization_name
           FROM public.payments p
           JOIN public.organizations o ON o.id = p.organization_id
           ORDER BY p.created_at DESC
           LIMIT 50`
        ),
        client.query(
          `SELECT al.id, al.action, al.entity_type, al.entity_id, al.ip_address,
                  al.metadata, al.created_at,
                  o.name AS organization_name,
                  pr.email AS actor_email
           FROM public.audit_logs al
           LEFT JOIN public.organizations o ON o.id = al.organization_id
           LEFT JOIN public.profiles pr ON pr.id = al.actor_user_id
           ORDER BY al.created_at DESC
           LIMIT 50`
        ),
        client.query(`SELECT * FROM public.platform_settings ORDER BY key ASC`),
      ]);

      return {
        kpis: {
          ...kpisRes.rows[0],
          mrr_kes: mrrRes.rows[0]?.mrr_kes ?? 0,
          verified_collected_kes: mrrRes.rows[0]?.verified_collected_kes ?? 0,
        },
        notificationStats: notifStatsRes.rows[0],
        businesses: businessesRes.rows,
        plans: plansRes.rows,
        payments: paymentsRes.rows,
        auditLogs: auditRes.rows,
        settings: settingsRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, "super_admin_overview");
  }
}
