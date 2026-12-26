import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { apiErrorResponse } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const requestedOrgId = searchParams.get("organizationId");
    const requestedBranchId = searchParams.get("branchId");
    const membership = resolveAuthorizedMembership(user, requestedOrgId);

    const data = await withUserDb(user.id, async (client) => {
      const branchesRes = await client.query<{
        id: string;
        name: string;
        slug: string;
        town: string;
        area: string;
        is_active: boolean;
      }>(
        `SELECT id, name, slug, town, area, is_active
         FROM public.branches
         WHERE organization_id = $1 AND deleted_at IS NULL
         ORDER BY created_at ASC`,
        [membership.organizationId]
      );

      const branches = branchesRes.rows;
      const activeBranch =
        branches.find((b) => b.id === requestedBranchId) ??
        branches.find((b) => b.id === membership.branchId) ??
        branches[0];

      if (!activeBranch) {
        return { branches: [], activeBranch: null };
      }

      const [queueRes, barbersRes, servicesRes, ticketsRes, statsRes, notificationsRes] =
        await Promise.all([
          client.query(
            `SELECT * FROM public.queues WHERE branch_id = $1`,
            [activeBranch.id]
          ),
          client.query(
            `SELECT b.*,
                    (
                      SELECT qt.id FROM public.queue_tickets qt
                      WHERE qt.assigned_barber_id = b.id AND qt.status IN ('called', 'in_service')
                      ORDER BY qt.created_at ASC LIMIT 1
                    ) AS active_ticket_id
             FROM public.barbers b
             WHERE b.branch_id = $1 AND b.deleted_at IS NULL
             ORDER BY b.display_name ASC`,
            [activeBranch.id]
          ),
          client.query(
            `SELECT id, name, category, price_kes, duration_minutes, is_active
             FROM public.services
             WHERE branch_id = $1 AND deleted_at IS NULL
             ORDER BY sort_order ASC, name ASC`,
            [activeBranch.id]
          ),
          client.query(
            `SELECT qt.id, qt.ticket_number, qt.sequence_number, qt.public_token,
                    qt.customer_id, qt.customer_name, c.phone_e164 AS customer_phone,
                    qt.service_id, s.name AS service_name, qt.service_price_kes,
                    qt.service_duration_minutes, qt.entry_source, qt.status,
                    qt.preferred_barber_id, pb.display_name AS preferred_barber_name,
                    qt.assigned_barber_id, ab.display_name AS assigned_barber_name,
                    qt.estimated_wait_minutes, qt.called_at, qt.service_started_at,
                    qt.completed_at, qt.cancelled_at, qt.skipped_at, qt.created_at
             FROM public.queue_tickets qt
             JOIN public.customers c ON c.id = qt.customer_id
             JOIN public.services s ON s.id = qt.service_id
             LEFT JOIN public.barbers pb ON pb.id = qt.preferred_barber_id
             LEFT JOIN public.barbers ab ON ab.id = qt.assigned_barber_id
             WHERE qt.branch_id = $1
               AND (
                 qt.status IN ('waiting', 'notified', 'called', 'in_service', 'skipped')
                 OR qt.service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date
               )
             ORDER BY qt.sequence_number ASC`,
            [activeBranch.id]
          ),
          client.query(
            `SELECT
               COUNT(*) FILTER (WHERE status IN ('waiting', 'notified'))::int AS waiting_count,
               COUNT(*) FILTER (WHERE status = 'called')::int AS called_count,
               COUNT(*) FILTER (WHERE status = 'in_service')::int AS in_service_count,
               COUNT(*) FILTER (WHERE status = 'completed' AND service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date)::int AS completed_today,
               COUNT(*) FILTER (WHERE status = 'cancelled' AND service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date)::int AS cancelled_today,
               COUNT(*) FILTER (WHERE status = 'skipped' AND service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date)::int AS skipped_today,
               COALESCE(
                 ROUND(AVG(EXTRACT(EPOCH FROM (COALESCE(service_started_at, called_at) - created_at)) / 60.0)
                   FILTER (WHERE service_date = (now() AT TIME ZONE 'Africa/Nairobi')::date AND COALESCE(service_started_at, called_at) IS NOT NULL))::int,
                 0
               ) AS avg_wait_minutes_today
             FROM public.queue_tickets
             WHERE branch_id = $1`,
            [activeBranch.id]
          ),
          client.query(
            `SELECT n.id, n.event_type, n.channel, n.status, n.message_body, n.created_at,
                    qt.ticket_number
             FROM public.notifications n
             LEFT JOIN public.queue_tickets qt ON qt.id = n.ticket_id
             WHERE n.branch_id = $1
             ORDER BY n.created_at DESC
             LIMIT 15`,
            [activeBranch.id]
          ),
        ]);

      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const qrJoinUrl = `${appUrl}/shops/${activeBranch.slug}/join?source=qr`;
      const qrDataUrl = await QRCode.toDataURL(qrJoinUrl, {
        width: 280,
        margin: 2,
        color: { dark: "#123B2A", light: "#FFFFFF" },
      });

      return {
        membership,
        branches,
        activeBranch,
        queue: queueRes.rows[0] ?? null,
        barbers: barbersRes.rows,
        services: servicesRes.rows,
        tickets: ticketsRes.rows,
        stats: statsRes.rows[0] ?? {
          waiting_count: 0,
          called_count: 0,
          in_service_count: 0,
          completed_today: 0,
          cancelled_today: 0,
          skipped_today: 0,
          avg_wait_minutes_today: 0,
        },
        recentNotifications: notificationsRes.rows,
        qrJoinUrl,
        qrDataUrl,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, "workspace_queue_get");
  }
}
