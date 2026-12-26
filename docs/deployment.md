# BarberQ — Production Deployment Guide

## 1. Environments

Maintain separate configurations for **Development**, **Staging**, and **Production**:
- Separate Supabase projects (database, auth, storage, realtime).
- Separate Vercel environments (`Preview` for staging, `Production` for live custom domain).
- Distinct `BARBERQ_SESSION_SECRET`, `MPESA_WEBHOOK_SECRET`, and external API keys per environment.

## 2. Supabase Production Setup

1. Create a Supabase project in the closest region to Kenya (e.g. `eu-west-1` or `af-south-1` if available).
2. Apply version-controlled migrations in order via Supabase CLI or `pnpm db:migrate` against the direct PostgreSQL connection string:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   - `supabase/migrations/0003_queue_engine_rpcs.sql`
3. Never edit the production schema manually outside versioned migrations.
4. Enable Supabase Realtime on `public.queue_tickets`, `public.queues`, and `public.barbers`.
5. Provision the initial BarberQ Super Admin via a controlled SQL step setting `profiles.is_platform_admin = true` for the authorized platform administrator account.

## 3. Vercel Hosting & Environment Variables

Configure these server-only environment variables in Vercel (never expose secrets with `NEXT_PUBLIC_`):

| Variable | Scope | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Server | Supabase pooled/direct Postgres URI |
| `NEXT_PUBLIC_APP_URL` | Public | Production HTTPS URL (e.g. `https://barberq.co.ke`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | Never expose to browser |
| `BARBERQ_SESSION_SECRET` | Server | 32+ byte random hex string |
| `NOTIFICATION_PROVIDER_MODE` | Server | `sandbox_test` until authorized; `multi` for production |
| `ALLOW_LIVE_NOTIFICATIONS` | Server | Keep `false` until sender ID & WhatsApp templates are approved |
| `AFRICAS_TALKING_USERNAME` / `API_KEY` | Server | Kenya SMS credentials |
| `WHATSAPP_CLOUD_ACCESS_TOKEN` / `PHONE_NUMBER_ID` | Server | Meta WhatsApp Cloud credentials |
| `MPESA_ENVIRONMENT` | Server | `sandbox` or `production` |
| `ALLOW_LIVE_MPESA` | Server | Keep `false` until Go-Live approval from Safaricom |
| `MPESA_CONSUMER_KEY` / `SECRET` / `SHORTCODE` / `PASSKEY` | Server | Safaricom Daraja credentials |
| `MPESA_CALLBACK_URL` | Server | `https://barberq.co.ke/api/webhooks/mpesa?token=<secret>` |
| `MPESA_WEBHOOK_SECRET` | Server | Shared callback verification secret |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Optional | Error monitoring |

## 4. Pre-Launch Security & Safety Checklist

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` all pass.
- [ ] Custom domain SSL verified on Vercel.
- [ ] RLS verified across all 30 tables (`tests/security/rls-and-isolation.test.ts`).
- [ ] No real SMS/WhatsApp messages or live M-Pesa charges enabled until explicit business authorization.
- [ ] Database automated daily backups enabled in Supabase.
