import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Check,
  Clock,
  QrCode,
  Scissors,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { withServiceDb } from "@/lib/db/pool";
import { cn, formatKES } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function getLandingData() {
  return withServiceDb(async (client) => {
    const [plansRes, featuredShopsRes] = await Promise.all([
      client.query<{
        id: string;
        code: string;
        name: string;
        description: string;
        price_kes: number;
        max_branches: number;
        max_barbers: number;
        is_custom: boolean;
        features: string[];
      }>(
        `SELECT id, code, name, description, price_kes, max_branches, max_barbers, is_custom, features
         FROM public.subscription_plans
         WHERE is_active = true
         ORDER BY sort_order ASC`
      ),
      client.query<{
        slug: string;
        branch_name: string;
        town: string;
        area: string;
        queue_status: string;
        waiting_count: number;
      }>(
        `SELECT b.slug, b.name AS branch_name, b.town, b.area,
                COALESCE(q.status, 'closed') AS queue_status,
                (SELECT COUNT(*)::int FROM public.queue_tickets qt WHERE qt.branch_id = b.id AND qt.status IN ('waiting', 'notified')) AS waiting_count
         FROM public.branches b
         JOIN public.organizations o ON o.id = b.organization_id
         LEFT JOIN public.queues q ON q.branch_id = b.id
         WHERE b.is_active = true AND b.is_public = true AND b.deleted_at IS NULL
           AND o.status IN ('active', 'trial') AND o.deleted_at IS NULL
         ORDER BY b.created_at ASC
         LIMIT 3`
      ),
    ]);

    return {
      plans: plansRes.rows,
      featuredShops: featuredShopsRes.rows,
    };
  });
}

const FAQS = [
  {
    q: "Do customers need to download a mobile app?",
    a: "No. Customers join queues directly in their mobile browser or by scanning a shop's QR code, and track their live ticket link without creating an account.",
  },
  {
    q: "How do walk-in customers and online customers share the same queue?",
    a: "Walk-in clients added by reception or a barber draw from the exact same daily sequential counter and FIFO rules as remote customers—no one is treated as second-class.",
  },
  {
    q: "What happens if an SMS notification is delayed?",
    a: "BarberQ never automatically skips a customer simply because an SMS failed. Customers can always watch their live ticket page, and barbers use an arrival grace period before marking a no-show.",
  },
  {
    q: "How do barbershops pay for their BarberQ subscription?",
    a: "Barbershops start with a 14-day free trial and can subscribe monthly in Kenyan Shillings (KES) via Safaricom M-Pesa STK Push.",
  },
];

