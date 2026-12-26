"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Skeleton } from "@/components/ui/input";
import { formatKES, formatWaitMinutes } from "@/lib/utils";

interface ShopDetail {
  id: string;
  slug: string;
  branch_name: string;
  organization_name: string;
  town: string;
  area: string;
  queue_status: string;
  arrival_grace_minutes: number;
  barbers: Array<{
    id: string;
    display_name: string;
    specialty: string;
    availability_status: string;
    waiting_for_barber: number;
  }>;
  services: Array<{
    id: string;
    name: string;
    description: string;
    price_kes: number;
    duration_minutes: number;
  }>;
  queueStats: {
    waiting_count: number;
    max_wait_minutes: number;
  };
}

export default function JoinQueuePage() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const slug = params.slug;

  const entrySource: "virtual" | "qr" =
    searchParams.get("source") === "qr" ? "qr" : "virtual";
  const preselectedServiceId = searchParams.get("serviceId") || "";

  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<number>(1);
  const [serviceId, setServiceId] = useState<string>(preselectedServiceId);
  const [preferredBarberId, setPreferredBarberId] = useState<string>("any");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [preferredChannel, setPreferredChannel] = useState<"sms" | "whatsapp">("sms");
  const [consentGranted, setConsentGranted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/public/shops/${slug}`);
        if (res.ok) {
          const data = await res.json();
          setShop(data.shop);
          if (preselectedServiceId) {
            setServiceId(preselectedServiceId);
          } else if (data.shop?.services?.[0]?.id) {
            setServiceId(data.shop.services[0].id);
          }
        }
      } finally {
        setLoading(false);
      }
    }
    if (slug) void load();
  }, [slug, preselectedServiceId]);

  const selectedService = shop?.services.find((s) => s.id === serviceId);
  const selectedBarber =
    preferredBarberId === "any"
      ? null
      : shop?.barbers.find((b) => b.id === preferredBarberId) ?? null;

  async function handleConfirmJoin() {
    if (!shop || !selectedService) return;
    setSubmitting(true);
    setError(null);
    try {
      const idempotencyKey = `join-${shop.id}-${phone.replace(/\D/g, "")}-${Math.floor(Date.now() / 15000)}`;
      const res = await fetch("/api/public/queue/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey,
        },
        body: JSON.stringify({
          branchId: shop.id,
          serviceId: selectedService.id,
          customerName,
          phone,
          preferredBarberId: preferredBarberId === "any" ? null : preferredBarberId,
          entrySource,
          consentGranted,
          preferredChannel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not join queue. Please check your details.");
        return;
      }

      const ticket = data.ticket;
      // Save to local recent visits so customer can view previous visits without an account
      try {
        const prev = JSON.parse(
          localStorage.getItem("barberq_recent_tickets") || "[]"
        );
        const next = [
          {
            publicToken: ticket.public_token,
            ticketNumber: ticket.ticket_number,
            shopName: shop.branch_name,
            serviceName: selectedService.name,
            joinedAt: new Date().toISOString(),
          },
          ...prev.filter(
            (item: { publicToken: string }) =>
              item.publicToken !== ticket.public_token
          ),
        ].slice(0, 10);
        localStorage.setItem("barberq_recent_tickets", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }

      router.push(`/queue/${ticket.public_token}`);
    } catch {
      setError("Network error while joining queue. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-8 sm:py-12">
        <div className="bq-container max-w-2xl space-y-6">
          <Link
            href={`/shops/${slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal-600 hover:text-forest"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to shop profile
          </Link>

          {loading ? (
            <Card className="p-6 space-y-4">
              <Skeleton className="h-7 w-1/2" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          ) : !shop ? (
            <Card className="p-8 text-center">
              <h1 className="font-heading text-xl font-bold">
                Barbershop not found
              </h1>
              <Link href="/explore">
                <Button className="mt-4">Browse Barbershops</Button>
              </Link>
            </Card>
          ) : (
            <>
              {/* Shop Header & Progress */}
              <div className="rounded-2xl bg-forest p-6 text-cream shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge variant="lime" className="mb-2">
                      {entrySource === "qr" ? "QR In-Shop Check-In" : "Virtual Queue"}
                    </Badge>
                    <h1 className="font-heading text-2xl font-extrabold text-white">
                      {shop.branch_name}
                    </h1>
                    <p className="text-xs text-cream/75">
                      {shop.area ? `${shop.area}, ` : ""}
                      {shop.town} &bull; {shop.queueStats.waiting_count} waiting (
                      {formatWaitMinutes(shop.queueStats.max_wait_minutes)})
                    </p>
                  </div>
                </div>

                {/* Stepper */}
                <div className="mt-5 grid grid-cols-4 gap-2">
                  {[
                    { n: 1, label: "Service" },
                    { n: 2, label: "Barber" },
                    { n: 3, label: "Your Details" },
                    { n: 4, label: "Confirm" },
                  ].map((s) => (
                    <div
                      key={s.n}
                      className={`rounded-xl px-2.5 py-2 text-center text-xs font-semibold ${
                        step === s.n
                          ? "bg-limebrand text-forest"
                          : step > s.n
                            ? "bg-white/20 text-white"
                            : "bg-white/10 text-cream/60"
                      }`}
                    >
                      {s.n}. {s.label}
                    </div>
                  ))}
                </div>
              </div>

              {shop.queue_status !== "open" && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                  This branch&apos;s queue is currently{" "}
                  <span className="font-bold">{shop.queue_status}</span>. Joining is
                  temporarily unavailable.
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              {/* STEP 1: Choose Service */}
              {step === 1 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Step 1: Choose your service</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {shop.services.map((svc) => {
                      const active = svc.id === serviceId;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => setServiceId(svc.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${
                            active
                              ? "border-forest bg-forest-50 ring-2 ring-forest/20"
                              : "border-charcoal/10 bg-white hover:border-forest/40"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-heading text-base font-bold text-charcoal">
                              {svc.name}
                            </p>
                            {svc.description && (
                              <p className="mt-0.5 text-xs leading-relaxed text-charcoal-500">
                                {svc.description}
                              </p>
                            )}
                            <p className="mt-1 inline-flex items-center gap-1 text-xs text-charcoal-500">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              {svc.duration_minutes} min
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <span className="whitespace-nowrap font-heading text-base font-extrabold text-forest">
                              {formatKES(svc.price_kes)}
                            </span>
                            {active && (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-limebrand">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}

                    <div className="pt-3">
                      <Button
                        type="button"
                        className="w-full"
                        size="lg"
                        disabled={!serviceId || shop.queue_status !== "open"}
                        onClick={() => setStep(2)}
                      >
                        Continue to Barber Selection
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* STEP 2: Choose Barber or Any Available */}
              {step === 2 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Step 2: Choose your barber</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setPreferredBarberId("any")}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${
                        preferredBarberId === "any"
                          ? "border-forest bg-forest-50 ring-2 ring-forest/20"
                          : "border-charcoal/10 bg-white hover:border-forest/40"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-limebrand text-forest">
                          <Sparkles className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="font-heading text-base font-bold text-charcoal">
                            Any Available Barber (Fastest)
                          </p>
                          <p className="text-xs text-charcoal-500">
                            Automatically assigned to the next free qualified barber
                          </p>
                        </div>
                      </div>
                      {preferredBarberId === "any" && (
                        <Check className="h-5 w-5 shrink-0 text-forest" />
                      )}
                    </button>

                    {shop.barbers.map((barber) => {
                      const active = preferredBarberId === barber.id;
                      return (
                        <button
                          key={barber.id}
                          type="button"
                          onClick={() => setPreferredBarberId(barber.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${
                            active
                              ? "border-forest bg-forest-50 ring-2 ring-forest/20"
                              : "border-charcoal/10 bg-white hover:border-forest/40"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cream text-forest">
                              <User className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-heading text-base font-bold text-charcoal">
                                {barber.display_name}
                              </p>
                              <p className="text-xs text-charcoal-500">
                                {barber.specialty} &bull; {barber.waiting_for_barber}{" "}
                                waiting specifically
                              </p>
                            </div>
                          </div>
                          <Badge
                            className="shrink-0"
                            variant={
                              barber.availability_status === "available"
                                ? "success"
                                : "muted"
                            }
                          >
                            {barber.availability_status.replace("_", " ")}
                          </Badge>
                        </button>
                      );
                    })}

                    <div className="flex flex-col-reverse gap-2.5 pt-3 sm:flex-row sm:gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full sm:w-auto"
                        onClick={() => setStep(1)}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        className="w-full sm:flex-1"
                        size="lg"
                        onClick={() => setStep(3)}
                      >
                        Continue to Your Details
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* STEP 3: Customer Details + Consent */}
              {step === 3 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Step 3: Enter your details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="join-name">Your Name</Label>
                      <Input
                        id="join-name"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Kevin Otieno"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="join-phone">
                        Kenyan Mobile Number (07xx / 01xx / +254)
                      </Label>
                      <Input
                        id="join-phone"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0712 345 678"
                      />
                      <p className="text-xs text-charcoal-500">
                        Automatically normalized to +254 format. Never shown publicly on
                        your ticket.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="join-channel">Notification Preference</Label>
                      <Select
                        id="join-channel"
                        value={preferredChannel}
                        onChange={(e) =>
                          setPreferredChannel(e.target.value as "sms" | "whatsapp")
                        }
                      >
                        <option value="sms">SMS Alerts (Africa&apos;s Talking)</option>
                        <option value="whatsapp">WhatsApp Alerts (with SMS fallback)</option>
                      </Select>
                    </div>

                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-charcoal/15 bg-cream p-4 text-xs leading-relaxed text-charcoal-700">
                      <input
                        id="join-consent"
                        type="checkbox"
                        checked={consentGranted}
                        onChange={(e) => setConsentGranted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-charcoal/30 text-forest focus:ring-forest"
                      />
                      <span>
                        I consent to receive queue status and turn-approaching alerts from{" "}
                        <strong>{shop.branch_name}</strong> via BarberQ in accordance with
                        the{" "}
                        <Link href="/privacy" className="underline text-forest">
                          Privacy Policy (Kenya DPA 2019)
                        </Link>
                        .
                      </span>
                    </label>

                    <div className="flex gap-3 pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setStep(2)}
                      >
                        Back
                      </Button>
                      <Button
                        type="button"
                        className="flex-1"
                        size="lg"
                        disabled={
                          customerName.trim().length < 2 ||
                          phone.trim().length < 9 ||
                          !consentGranted
                        }
                        onClick={() => {
                          setError(null);
                          setStep(4);
                        }}
                      >
                        Review &amp; Confirm
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* STEP 4: Confirm Joining */}
              {step === 4 && selectedService && (
                <Card>
                  <CardHeader>
                    <CardTitle>Step 4: Confirm your queue ticket</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="space-y-3 rounded-2xl bg-cream p-5 text-sm">
                      <div className="flex justify-between">
                        <span className="text-charcoal-500">Barbershop</span>
                        <span className="font-semibold text-charcoal">
                          {shop.branch_name}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-500">Service</span>
                        <span className="font-semibold text-charcoal">
                          {selectedService.name} ({formatKES(selectedService.price_kes)})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-500">Barber Preference</span>
                        <span className="font-semibold text-charcoal">
                          {selectedBarber
                            ? selectedBarber.display_name
                            : "Any available barber"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-500">Customer</span>
                        <span className="font-semibold text-charcoal">
                          {customerName}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-charcoal-500">Mobile Alerts</span>
                        <span className="font-semibold text-charcoal">
                          {phone} ({preferredChannel.toUpperCase()})
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-charcoal-500">
                      <ShieldCheck className="h-4 w-4 text-forest" />
                      <span>
                        Arrival grace period is {shop.arrival_grace_minutes} minutes once
                        called.
                      </span>
                    </div>

                    <div className="flex gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setStep(3)}
                        disabled={submitting}
                      >
                        Edit Details
                      </Button>
                      <Button
                        id="confirm-join-btn"
                        type="button"
                        variant="default"
                        size="lg"
                        className="flex-1"
                        disabled={submitting}
                        onClick={handleConfirmJoin}
                      >
                        {submitting ? "Issuing Ticket..." : "Confirm & Join Queue"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
