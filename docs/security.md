# BarberQ — Security & Privacy Architecture

## 1. Multi-Tenant Isolation

- **Database-Level RLS**: Row Level Security is enabled (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`) on every tenant-owned table.
- **Membership Helper Functions**: PostgreSQL `SECURITY DEFINER` helpers (`public.is_org_member(org_id)`, `public.has_org_role(org_id, roles[])`, `public.is_platform_admin()`) inspect `memberships` and `profiles` using `auth.uid()`.
- **Zero Trust in Client Parameters**: API route handlers never trust `organization_id` or `role` supplied by the browser. The active organization and role are resolved server-side from verified session + `memberships`.
- **Privilege Escalation Prevention**: `profiles.is_platform_admin` cannot be modified by `authenticated` users via RLS or API routes; only platform-level migrations/service-role administration can assign super-admin access.

## 2. Public Ticket & Customer Privacy (Kenya Data Protection Act, 2019)

- **Minimal Data Collection**: Customers joining a queue only provide name, Kenyan phone number (`+254` normalized), service selection, optional barber preference, and explicit communication consent.
- **Sanitized Public Views**: `/queue/[ticket]` uses an unguessable random `public_token` (128-bit hex) and reads through `get_public_ticket_view()`, exposing only the ticket number, shop/branch name, service, barber name, queue position, customers ahead, ETA, and notification status. It **never** exposes phone numbers, customer lists, internal notes, or other customers' data.
- **Consent & Retention**: Every opt-in is recorded in `customer_consents` with timestamp, channel, and policy version. Customers and shop owners have documented data access and account deletion workflows.
- **Compliance Pages**: Dedicated `/privacy` and `/terms` pages tailored to Kenya DPA 2019 and Communications Authority guidelines.

## 3. Application Security Controls

- **Authentication**: Password hashing via `scrypt` (local Postgres mode) / Supabase Auth GoTrue (cloud mode), HTTP-only `SameSite=Lax` signed session cookies, secure password reset flow.
- **Input Validation**: Every API route validates body, query, and params using strict `Zod` schemas.
- **SQL Injection Prevention**: 100% parameterized queries and strongly-typed PostgreSQL functions.
- **IDOR Prevention**: Every resource lookup scopes by authenticated user's verified `organization_id` and branch membership.
- **Rate Limiting**: In-memory / sliding-window server-side rate limiting on auth endpoints, public queue joins, and webhook endpoints.
- **Idempotency**: `idempotency_keys` table protects queue join submissions and M-Pesa payment requests/callbacks against duplicate processing.
- **Webhook Security**: M-Pesa Daraja callbacks verify shared secret / token header and match pending `checkout_request_id` in `mpesa_transactions` before activating subscriptions.
- **Credential Hygiene**: Service role keys, Daraja secrets, Africa's Talking keys, and WhatsApp tokens are strictly server-only (`process.env`), never bundled into `NEXT_PUBLIC_*`, and never committed to git.
- **Audit Logging**: Sensitive operations (role changes, suspensions, queue overrides, plan edits, login failures, payment confirmations) are written to immutable `audit_logs`.

## 4. Verification Matrix

Automated security tests explicitly verify:
1. Cross-tenant `SELECT`, `INSERT`, `UPDATE`, `DELETE` are blocked by PostgreSQL RLS.
2. Normal owners/barbers receive `403 Forbidden` on `/super-admin` and cannot elevate `is_platform_admin`.
3. Public ticket endpoint returns zero PII for the ticket holder or other customers.
4. Duplicate M-Pesa callbacks are idempotent and frontend responses alone cannot activate subscriptions.
