-- =============================================================================
-- BarberQ Migration 0003: Atomic Queue Engine, State Machine & Public Ticket View
-- =============================================================================

-- Helper: Enqueue a deduplicated notification + outbox row inside an active transaction
CREATE OR REPLACE FUNCTION public._enqueue_ticket_notification(
  p_organization_id uuid,
  p_branch_id uuid,
  p_ticket_id uuid,
  p_customer_id uuid,
  p_event_type text,
  p_recipient_phone text,
  p_message_body text,
  p_template_name text,
  p_template_params jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dedupe_key text;
  v_has_consent boolean;
  v_channel text := 'sms';
  v_notif_id uuid;
BEGIN
  v_dedupe_key := p_ticket_id::text || ':' || p_event_type;

  -- Skip if already enqueued for this ticket & event
  IF EXISTS (SELECT 1 FROM public.notification_outbox WHERE dedupe_key = v_dedupe_key) THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.customer_consents cc
    WHERE cc.customer_id = p_customer_id
      AND cc.consented = true
      AND cc.revoked_at IS NULL
  ) INTO v_has_consent;

  SELECT COALESCE(np.preferred_channel, 'sms')
  INTO v_channel
  FROM public.notification_preferences np
  WHERE np.customer_id = p_customer_id;

  v_channel := COALESCE(v_channel, 'sms');

  IF NOT v_has_consent THEN
    INSERT INTO public.notifications (
      organization_id, branch_id, ticket_id, customer_id,
      event_type, channel, recipient_phone, message_body, status
    ) VALUES (
      p_organization_id, p_branch_id, p_ticket_id, p_customer_id,
      p_event_type, v_channel, p_recipient_phone, p_message_body, 'skipped_no_consent'
    );
    RETURN;
  END IF;

  INSERT INTO public.notifications (
    organization_id, branch_id, ticket_id, customer_id,
    event_type, channel, recipient_phone, message_body, status
  ) VALUES (
    p_organization_id, p_branch_id, p_ticket_id, p_customer_id,
    p_event_type, v_channel, p_recipient_phone, p_message_body, 'pending'
  ) RETURNING id INTO v_notif_id;

  INSERT INTO public.notification_outbox (
    organization_id, branch_id, notification_id, ticket_id,
    dedupe_key, event_type, channel, recipient_phone,
    template_name, template_params, status
  ) VALUES (
    p_organization_id, p_branch_id, v_notif_id, p_ticket_id,
    v_dedupe_key, p_event_type, v_channel, p_recipient_phone,
    p_template_name, p_template_params, 'queued'
  ) ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

