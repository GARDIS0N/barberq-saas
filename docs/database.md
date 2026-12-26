# BarberQ — Database Schema & Data Model

## 1. Design Principles

- **Engine**: PostgreSQL 16 (Supabase-compatible migrations in `supabase/migrations/`).
- **Keys**: UUID v4 (`gen_random_uuid()`) primary keys on all core entities.
- **Multi-Tenancy**: Every tenant-owned table includes `organization_id` (and `branch_id` where branch-scoped) with foreign keys and composite indexes.
- **Timestamps**: `created_at` and `updated_at` (`timestamptz`) maintained by triggers; timezone display defaults to `Africa/Nairobi`.
- **Soft Deletion**: `deleted_at timestamptz` on core business entities (`organizations`, `branches`, `barbers`, `services`, `customers`).
- **Immutability**: `queue_events`, `audit_logs`, `payment_webhooks`, and `notification_attempts` are append-only historical records.

## 2. Tables Overview (30 Core Tables)

| # | Table | Scope | Purpose |
| --- | --- | --- | --- |
| 1 | `profiles` | Global (1:1 `auth.users`) | User display name, phone (`+254...`), avatar, `is_platform_admin` flag (immutable by non-super-admins) |
| 2 | `organizations` | Tenant root | Barbershop business profile, slug, status (`trial`, `active`, `suspended`), logo/cover |
| 3 | `branches` | Organization | Physical branch locations, town, address, coordinates, public slug, active flag |
| 4 | `memberships` | Organization | User-to-organization roles (`owner`, `manager`, `barber`, `receptionist`) + optional branch scope |
| 5 | `barbers` | Branch | Barber profile, bio, photo, availability status (`available`, `busy`, `on_break`, `unavailable`), active flag |
| 6 | `services` | Organization / Branch | Service name, description, `price_kes`, `duration_minutes`, active flag |
| 7 | `barber_services` | Branch | Many-to-many skill mapping + optional custom duration per barber |
| 8 | `business_hours` | Branch | Weekly opening/closing hours (`day_of_week` 0–6, `open_time`, `close_time`, `is_closed`) |
| 9 | `special_closures` | Branch | Holidays or ad-hoc closure dates/reasons |
| 10 | `queues` | Branch | Live queue container per branch: `status` (`open`, `paused`, `closed`), virtual/walk-in flags, grace period, notification thresholds |
| 11 | `queue_tickets` | Branch / Queue | Core queue tickets: public token, `ticket_number` (e.g., `Q-001`), `entry_source` (`virtual`, `walk_in`, `qr`), status, preferred/assigned barber, timestamps, cached ETA |
| 12 | `queue_events` | Branch / Queue | Immutable audit trail of every ticket & queue state change |
| 13 | `customers` | Organization | Customer records with normalized `+254` phone, name, visit count, preferred barber |
| 14 | `customer_consents` | Organization | Explicit Kenya DPA 2019 communication consent logs (channel, timestamp, source IP/UA, version) |
| 15 | `notification_preferences` | Customer | Per-customer SMS / WhatsApp opt-in preferences |
| 16 | `notifications` | Organization | Logical notifications linked to tickets/events |
| 17 | `notification_outbox` | Organization | Durable transactional outbox with deduplication key, scheduled time, status |
| 18 | `notification_attempts` | Organization | Immutable provider dispatch attempts, HTTP status, provider message ID, error details |
| 19 | `subscription_plans` | Platform | Configurable SaaS plans (Starter KES 499, Growth KES 999, Professional KES 1,999, Enterprise) and limits |
| 20 | `subscriptions` | Organization | Active org subscription, status (`trialing`, `active`, `past_due`, `grace_period`, `canceled`, `expired`), period dates |
| 21 | `subscription_invoices` | Organization | Monthly billing invoices in KES with status and period coverage |
| 22 | `payments` | Organization | Verified payment ledger linked to invoices and subscriptions |
| 23 | `mpesa_transactions` | Organization | Daraja STK Push requests (`checkout_request_id`, `merchant_request_id`, `mpesa_receipt_number`, result code/desc) |
| 24 | `payment_webhooks` | Platform / Org | Raw signed/verified webhook payloads with deduplication |
| 25 | `idempotency_keys` | Platform / Org | Prevents duplicate joins, payments, and state mutations |
| 26 | `branch_sequences` | Branch | Concurrency-safe daily ticket numbering (`branch_id`, `service_date`, `last_number`) |
| 27 | `staff_shifts` | Branch | Barber shift schedules and break tracking |
| 28 | `reviews` | Branch | Post-service customer ratings (1–5) and comments linked to completed tickets |
| 29 | `audit_logs` | Platform / Org | Security & administrative audit logs (actor, action, entity, metadata, IP) |
| 30 | `platform_settings` | Platform | Super-admin managed global flags, default policies, maintenance/notification settings |

## 3. Ticket State Machine

Allowed transitions enforced inside PostgreSQL:

- `waiting` → `notified`, `called`, `cancelled`, `expired`
- `notified` → `called`, `cancelled`, `expired`
- `called` → `in_service`, `skipped`, `cancelled`, `expired`
- `skipped` → `called` (recall), `cancelled`, `expired`
- `in_service` → `completed`, `cancelled`
- Terminal states: `completed`, `cancelled`, `expired`

## 4. Transactional PostgreSQL RPC Functions

1. `public.join_queue_atomic(...)` — Validates branch/queue open status, opening hours, service, barber eligibility, duplicate active ticket policy, increments `branch_sequences` under row lock, inserts `queue_tickets`, logs `queue_events`, enqueues `queue_confirmation` in `notification_outbox`, emits `pg_notify('barberq_queue', ...)`.
2. `public.call_next_ticket_atomic(...)` — Locks queue row, verifies barber availability & branch membership, selects next FIFO eligible ticket (matching barber preference or any-available), transitions to `called`, assigns barber, records `queue_events`, enqueues `customer_called` + approaching-turn notifications for waiting tickets at threshold positions (3 ahead, 1 ahead), emits `pg_notify`.
3. `public.transition_ticket_atomic(...)` — Validates state transition (`start_service`, `complete_service`, `skip`, `recall`, `cancel`, `expire`), updates barber availability (`busy` on start, `available` on complete), records `queue_events`, updates customer visit count on completion, enqueues notifications, emits `pg_notify`.
4. `public.reassign_ticket_atomic(...)` — Atomically reassigns a waiting/called ticket to another qualified barber or any-available pool.
5. `public.get_public_ticket_view(p_public_token)` — Returns strictly sanitized public ticket telemetry (no phone numbers, no other customers' PII).
