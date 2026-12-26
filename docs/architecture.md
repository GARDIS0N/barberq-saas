# BarberQ — System Architecture

## 1. Overview

BarberQ is a multi-tenant virtual queue management SaaS built for barbershops in Kenya (`KES`, `Africa/Nairobi`). It follows a **modular monolith** architecture using **Next.js App Router (TypeScript strict mode)** and **Supabase (PostgreSQL 16, Auth, Realtime, Storage)**, designed for deployment on **Vercel**.

The system unifies four experiences on one backend and one design system:

| Surface | Route Prefix | Primary Users | Core Goal |
| --- | --- | --- | --- |
| Public & Customer Portal | `/`, `/explore`, `/shops/[slug]`, `/queue/[ticket]` | Walk-in & remote customers | Discover barbershops, join queues without an account, track live position |
| Barber Workspace | `/workspace/*` | Barbers, receptionists | Tablet-first live queue operations, walk-in intake, service timing |
| Shop Owner / Manager Dashboard | `/owner/*` | Owners, branch managers | Multi-branch setup, staff, services, queue policy, analytics, M-Pesa billing |
| BarberQ Super Administration | `/super-admin/*` | Authorized BarberQ platform admins | Tenant lifecycle, subscription plans, payments, notification & audit monitoring |

## 2. Modular Monolith Layers

```
src/
├── app/                      # Next.js App Router pages, layouts & REST API Route Handlers
│   ├── (public)/             # Marketing, explore, shop profiles, booking, digital tickets
│   ├── (auth)/               # Login, register, forgot password, onboarding
│   ├── workspace/            # Tablet-first barber & receptionist workspace
│   ├── owner/                # Business owner & branch manager dashboard
│   ├── super-admin/          # Platform super-administration
│   └── api/                  # Zod-validated, tenant-authorized server API routes
├── components/
│   ├── ui/                   # Design system primitives (shadcn/ui conventions + BarberQ tokens)
│   ├── layout/               # Public navbar, footer, workspace/owner/admin shells
│   ├── queue/                # Live ticket card, queue controls, QR code generator, ETA badge
│   └── charts/               # Clean analytics visualizations (no fabricated metrics)
├── lib/
│   ├── db/                   # PostgreSQL client, RLS-scoped transaction runner, Supabase adapter
│   ├── auth/                 # Server session verification, RBAC, super-admin guard
│   ├── queue/                # Queue state machine, ETA estimation, Kenyan phone normalization
│   ├── notifications/        # Provider-independent outbox & adapters (Test, Africa's Talking, WhatsApp Cloud)
│   ├── billing/              # Plan limits, subscription lifecycle, Safaricom Daraja STK Push adapter
│   ├── security/             # Rate limiter, idempotency, webhook signature verification, audit logger
│   └── realtime/             # Supabase Realtime + PostgreSQL LISTEN/NOTIFY SSE bridge
└── types/                    # Strict domain & database TypeScript interfaces
```

## 3. Core Architectural Decisions

### 3.1 Transactional PostgreSQL Queue Engine
- All queue mutations (`join`, `call_next`, `start_service`, `complete_service`, `skip`, `recall`, `cancel`, `reassign`, `pause`, `resume`) execute inside PostgreSQL `SECURITY DEFINER` transactional RPC functions with `SELECT ... FOR UPDATE` row-level locking on `queues` and `branch_sequences`.
- Two concurrent barbers calling next can never claim the same ticket.
- Online customers and physical walk-ins enter through the exact same `join_queue_atomic` RPC, drawing from the same daily per-branch sequential ticket counter (`branch_sequences`) and FIFO fairness rules.
- Every state transition is validated against an explicit transition matrix and appends an immutable row to `queue_events`.

### 3.2 Dual-Compatible Supabase / Local PostgreSQL Runtime
- All schema migrations, RLS policies, indexes, triggers, and PL/pgSQL functions live in `supabase/migrations/`.
- When `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured, BarberQ connects to Supabase Auth, PostgREST, Realtime, and Storage.
- When running against standalone local PostgreSQL (`DATABASE_URL` in dev/CI without remote Supabase credentials), the server runs queries inside `BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub = '<user_id>'; ... COMMIT;` so **exact Supabase RLS policies are enforced identically** in local development and automated tests.
- Realtime broadcasts use Supabase Realtime channels in cloud mode and PostgreSQL `LISTEN/NOTIFY` over Server-Sent Events (`/api/realtime/stream`) in standalone mode, with automatic reconnect and full state resynchronization.

### 3.3 Dynamic Waiting-Time Estimation
Waiting times are computed per ticket using:
1. Remaining time on active `in_service` tickets for eligible barbers (`max(3 min, duration - elapsed)`).
2. Exact service durations of waiting/called tickets ahead in the eligible pool (preferred barber vs any-available barber).
3. Number of currently `available` / `busy` (not `off_duty` / `on_break`) barbers qualified via `barber_services`.
4. Historical median/average duration per `(branch_id, service_id)` once at least 5 completed tickets exist, blended with configured duration.

### 3.4 Provider-Independent Notifications & Payments
- **Notifications**: Mutations atomically write into `notification_outbox` with unique deduplication keys. A background/API processor dispatches via pluggable adapters (`sandbox_test`, `africas_talking_sms`, `whatsapp_cloud`) and records `notification_attempts`. SMS delivery failure never auto-skips a customer.
- **Payments (M-Pesa Daraja)**: Subscription upgrades initiate STK Push via `DarajaProvider` (sandbox-ready when credentials are absent). Subscription activation occurs **only** via verified backend callbacks (`/api/webhooks/mpesa`) protected by idempotency keys — never from frontend responses.

### 3.5 Brand & Visual System
- Forest Green `#123B2A`, Lime `#D6F36A`, Cream `#F8F8F4`, Charcoal `#202820`, White `#FFFFFF`.
- Headings in **Manrope**, body in **Inter**, Lucide icons, strict WCAG AA contrast.
- Mobile-first for customers (zero app install), tablet-first large touch targets for barbers, data-dense clarity for owners and super-admins.
