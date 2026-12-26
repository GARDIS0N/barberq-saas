"use client";

import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/input";
import { formatKES } from "@/lib/utils";

interface AnalyticsData {
  summary: {
    total_joined: number;
    total_served: number;
    avg_wait_minutes: number;
    avg_service_minutes: number;
    abandonment_rate_pct: number;
    no_show_rate_pct: number;
    estimated_service_value_kes: number;
    revenue_note: string;
  };
  barberPerformance: Array<{
    id: string;
    display_name: string;
    completed_services: number;
    avg_service_minutes: number;
    estimated_service_value_kes: number;
    avg_rating: string | null;
  }>;
  popularServices: Array<{
    id: string;
    name: string;
    completed_count: number;
    ticket_count: number;
    estimated_value_kes: number;
  }>;
}

export default function WorkspaceReportsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [range, setRange] = useState("7d");

  useEffect(() => {
    fetch(`/api/owner/analytics?range=${range}`)
      .then((r) => r.json())
      .then((d) => setData(d));
  }, [range]);

  if (!data) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-extrabold text-forest">
            Operations Reports
          </h2>
          <p className="text-sm text-charcoal-500">{data.summary.revenue_note}</p>
        </div>
        <div className="flex gap-2">
          {[
            { id: "today", label: "Today" },
            { id: "7d", label: "7 Days" },
            { id: "30d", label: "30 Days" },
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Customers Joined", value: data.summary.total_joined },
          { label: "Services Completed", value: data.summary.total_served },
          { label: "Avg Wait Time", value: `${data.summary.avg_wait_minutes} min` },
          {
            label: "Est. Service Value",
            value: formatKES(data.summary.estimated_service_value_kes),
          },
        ].map((card) => (
          <Card key={card.label} className="p-5">
            <p className="text-xs font-semibold uppercase text-charcoal-500">
              {card.label}
            </p>
            <p className="mt-1 font-heading text-2xl font-extrabold text-forest">
              {card.value}
            </p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-5 w-5 text-forest" />
              Barber Performance
            </CardTitle>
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
                    Avg duration: {b.avg_service_minutes}m
                    {b.avg_rating ? ` • Rating: ${b.avg_rating}/5` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-heading font-extrabold text-forest">
                    {b.completed_services} cuts
                  </p>
                  <p className="text-xs text-charcoal-500">
                    Est. {formatKES(b.estimated_service_value_kes)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Service Popularity</CardTitle>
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
      </div>
    </div>
  );
}
