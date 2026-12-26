"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CreditCard,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Skeleton } from "@/components/ui/input";
import { formatKES, formatNairobiDateTime } from "@/lib/utils";

interface SuperAdminPayload {
  kpis: {
    total_businesses: number;
    active_businesses: number;
    trial_businesses: number;
    suspended_businesses: number;
    total_branches: number;
    total_barbers: number;
    total_customers: number;
    total_tickets: number;
    failed_payments: number;
    expired_subscriptions: number;
    mrr_kes: number;
    verified_collected_kes: number;
  };
  notificationStats: {
    total: number;
    delivered: number;
    failed: number;
    pending: number;
    total_cost_kes: string;
  };
  businesses: Array<{
    id: string;
    name: string;
    slug: string;
    status: "active" | "trial" | "suspended";
    suspended_reason: string | null;
    email: string | null;
    phone: string | null;
    subscription_status: string | null;
    plan_name: string | null;
    price_kes: number | null;
    branch_count: number;
    barber_count: number;
    ticket_count: number;
    created_at: string;
  }>;
  plans: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    price_kes: number;
    max_branches: number;
    max_barbers: number;
    is_custom: boolean;
    is_active: boolean;
  }>;
  payments: Array<{
    id: string;
    organization_name: string;
    amount_kes: number;
    status: string;
    provider_reference: string | null;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    organization_name: string | null;
    actor_email: string | null;
    ip_address: string | null;
    created_at: string;
  }>;
  settings: Array<{
    key: string;
    value: unknown;
    description: string;
  }>;
}

