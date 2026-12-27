"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Scissors,
  Star,
  User,
  Wifi,
  XCircle,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton, Textarea } from "@/components/ui/input";
import { formatKES, formatWaitMinutes } from "@/lib/utils";

interface PublicTicketView {
  public_token: string;
  ticket_number: string;
  status:
    | "waiting"
    | "notified"
    | "called"
    | "in_service"
    | "completed"
    | "cancelled"
    | "skipped"
    | "expired";
  entry_source: "virtual" | "walk_in" | "qr";
  shop_name: string;
  branch_name: string;
  branch_slug: string;
  branch_town: string;
  branch_area: string;
  branch_address: string;
  service_name: string;
  service_price_kes: number;
  service_duration_minutes: number;
  preferred_barber_name: string | null;
  assigned_barber_name: string | null;
  queue_status: string;
  arrival_grace_minutes: number;
  position: number;
  customers_ahead: number;
  total_waiting_in_branch: number;
  estimated_wait_minutes: number;
  has_review: boolean;
  notification_summary: {
    count: number;
    last_event: string | null;
    last_status: string | null;
    last_channel: string | null;
    last_sent_at: string | null;
  };
}

const STATUS_META: Record<
  PublicTicketView["status"],
  { label: string; headline: string; badge: "default" | "lime" | "success" | "warning" | "danger" | "muted" }
> = {
  waiting: {
    label: "Waiting in Queue",
    headline: "Relax—your place is locked in.",
    badge: "muted",
  },
  notified: {
    label: "Turn Approaching",
    headline: "Your turn is almost up. Start heading to the shop!",
    badge: "lime",
  },
  called: {
    label: "Called to Chair",
    headline: "It's your turn! Please proceed to your barber now.",
    badge: "lime",
  },
  in_service: {
    label: "In Service",
    headline: "You are currently in the barber chair.",
    badge: "default",
  },
  completed: {
    label: "Service Completed",
    headline: "Looking sharp! Thank you for visiting.",
    badge: "success",
  },
  cancelled: {
    label: "Cancelled",
    headline: "This queue ticket has been cancelled.",
    badge: "danger",
  },
  skipped: {
    label: "Missed Call / Skipped",
    headline: "Your turn was called. Speak with reception to be recalled.",
    badge: "warning",
  },
  expired: {
    label: "Expired",
    headline: "This ticket has expired.",
    badge: "muted",
  },
};