-- Helper: Recalculate dynamic waiting-time estimates for all waiting/notified tickets in a queue
CREATE OR REPLACE FUNCTION public.recalculate_queue_estimates(p_queue_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch_id uuid;
  v_active_barbers integer;
  v_avg_remaining_active numeric;
  v_ticket record;
  v_ahead_duration integer;
  v_barber_remaining numeric;
  v_pool_barbers integer;
  v_eta integer;
BEGIN
  SELECT branch_id INTO v_branch_id FROM public.queues WHERE id = p_queue_id;
  IF v_branch_id IS NULL THEN
    RETURN;
  END IF;

  -- Active barbers working right now (available or busy, not on_break/unavailable)
  SELECT GREATEST(1, COUNT(*))
  INTO v_active_barbers
  FROM public.barbers b
  WHERE b.branch_id = v_branch_id
    AND b.is_active = true
    AND b.deleted_at IS NULL
    AND b.availability_status IN ('available', 'busy');

  -- Average remaining minutes on currently in-service tickets across branch
  SELECT COALESCE(
    AVG(
      GREATEST(
        3,
        qt.service_duration_minutes - EXTRACT(EPOCH FROM (now() - COALESCE(qt.service_started_at, now()))) / 60.0
      )
    ),
    0
  )
  INTO v_avg_remaining_active
  FROM public.queue_tickets qt
  WHERE qt.queue_id = p_queue_id
    AND qt.status = 'in_service';

  FOR v_ticket IN
    SELECT qt.id, qt.sequence_number, qt.preferred_barber_id, qt.service_id
    FROM public.queue_tickets qt
    WHERE qt.queue_id = p_queue_id
      AND qt.status IN ('waiting', 'notified')
    ORDER BY qt.sequence_number ASC
  LOOP
    IF v_ticket.preferred_barber_id IS NOT NULL THEN
      -- Remaining active service for this specific preferred barber
      SELECT COALESCE(
        SUM(
          GREATEST(
            3,
            qt.service_duration_minutes - EXTRACT(EPOCH FROM (now() - COALESCE(qt.service_started_at, now()))) / 60.0
          )
        ),
        0
      )
      INTO v_barber_remaining
      FROM public.queue_tickets qt
      WHERE qt.queue_id = p_queue_id
        AND qt.status = 'in_service'
        AND qt.assigned_barber_id = v_ticket.preferred_barber_id;

      -- Sum durations of waiting/notified/called tickets ahead targeting same barber
      SELECT COALESCE(SUM(qt.service_duration_minutes), 0)
      INTO v_ahead_duration
      FROM public.queue_tickets qt
      WHERE qt.queue_id = p_queue_id
        AND qt.status IN ('waiting', 'notified', 'called')
        AND qt.sequence_number < v_ticket.sequence_number
        AND (qt.preferred_barber_id = v_ticket.preferred_barber_id OR qt.assigned_barber_id = v_ticket.preferred_barber_id);

      v_eta := CEIL(v_barber_remaining + v_ahead_duration);
    ELSE
      -- Any-barber pool: count qualified active barbers (or all active barbers if no explicit mapping)
      SELECT COUNT(*)
      INTO v_pool_barbers
      FROM public.barbers b
      WHERE b.branch_id = v_branch_id
        AND b.is_active = true
        AND b.deleted_at IS NULL
        AND b.availability_status IN ('available', 'busy')
        AND (
          NOT EXISTS (SELECT 1 FROM public.barber_services bs WHERE bs.barber_id = b.id)
          OR EXISTS (SELECT 1 FROM public.barber_services bs WHERE bs.barber_id = b.id AND bs.service_id = v_ticket.service_id)
        );

      v_pool_barbers := GREATEST(1, COALESCE(v_pool_barbers, v_active_barbers));

      SELECT COALESCE(SUM(qt.service_duration_minutes), 0)
      INTO v_ahead_duration
      FROM public.queue_tickets qt
      WHERE qt.queue_id = p_queue_id
        AND qt.status IN ('waiting', 'notified', 'called')
        AND qt.sequence_number < v_ticket.sequence_number;

      -- If at least one barber is free right now and nobody is ahead, ETA is 0
      IF v_ahead_duration = 0 AND EXISTS (
        SELECT 1 FROM public.barbers b
        WHERE b.branch_id = v_branch_id
          AND b.is_active = true
          AND b.deleted_at IS NULL
          AND b.availability_status = 'available'
      ) THEN
        v_eta := 0;
      ELSE
        v_eta := CEIL((v_avg_remaining_active + v_ahead_duration) / v_pool_barbers::numeric);
      END IF;
    END IF;

    UPDATE public.queue_tickets
    SET estimated_wait_minutes = GREATEST(0, v_eta)
    WHERE id = v_ticket.id;
  END LOOP;
END;
$$;

-- Helper: Trigger approaching-turn notifications (3 ahead and 1 ahead)
CREATE OR REPLACE FUNCTION public._trigger_approaching_notifications(p_queue_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_queue record;
  v_branch record;
  v_ticket record;
  v_ahead integer;
BEGIN
  SELECT * INTO v_queue FROM public.queues WHERE id = p_queue_id;
  SELECT * INTO v_branch FROM public.branches WHERE id = v_queue.branch_id;

  FOR v_ticket IN
    SELECT qt.*, c.phone_e164
    FROM public.queue_tickets qt
    JOIN public.customers c ON c.id = qt.customer_id
    WHERE qt.queue_id = p_queue_id
      AND qt.status IN ('waiting', 'notified')
    ORDER BY qt.sequence_number ASC
  LOOP
    SELECT COUNT(*)
    INTO v_ahead
    FROM public.queue_tickets q2
    WHERE q2.queue_id = p_queue_id
      AND q2.status IN ('waiting', 'notified')
      AND q2.sequence_number < v_ticket.sequence_number
      AND (
        v_ticket.preferred_barber_id IS NULL
        OR q2.preferred_barber_id = v_ticket.preferred_barber_id
      );

    -- Primary threshold (default 3 ahead)
    IF v_ahead <= v_queue.notify_threshold_primary AND v_ahead > v_queue.notify_threshold_final AND v_ticket.notified_primary_at IS NULL THEN
      UPDATE public.queue_tickets
      SET status = 'notified', notified_primary_at = now()
      WHERE id = v_ticket.id AND status = 'waiting';

      PERFORM public._enqueue_ticket_notification(
        v_ticket.organization_id,
        v_ticket.branch_id,
        v_ticket.id,
        v_ticket.customer_id,
        'three_ahead',
        v_ticket.phone_e164,
        format('BarberQ (%s): Ticket %s — %s customers ahead (~%s min wait). Please prepare to head over.', v_branch.name, v_ticket.ticket_number, v_ahead, v_ticket.estimated_wait_minutes),
        'queue_approaching_primary',
        jsonb_build_object(
          'shop_name', v_branch.name,
          'ticket_number', v_ticket.ticket_number,
          'customers_ahead', v_ahead,
          'eta_minutes', v_ticket.estimated_wait_minutes
        )
      );

      INSERT INTO public.queue_events (organization_id, branch_id, queue_id, ticket_id, event_type, from_status, to_status, payload)
      VALUES (v_ticket.organization_id, v_ticket.branch_id, p_queue_id, v_ticket.id, 'ticket_notified', v_ticket.status, 'notified', jsonb_build_object('threshold', 'primary', 'customers_ahead', v_ahead));
    END IF;

    -- Final threshold (default 1 ahead or next up)
    IF v_ahead <= v_queue.notify_threshold_final AND v_ticket.notified_final_at IS NULL THEN
      UPDATE public.queue_tickets
      SET status = 'notified', notified_final_at = now()
      WHERE id = v_ticket.id AND status IN ('waiting', 'notified');

      PERFORM public._enqueue_ticket_notification(
        v_ticket.organization_id,
        v_ticket.branch_id,
        v_ticket.id,
        v_ticket.customer_id,
        'one_ahead',
        v_ticket.phone_e164,
        format('BarberQ (%s): Ticket %s — you are almost up (%s ahead). Please arrive at the shop now.', v_branch.name, v_ticket.ticket_number, v_ahead),
        'queue_approaching_final',
        jsonb_build_object(
          'shop_name', v_branch.name,
          'ticket_number', v_ticket.ticket_number,
          'customers_ahead', v_ahead,
          'eta_minutes', v_ticket.estimated_wait_minutes
        )
      );

      INSERT INTO public.queue_events (organization_id, branch_id, queue_id, ticket_id, event_type, from_status, to_status, payload)
      VALUES (v_ticket.organization_id, v_ticket.branch_id, p_queue_id, v_ticket.id, 'ticket_notified', v_ticket.status, 'notified', jsonb_build_object('threshold', 'final', 'customers_ahead', v_ahead));
    END IF;
  END LOOP;
END;
$$;

-- =============================================================================
-- 1. join_queue_atomic: Unified virtual, QR, and walk-in queue entry
-- =============================================================================
CREATE OR REPLACE FUNCTION public.join_queue_atomic(
  p_branch_id uuid,
  p_service_id uuid,
  p_customer_name text,
  p_phone_e164 text,
  p_preferred_barber_id uuid DEFAULT NULL,
  p_entry_source text DEFAULT 'virtual',
  p_consent_granted boolean DEFAULT true,
  p_preferred_channel text DEFAULT 'sms',
  p_actor_user_id uuid DEFAULT NULL,
  p_ip_address text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch record;
  v_org record;
  v_queue record;
  v_service record;
  v_barber record;
  v_customer_id uuid;
  v_service_date date;
  v_nairobi_now timestamp;
  v_dow smallint;
  v_hours record;
  v_seq integer;
  v_ticket_number text;
  v_ticket record;
  v_hist_duration integer;
  v_effective_duration integer;
  v_ahead integer;
BEGIN
  IF p_entry_source NOT IN ('virtual', 'walk_in', 'qr') THEN
    RAISE EXCEPTION 'Invalid entry source' USING ERRCODE = '22023';
  END IF;

  IF p_entry_source IN ('virtual', 'qr') AND NOT p_consent_granted THEN
    RAISE EXCEPTION 'Communication consent is required to join remotely' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_branch FROM public.branches WHERE id = p_branch_id AND deleted_at IS NULL;
  IF v_branch IS NULL OR NOT v_branch.is_active THEN
    RAISE EXCEPTION 'Branch is not active' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_org FROM public.organizations WHERE id = v_branch.organization_id AND deleted_at IS NULL;
  IF v_org IS NULL OR v_org.status NOT IN ('active', 'trial') THEN
    RAISE EXCEPTION 'Barbershop is currently unavailable' USING ERRCODE = 'P0002';
  END IF;

  -- Lock the branch queue row to serialize queue joins & sequence integrity
  SELECT * INTO v_queue FROM public.queues WHERE branch_id = p_branch_id FOR UPDATE;
  IF v_queue IS NULL THEN
    RAISE EXCEPTION 'Queue not configured for this branch' USING ERRCODE = 'P0002';
  END IF;

  IF v_queue.status <> 'open' THEN
    RAISE EXCEPTION 'Queue is currently %', v_queue.status USING ERRCODE = 'P0001';
  END IF;

  IF p_entry_source = 'virtual' AND NOT v_queue.virtual_queue_enabled THEN
    RAISE EXCEPTION 'Virtual queue joining is disabled for this branch' USING ERRCODE = 'P0001';
  END IF;

  IF p_entry_source = 'walk_in' AND NOT v_queue.walk_in_enabled THEN
    RAISE EXCEPTION 'Walk-in intake is disabled for this branch' USING ERRCODE = 'P0001';
  END IF;

  IF p_entry_source = 'qr' AND NOT v_queue.qr_enabled THEN
    RAISE EXCEPTION 'QR queue joining is disabled for this branch' USING ERRCODE = 'P0001';
  END IF;

  v_nairobi_now := now() AT TIME ZONE 'Africa/Nairobi';
  v_service_date := v_nairobi_now::date;
  v_dow := EXTRACT(DOW FROM v_nairobi_now)::smallint;

  -- Check special closures
  IF EXISTS (
    SELECT 1 FROM public.special_closures sc
    WHERE sc.branch_id = p_branch_id AND sc.closure_date = v_service_date
  ) THEN
    RAISE EXCEPTION 'Barbershop is closed today for a scheduled closure' USING ERRCODE = 'P0001';
  END IF;

  -- Enforce opening hours if configured
  IF v_queue.enforce_opening_hours THEN
    SELECT * INTO v_hours FROM public.business_hours bh
    WHERE bh.branch_id = p_branch_id AND bh.day_of_week = v_dow;

    IF v_hours IS NOT NULL AND (
      v_hours.is_closed
      OR v_nairobi_now::time < v_hours.open_time
      OR v_nairobi_now::time > v_hours.close_time
    ) THEN
      RAISE EXCEPTION 'Barbershop is currently outside operating hours' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Validate service
  SELECT * INTO v_service
  FROM public.services s
  WHERE s.id = p_service_id
    AND s.branch_id = p_branch_id
    AND s.is_active = true
    AND s.deleted_at IS NULL;

  IF v_service IS NULL THEN
    RAISE EXCEPTION 'Selected service is unavailable at this branch' USING ERRCODE = 'P0002';
  END IF;

  -- Validate preferred barber if specified
  IF p_preferred_barber_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers b
    WHERE b.id = p_preferred_barber_id
      AND b.branch_id = p_branch_id
      AND b.is_active = true
      AND b.deleted_at IS NULL;

    IF v_barber IS NULL THEN
      RAISE EXCEPTION 'Selected barber is unavailable at this branch' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- Upsert customer by (organization_id, phone_e164)
  INSERT INTO public.customers (organization_id, branch_id, full_name, phone_e164, preferred_barber_id)
  VALUES (v_branch.organization_id, p_branch_id, trim(p_customer_name), p_phone_e164, p_preferred_barber_id)
  ON CONFLICT (organization_id, phone_e164)
  DO UPDATE SET
    full_name = EXCLUDED.full_name,
    branch_id = COALESCE(EXCLUDED.branch_id, public.customers.branch_id),
    preferred_barber_id = COALESCE(EXCLUDED.preferred_barber_id, public.customers.preferred_barber_id),
    deleted_at = NULL,
    updated_at = now()
  RETURNING id INTO v_customer_id;

  -- Prevent duplicate active ticket unless allowed by policy
  IF NOT v_queue.allow_duplicate_active_tickets THEN
    IF EXISTS (
      SELECT 1 FROM public.queue_tickets qt
      WHERE qt.branch_id = p_branch_id
        AND qt.customer_id = v_customer_id
        AND qt.status IN ('waiting', 'notified', 'called', 'in_service')
    ) THEN
      RAISE EXCEPTION 'You already have an active queue ticket at this branch' USING ERRCODE = '23505';
    END IF;
  END IF;

  -- Record consent & notification preferences
  IF p_consent_granted THEN
    INSERT INTO public.customer_consents (
      organization_id, customer_id, channel, consented, source, ip_address
    ) VALUES (
      v_branch.organization_id,
      v_customer_id,
      CASE WHEN p_preferred_channel = 'whatsapp' THEN 'whatsapp' ELSE 'sms' END,
      true,
      p_entry_source,
      p_ip_address
    );

    INSERT INTO public.notification_preferences (
      organization_id, customer_id, sms_enabled, whatsapp_enabled, preferred_channel
    ) VALUES (
      v_branch.organization_id,
      v_customer_id,
      true,
      (p_preferred_channel = 'whatsapp'),
      CASE WHEN p_preferred_channel = 'whatsapp' THEN 'whatsapp' ELSE 'sms' END
    )
    ON CONFLICT (customer_id) DO UPDATE SET
      sms_enabled = true,
      whatsapp_enabled = EXCLUDED.whatsapp_enabled,
      preferred_channel = EXCLUDED.preferred_channel,
      updated_at = now();
  END IF;

  -- Concurrency-safe daily ticket sequence
  INSERT INTO public.branch_sequences (organization_id, branch_id, service_date, last_number)
  VALUES (v_branch.organization_id, p_branch_id, v_service_date, 1)
  ON CONFLICT (branch_id, service_date)
  DO UPDATE SET
    last_number = public.branch_sequences.last_number + 1,
    updated_at = now()
  RETURNING last_number INTO v_seq;

  v_ticket_number := 'Q-' || lpad(v_seq::text, 3, '0');

  -- Blend historical service duration when >= 5 completed samples exist
  SELECT CASE WHEN COUNT(*) >= 5 THEN ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0))::integer ELSE NULL END
  INTO v_hist_duration
  FROM public.queue_tickets
  WHERE branch_id = p_branch_id
    AND service_id = p_service_id
    AND status = 'completed'
    AND service_started_at IS NOT NULL
    AND completed_at IS NOT NULL
    AND completed_at > service_started_at;

  v_effective_duration := COALESCE(
    CASE WHEN v_hist_duration IS NOT NULL THEN GREATEST(5, ROUND((v_service.duration_minutes + v_hist_duration) / 2.0)::integer) END,
    v_service.duration_minutes
  );

  -- Insert ticket
  INSERT INTO public.queue_tickets (
    organization_id, branch_id, queue_id, customer_id, service_id,
    preferred_barber_id, ticket_number, sequence_number, service_date,
    customer_name, entry_source, status, service_price_kes, service_duration_minutes
  ) VALUES (
    v_branch.organization_id, p_branch_id, v_queue.id, v_customer_id, p_service_id,
    p_preferred_barber_id, v_ticket_number, v_seq, v_service_date,
    trim(p_customer_name), p_entry_source, 'waiting', v_service.price_kes, v_effective_duration
  ) RETURNING * INTO v_ticket;

  -- Log immutable event
  INSERT INTO public.queue_events (
    organization_id, branch_id, queue_id, ticket_id, actor_user_id,
    event_type, from_status, to_status, payload
  ) VALUES (
    v_branch.organization_id, p_branch_id, v_queue.id, v_ticket.id, p_actor_user_id,
    'ticket_joined', NULL, 'waiting',
    jsonb_build_object(
      'ticket_number', v_ticket.ticket_number,
      'entry_source', p_entry_source,
      'service_name', v_service.name,
      'preferred_barber_id', p_preferred_barber_id
    )
  );

  -- Recalculate ETAs across queue
  PERFORM public.recalculate_queue_estimates(v_queue.id);

  -- Reload ticket with fresh ETA
  SELECT * INTO v_ticket FROM public.queue_tickets WHERE id = v_ticket.id;

  SELECT COUNT(*)
  INTO v_ahead
  FROM public.queue_tickets qt
  WHERE qt.queue_id = v_queue.id
    AND qt.status IN ('waiting', 'notified')
    AND qt.sequence_number < v_ticket.sequence_number
    AND (p_preferred_barber_id IS NULL OR qt.preferred_barber_id = p_preferred_barber_id);

  -- Enqueue confirmation notification
  PERFORM public._enqueue_ticket_notification(
    v_branch.organization_id,
    p_branch_id,
    v_ticket.id,
    v_customer_id,
    'queue_confirmation',
    p_phone_e164,
    format('BarberQ (%s): Confirmed! Ticket %s for %s. %s ahead, est. wait ~%s min.', v_branch.name, v_ticket.ticket_number, v_service.name, v_ahead, v_ticket.estimated_wait_minutes),
    'queue_confirmation',
    jsonb_build_object(
      'shop_name', v_branch.name,
      'ticket_number', v_ticket.ticket_number,
      'service_name', v_service.name,
      'customers_ahead', v_ahead,
      'eta_minutes', v_ticket.estimated_wait_minutes
    )
  );

  -- Broadcast realtime notification
  PERFORM pg_notify(
    'barberq_queue',
    json_build_object(
      'event', 'ticket_joined',
      'branch_id', p_branch_id,
      'queue_id', v_queue.id,
      'ticket_id', v_ticket.id,
      'public_token', v_ticket.public_token,
      'ticket_number', v_ticket.ticket_number
    )::text
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'ticket_number', v_ticket.ticket_number,
    'public_token', v_ticket.public_token,
    'sequence_number', v_ticket.sequence_number,
    'status', v_ticket.status,
    'customers_ahead', v_ahead,
    'position', v_ahead + 1,
    'estimated_wait_minutes', v_ticket.estimated_wait_minutes,
    'entry_source', v_ticket.entry_source
  );
END;
$$;

-- =============================================================================
-- 2. call_next_ticket_atomic: Concurrency-safe FIFO barber dispatch
-- =============================================================================
CREATE OR REPLACE FUNCTION public.call_next_ticket_atomic(
  p_queue_id uuid,
  p_barber_id uuid,
  p_actor_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_queue record;
  v_barber record;
  v_branch record;
  v_ticket record;
  v_phone text;
BEGIN
  -- Lock the queue row FIRST so two simultaneous call_next calls serialize strictly
  SELECT * INTO v_queue FROM public.queues WHERE id = p_queue_id FOR UPDATE;
  IF v_queue IS NULL THEN
    RAISE EXCEPTION 'Queue not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_queue.status = 'closed' THEN
    RAISE EXCEPTION 'Queue is closed' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_branch FROM public.branches WHERE id = v_queue.branch_id;

  SELECT * INTO v_barber
  FROM public.barbers
  WHERE id = p_barber_id
    AND branch_id = v_queue.branch_id
    AND is_active = true
    AND deleted_at IS NULL
  FOR UPDATE;

  IF v_barber IS NULL THEN
    RAISE EXCEPTION 'Barber not found or inactive for this branch' USING ERRCODE = 'P0002';
  END IF;

  IF v_barber.availability_status IN ('on_break', 'unavailable') THEN
    RAISE EXCEPTION 'Barber is currently % and cannot call a customer', v_barber.availability_status USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.queue_tickets
    WHERE queue_id = p_queue_id
      AND assigned_barber_id = p_barber_id
      AND status IN ('called', 'in_service')
  ) THEN
    RAISE EXCEPTION 'This barber already has an active called or in-service customer' USING ERRCODE = 'P0001';
  END IF;

  -- Pick next FIFO eligible ticket
  SELECT qt.*
  INTO v_ticket
  FROM public.queue_tickets qt
  WHERE qt.queue_id = p_queue_id
    AND qt.status IN ('waiting', 'notified')
    AND (qt.preferred_barber_id IS NULL OR qt.preferred_barber_id = p_barber_id)
    AND (
      NOT EXISTS (SELECT 1 FROM public.barber_services bs WHERE bs.barber_id = p_barber_id)
      OR EXISTS (SELECT 1 FROM public.barber_services bs WHERE bs.barber_id = p_barber_id AND bs.service_id = qt.service_id)
    )
  ORDER BY qt.sequence_number ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_ticket IS NULL THEN
    RAISE EXCEPTION 'No eligible customers waiting in the queue' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.queue_tickets
  SET status = 'called',
      assigned_barber_id = p_barber_id,
      called_at = now(),
      estimated_wait_minutes = 0
  WHERE id = v_ticket.id
  RETURNING * INTO v_ticket;

  INSERT INTO public.queue_events (
    organization_id, branch_id, queue_id, ticket_id, actor_user_id,
    event_type, from_status, to_status, payload
  ) VALUES (
    v_ticket.organization_id, v_ticket.branch_id, p_queue_id, v_ticket.id, p_actor_user_id,
    'ticket_called', 'waiting', 'called',
    jsonb_build_object('barber_id', p_barber_id, 'barber_name', v_barber.display_name, 'ticket_number', v_ticket.ticket_number)
  );

  SELECT phone_e164 INTO v_phone FROM public.customers WHERE id = v_ticket.customer_id;

  PERFORM public._enqueue_ticket_notification(
    v_ticket.organization_id,
    v_ticket.branch_id,
    v_ticket.id,
    v_ticket.customer_id,
    'customer_called',
    v_phone,
    format('BarberQ (%s): Ticket %s — It is your turn! Please proceed to %s''s chair.', v_branch.name, v_ticket.ticket_number, v_barber.display_name),
    'customer_called',
    jsonb_build_object('shop_name', v_branch.name, 'ticket_number', v_ticket.ticket_number, 'barber_name', v_barber.display_name)
  );

  PERFORM public.recalculate_queue_estimates(p_queue_id);
  PERFORM public._trigger_approaching_notifications(p_queue_id);

  PERFORM pg_notify(
    'barberq_queue',
    json_build_object(
      'event', 'ticket_called',
      'branch_id', v_ticket.branch_id,
      'queue_id', p_queue_id,
      'ticket_id', v_ticket.id,
      'public_token', v_ticket.public_token,
      'barber_id', p_barber_id
    )::text
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'ticket_number', v_ticket.ticket_number,
    'customer_name', v_ticket.customer_name,
    'status', v_ticket.status,
    'assigned_barber_id', p_barber_id,
    'assigned_barber_name', v_barber.display_name,
    'public_token', v_ticket.public_token
  );
END;
$$;

-- =============================================================================
-- 3. transition_ticket_atomic: Strict server-side ticket state machine
-- =============================================================================
CREATE OR REPLACE FUNCTION public.transition_ticket_atomic(
  p_ticket_id uuid,
  p_action text,
  p_actor_user_id uuid DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket record;
  v_queue record;
  v_branch record;
  v_from text;
  v_to text;
  v_event_type text;
  v_phone text;
BEGIN
  SELECT * INTO v_ticket FROM public.queue_tickets WHERE id = p_ticket_id;
  IF v_ticket IS NULL THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'P0002';
  END IF;

  -- Lock queue first to keep consistent lock order with call_next_ticket_atomic
  SELECT * INTO v_queue FROM public.queues WHERE id = v_ticket.queue_id FOR UPDATE;
  SELECT * INTO v_ticket FROM public.queue_tickets WHERE id = p_ticket_id FOR UPDATE;
  SELECT * INTO v_branch FROM public.branches WHERE id = v_ticket.branch_id;
  SELECT phone_e164 INTO v_phone FROM public.customers WHERE id = v_ticket.customer_id;

  v_from := v_ticket.status;

  IF p_action = 'start_service' THEN
    IF v_from <> 'called' THEN
      RAISE EXCEPTION 'Cannot start service from status %', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'in_service';
    v_event_type := 'service_started';

    UPDATE public.queue_tickets
    SET status = 'in_service', service_started_at = now(), estimated_wait_minutes = 0
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

    IF v_ticket.assigned_barber_id IS NOT NULL THEN
      UPDATE public.barbers SET availability_status = 'busy' WHERE id = v_ticket.assigned_barber_id;
    END IF;

  ELSIF p_action = 'complete_service' THEN
    IF v_from <> 'in_service' THEN
      RAISE EXCEPTION 'Cannot complete service from status %', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'completed';
    v_event_type := 'service_completed';

    UPDATE public.queue_tickets
    SET status = 'completed', completed_at = now()
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

    IF v_ticket.assigned_barber_id IS NOT NULL THEN
      UPDATE public.barbers
      SET availability_status = 'available'
      WHERE id = v_ticket.assigned_barber_id AND availability_status = 'busy';
    END IF;

    UPDATE public.customers
    SET total_visits = total_visits + 1, last_visit_at = now()
    WHERE id = v_ticket.customer_id;

    PERFORM public._enqueue_ticket_notification(
      v_ticket.organization_id, v_ticket.branch_id, v_ticket.id, v_ticket.customer_id,
      'service_completed', v_phone,
      format('BarberQ (%s): Thanks for visiting! Ticket %s is complete. We appreciate your feedback.', v_branch.name, v_ticket.ticket_number),
      'service_completed',
      jsonb_build_object('shop_name', v_branch.name, 'ticket_number', v_ticket.ticket_number)
    );

  ELSIF p_action = 'skip' THEN
    IF v_from NOT IN ('called', 'waiting', 'notified') THEN
      RAISE EXCEPTION 'Cannot skip ticket from status %', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'skipped';
    v_event_type := 'ticket_skipped';

    UPDATE public.queue_tickets
    SET status = 'skipped', skipped_at = now(), cancellation_reason = COALESCE(p_reason, 'Marked no-show / skipped')
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

    PERFORM public._enqueue_ticket_notification(
      v_ticket.organization_id, v_ticket.branch_id, v_ticket.id, v_ticket.customer_id,
      'customer_missed', v_phone,
      format('BarberQ (%s): Ticket %s missed its call. Speak with reception if you are still at the shop.', v_branch.name, v_ticket.ticket_number),
      'customer_missed',
      jsonb_build_object('shop_name', v_branch.name, 'ticket_number', v_ticket.ticket_number)
    );

  ELSIF p_action = 'recall' THEN
    IF v_from <> 'skipped' THEN
      RAISE EXCEPTION 'Only skipped tickets can be recalled (current status: %)', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'called';
    v_event_type := 'ticket_recalled';

    UPDATE public.queue_tickets
    SET status = 'called', called_at = now()
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

  ELSIF p_action = 'cancel' THEN
    IF v_from IN ('completed', 'cancelled', 'expired') THEN
      RAISE EXCEPTION 'Ticket is already in terminal status %', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'cancelled';
    v_event_type := 'ticket_cancelled';

    UPDATE public.queue_tickets
    SET status = 'cancelled', cancelled_at = now(), cancellation_reason = COALESCE(p_reason, 'Cancelled')
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

    IF v_from = 'in_service' AND v_ticket.assigned_barber_id IS NOT NULL THEN
      UPDATE public.barbers
      SET availability_status = 'available'
      WHERE id = v_ticket.assigned_barber_id AND availability_status = 'busy';
    END IF;

  ELSIF p_action = 'expire' THEN
    IF v_from NOT IN ('waiting', 'notified', 'called', 'skipped') THEN
      RAISE EXCEPTION 'Cannot expire ticket from status %', v_from USING ERRCODE = 'P0001';
    END IF;
    v_to := 'expired';
    v_event_type := 'ticket_expired';

    UPDATE public.queue_tickets
    SET status = 'expired', cancellation_reason = COALESCE(p_reason, 'Grace period expired')
    WHERE id = p_ticket_id RETURNING * INTO v_ticket;

  ELSE
    RAISE EXCEPTION 'Unknown ticket action: %', p_action USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.queue_events (
    organization_id, branch_id, queue_id, ticket_id, actor_user_id,
    event_type, from_status, to_status, payload
  ) VALUES (
    v_ticket.organization_id, v_ticket.branch_id, v_ticket.queue_id, v_ticket.id, p_actor_user_id,
    v_event_type, v_from, v_to,
    jsonb_build_object('reason', p_reason, 'ticket_number', v_ticket.ticket_number)
  );

  PERFORM public.recalculate_queue_estimates(v_ticket.queue_id);
  PERFORM public._trigger_approaching_notifications(v_ticket.queue_id);

  PERFORM pg_notify(
    'barberq_queue',
    json_build_object(
      'event', v_event_type,
      'branch_id', v_ticket.branch_id,
      'queue_id', v_ticket.queue_id,
      'ticket_id', v_ticket.id,
      'public_token', v_ticket.public_token,
      'status', v_to
    )::text
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'ticket_number', v_ticket.ticket_number,
    'from_status', v_from,
    'status', v_to,
    'assigned_barber_id', v_ticket.assigned_barber_id
  );
END;
$$;

-- =============================================================================
-- 4. reassign_ticket_atomic: Safe barber reassignment
-- =============================================================================
CREATE OR REPLACE FUNCTION public.reassign_ticket_atomic(
  p_ticket_id uuid,
  p_new_barber_id uuid,
  p_actor_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket record;
  v_barber record;
BEGIN
  SELECT * INTO v_ticket FROM public.queue_tickets WHERE id = p_ticket_id;
  IF v_ticket IS NULL THEN
    RAISE EXCEPTION 'Ticket not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1 FROM public.queues WHERE id = v_ticket.queue_id FOR UPDATE;
  SELECT * INTO v_ticket FROM public.queue_tickets WHERE id = p_ticket_id FOR UPDATE;

  IF v_ticket.status NOT IN ('waiting', 'notified', 'called') THEN
    RAISE EXCEPTION 'Cannot reassign ticket in status %', v_ticket.status USING ERRCODE = 'P0001';
  END IF;

  IF p_new_barber_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE id = p_new_barber_id
      AND branch_id = v_ticket.branch_id
      AND is_active = true
      AND deleted_at IS NULL;

    IF v_barber IS NULL THEN
      RAISE EXCEPTION 'Target barber is not active in this branch' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  UPDATE public.queue_tickets
  SET preferred_barber_id = p_new_barber_id,
      assigned_barber_id = CASE WHEN status = 'called' THEN p_new_barber_id ELSE assigned_barber_id END
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  INSERT INTO public.queue_events (
    organization_id, branch_id, queue_id, ticket_id, actor_user_id,
    event_type, from_status, to_status, payload
  ) VALUES (
    v_ticket.organization_id, v_ticket.branch_id, v_ticket.queue_id, v_ticket.id, p_actor_user_id,
    'ticket_reassigned', v_ticket.status, v_ticket.status,
    jsonb_build_object('new_barber_id', p_new_barber_id)
  );

  PERFORM public.recalculate_queue_estimates(v_ticket.queue_id);

  PERFORM pg_notify(
    'barberq_queue',
    json_build_object(
      'event', 'ticket_reassigned',
      'branch_id', v_ticket.branch_id,
      'queue_id', v_ticket.queue_id,
      'ticket_id', v_ticket.id,
      'public_token', v_ticket.public_token
    )::text
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'preferred_barber_id', v_ticket.preferred_barber_id,
    'assigned_barber_id', v_ticket.assigned_barber_id,
    'estimated_wait_minutes', v_ticket.estimated_wait_minutes
  );
END;
$$;

-- =============================================================================
-- 5. get_public_ticket_view: Strictly sanitized public digital ticket (ZERO PII)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_public_ticket_view(p_public_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ticket record;
  v_ahead integer := 0;
  v_position integer := 0;
  v_last_notif record;
  v_notif_count integer := 0;
  v_has_review boolean := false;
  v_total_waiting integer := 0;
BEGIN
  SELECT
    qt.id,
    qt.public_token,
    qt.ticket_number,
    qt.sequence_number,
    qt.status,
    qt.entry_source,
    qt.estimated_wait_minutes,
    qt.service_price_kes,
    qt.service_duration_minutes,
    qt.preferred_barber_id,
    qt.assigned_barber_id,
    qt.called_at,
    qt.service_started_at,
    qt.completed_at,
    qt.cancelled_at,
    qt.created_at,
    qt.queue_id,
    qt.branch_id,
    b.name AS branch_name,
    b.slug AS branch_slug,
    b.town AS branch_town,
    b.area AS branch_area,
    b.address AS branch_address,
    o.name AS organization_name,
    s.name AS service_name,
    q.status AS queue_status,
    q.arrival_grace_minutes,
    pb.display_name AS preferred_barber_name,
    ab.display_name AS assigned_barber_name
  INTO v_ticket
  FROM public.queue_tickets qt
  JOIN public.branches b ON b.id = qt.branch_id
  JOIN public.organizations o ON o.id = qt.organization_id
  JOIN public.services s ON s.id = qt.service_id
  JOIN public.queues q ON q.id = qt.queue_id
  LEFT JOIN public.barbers pb ON pb.id = qt.preferred_barber_id
  LEFT JOIN public.barbers ab ON ab.id = qt.assigned_barber_id
  WHERE qt.public_token = p_public_token;

  IF v_ticket IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_ticket.status IN ('waiting', 'notified') THEN
    SELECT COUNT(*)
    INTO v_ahead
    FROM public.queue_tickets q2
    WHERE q2.queue_id = v_ticket.queue_id
      AND q2.status IN ('waiting', 'notified')
      AND q2.sequence_number < v_ticket.sequence_number
      AND (v_ticket.preferred_barber_id IS NULL OR q2.preferred_barber_id = v_ticket.preferred_barber_id);

    v_position := v_ahead + 1;
  END IF;

  SELECT COUNT(*) INTO v_total_waiting
  FROM public.queue_tickets q3
  WHERE q3.queue_id = v_ticket.queue_id
    AND q3.status IN ('waiting', 'notified');

  SELECT n.event_type, n.status, n.channel, n.created_at
  INTO v_last_notif
  FROM public.notifications n
  WHERE n.ticket_id = v_ticket.id
  ORDER BY n.created_at DESC
  LIMIT 1;

  SELECT COUNT(*) INTO v_notif_count FROM public.notifications WHERE ticket_id = v_ticket.id;
  SELECT EXISTS (SELECT 1 FROM public.reviews r WHERE r.ticket_id = v_ticket.id) INTO v_has_review;

  RETURN jsonb_build_object(
    'public_token', v_ticket.public_token,
    'ticket_number', v_ticket.ticket_number,
    'status', v_ticket.status,
    'entry_source', v_ticket.entry_source,
    'shop_name', v_ticket.organization_name,
    'branch_name', v_ticket.branch_name,
    'branch_slug', v_ticket.branch_slug,
    'branch_town', v_ticket.branch_town,
    'branch_area', v_ticket.branch_area,
    'branch_address', v_ticket.branch_address,
    'service_name', v_ticket.service_name,
    'service_price_kes', v_ticket.service_price_kes,
    'service_duration_minutes', v_ticket.service_duration_minutes,
    'preferred_barber_name', v_ticket.preferred_barber_name,
    'assigned_barber_name', v_ticket.assigned_barber_name,
    'queue_status', v_ticket.queue_status,
    'arrival_grace_minutes', v_ticket.arrival_grace_minutes,
    'position', v_position,
    'customers_ahead', v_ahead,
    'total_waiting_in_branch', v_total_waiting,
    'estimated_wait_minutes', v_ticket.estimated_wait_minutes,
    'called_at', v_ticket.called_at,
    'service_started_at', v_ticket.service_started_at,
    'completed_at', v_ticket.completed_at,
    'cancelled_at', v_ticket.cancelled_at,
    'created_at', v_ticket.created_at,
    'has_review', v_has_review,
    'notification_summary', jsonb_build_object(
      'count', v_notif_count,
      'last_event', v_last_notif.event_type,
      'last_status', v_last_notif.status,
      'last_channel', v_last_notif.channel,
      'last_sent_at', v_last_notif.created_at
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_ticket_view(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_queue_atomic(uuid, uuid, text, text, uuid, text, boolean, text, uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.call_next_ticket_atomic(uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_ticket_atomic(uuid, text, uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reassign_ticket_atomic(uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recalculate_queue_estimates(uuid) TO authenticated, service_role;
