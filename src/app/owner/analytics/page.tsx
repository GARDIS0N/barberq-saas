"use client";

import { useEffect, useState } from "react";
import { BarChart3, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/input";
import { formatKES } from "@/lib/utils";

interface FullAnalytics {
  summary: {
    total_joined: number;
    total_served: number;
    currently_waiting: number;
    total_cancelled: number;
    total_skipped: number;
    virtual_joins: number;
    walk_in_joins: number;
    qr_joins: number;
    avg_wait_minutes: number;
    avg_service_minutes: number;
    abandonment_rate_pct: number;
    no_show_rate_pct: number;
    estimated_service_value_kes: number;
    revenue_note: string;
  };
  popularServices: Array<{
    id: string;
    name: string;
    ticket_count: number;
    completed_count: number;
    estimated_value_kes: number;
  }>;
  barberPerformance: Array<{
    id: string;
    display_name: string;
    completed_services: number;
    avg_service_minutes: number;
    estimated_service_value_kes: number;
    avg_rating: string | null;
  }>;
  dailyTrend: Array<{
    date: string;
    joined: number;
    completed: number;
    avg_wait_minutes: number;
  }>;
  retention: {
    total_customers: number;
    returning_customers: number;
  };
}

export default function OwnerAnalyticsPage() {
  const [range, setRange] = useState("30d");
  const [data, setData] = useState<FullAnalytics | null>(null);

  useEffect(() => {
    fetch(`/api/owner/analytics?range=${range}`)
      .then((r) => r.json())
      .then((d) => setData(d));
  }, [range]);

  if (!data) return <Skeleton className="h-72 w-full" />;

  const maxDaily = Math.max(1, ...data.dailyTrend.map((d) => d.joined));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-extrabold text-forest">
            Business Analytics &amp; Queue Performance
          </h2>
          <p className="text-xs text-charcoal-500">
            {data.summary.revenue_note}
          </p>
        </div>
        <div className="flex gap-2">
          {[
            { id: "today", label: "Daily" },
            { id: "7d", label: "Weekly (7d)" },
            { id: "30d", label: "Monthly (30d)" },
          ].map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                range === r.id
                  ? "bg-forest text-white"
                  : "border border-charcoal/15 bg-white text-charcoal"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Customers Joined",
            value: data.summary.total_joined,
            sub: `Online ${data.summary.virtual_joins} • Walk-in ${data.summary.walk_in_joins} • QR ${data.summary.qr_joins}`,
          },
          {
            label: "Customers Served",
            value: data.summary.total_served,
            sub: `Returning customers: ${data.retention.returning_customers} / ${data.retention.total_customers}`,
          },
          {
            label: "Avg Wait / Service",
            value: `${data.summary.avg_wait_minutes}m / ${data.summary.avg_service_minutes}m`,
            sub: `Abandon ${data.summary.abandonment_rate_pct}% • No-show ${data.summary.no_show_rate_pct}%`,
          },
          {
            label: "Est. Service Value",
            value: formatKES(data.summary.estimated_service_value_kes),
            sub: "Estimated from completed tickets (non-POS)",
          },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-5">
            <p className="text-xs font-semibold uppercase text-charcoal-500">
              {kpi.label}
            </p>
            <p className="mt-1 font-heading text-2xl font-extrabold text-forest">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-charcoal-500">{kpi.sub}</p>
          </Card>
        ))}
      </div>

      {/* Daily Activity Trend Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-5 w-5 text-forest" />
            14-Day Queue Volume &amp; Completion Trend
          </CardTitle>
        </CardHeader>
        <CardContent>
          {data.dailyTrend.length === 0 ? (
            <p className="py-8 text-center text-sm text-charcoal-500">
              Queue volume trends will plot here as tickets are processed.
            </p>
          ) : (
            <div className="flex h-44 items-end gap-3 overflow-x-auto pb-2">
              {data.dailyTrend.map((day) => (
                <div
                  key={day.date}
                  className="flex min-w-[48px] flex-1 flex-col items-center gap-1.5"
                >
                  <span className="text-[11px] font-bold text-forest">
                    {day.completed}/{day.joined}
                  </span>
                  <div className="flex h-28 w-full items-end justify-center gap-1">
                    <div
                      className="w-4 rounded-t-md bg-forest/25"
                      style={{
                        height: `${Math.max(8, (day.joined / maxDaily) * 100)}%`,
                      }}
                      title={`Joined: ${day.joined}`}
                    />
                    <div
                      className="w-4 rounded-t-md bg-forest"
                      style={{
                        height: `${Math.max(8, (day.completed / maxDaily) * 100)}%`,
                      }}
                      title={`Completed: ${day.completed}`}
                    />
                  </div>
                  <span className="text-[10px] text-charcoal-500">
                    {day.date.slice(5)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Services & Barbers Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-5 w-5 text-forest" />
              Most Popular Services
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.popularServices.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl bg-cream p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold text-charcoal">{s.name}</p>
                  <p className="text-xs text-charcoal-500">
                    {s.ticket_count} total requests
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-heading font-extrabold text-forest">
                    {s.completed_count} completed
                  </p>
                  <p className="text-xs text-charcoal-500">
                    Est. {formatKES(s.estimated_value_kes)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Barber Performance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.barberPerformance.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between rounded-xl bg-cream p-3.5 text-sm"
              >
                <div>
                  <p className="font-bold text-charcoal">{b.display_name}</p>
                  <p className="text-xs text-charcoal-500">
                    Avg cut: {b.avg_service_minutes} min
                    {b.avg_rating ? ` • ★ ${b.avg_rating}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-heading font-extrabold text-forest">
                    {b.completed_services} served
                  </p>
                  <p className="text-xs text-charcoal-500">
                    Est. {formatKES(b.estimated_service_value_kes)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