export default function LiveTicketPage() {
  const params = useParams<{ ticket: string }>();
  const token = params.ticket;

  const [ticket, setTicket] = useState<PublicTicketView | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTicket = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/public/tickets/${token}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setTicket(data.ticket);
      } else {
        setTicket(null);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchTicket();
  }, [fetchTicket]);

  // Live SSE realtime updates + automatic reconnect & periodic resync
  useEffect(() => {
    if (!token) return;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      source = new EventSource(
        `/api/realtime/stream?publicToken=${encodeURIComponent(token)}`
      );
      source.onopen = () => {
        setConnected(true);
      };
      source.addEventListener("connected", () => {
        setConnected(true);
      });
      source.addEventListener("queue_update", () => {
        void fetchTicket();
      });
      source.onerror = () => {
        setConnected(false);
        source?.close();
        retryTimer = setTimeout(() => {
          void fetchTicket();
          connect();
        }, 3000);
      };
    };

    connect();
    const resyncInterval = setInterval(() => {
      void fetchTicket();
    }, 10_000);

    return () => {
      source?.close();
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(resyncInterval);
    };
  }, [token, fetchTicket]);

  async function handleCancelTicket() {
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/tickets/${token}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by customer via digital ticket" }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Unable to cancel ticket");
      } else {
        setConfirmCancel(false);
        await fetchTicket();
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingReview(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/tickets/${token}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Could not submit review");
      } else {
        setReviewSubmitted(true);
        await fetchTicket();
      }
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-8 sm:py-12">
        <div className="bq-container max-w-xl space-y-6">
          {loading ? (
            <Card className="p-8 space-y-4">
              <Skeleton className="mx-auto h-16 w-40" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          ) : !ticket ? (
            <Card className="p-8 text-center">
              <XCircle className="mx-auto h-10 w-10 text-red-500" />
              <h1 className="mt-3 font-heading text-xl font-bold">
                Ticket not found
              </h1>
              <p className="mt-1 text-sm text-charcoal-500">
                This queue link may be invalid or expired.
              </p>
              <Link href="/explore">
                <Button className="mt-5">Find a Barbershop</Button>
              </Link>
            </Card>
          ) : (
            <>
              {/* Digital Ticket Hero Card */}
              <div className="overflow-hidden rounded-3xl border border-forest-600/20 bg-forest text-cream shadow-elevated">
                <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
                  <div className="flex items-center gap-2 text-xs">
                    <Wifi
                      className={`h-3.5 w-3.5 ${
                        connected ? "text-limebrand" : "text-amber-300"
                      }`}
                    />
                    <span className="text-cream/80">
                      {connected ? "Live Queue Sync Active" : "Reconnecting..."}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchTicket()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-cream hover:bg-white/20"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </button>
                </div>

                <div className="px-6 py-8 text-center">
                  <Badge
                    variant={STATUS_META[ticket.status].badge}
                    className="mb-4 px-3.5 py-1 text-xs"
                  >
                    {STATUS_META[ticket.status].label}
                  </Badge>

                  <p className="text-xs font-semibold uppercase tracking-widest text-cream/65">
                    Your Queue Number
                  </p>
                  <h1
                    data-testid="ticket-number"
                    className="mt-1 font-heading text-6xl font-extrabold tracking-tight text-limebrand sm:text-7xl"
                  >
                    {ticket.ticket_number}
                  </h1>
                  <p className="mt-3 text-sm font-medium text-white">
                    {STATUS_META[ticket.status].headline}
                  </p>
                </div>

                {/* Live Telemetry Row */}
                <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 bg-forest-800/70 text-center">
                  <div className="p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-cream/65">
                      Position
                    </p>
                    <p
                      data-testid="ticket-position"
                      className="mt-1 font-heading text-2xl font-extrabold text-white"
                    >
                      {ticket.status === "waiting" || ticket.status === "notified"
                        ? `#${ticket.position}`
                        : "—"}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-cream/65">
                      Ahead
                    </p>
                    <p
                      data-testid="ticket-ahead"
                      className="mt-1 font-heading text-2xl font-extrabold text-white"
                    >
                      {ticket.status === "waiting" || ticket.status === "notified"
                        ? ticket.customers_ahead
                        : 0}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-cream/65">
                      Est. Wait
                    </p>
                    <p
                      data-testid="ticket-eta"
                      className="mt-1 font-heading text-lg font-extrabold text-limebrand"
                    >
                      {ticket.status === "called"
                        ? "Now!"
                        : ticket.status === "waiting" || ticket.status === "notified"
                          ? formatWaitMinutes(ticket.estimated_wait_minutes)
                          : "—"}
                    </p>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {/* Ticket Details Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Visit Summary</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-charcoal-500">
                      <MapPin className="h-4 w-4 text-forest" />
                      Barbershop
                    </span>
                    <Link
                      href={`/shops/${ticket.branch_slug}`}
                      className="font-semibold text-forest hover:underline"
                    >
                      {ticket.branch_name}
                    </Link>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-charcoal-500">
                      <Scissors className="h-4 w-4 text-forest" />
                      Service
                    </span>
                    <span className="font-semibold text-charcoal">
                      {ticket.service_name} ({formatKES(ticket.service_price_kes)})
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-charcoal-500">
                      <User className="h-4 w-4 text-forest" />
                      Barber
                    </span>
                    <span className="font-semibold text-charcoal">
                      {ticket.assigned_barber_name ||
                        ticket.preferred_barber_name ||
                        "Any Available Barber"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-charcoal-500">
                      <Clock className="h-4 w-4 text-forest" />
                      Queue Status
                    </span>
                    <Badge
                      variant={
                        ticket.queue_status === "open" ? "success" : "warning"
                      }
                    >
                      {ticket.queue_status}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between border-t border-charcoal/10 pt-3">
                    <span className="inline-flex items-center gap-2 text-charcoal-500">
                      <Bell className="h-4 w-4 text-forest" />
                      Notifications
                    </span>
                    <span
                      data-testid="ticket-notification-status"
                      className="text-xs font-semibold text-forest"
                    >
                      {ticket.notification_summary.count > 0
                        ? `${ticket.notification_summary.count} alert(s) • Last: ${ticket.notification_summary.last_event?.replace("_", " ")} (${ticket.notification_summary.last_status})`
                        : "Ready for turn alerts"}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Self-Cancellation */}
              {(ticket.status === "waiting" ||
                ticket.status === "notified" ||
                ticket.status === "called") && (
                <Card className="p-5">
                  {!confirmCancel ? (
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-charcoal">
                          Plans changed?
                        </p>
                        <p className="text-xs text-charcoal-500">
                          Release your spot so the next customer moves up.
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmCancel(true)}
                      >
                        Cancel Ticket
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-sm font-semibold text-red-700">
                        Are you sure you want to leave the queue?
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={cancelling}
                          onClick={handleCancelTicket}
                        >
                          {cancelling ? "Cancelling..." : "Yes, Cancel My Ticket"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setConfirmCancel(false)}
                        >
                          Keep My Spot
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              )}

              {/* Post-Service Review */}
              {ticket.status === "completed" &&
                !ticket.has_review &&
                !reviewSubmitted && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Star className="h-5 w-5 text-forest" />
                        Rate your haircut experience
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={handleReviewSubmit} className="space-y-4">
                        <div className="flex gap-2">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setRating(star)}
                              className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition ${
                                star <= rating
                                  ? "border-forest bg-forest text-limebrand"
                                  : "border-charcoal/15 bg-white text-charcoal-400"
                              }`}
                              aria-label={`Rate ${star} stars`}
                            >
                              ★
                            </button>
                          ))}
                        </div>
                        <Textarea
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder="Share quick feedback for your barber (optional)..."
                        />
                        <Button type="submit" disabled={submittingReview}>
                          {submittingReview ? "Submitting..." : "Submit Review"}
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                )}

              {(ticket.has_review || reviewSubmitted) && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Thank you! Your verified review has been recorded.</span>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
