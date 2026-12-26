-- =============================================================================
-- BarberQ Migration 0001: Core Multi-Tenant Schema (30 Tables)
-- Market: Kenya (KES, Africa/Nairobi)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Trigger helper for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL,
  phone text,
  avatar_url text,
  is_platform_admin boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. organizations
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  phone text,
  email text,
  logo_url text,
  cover_image_url text,
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'suspended', 'archived')),
  suspended_reason text,
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  currency text NOT NULL DEFAULT 'KES',
  owner_user_id uuid REFERENCES public.profiles(id),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organizations_slug ON public.organizations(slug) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_organizations_status ON public.organizations(status);

CREATE TRIGGER trg_organizations_updated_at BEFORE UPDATE ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. branches
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  town text NOT NULL DEFAULT 'Nairobi',
  area text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  phone text,
  description text NOT NULL DEFAULT '',
  cover_image_url text,
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_branches_org ON public.branches(organization_id);
CREATE INDEX IF NOT EXISTS idx_branches_town ON public.branches(town) WHERE is_active = true AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_branches_slug ON public.branches(slug) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON public.branches
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. memberships
CREATE TABLE IF NOT EXISTS public.memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'barber', 'receptionist')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_memberships_user ON public.memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_org_role ON public.memberships(organization_id, role);

CREATE TRIGGER trg_memberships_updated_at BEFORE UPDATE ON public.memberships
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. barbers
CREATE TABLE IF NOT EXISTS public.barbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  specialty text NOT NULL DEFAULT 'Master Barber',
  bio text NOT NULL DEFAULT '',
  avatar_url text,
  phone text,
  availability_status text NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'busy', 'on_break', 'unavailable')),
  is_active boolean NOT NULL DEFAULT true,
  average_service_minutes integer NOT NULL DEFAULT 30 CHECK (average_service_minutes BETWEEN 5 AND 240),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_barbers_org_branch ON public.barbers(organization_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_barbers_status ON public.barbers(branch_id, availability_status) WHERE is_active = true AND deleted_at IS NULL;

CREATE TRIGGER trg_barbers_updated_at BEFORE UPDATE ON public.barbers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. services
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Haircut',
  price_kes integer NOT NULL CHECK (price_kes >= 0),
  duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_services_org_branch ON public.services(organization_id, branch_id);

CREATE TRIGGER trg_services_updated_at BEFORE UPDATE ON public.services
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. barber_services
CREATE TABLE IF NOT EXISTS public.barber_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  barber_id uuid NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  custom_duration_minutes integer CHECK (custom_duration_minutes IS NULL OR custom_duration_minutes BETWEEN 5 AND 240),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (barber_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_barber_services_org ON public.barber_services(organization_id);

-- 8. business_hours
CREATE TABLE IF NOT EXISTS public.business_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time time NOT NULL DEFAULT '08:00',
  close_time time NOT NULL DEFAULT '20:00',
  is_closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, day_of_week)
);

CREATE TRIGGER trg_business_hours_updated_at BEFORE UPDATE ON public.business_hours
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. special_closures
CREATE TABLE IF NOT EXISTS public.special_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  closure_date date NOT NULL,
  reason text NOT NULL DEFAULT 'Closed',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, closure_date)
);

-- 10. queues
CREATE TABLE IF NOT EXISTS public.queues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL UNIQUE REFERENCES public.branches(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Main Queue',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paused', 'closed')),
  virtual_queue_enabled boolean NOT NULL DEFAULT true,
  walk_in_enabled boolean NOT NULL DEFAULT true,
  qr_enabled boolean NOT NULL DEFAULT true,
  allow_duplicate_active_tickets boolean NOT NULL DEFAULT false,
  enforce_opening_hours boolean NOT NULL DEFAULT false,
  notify_threshold_primary integer NOT NULL DEFAULT 3 CHECK (notify_threshold_primary BETWEEN 1 AND 20),
  notify_threshold_final integer NOT NULL DEFAULT 1 CHECK (notify_threshold_final BETWEEN 0 AND 10),
  arrival_grace_minutes integer NOT NULL DEFAULT 10 CHECK (arrival_grace_minutes BETWEEN 2 AND 60),
  allocation_mode text NOT NULL DEFAULT 'fifo_fair' CHECK (allocation_mode IN ('fifo_fair', 'least_busy', 'preferred_first')),
  paused_reason text,
  opened_at timestamptz DEFAULT now(),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_queues_org ON public.queues(organization_id);