export default function SuperAdminPage() {
  const [data, setData] = useState<SuperAdminPayload | null>(null);
  const [tab, setTab] = useState<"businesses" | "plans" | "payments" | "system">(
    "businesses"
  );
  const [q, setQ] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planDraft, setPlanDraft] = useState({
    priceKes: 0,
    maxBranches: 1,
    maxBarbers: 1,
  });

  const load = useCallback(async (search = "") => {
    const qs = search ? `?q=${encodeURIComponent(search)}` : "";
    const res = await fetch(`/api/super-admin/overview${qs}`, {
      cache: "no-store",
    });
    if (res.ok) {
      setData(await res.json());
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleBusinessStatus(
    orgId: string,
    nextStatus: "active" | "suspended"
  ) {
    setNotice(null);
    const res = await fetch("/api/super-admin/businesses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: orgId,
        status: nextStatus,
        reason:
          nextStatus === "suspended"
            ? "Suspended via BarberQ Super Admin console"
            : undefined,
      }),
    });
    if (res.ok) {
      setNotice(`Organization updated to ${nextStatus}.`);
      await load(q);
    }
  }

  async function savePlanEdit(planId: string) {
    const res = await fetch("/api/super-admin/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: planId,
        priceKes: Number(planDraft.priceKes),
        maxBranches: Number(planDraft.maxBranches),
        maxBarbers: Number(planDraft.maxBarbers),
      }),
    });
    if (res.ok) {
      setEditingPlanId(null);
      setNotice("Subscription plan limits and pricing updated.");
      await load(q);
    }
  }

  async function toggleMaintenance(currentVal: unknown) {
    const next = !(currentVal === true || currentVal === "true");
    await fetch("/api/super-admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "maintenance_mode", value: next }),
    });
    setNotice(`Platform maintenance mode set to ${String(next)}.`);
    await load(q);
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Platform KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: "Total Businesses",
            value: data.kpis.total_businesses,
            sub: `${data.kpis.active_businesses} active • ${data.kpis.trial_businesses} trial • ${data.kpis.suspended_businesses} suspended`,
          },
          {
            label: "Branches & Barbers",
            value: `${data.kpis.total_branches} / ${data.kpis.total_barbers}`,
            sub: `${data.kpis.total_customers} unique customers`,
          },
          {
            label: "Total Queue Tickets",
            value: data.kpis.total_tickets,
            sub: "Across all tenants",
          },
          {
            label: "Active MRR (KES)",
            value: formatKES(data.kpis.mrr_kes),
            sub: `Verified collected: ${formatKES(
              data.kpis.verified_collected_kes
            )} • ${data.kpis.failed_payments} failed`,
          },
          {
            label: "Notification Delivery",
            value: `${data.notificationStats.delivered}/${data.notificationStats.total}`,
            sub: `Failed: ${data.notificationStats.failed} • Est. cost KES ${data.notificationStats.total_cost_kes}`,
          },
        ].map((kpi) => (
          <Card key={kpi.label} className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-500">
              {kpi.label}
            </p>
            <p className="mt-1 font-heading text-2xl font-extrabold text-forest">
              {kpi.value}
            </p>
            <p className="mt-1 text-[11px] text-charcoal-500">{kpi.sub}</p>
          </Card>
        ))}
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "businesses", label: "Businesses", icon: Building2 },
          { id: "plans", label: "Subscription Plans", icon: CreditCard },
          { id: "payments", label: "Payments Ledger", icon: ShieldCheck },
          { id: "system", label: "Audit Logs & Config", icon: Activity },
        ].map((t) => (
          <Button
            key={t.id}
            variant={tab === t.id ? "default" : "outline"}
            size="sm"
            onClick={() =>
              setTab(t.id as "businesses" | "plans" | "payments" | "system")
            }
          >
            <t.icon className="h-4 w-4" />
            {t.label}
          </Button>
        ))}
      </div>

      {/* TAB 1: BUSINESSES */}
      {tab === "businesses" && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">
              Tenant Barbershops ({data.businesses.length})
            </CardTitle>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" />
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  void load(e.target.value);
                }}
                placeholder="Search business name or slug..."
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-charcoal/10 text-xs uppercase text-charcoal-500">
                <tr>
                  <th className="py-3 pr-4">Business</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Plan</th>
                  <th className="py-3 pr-4">Usage</th>
                  <th className="py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-charcoal/5">
                {data.businesses.map((biz) => (
                  <tr key={biz.id}>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-charcoal">{biz.name}</p>
                      <p className="text-xs text-charcoal-500">
                        {biz.email || biz.slug}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge
                        variant={
                          biz.status === "active"
                            ? "success"
                            : biz.status === "trial"
                              ? "lime"
                              : "danger"
                        }
                      >
                        {biz.status}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <p className="font-semibold text-forest">
                        {biz.plan_name || "None"}
                      </p>
                      <p className="text-charcoal-500">
                        {biz.subscription_status || "—"}
                      </p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-charcoal-600">
                      {biz.branch_count} branch(es) &bull; {biz.barber_count}{" "}
                      barber(s) &bull; {biz.ticket_count} tickets
                    </td>
                    <td className="py-3">
                      {biz.status === "suspended" ? (
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() =>
                            void toggleBusinessStatus(biz.id, "active")
                          }
                        >
                          Reactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() =>
                            void toggleBusinessStatus(biz.id, "suspended")
                          }
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Suspend
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* TAB 2: SUBSCRIPTION PLANS */}
      {tab === "plans" && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {data.plans.map((p) => {
            const editing = editingPlanId === p.id;
            return (
              <Card key={p.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-lg font-bold text-forest">
                    {p.name}
                  </h3>
                  <Badge variant={p.is_active ? "success" : "muted"}>
                    {p.code}
                  </Badge>
                </div>
                {editing ? (
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="font-semibold">Price (KES)</label>
                      <Input
                        type="number"
                        value={planDraft.priceKes}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            priceKes: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="font-semibold">Max Branches</label>
                      <Input
                        type="number"
                        value={planDraft.maxBranches}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            maxBranches: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="font-semibold">Max Barbers</label>
                      <Input
                        type="number"
                        value={planDraft.maxBarbers}
                        onChange={(e) =>
                          setPlanDraft({
                            ...planDraft,
                            maxBarbers: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => void savePlanEdit(p.id)}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingPlanId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="font-heading text-2xl font-extrabold text-charcoal">
                      {p.is_custom ? "Custom" : formatKES(p.price_kes)}
                    </p>
                    <p className="text-xs text-charcoal-500">
                      Max {p.max_branches} branch(es) &bull; Max {p.max_barbers}{" "}
                      barber(s)
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingPlanId(p.id);
                        setPlanDraft({
                          priceKes: p.price_kes,
                          maxBranches: p.max_branches,
                          maxBarbers: p.max_barbers,
                        });
                      }}
                    >
                      Edit Pricing &amp; Limits
                    </Button>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* TAB 3: PAYMENTS */}
      {tab === "payments" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Platform Payments Ledger ({data.payments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.payments.length === 0 ? (
              <p className="text-sm text-charcoal-500">
                No verified or pending M-Pesa subscription payments yet.
              </p>
            ) : (
              data.payments.map((pay) => (
                <div
                  key={pay.id}
                  className="flex items-center justify-between rounded-xl bg-cream p-3.5 text-sm"
                >
                  <div>
                    <p className="font-bold text-charcoal">
                      {pay.organization_name}
                    </p>
                    <p className="text-xs text-charcoal-500">
                      Ref: {pay.provider_reference || "Pending"} &bull;{" "}
                      {formatNairobiDateTime(pay.created_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-heading font-extrabold text-forest">
                      {formatKES(pay.amount_kes)}
                    </p>
                    <Badge
                      variant={
                        pay.status === "succeeded"
                          ? "success"
                          : pay.status === "failed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {pay.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: AUDIT LOGS & SETTINGS */}
      {tab === "system" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">
                Immutable Security &amp; Platform Audit Logs
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-xl border border-charcoal/10 bg-cream/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-forest">
                      {log.action}
                    </span>
                    <span className="ml-2 text-charcoal-600">
                      {log.organization_name || log.entity_type}
                    </span>
                    {log.actor_email && (
                      <span className="ml-2 text-charcoal-400">
                        by {log.actor_email}
                      </span>
                    )}
                  </div>
                  <span className="text-charcoal-400">
                    {formatNairobiDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Settings className="h-5 w-5 text-forest" />
                Platform Settings
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.settings.map((s) => (
                <div
                  key={s.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-bold text-forest">{s.key}</p>
                    <p className="mt-0.5 text-charcoal-500">{s.description}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="outline" className="max-w-[200px] truncate font-mono text-[11px]">
                      {JSON.stringify(s.value)}
                    </Badge>
                    {s.key === "maintenance_mode" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void toggleMaintenance(s.value)}
                      >
                        Toggle
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
