# BarberQ — REST API Reference

All endpoints return JSON and enforce Zod schema validation. Authenticated tenant routes resolve `organization_id` strictly from verified session memberships and execute queries under PostgreSQL RLS (`withUserDb`).

## Authentication (`/api/auth`)

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Register owner account, create organization, primary branch, queue, default opening hours, and 14-day trial subscription |
| `POST` | `/api/auth/login` | Authenticate with email/password (rate-limited), set HTTP-only signed session cookie |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `GET` | `/api/auth/me` | Return current authenticated user and organization memberships |
| `POST` | `/api/auth/forgot-password` | Initiate password reset without leaking account existence |

## Public Discovery & Customer Queue (`/api/public`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/public/shops?q=&town=` | Search active barbershop branches with live waiting counts, ETAs, and min KES pricing |
| `GET` | `/api/public/shops/[slug]` | Shop profile, barbers, services, hours, queue stats, and verified reviews |
| `POST` | `/api/public/queue/join` | Join virtual or QR queue atomically (`join_queue_atomic`). Supports `x-idempotency-key`. Requires Kenyan phone and communication consent |
| `GET` | `/api/public/tickets/[token]` | Strictly sanitized public digital ticket (`get_public_ticket_view`), exposing zero phone numbers or PII |
| `DELETE` | `/api/public/tickets/[token]` | Customer self-cancellation |
| `POST` | `/api/public/tickets/[token]/review` | Submit 1–5 star review for a completed ticket |
| `GET` | `/api/public/plans` | Active subscription plans |
| `POST` | `/api/public/contact` | Submit support or privacy inquiry |

## Realtime (`/api/realtime`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/realtime/stream?branchId=&publicToken=` | Server-Sent Events stream backed by PostgreSQL `LISTEN barberq_queue` |

## Barber Workspace (`/api/workspace`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/workspace/queue?branchId=` | Live branch queue, active barbers, waiting/called/in-service/skipped tickets, today's stats, notifications, and QR data URL |
| `POST` | `/api/workspace/queue/action` | Execute transactional actions: `call_next`, `start_service`, `complete_service`, `skip`, `recall`, `cancel`, `expire`, `reassign`, `add_walk_in`, `pause_queue`, `resume_queue`, `open_queue`, `close_queue`, `set_barber_status` |

## Owner Dashboard & Billing (`/api/owner`)

| Method | Path | Description |
| --- | --- | --- |
| `GET/POST/PATCH` | `/api/owner/branches` | Branch management, plan limit check, QR generation, opening hours, and queue policy |
| `GET/POST/PATCH/DELETE` | `/api/owner/barbers` | Barber roster, plan limit enforcement, and availability |
| `GET/POST/PATCH/DELETE` | `/api/owner/services` | Service catalog (KES price & duration) |
| `GET/PATCH` | `/api/owner/organization` | Shop profile, active subscription, invoices, and payments |
| `GET` | `/api/owner/customers` | Tenant-isolated customer directory, visit counts, consent, and feedback |
| `GET` | `/api/owner/analytics?range=today|7d|30d` | Real queue analytics, wait/service trends, barber & service breakdown |
| `POST` | `/api/owner/billing/stk-push` | Initiate Safaricom Daraja M-Pesa STK Push (idempotent; awaits callback before activation) |
| `POST` | `/api/owner/billing/subscription` | Cancel or resume auto-renewal |

## Webhooks & Notifications

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/webhooks/mpesa` | Verified (`x-barberq-webhook-secret`), idempotent Daraja STK callback handler |
| `POST` | `/api/notifications/process` | Dispatch queued `notification_outbox` rows via configured provider |

## Super Administration (`/api/super-admin`, requires `is_platform_admin = true`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/super-admin/overview?q=` | Platform KPIs, MRR, notification stats, businesses, plans, payments, audit logs, settings |
| `PATCH` | `/api/super-admin/businesses` | Suspend or reactivate tenant organizations |
| `POST/PATCH` | `/api/super-admin/plans` | Create or edit subscription plans & limits |
| `PATCH` | `/api/super-admin/settings` | Update global `platform_settings` |
