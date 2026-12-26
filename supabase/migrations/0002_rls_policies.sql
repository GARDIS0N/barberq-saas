-- =============================================================================
-- BarberQ Migration 0002: Multi-Tenant Row Level Security (RLS) & Guards
-- =============================================================================

-- Security helper functions (SECURITY DEFINER with pinned search_path)
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_platform_admin = true
      AND p.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships m
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships m
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND m.role = ANY(p_roles)
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, text[]) TO anon, authenticated, service_role;

-- Prevent non-super-admins from escalating is_platform_admin
CREATE OR REPLACE FUNCTION public.guard_platform_admin_flag()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin THEN
    IF current_user NOT IN ('postgres', 'service_role') AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Forbidden: cannot modify platform administrator privileges'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_platform_admin ON public.profiles;
CREATE TRIGGER trg_guard_platform_admin
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_platform_admin_flag();

-- Enable & Force RLS across all 30 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches FORCE ROW LEVEL SECURITY;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE public.barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barbers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services FORCE ROW LEVEL SECURITY;

ALTER TABLE public.barber_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barber_services FORCE ROW LEVEL SECURITY;

ALTER TABLE public.business_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hours FORCE ROW LEVEL SECURITY;

ALTER TABLE public.special_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_closures FORCE ROW LEVEL SECURITY;

ALTER TABLE public.queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queues FORCE ROW LEVEL SECURITY;

ALTER TABLE public.queue_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_tickets FORCE ROW LEVEL SECURITY;

ALTER TABLE public.queue_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.customer_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_consents FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notification_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_attempts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans FORCE ROW LEVEL SECURITY;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_invoices FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments FORCE ROW LEVEL SECURITY;

ALTER TABLE public.mpesa_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mpesa_transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.payment_webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhooks FORCE ROW LEVEL SECURITY;

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;

ALTER TABLE public.branch_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_sequences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shifts FORCE ROW LEVEL SECURITY;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;

-- 1. profiles policies
CREATE POLICY profiles_select_self_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_platform_admin());

CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_platform_admin())
  WITH CHECK (
    (id = auth.uid() AND is_platform_admin = false)
    OR public.is_platform_admin()
  );

-- 2. organizations policies
CREATE POLICY organizations_public_active_read ON public.organizations
  FOR SELECT TO anon, authenticated
  USING (
    (status IN ('active', 'trial') AND deleted_at IS NULL)
    OR public.is_org_member(id)
    OR public.is_platform_admin()
  );

CREATE POLICY organizations_owner_update ON public.organizations
  FOR UPDATE TO authenticated
  USING (public.has_org_role(id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

CREATE POLICY organizations_insert_authenticated ON public.organizations
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid() OR public.is_platform_admin());

-- 3. branches policies
CREATE POLICY branches_read_public_or_member ON public.branches
  FOR SELECT TO anon, authenticated
  USING (
    (
      is_active = true AND is_public = true AND deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.organizations o
        WHERE o.id = organization_id AND o.status IN ('active', 'trial') AND o.deleted_at IS NULL
      )
    )
    OR public.is_org_member(organization_id)
    OR public.is_platform_admin()
  );

CREATE POLICY branches_manage_owner_manager ON public.branches
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 4. memberships policies
CREATE POLICY memberships_read_member ON public.memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY memberships_manage_owner ON public.memberships
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 5. barbers policies
CREATE POLICY barbers_read_public_or_member ON public.barbers
  FOR SELECT TO anon, authenticated
  USING (
    (is_active = true AND deleted_at IS NULL)
    OR public.is_org_member(organization_id)
    OR public.is_platform_admin()
  );

CREATE POLICY barbers_manage_staff ON public.barbers
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR (user_id = auth.uid()) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR (user_id = auth.uid()) OR public.is_platform_admin());

-- 6. services policies
CREATE POLICY services_read_public_or_member ON public.services
  FOR SELECT TO anon, authenticated
  USING (
    (is_active = true AND deleted_at IS NULL)
    OR public.is_org_member(organization_id)
    OR public.is_platform_admin()
  );

