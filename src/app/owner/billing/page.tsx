"use client";

import { useEffect, useState } from "react";
import { Check, CreditCard, ShieldCheck, Smartphone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { formatKES, formatNairobiDateTime } from "@/lib/utils";

interface BillingData {
  organization: { name: string; status: string };
  subscription: {
    id: string;
    plan_code: string;
    plan_name: string;
    price_kes: number;
    status: string;
    max_branches: number;
    max_barbers: number;
    current_period_end: string;
    cancel_at_period_end: boolean;
  } | null;
  plans: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    price_kes: number;
    max_branches: number;
    max_barbers: number;
    is_custom: boolean;
    features: string[];
  }>;
  invoices: Array<{
    id: string;
    invoice_number: string;
    amount_kes: number;
    status: string;
    created_at: string;
    paid_at: string | null;
  }>;
  payments: Array<{
    id: string;
    amount_kes: number;
    provider: string;
    provider_reference: string | null;
    phone_e164: string | null;
    status: string;
    created_at: string;
  }>;
}

export default function OwnerBillingPage() {
  const [data, setData] = useState<BillingData | null>(null);
  const [selectedPlan, setSelectedPlan] = useState("growth");
  const [mpesaPhone, setMpesaPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/owner/organization");
    if (res.ok) {
      const json = (await res.json()) as BillingData;
      setData(json);
      if (json.subscription?.plan_code) {
        setSelectedPlan(json.subscription.plan_code);
      }
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleStkPush(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/billing/stk-push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": `stk-${selectedPlan}-${Date.now()}`,
        },
        body: JSON.stringify({ planCode: selectedPlan, phone: mpesaPhone }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not initiate M-Pesa STK Push");
        return;
      }
      setNotice(
        `${json.payment.message} CheckoutRequestID: ${json.payment.checkoutRequestId} (Invoice ${json.payment.invoiceNumber}).`
      );
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleRenewal() {
    if (!data?.subscription) return;
    const action = data.subscription.cancel_at_period_end
      ? "resume_renewal"
      : "cancel_at_period_end";
    await fetch("/api/owner/billing/subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await load();
  }

  if (!data) {
    return (
      <Card className="p-6 text-sm text-charcoal-500">
        Loading subscription &amp; M-Pesa billing...
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Subscription &amp; M-Pesa Billing
        </h2>
        <p className="text-sm text-charcoal-500">
          Powered by Safaricom Daraja STK Push. Subscriptions activate strictly
          after verified backend M-Pesa callbacks.
        </p>
      </div>

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Current Subscription Card */}
      {data.subscription && (
        <Card className="border-forest/20 bg-forest text-cream">
          <CardContent className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="lime">{data.subscription.status.toUpperCase()}</Badge>
                {data.subscription.cancel_at_period_end && (
                  <Badge variant="warning">Cancels at Period End</Badge>
                )}
              </div>
              <h3 className="font-heading text-2xl font-extrabold text-white">
                {data.subscription.plan_name} Plan —{" "}
                {formatKES(data.subscription.price_kes)}/mo
              </h3>
              <p className="text-xs text-cream/75">
                Limits: {data.subscription.max_branches} branch(es),{" "}
                {data.subscription.max_barbers} barber(s) &bull; Current period
                ends {formatNairobiDateTime(data.subscription.current_period_end)}
              </p>
            </div>
            <Button
              variant="outline"
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              onClick={toggleRenewal}
            >
              {data.subscription.cancel_at_period_end
                ? "Resume Auto-Renewal"
                : "Cancel Renewal"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Plan Selection + M-Pesa STK Push Form */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
          {data.plans
            .filter((p) => !p.is_custom)
            .map((plan) => {
              const active = selectedPlan === plan.code;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlan(plan.code)}
                  className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition ${
                    active
                      ? "border-2 border-forest bg-forest-50 shadow-sm"
                      : "border-charcoal/10 bg-white hover:border-forest/40"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-heading text-lg font-bold text-charcoal">
                        {plan.name}
                      </span>
                      {active && <Check className="h-5 w-5 text-forest" />}
                    </div>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-forest">
                      {formatKES(plan.price_kes)}
                      <span className="text-xs font-normal text-charcoal-500">
                        /mo
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-charcoal-600">
                      Up to {plan.max_branches} branch(es) &bull;{" "}
                      {plan.max_barbers} barber(s)
                    </p>
                  </div>
                </button>
              );
            })}
        </div>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-5 w-5 text-forest" />
              Pay via M-Pesa STK Push
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleStkPush} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="mpesa-phone">Safaricom M-Pesa Number</Label>
                <Input
                  id="mpesa-phone"
                  required
                  value={mpesaPhone}
                  onChange={(e) => setMpesaPhone(e.target.value)}
                  placeholder="0712 345 678"
                />
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-cream p-3 text-xs text-charcoal-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                <span>
                  An STK Push prompt will be sent to your phone. Your plan updates
                  automatically once Safaricom confirms the callback on our server.
                </span>
              </div>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? "Sending STK Push..." : "Initiate M-Pesa Payment"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Invoices & Payments History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-5 w-5 text-forest" />
              Subscription Invoices
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.invoices.length === 0 ? (
              <p className="text-xs text-charcoal-500">No invoices issued yet.</p>
            ) : (
              data.invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl bg-cream p-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-charcoal">
                      {inv.invoice_number}
                    </p>
                    <p className="text-charcoal-500">
                      {formatNairobiDateTime(inv.created_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-forest">
                      {formatKES(inv.amount_kes)}
                    </p>
                    <Badge
                      variant={
                        inv.status === "paid"
                          ? "success"
                          : inv.status === "failed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payment History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.payments.length === 0 ? (
              <p className="text-xs text-charcoal-500">No payments recorded yet.</p>
            ) : (
              data.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl bg-cream p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-charcoal">
                      {p.provider_reference || "Awaiting M-Pesa confirmation"}
                    </p>
                    <p className="text-charcoal-500">
                      {p.phone_e164} &bull; {formatNairobiDateTime(p.created_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-forest">
                      {formatKES(p.amount_kes)}
                    </p>
                    <Badge
                      variant={
                        p.status === "succeeded"
                          ? "success"
                          : p.status === "failed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {p.status}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