CREATE TRIGGER trg_queues_updated_at BEFORE UPDATE ON public.queues
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 13. customers (created before queue_tickets for FK)
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  phone_e164 text NOT NULL,
  preferred_barber_id uuid REFERENCES public.barbers(id) ON DELETE SET NULL,
  total_visits integer NOT NULL DEFAULT 0,
  last_visit_at timestamptz,
  notes text NOT NULL DEFAULT '',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_customers_org_phone ON public.customers(organization_id, phone_e164);

CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. queue_tickets
CREATE TABLE IF NOT EXISTS public.queue_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  queue_id uuid NOT NULL REFERENCES public.queues(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  preferred_barber_id uuid REFERENCES public.barbers(id) ON DELETE SET NULL,
  assigned_barber_id uuid REFERENCES public.barbers(id) ON DELETE SET NULL,
  public_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  ticket_number text NOT NULL,
  sequence_number integer NOT NULL,
  service_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Nairobi')::date),
  customer_name text NOT NULL,
  entry_source text NOT NULL DEFAULT 'virtual' CHECK (entry_source IN ('virtual', 'walk_in', 'qr')),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'called', 'in_service', 'completed', 'cancelled', 'skipped', 'expired')),
  estimated_wait_minutes integer NOT NULL DEFAULT 0,
  service_price_kes integer NOT NULL DEFAULT 0,
  service_duration_minutes integer NOT NULL DEFAULT 30,
  notified_primary_at timestamptz,
  notified_final_at timestamptz,
  called_at timestamptz,
  service_started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  skipped_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, service_date, sequence_number)
);

CREATE INDEX IF NOT EXISTS idx_tickets_queue_status ON public.queue_tickets(queue_id, status, sequence_number);
CREATE INDEX IF NOT EXISTS idx_tickets_org_date ON public.queue_tickets(organization_id, service_date);
CREATE INDEX IF NOT EXISTS idx_tickets_customer_active ON public.queue_tickets(branch_id, customer_id)
  WHERE status IN ('waiting', 'notified', 'called', 'in_service');
CREATE INDEX IF NOT EXISTS idx_tickets_public_token ON public.queue_tickets(public_token);

CREATE TRIGGER trg_queue_tickets_updated_at BEFORE UPDATE ON public.queue_tickets
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. queue_events (immutable)
CREATE TABLE IF NOT EXISTS public.queue_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  queue_id uuid NOT NULL REFERENCES public.queues(id) ON DELETE CASCADE,
  ticket_id uuid REFERENCES public.queue_tickets(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'ticket_joined', 'ticket_notified', 'ticket_called', 'service_started',
    'service_completed', 'ticket_skipped', 'ticket_recalled', 'ticket_cancelled',
    'ticket_expired', 'ticket_reassigned', 'queue_paused', 'queue_resumed',
    'queue_opened', 'queue_closed', 'barber_status_changed'
  )),
  from_status text,
  to_status text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_queue_events_ticket ON public.queue_events(ticket_id, created_at);
CREATE INDEX IF NOT EXISTS idx_queue_events_org_created ON public.queue_events(organization_id, created_at DESC);

-- 14. customer_consents
CREATE TABLE IF NOT EXISTS public.customer_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('sms', 'whatsapp', 'queue_updates')),
  consented boolean NOT NULL DEFAULT true,
  policy_version text NOT NULL DEFAULT 'ke-dpa-2019-v1',
  source text NOT NULL DEFAULT 'web_join',
  ip_address text,
  consented_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_consents_customer ON public.customer_consents(customer_id);

