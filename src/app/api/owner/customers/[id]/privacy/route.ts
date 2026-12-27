import { NextResponse } from "next/server";
import { withUserDb } from "@/lib/db/pool";
import { requireAuth, resolveAuthorizedMembership } from "@/lib/auth/session";
import { getClientIp, recordAuditLog } from "@/lib/security";
import { apiErrorResponse } from "@/lib/http";

/**
 * Kenya Data Protection Act, 2019 — Subject Data Access Export (GET)
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const { id } = await context.params;

    const exportBundle = await withUserDb(user.id, async (client) => {
      const custRes = await client.query(
        `SELECT id, full_name, phone_e164, total_visits, last_visit_at, created_at
         FROM public.customers
         WHERE id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );
      const customer = custRes.rows[0];
      if (!customer) return null;

      const [ticketsRes, consentsRes, notifsRes, reviewsRes] = await Promise.all([
        client.query(
          `SELECT ticket_number, service_date, entry_source, status, service_price_kes, created_at, completed_at
           FROM public.queue_tickets
           WHERE customer_id = $1 AND organization_id = $2
           ORDER BY created_at DESC`,
          [id, membership.organizationId]
        ),
        client.query(
          `SELECT channel, consented, policy_version, source, consented_at, revoked_at
           FROM public.customer_consents
           WHERE customer_id = $1 AND organization_id = $2
           ORDER BY consented_at DESC`,
          [id, membership.organizationId]
        ),
        client.query(
          `SELECT event_type, channel, status, sent_at, created_at
           FROM public.notifications
           WHERE customer_id = $1 AND organization_id = $2
           ORDER BY created_at DESC`,
          [id, membership.organizationId]
        ),
        client.query(
          `SELECT rating, comment, created_at
           FROM public.reviews
           WHERE customer_id = $1 AND organization_id = $2`,
          [id, membership.organizationId]
        ),
      ]);

      return {
        exportedAt: new Date().toISOString(),
        complianceBasis: "Kenya Data Protection Act, 2019 (Section 26 Data Access)",
        customer,
        visits: ticketsRes.rows,
        consents: consentsRes.rows,
        notifications: notifsRes.rows,
        reviews: reviewsRes.rows,
      };
    });

    if (!exportBundle) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "customer_data_exported",
      entityType: "customer",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(exportBundle);
  } catch (err) {
    return apiErrorResponse(err, "customer_privacy_export");
  }
}

/**
 * Kenya Data Protection Act, 2019 — Right to Erasure / Anonymization (DELETE)
 * Erases customer PII while preserving anonymized aggregate queue metrics.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const membership = resolveAuthorizedMembership(user, null, [
      "owner",
      "manager",
    ]);
    const { id } = await context.params;

    const anonymized = await withUserDb(user.id, async (client) => {
      const check = await client.query<{ id: string }>(
        `SELECT id FROM public.customers WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
        [id, membership.organizationId]
      );
      if (!check.rows[0]) return false;

      const placeholderPhone = `+254000${id.replace(/-/g, "").slice(0, 8)}`;

      await client.query(
        `UPDATE public.customers
         SET full_name = 'Erased Customer',
             phone_e164 = $3,
             notes = '',
             deleted_at = now()
         WHERE id = $1 AND organization_id = $2`,
        [id, membership.organizationId, placeholderPhone]
      );

      await client.query(
        `UPDATE public.queue_tickets
         SET customer_name = 'Erased Customer'
         WHERE customer_id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );

      await client.query(
        `UPDATE public.customer_consents
         SET consented = false, revoked_at = now()
         WHERE customer_id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );

      await client.query(
        `UPDATE public.notifications
         SET recipient_phone = '[ERASED]', message_body = '[ERASED PER DATA SUBJECT REQUEST]'
         WHERE customer_id = $1 AND organization_id = $2`,
        [id, membership.organizationId]
      );

      return true;
    });

    if (!anonymized) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: "customer_data_erased",
      entityType: "customer",
      entityId: id,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      ok: true,
      message: "Customer personal data erased in compliance with Kenya DPA 2019.",
    });
  } catch (err) {
    return apiErrorResponse(err, "customer_privacy_erase");
  }
}
