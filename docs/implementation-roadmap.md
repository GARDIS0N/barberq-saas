# BarberQ — Implementation Roadmap

## Phase Breakdown

| Phase | Scope | Validation Gate |
| --- | --- | --- |
| **Phase 0** | Workspace audit, PostgreSQL setup, architecture/database/security/roadmap/progress docs | Docs created, Postgres healthy |
| **Phase 1** | Next.js App Router (TS strict), Tailwind CSS, shadcn/ui primitives, BarberQ brand tokens, Manrope/Inter fonts, Supabase/PostgreSQL schema migrations (all 30 tables + RLS + RPCs) | `tsc`, `lint`, migrations apply cleanly, seed plans loaded |
| **Phase 2** | Auth (`/login`, `/register`, `/forgot-password`), session management, Organization onboarding wizard, strict multi-tenant RLS & server RBAC | Cross-tenant isolation tests pass |
| **Phase 3** | Branch management, Barbers & shifts, Services & pricing (KES), Operating hours & closures, QR code generation | CRUD API + UI verified |
| **Phase 4** | Atomic PostgreSQL queue engine, FIFO fairness, dynamic waiting-time estimator, ticket state machine, approaching-turn triggers | Unit + DB concurrency tests pass |
| **Phase 5** | Public website (`/`, `/pricing`, `/about`, `/contact`, `/explore`, `/shops/[slug]`, `/shops/[slug]/join`, `/queue/[ticket]`, `/privacy`, `/terms`) + live Realtime updates + reviews | Mobile/desktop browser check + live ticket updates verified |
| **Phase 6** | Tablet-first Barber Workspace (`/workspace`, `/workspace/queue`, `/workspace/customers`, `/workspace/services`, `/workspace/schedule`, `/workspace/reports`, `/workspace/settings`) + walk-in intake + full action bar | Every queue button verified end-to-end |
| **Phase 7** | Provider-independent Notification Outbox (Test provider, Africa's Talking SMS, WhatsApp Cloud API) + consent enforcement + delivery tracking | Approaching-turn notifications verified via test provider |
| **Phase 8** | Owner Dashboard (`/owner/*`): business overview, analytics (distinguishing recorded revenue vs estimated service value), branch/barber/service/queue/customer management, subscriptions & plan limits | Real metrics from DB, plan limits enforced |
| **Phase 9** | Safaricom Daraja M-Pesa STK Push integration (sandbox-ready abstraction, idempotent backend callback verification, invoices, payments ledger) | Callback verification & idempotency tests pass |
| **Phase 10** | Super-Admin Platform (`/super-admin/*`): platform KPIs, business suspension/reactivation, subscription plans management, audit logs, notification monitoring, platform settings | Super-admin authorization & privilege escalation tests pass |
| **Phase 11** | Full security audit, Vitest unit/integration/concurrency/RLS suite, Playwright E2E suite (Tests A–M), production build, visual inspection across mobile/tablet/desktop, final docs | 100% green test suite, clean `next build`, verified UI |