-- 15. notification_preferences
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  sms_enabled boolean NOT NULL DEFAULT true,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  preferred_channel text NOT NULL DEFAULT 'sms' CHECK (preferred_channel IN ('sms', 'whatsapp')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_notification_prefs_updated_at BEFORE UPDATE ON public.notification_preferences
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 16. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  ticket_id uuid REFERENCES public.queue_tickets(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'queue_confirmation', 'three_ahead', 'one_ahead', 'customer_called', 'customer_missed', 'service_completed'
  )),
  channel text NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'whatsapp', 'sandbox_test')),
  recipient_phone text NOT NULL,
  message_body text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'skipped_no_consent')),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_org ON public.notifications(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_ticket ON public.notifications(ticket_id);

CREATE TRIGGER trg_notifications_updated_at BEFORE UPDATE ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 17. notification_outbox
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  notification_id uuid REFERENCES public.notifications(id) ON DELETE CASCADE,
  ticket_id uuid REFERENCES public.queue_tickets(id) ON DELETE CASCADE,
  dedupe_key text NOT NULL UNIQUE,
  event_type text NOT NULL,
  channel text NOT NULL DEFAULT 'sms',
  recipient_phone text NOT NULL,
  template_name text NOT NULL,
  template_params jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'dispatched', 'failed', 'dead_letter')),
  attempts_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON public.notification_outbox(status, next_retry_at)
  WHERE status IN ('queued', 'failed');

CREATE TRIGGER trg_outbox_updated_at BEFORE UPDATE ON public.notification_outbox
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 18. notification_attempts (immutable)
CREATE TABLE IF NOT EXISTS public.notification_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  outbox_id uuid NOT NULL REFERENCES public.notification_outbox(id) ON DELETE CASCADE,
  provider text NOT NULL,
  channel text NOT NULL,
  attempt_number integer NOT NULL,
  success boolean NOT NULL,
  provider_message_id text,
  http_status integer,
  cost_kes numeric(10, 4) DEFAULT 0,
  response_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_attempts_outbox ON public.notification_attempts(outbox_id);

-- 19. subscription_plans
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_kes integer NOT NULL CHECK (price_kes >= 0),
  billing_interval text NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'annual', 'custom')),
  max_branches integer NOT NULL DEFAULT 1,
  max_barbers integer NOT NULL DEFAULT 1,
  includes_notifications boolean NOT NULL DEFAULT false,
  includes_analytics boolean NOT NULL DEFAULT false,
  includes_advanced_reports boolean NOT NULL DEFAULT false,
  is_custom boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_subscription_plans_updated_at BEFORE UPDATE ON public.subscription_plans
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 20. subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id),
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'grace_period', 'canceled', 'expired')),
  trial_ends_at timestamptz,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  grace_period_ends_at timestamptz,
  canceled_at timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 21. subscription_invoices
CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans(id),
  invoice_number text NOT NULL UNIQUE,
  amount_kes integer NOT NULL CHECK (amount_kes >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'paid', 'failed', 'void')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  due_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_org ON public.subscription_invoices(organization_id, created_at DESC);

CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON public.subscription_invoices
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 22. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.subscription_invoices(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  amount_kes integer NOT NULL CHECK (amount_kes >= 0),
  currency text NOT NULL DEFAULT 'KES',
  provider text NOT NULL DEFAULT 'mpesa_daraja',
  provider_reference text UNIQUE,
  phone_e164 text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  verified_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_org ON public.payments(organization_id, created_at DESC);

CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 23. mpesa_transactions
CREATE TABLE IF NOT EXISTS public.mpesa_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.subscription_invoices(id) ON DELETE SET NULL,
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  phone_e164 text NOT NULL,
  amount_kes integer NOT NULL CHECK (amount_kes > 0),
  merchant_request_id text,
  checkout_request_id text NOT NULL UNIQUE,
  mpesa_receipt_number text UNIQUE,
  result_code integer,
  result_desc text,
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated', 'pending', 'completed', 'failed', 'cancelled', 'timeout')),
  is_sandbox boolean NOT NULL DEFAULT true,
  raw_request jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_callback jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mpesa_org ON public.mpesa_transactions(organization_id, created_at DESC);

CREATE TRIGGER trg_mpesa_updated_at BEFORE UPDATE ON public.mpesa_transactions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 24. payment_webhooks (immutable)
CREATE TABLE IF NOT EXISTS public.payment_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'mpesa_daraja',
  event_key text NOT NULL UNIQUE,
  checkout_request_id text,
  signature_valid boolean NOT NULL DEFAULT false,
  processed boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL,
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 25. idempotency_keys
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  scope text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text,
  response_status integer,
  response_body jsonb,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, idempotency_key)
);

