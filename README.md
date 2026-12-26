# BarberQ — Virtual Queue Management SaaS for Kenya

**Tagline:** *Your turn. Your time.*

BarberQ is a multi-tenant virtual queue management SaaS built for barbershops in Kenya (`KES`, `Africa/Nairobi`). Customers join queues online or via in-shop QR codes without installing an app, monitor their live position in real time, and receive approaching-turn notifications. Barbershops unify remote customers and physical walk-ins inside one fair, concurrency-safe queue.

## Architecture & Stack

- **Frontend**: Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS, shadcn/ui conventions, Lucide icons, Manrope + Inter typography.
- **Backend & Database**: PostgreSQL 16 (Supabase-compatible migrations in `supabase/migrations/`), Row Level Security (RLS) on all 30 tables, transactional PL/pgSQL queue engine with `FOR UPDATE` locking, Zod validation, structured server logs.
- **Realtime**: PostgreSQL `LISTEN/NOTIFY` SSE (`/api/realtime/stream`) + Supabase Realtime compatibility.
- **Integrations**: Africa's Talking SMS, WhatsApp Cloud API, Safaricom Daraja M-Pesa STK Push (all with safe sandbox/test modes by default).
- **Testing**: Vitest (unit, DB integration, concurrency, RLS security) and Playwright (end-to-end tests A–M).

## Quick Start (Local Development)

1. Copy environment template:
   ```bash
   cp .env.example .env.local
   ```
2. Start PostgreSQL 16 (Docker):
   ```bash
   docker run -d --name barberq-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=barberq -p 54322:5432 postgres:16-alpine
   ```
3. Install dependencies, run migrations, and seed demo data:
   ```bash
   pnpm install
   pnpm db:migrate
   pnpm db:seed
   ```
4. Launch the application:
   ```bash
   pnpm dev
   ```

### Seeded Development Accounts
- **Super Admin**: `admin@barberq.co.ke` / `BarberQAdmin!2026` → `/super-admin`
- **Demo Shop Owner**: `owner@kilimanisharp.co.ke` / `DemoShop!2026` → `/owner` & `/workspace`

## Running Verification Suites

```bash
pnpm typecheck          # Strict TypeScript check
pnpm lint               # ESLint
pnpm test               # Vitest: unit + DB integration + concurrency + RLS security
pnpm build              # Production Next.js build
pnpm test:e2e           # Playwright E2E suite (Tests A–M)
```

## Documentation

- [Architecture](docs/architecture.md)
- [Database Schema](docs/database.md)
- [Security & Kenya DPA Compliance](docs/security.md)
- [API Reference](docs/api.md)
- [Deployment Guide](docs/deployment.md)
- [Implementation Roadmap](docs/implementation-roadmap.md)
- [Progress Log](docs/progress.md)
