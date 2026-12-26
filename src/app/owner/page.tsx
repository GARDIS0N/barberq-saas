"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  QrCode,
  Scissors,
  Users,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/input";
import { formatKES } from "@/lib/utils";

interface OverviewBundle {
  analytics: {
    today: {
      joined_today: number;
      served_today: number;
      waiting_now: number;
      estimated_value_today_kes: number;
    };
    summary: {
      total_joined: number;
      total_served: number;
      avg_wait_minutes: number;
      estimated_service_value_kes: number;
      revenue_note: string;
    };
    retention: {
      total_customers: number;
      returning_customers: number;
    };
    notifications: {
      total_notifications: number;
      delivered: number;
      failed: number;
    };
  };
  branches: Array<{
    id: string;
    name: string;
    slug: string;
    town: string;
    queue_status: string;
    barber_count: number;
    service_count: number;
  }>;
  org: {
    organization: { name: string; status: string };
    subscription: {
      plan_name: string;
      status: string;
      max_branches: number;
      max_barbers: number;
    } | null;
  };
}

export default function OwnerOverviewPage() {
  const [bundle, setBundle] = useState<OverviewBundle | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/owner/analytics?range=30d").then((r) => r.json()),
      fetch("/api/owner/branches").then((r) => r.json()),
      fetch("/api/owner/organization").then((r) => r.json()),
    ]).then(([analytics, branchesData, org]) => {
      setBundle({
        analytics,
        branches: branchesData.branches || [],
        org,
      });
    });
  }, []);

  if (!bundle) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const primaryBranch = bundle.branches[0];
  const totalBarbers = bundle.branches.reduce((s, b) => s + b.barber_count, 0);
  const totalServices = bundle.branches.reduce((s, b) => s + b.service_count, 0);
  const sub = bundle.org.subscription;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-forest p-6 text-cream shadow-card sm:flex-row sm:items-center sm:p-7">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="lime">
              {sub ? `${sub.plan_name} • ${sub.status}` : "Active"}
            </Badge>
            <span className="text-xs text-cream/70">
              {bundle.branches.length}{" "}
              {bundle.branches.length === 1 ? "branch" : "branches"} &bull;{" "}
              {totalBarbers} {totalBarbers === 1 ? "barber" : "barbers"}
            </span>
          </div>
          <h2 className="font-heading text-2xl font-extrabold text-white">
            {bundle.org.organization?.name}
          </h2>
          <p className="text-xs text-cream/75">
            {bundle.analytics.summary.revenue_note}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/workspace">
            <Button variant="lime">
              Open Barber Workspace
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          {primaryBranch && (
            <Link href={`/shops/${primaryBranch.slug}`}>
              <Button
                variant="outline"
                className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                Public Page
                <ExternalLink className="h-4 w-4" />
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Onboarding Readiness Checklist (shown until barbers & services exist) */}
      {(totalBarbers === 0 || totalServices === 0) && (
        <Card className="border-2 border-limebrand-400 bg-limebrand-50/40">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-forest">
              Complete your barbershop setup to start taking live tickets
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            {[
              {
                done: bundle.branches.length > 0,
                label: "1. Branch & Queue created",
                href: "/owner/branches",
              },
              {
                done: totalBarbers > 0,
                label: "2. Add your barbers",
                href: "/owner/barbers",
              },
              {
                done: totalServices > 0,
                label: "3. Configure services (KES)",
                href: "/owner/services",
              },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-between rounded-xl border border-forest/15 bg-white p-3.5 text-sm font-semibold text-charcoal hover:border-forest"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      item.done ? "text-emerald-600" : "text-charcoal-300"
                    }`}
                  />
                  {item.label}
                </span>
                <ArrowRight className="h-4 w-4 text-forest" />
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Today's Real KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Today's Customers Joined",
            value: bundle.analytics.today.joined_today,
            sub: `${bundle.analytics.today.waiting_now} currently waiting`,
          },
          {
            label: "Served Today",
            value: bundle.analytics.today.served_today,
            sub: `${bundle.analytics.summary.total_served} in last 30 days`,
          },
          {
            label: "Average Waiting Time",
            value: `${bundle.analytics.summary.avg_wait_minutes} min`,
            sub: "Real measured wait (30d)",
          },
          {
            label: "Est. Service Value (Today)",
            value: formatKES(bundle.analytics.today.estimated_value_today_kes),
            sub: `30d est.: ${formatKES(
              bundle.analytics.summary.estimated_service_value_kes
            )}`,
          },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-charcoal-500">
              {kpi.label}
            </p>
            <p className="mt-1.5 font-heading text-3xl font-extrabold text-forest">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-charcoal-500">{kpi.sub}</p>
          </Card>
        ))}
      </div>

      {/* Quick Action Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: QrCode,
            title: "Branches & QR Codes",
            desc: `${bundle.branches.length} active branch(es) ready for check-in`,
            href: "/owner/branches",
          },
          {
            icon: Users,
            title: "Barber Roster",
            desc: `${totalBarbers} barber(s) across your branches`,
            href: "/owner/barbers",
          },
          {
            icon: Scissors,
            title: "Service Catalog",
            desc: `${totalServices} active grooming service(s) in KES`,
            href: "/owner/services",
          },
          {
            icon: BarChart3,
            title: "Analytics & Retention",
            desc: `${bundle.analytics.retention.returning_customers} returning of ${bundle.analytics.retention.total_customers} customers`,
            href: "/owner/analytics",
          },
        ].map((card) => (
          <Link key={card.title} href={card.href}>
            <Card className="h-full p-5 transition-all hover:border-forest/40 hover:shadow-elevated">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-50 text-forest">
                <card.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-heading text-base font-bold text-charcoal">
                {card.title}
              </h3>
              <p className="mt-1 text-xs text-charcoal-500">{card.desc}</p>
            </Card>
          </Link>
        ))}
      </div>

      {/* Subscription & Notifications Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-forest" />
                Subscription Status
              </span>
              <Link href="/owner/billing">
                <Button size="sm" variant="outline">
                  Manage Billing
                </Button>
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-charcoal-500">Current Plan</span>
              <span className="font-bold text-forest">
                {sub?.plan_name ?? "Trial"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-charcoal-500">Branches Used</span>
              <span className="font-semibold">
                {bundle.branches.length} / {sub?.max_branches ?? 1}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-charcoal-500">Barbers Used</span>
              <span className="font-semibold">
                {totalBarbers} / {sub?.max_barbers ?? 5}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Notification Delivery (30 Days)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-cream p-3">
              <p className="text-[11px] uppercase text-charcoal-500">Total</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-forest">
                {bundle.analytics.notifications.total_notifications}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-[11px] uppercase text-emerald-700">Delivered</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-emerald-800">
                {bundle.analytics.notifications.delivered}
              </p>
            </div>
            <div className="rounded-xl bg-red-50 p-3">
              <p className="text-[11px] uppercase text-red-700">Failed</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-red-700">
                {bundle.analytics.notifications.failed}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