-- 26. branch_sequences
CREATE TABLE IF NOT EXISTS public.branch_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  service_date date NOT NULL,
  last_number integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, service_date)
);

-- 27. staff_shifts
CREATE TABLE IF NOT EXISTS public.staff_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  barber_id uuid NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  shift_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Nairobi')::date),
  start_time time NOT NULL DEFAULT '08:00',
  end_time time NOT NULL DEFAULT '19:00',
  break_started_at timestamptz,
  break_ended_at timestamptz,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'active', 'on_break', 'completed', 'absent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_shifts_branch_date ON public.staff_shifts(branch_id, shift_date);

CREATE TRIGGER trg_staff_shifts_updated_at BEFORE UPDATE ON public.staff_shifts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 28. reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  ticket_id uuid NOT NULL UNIQUE REFERENCES public.queue_tickets(id) ON DELETE CASCADE,
  barber_id uuid REFERENCES public.barbers(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_branch ON public.reviews(branch_id, created_at DESC);

-- 29. audit_logs (immutable)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- 30. platform_settings
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed default subscription plans (configurable via Super Admin)
INSERT INTO public.subscription_plans (
  code, name, description, price_kes, billing_interval,
  max_branches, max_barbers, includes_notifications, includes_analytics,
  includes_advanced_reports, is_custom, features, sort_order
) VALUES
  (
    'starter',
    'Starter',
    'For solo barbers getting started with digital queues.',
    499,
    'monthly',
    1,
    1,
    false,
    false,
    false,
    false,
    '["1 branch", "1 barber chair", "Live virtual & walk-in queue", "Branch QR check-in code", "Basic daily queue summary"]'::jsonb,
    1
  ),
  (
    'growth',
    'Growth',
    'For busy neighborhood barbershops managing multiple chairs.',
    999,
    'monthly',
    1,
    5,
    true,
    true,
    false,
    false,
    '["1 branch", "Up to 5 barbers", "Preferred & any-barber routing", "SMS & WhatsApp queue alerts", "Business analytics & wait-time trends", "M-Pesa subscription billing"]'::jsonb,
    2
  ),
  (
    'professional',
    'Professional',
    'For multi-branch grooming brands scaling across towns.',
    1999,
    'monthly',
    3,
    15,
    true,
    true,
    true,
    false,
    '["Up to 3 branches", "Up to 15 barbers", "Advanced multi-branch reporting", "Staff performance & retention metrics", "Priority notification delivery", "Custom arrival grace policies"]'::jsonb,
    3
  ),
  (
    'enterprise',
    'Enterprise',
    'Tailored deployment for franchises and national chains.',
    0,
    'custom',
    99,
    250,
    true,
    true,
    true,
    true,
    '["Unlimited branches & chairs", "Dedicated onboarding & SLA", "Custom WhatsApp sender setup", "Multi-organization governance", "Custom billing terms"]'::jsonb,
    4
  )
ON CONFLICT (code) DO NOTHING;

-- Seed default platform settings
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('default_trial_days', '14'::jsonb, 'Default free trial duration for new barbershop organizations'),
  ('default_grace_period_days', '5'::jsonb, 'Grace period in days after subscription expiration'),
  ('default_notification_thresholds', '{"primary": 3, "final": 1}'::jsonb, 'Default approaching-turn queue notification thresholds'),
  ('maintenance_mode', 'false'::jsonb, 'Global platform maintenance toggle'),
  ('sms_fallback_enabled', 'true'::jsonb, 'Allow SMS fallback when WhatsApp delivery is unavailable or unconfigured')
ON CONFLICT (key) DO NOTHING;