export default async function HomePage() {
  const { plans, featuredShops } = await getLandingData();

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />

      <main className="flex-1">
        {/* 1. HERO SECTION */}
        <section className="border-b border-charcoal/10 bg-cream py-14 sm:py-20 lg:py-24">
          <div className="bq-container grid items-center gap-12 lg:grid-cols-12">
            <div className="space-y-7 lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-forest/15 bg-white px-3.5 py-1.5 text-xs font-semibold text-forest shadow-sm">
                <Scissors className="h-3.5 w-3.5" />
                <span>Built for Kenyan barbershops &bull; Virtual &amp; walk-in queues</span>
              </div>

              <h1 className="font-heading text-4xl font-extrabold leading-[1.08] tracking-tight text-forest sm:text-5xl lg:text-[3.5rem]">
                Your haircut. Without the waiting.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-charcoal-600 sm:text-lg">
                Join your barber&apos;s queue online, track your place in real time, and
                get notified when it&apos;s your turn. One synchronized queue for remote
                customers and physical walk-ins.
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/explore"
                  className={cn(
                    buttonVariants({ variant: "default", size: "xl" }),
                    "w-full sm:w-auto"
                  )}
                >
                  Find a Barbershop
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "xl" }),
                    "w-full sm:w-auto"
                  )}
                >
                  Register Your Barbershop
                </Link>
              </div>

              {featuredShops.length > 0 && (
                <div className="pt-2">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-charcoal-500">
                    Live demo queues active right now
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {featuredShops.map((shop) => (
                      <Link
                        key={shop.slug}
                        href={`/shops/${shop.slug}`}
                        className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-charcoal/10 bg-white px-3 py-2 text-xs font-medium text-charcoal transition-colors hover:border-forest/40 hover:bg-forest-50"
                      >
                        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                        <span className="font-semibold">{shop.branch_name}</span>
                        <span className="whitespace-nowrap text-charcoal-400">
                          &bull; {shop.town}
                        </span>
                        <span className="whitespace-nowrap rounded-md bg-cream-200 px-1.5 py-0.5 text-[11px] font-semibold text-forest">
                          {shop.waiting_count} waiting
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="relative overflow-hidden rounded-3xl border border-charcoal/10 bg-forest shadow-elevated">
                <img
                  src="/images/hero-shop.jpg"
                  alt="Modern sunlit Kenyan barbershop interior with forest green accent wall and leather barber chairs"
                  className="aspect-[16/11] w-full object-cover"
                />
                <div className="grid gap-3 bg-forest p-5 text-cream sm:grid-cols-3 sm:p-6">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-limebrand">
                      Live Queue Ticket
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-white">
                      Q-014
                    </p>
                    <p className="text-xs text-cream/70">Skin Fade &bull; 30 min</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-limebrand">
                      Position
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-white">
                      2 ahead
                    </p>
                    <p className="text-xs text-cream/70">Dynamic ETA ~18 min</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-limebrand">
                      Alert Policy
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-white">
                      3 &amp; 1 ahead
                    </p>
                    <p className="text-xs text-cream/70">SMS / WhatsApp ready</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. HOW BARBERQ WORKS */}
        <section className="py-16 sm:py-20">
          <div className="bq-container">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
                How BarberQ Works
              </p>
              <h2 className="font-heading text-3xl font-extrabold text-forest sm:text-4xl">
                Three steps from your phone to the chair.
              </h2>
              <p className="text-charcoal-600">
                No waiting benches packed for two hours. Customers check in from home,
                the office, or by scanning the branch QR code at the door.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  step: "01",
                  icon: Smartphone,
                  title: "Pick a barbershop & service",
                  body: "Browse open Kenyan barbershops, compare live waiting times, choose your service and preferred barber—or pick any available chair.",
                },
                {
                  step: "02",
                  icon: Clock,
                  title: "Track your place in real time",
                  body: "Receive an instant digital ticket like Q-008. Watch your queue position and dynamic estimated wait update live as barbers finish cuts.",
                },
                {
                  step: "03",
                  icon: Bell,
                  title: "Arrive right on time",
                  body: "Get approaching-turn alerts when three people and then one person remain ahead, so you walk in right when your barber calls your ticket.",
                },
              ].map((item) => (
                <Card key={item.step} className="flex flex-col justify-between p-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-50 text-forest">
                        <item.icon className="h-5 w-5" />
                      </span>
                      <span className="font-heading text-sm font-bold text-charcoal-400">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="font-heading text-xl font-bold text-charcoal">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-charcoal-600">
                      {item.body}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* 3. CUSTOMER & BARBERSHOP OWNER BENEFITS */}
        <section className="border-y border-charcoal/10 bg-white py-16 sm:py-20">
          <div className="bq-container grid gap-10 lg:grid-cols-2">
            {/* Customer benefits */}
            <div className="rounded-3xl border border-charcoal/10 bg-cream p-8 sm:p-10">
              <Badge variant="lime" className="mb-4">
                For Customers
              </Badge>
              <h2 className="font-heading text-2xl font-extrabold text-forest sm:text-3xl">
                Reclaim your Saturday mornings.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-charcoal-600">
                Join from any mobile browser—zero app downloads, zero passwords required.
              </p>
              <ul className="mt-6 space-y-3.5 text-sm text-charcoal-700">
                {[
                  "See real waiting counts and dynamic ETAs before leaving home",
                  "Choose your favourite barber or take the next available chair",
                  "Scan the shop QR code on arrival if you are a walk-in",
                  "Cancel your spot in one tap if your plans change",
                  "Private digital tickets—your phone number is never shown publicly",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest text-limebrand">
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <Link href="/explore">
                  <Button variant="default">
                    Explore Barbershops
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>

            {/* Owner benefits */}
            <div className="rounded-3xl border border-forest-600/20 bg-forest p-8 text-cream sm:p-10">
              <Badge variant="lime" className="mb-4">
                For Barbershop Owners &amp; Barbers
              </Badge>
              <h2 className="font-heading text-2xl font-extrabold text-white sm:text-3xl">
                Run every chair with calm operational clarity.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-cream/80">
                Unify online joins, QR check-ins, and physical walk-ins inside one
                tablet-first workspace built for fast-moving shops.
              </p>
              <ul className="mt-6 space-y-3.5 text-sm text-cream/90">
                {[
                  "One fair FIFO queue for online customers and physical walk-ins",
                  "Concurrency-safe Call Next—two barbers can never claim the same ticket",
                  "Pause/resume queues, manage breaks, skip/recall no-shows, and reassign chairs",
                  "Multi-branch management, service catalog in KES, and real wait-time analytics",
                  "M-Pesa subscription billing and strict multi-tenant data isolation",
                ].map((point) => (
                  <li key={point} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-limebrand text-forest">
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <Link href="/register">
                  <Button variant="lime">
                    Start 14-Day Free Trial
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 4. PRODUCT INTERFACE PREVIEWS */}
        <section className="py-16 sm:py-20">
          <div className="bq-container">
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
                  Four Integrated Experiences
                </p>
                <h2 className="font-heading text-3xl font-extrabold text-forest sm:text-4xl">
                  Designed for phones, shop tablets, and owner laptops.
                </h2>
                <p className="text-sm leading-relaxed text-charcoal-600">
                  Every surface shares one transactional PostgreSQL queue engine and live
                  realtime layer. Changes made by a barber appear on a customer&apos;s
                  ticket within seconds.
                </p>

                <div className="grid gap-3 pt-2">
                  {[
                    {
                      icon: QrCode,
                      title: "Customer Portal & Live Ticket",
                      desc: "Search shops, scan QR codes, monitor live position, cancel or review.",
                    },
                    {
                      icon: Users,
                      title: "Tablet-First Barber Workspace",
                      desc: "Call Next, Start/Complete service timer, Walk-in intake, and break status.",
                    },
                    {
                      icon: Store,
                      title: "Owner Dashboard & Analytics",
                      desc: "Branches, staff, services (KES), wait trends, and M-Pesa billing.",
                    },
                    {
                      icon: ShieldCheck,
                      title: "Protected Super Administration",
                      desc: "Tenant governance, configurable plans, payment ledger, and audit logs.",
                    },
                  ].map((item) => (
                    <div
                      key={item.title}
                      className="flex items-start gap-3.5 rounded-2xl border border-charcoal/10 bg-white p-4"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-50 text-forest">
                        <item.icon className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="font-heading text-sm font-bold text-charcoal">
                          {item.title}
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-charcoal-500">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="overflow-hidden rounded-3xl border border-charcoal/10 bg-white shadow-elevated">
                  <div className="flex items-center justify-between border-b border-charcoal/10 bg-forest px-5 py-3.5 text-white">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-limebrand" />
                      <span className="font-heading text-sm font-bold">
                        BarberQ Live Workspace Preview
                      </span>
                    </div>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-limebrand">
                      Synchronized Queue
                    </span>
                  </div>
                  <div className="grid gap-0 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <img
                        src="/images/craft-fade.jpg"
                        alt="Kenyan barber giving a precision fade haircut in a modern Nairobi barbershop"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex flex-col justify-between gap-4 p-6 sm:col-span-6">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-400">
                          Unified Fair Queue
                        </p>
                        <div className="mt-3 space-y-2.5">
                          {[
                            { num: "Q-001", src: "Virtual", svc: "Executive Skin Fade", st: "In Service" },
                            { num: "Q-002", src: "Walk-in", svc: "Classic Haircut", st: "Called" },
                            { num: "Q-003", src: "QR Code", svc: "Beard Trim", st: "Waiting" },
                          ].map((row) => (
                            <div
                              key={row.num}
                              className="flex items-center justify-between rounded-xl border border-charcoal/10 bg-cream px-3.5 py-2.5"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-heading text-sm font-extrabold text-forest">
                                    {row.num}
                                  </span>
                                  <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-charcoal-500 border border-charcoal/10">
                                    {row.src}
                                  </span>
                                </div>
                                <p className="text-xs text-charcoal-600">{row.svc}</p>
                              </div>
                              <Badge
                                variant={
                                  row.st === "In Service"
                                    ? "default"
                                    : row.st === "Called"
                                      ? "lime"
                                      : "muted"
                                }
                              >
                                {row.st}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                      <Link href="/register">
                        <Button variant="default" className="w-full">
                          Launch Your Shop Queue
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. PRICING PREVIEW */}
        <section className="border-y border-charcoal/10 bg-white py-16 sm:py-20">
          <div className="bq-container">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
                  Simple Kenyan Shilling Pricing
                </p>
                <h2 className="font-heading text-3xl font-extrabold text-forest sm:text-4xl">
                  Plans built to grow with your chairs.
                </h2>
                <p className="text-sm text-charcoal-600">
                  Every new barbershop starts with a 14-day free trial. Renew seamlessly
                  with M-Pesa STK Push.
                </p>
              </div>
              <Link href="/pricing">
                <Button variant="outline">Compare Full Plans</Button>
              </Link>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              {plans.map((plan) => {
                const featured = plan.code === "growth";
                return (
                  <Card
                    key={plan.id}
                    className={
                      featured
                        ? "flex flex-col justify-between border-2 border-forest bg-forest text-cream shadow-elevated"
                        : "flex flex-col justify-between"
                    }
                  >
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className={featured ? "text-white" : undefined}>
                          {plan.name}
                        </CardTitle>
                        {featured && <Badge variant="lime">Popular</Badge>}
                      </div>
                      <div className="pt-3">
                        <span
                          className={`font-heading text-3xl font-extrabold ${
                            featured ? "text-limebrand" : "text-forest"
                          }`}
                        >
                          {plan.is_custom ? "Custom" : formatKES(plan.price_kes)}
                        </span>
                        {!plan.is_custom && (
                          <span
                            className={`text-xs ${
                              featured ? "text-cream/70" : "text-charcoal-500"
                            }`}
                          >
                            {" "}
                            / month
                          </span>
                        )}
                      </div>
                      <p
                        className={`pt-2 text-xs leading-relaxed ${
                          featured ? "text-cream/80" : "text-charcoal-500"
                        }`}
                      >
                        {plan.description}
                      </p>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col justify-between space-y-6">
                      <ul className="space-y-2.5 text-xs">
                        {(Array.isArray(plan.features) ? plan.features : []).map(
                          (f) => (
                            <li key={f} className="flex items-start gap-2">
                              <Check
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  featured ? "text-limebrand" : "text-forest"
                                }`}
                              />
                              <span>{f}</span>
                            </li>
                          )
                        )}
                      </ul>
                      <Link href={plan.is_custom ? "/contact" : "/register"}>
                        <Button
                          variant={featured ? "lime" : "outline"}
                          className="w-full"
                        >
                          {plan.is_custom ? "Contact Sales" : "Start Free Trial"}
                        </Button>
                      </Link>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. FAQ */}
        <section className="py-16 sm:py-20">
          <div className="bq-container">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
                Frequently Asked Questions
              </p>
              <h2 className="font-heading text-3xl font-extrabold text-forest">
                Clear answers before you open your queue.
              </h2>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-2">
              {FAQS.map((item) => (
                <Card key={item.q} className="p-6">
                  <h3 className="font-heading text-base font-bold text-charcoal">
                    {item.q}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-charcoal-600">
                    {item.a}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