CREATE POLICY services_manage_owner_manager ON public.services
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 7. barber_services policies
CREATE POLICY barber_services_read ON public.barber_services
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY barber_services_manage ON public.barber_services
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 8 & 9. business_hours & special_closures policies
CREATE POLICY business_hours_read ON public.business_hours
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY business_hours_manage ON public.business_hours
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

CREATE POLICY special_closures_read ON public.special_closures
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY special_closures_manage ON public.special_closures
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 10. queues policies
CREATE POLICY queues_read ON public.queues
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY queues_manage ON public.queues
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 11. queue_tickets policies (STRICTLY tenant-isolated; anon uses get_public_ticket_view RPC only!)
CREATE POLICY queue_tickets_tenant_select ON public.queue_tickets
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY queue_tickets_tenant_write ON public.queue_tickets
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 12. queue_events policies
CREATE POLICY queue_events_tenant_read ON public.queue_events
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY queue_events_tenant_insert ON public.queue_events
  FOR INSERT TO authenticated
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 13. customers policies (PII protected!)
CREATE POLICY customers_tenant_all ON public.customers
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 14. customer_consents policies
CREATE POLICY customer_consents_tenant_all ON public.customer_consents
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 15. notification_preferences policies
CREATE POLICY notification_prefs_tenant_all ON public.notification_preferences
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 16, 17, 18. notifications, outbox, attempts
CREATE POLICY notifications_tenant_all ON public.notifications
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY notification_outbox_tenant_all ON public.notification_outbox
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY notification_attempts_tenant_read ON public.notification_attempts
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 19. subscription_plans (public readable; super-admin writable)
CREATE POLICY subscription_plans_public_read ON public.subscription_plans
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_platform_admin());

CREATE POLICY subscription_plans_admin_write ON public.subscription_plans
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 20, 21, 22, 23. subscriptions, invoices, payments, mpesa_transactions
CREATE POLICY subscriptions_tenant_read ON public.subscriptions
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY subscriptions_admin_write ON public.subscriptions
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE POLICY invoices_tenant_read ON public.subscription_invoices
  FOR SELECT TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

CREATE POLICY payments_tenant_read ON public.payments
  FOR SELECT TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

CREATE POLICY mpesa_tenant_read ON public.mpesa_transactions
  FOR SELECT TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 24. payment_webhooks (super-admin only)
CREATE POLICY payment_webhooks_admin_only ON public.payment_webhooks
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- 25. idempotency_keys
CREATE POLICY idempotency_keys_tenant ON public.idempotency_keys
  FOR ALL TO authenticated
  USING ((organization_id IS NOT NULL AND public.is_org_member(organization_id)) OR public.is_platform_admin())
  WITH CHECK ((organization_id IS NOT NULL AND public.is_org_member(organization_id)) OR public.is_platform_admin());

-- 26. branch_sequences
CREATE POLICY branch_sequences_tenant ON public.branch_sequences
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 27. staff_shifts
CREATE POLICY staff_shifts_tenant ON public.staff_shifts
  FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) OR public.is_platform_admin())
  WITH CHECK (public.is_org_member(organization_id) OR public.is_platform_admin());

-- 28. reviews (public readable if is_public, org readable)
CREATE POLICY reviews_public_read ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (is_public = true OR public.is_org_member(organization_id) OR public.is_platform_admin());

CREATE POLICY reviews_tenant_manage ON public.reviews
  FOR ALL TO authenticated
  USING (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin())
  WITH CHECK (public.has_org_role(organization_id, ARRAY['owner', 'manager']) OR public.is_platform_admin());

-- 29. audit_logs
CREATE POLICY audit_logs_read ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    (organization_id IS NOT NULL AND public.has_org_role(organization_id, ARRAY['owner', 'manager']))
    OR public.is_platform_admin()
  );

-- 30. platform_settings
CREATE POLICY platform_settings_admin_only ON public.platform_settings
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());
