"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Clock,
  Coffee,
  PauseCircle,
  PlayCircle,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scissors,
  SkipForward,
  UserCheck,
  UserPlus,
  Users,
  Wifi,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Skeleton } from "@/components/ui/input";
import { formatKES, formatWaitMinutes } from "@/lib/utils";

interface WorkspaceTicket {
  id: string;
  ticket_number: string;
  sequence_number: number;
  public_token: string;
  customer_name: string;
  customer_phone: string;
  service_id: string;
  service_name: string;
  service_price_kes: number;
  service_duration_minutes: number;
  entry_source: "virtual" | "walk_in" | "qr";
  status: string;
  preferred_barber_id: string | null;
  preferred_barber_name: string | null;
  assigned_barber_id: string | null;
  assigned_barber_name: string | null;
  estimated_wait_minutes: number;
  called_at: string | null;
  service_started_at: string | null;
  created_at: string;
}

interface WorkspaceBarber {
  id: string;
  display_name: string;
  specialty: string;
  availability_status: "available" | "busy" | "on_break" | "unavailable";
  is_active: boolean;
  active_ticket_id: string | null;
}

interface WorkspaceService {
  id: string;
  name: string;
  price_kes: number;
  duration_minutes: number;
  is_active: boolean;
}

interface WorkspaceData {
  branches: Array<{ id: string; name: string; slug: string; town: string }>;
  activeBranch: { id: string; name: string; slug: string; town: string } | null;
  queue: {
    id: string;
    status: "open" | "paused" | "closed";
    paused_reason: string | null;
    arrival_grace_minutes: number;
  } | null;
  barbers: WorkspaceBarber[];
  services: WorkspaceService[];
  tickets: WorkspaceTicket[];
  stats: {
    waiting_count: number;
    called_count: number;
    in_service_count: number;
    completed_today: number;
    cancelled_today: number;
    skipped_today: number;
    avg_wait_minutes_today: number;
  };
  recentNotifications: Array<{
    id: string;
    event_type: string;
    channel: string;
    status: string;
    message_body: string;
    ticket_number: string | null;
    created_at: string;
  }>;
  qrJoinUrl: string;
  qrDataUrl: string;
}

function ElapsedTimer({ startedAt }: { startedAt: string | null }) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const calc = () =>
      Math.max(
        0,
        Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
      );
    setElapsedSec(calc());
    const id = setInterval(() => setElapsedSec(calc()), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  if (!startedAt) return <span>00:00</span>;
  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  return (
    <span className="font-mono">
      {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
    </span>
  );
}

export function WorkspaceHub({ mode = "overview" }: { mode?: "overview" | "queue" }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [branchId, setBranchId] = useState<string>("");
  const [selectedBarberId, setSelectedBarberId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  // Walk-in form state
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInServiceId, setWalkInServiceId] = useState("");
  const [walkInBarberId, setWalkInBarberId] = useState("any");

  // QR modal state
  const [showQr, setShowQr] = useState(false);

  // Confirmation dialog state for destructive operations
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadWorkspace = useCallback(async (targetBranchId?: string) => {
    try {
      const qs = targetBranchId ? `?branchId=${targetBranchId}` : "";
      const res = await fetch(`/api/workspace/queue${qs}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as WorkspaceData;
        setData(json);
        if (!targetBranchId && json.activeBranch) {
          setBranchId(json.activeBranch.id);
        }
        setSelectedBarberId((prev) =>
          prev && json.barbers.some((b) => b.id === prev)
            ? prev
            : json.barbers[0]?.id || ""
        );
        setWalkInServiceId((prev) =>
          prev && json.services.some((s) => s.id === prev)
            ? prev
            : json.services.find((s) => s.is_active)?.id || ""
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(branchId || undefined);
  }, [branchId, loadWorkspace]);

  // Live SSE sync
  useEffect(() => {
    const activeId = data?.activeBranch?.id;
    if (!activeId) return;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      source = new EventSource(`/api/realtime/stream?branchId=${activeId}`);
      source.onopen = () => setLiveConnected(true);
      source.addEventListener("connected", () => setLiveConnected(true));
      source.addEventListener("queue_update", () => {
        void loadWorkspace(activeId);
      });
      source.onerror = () => {
        setLiveConnected(false);
        source?.close();
        timer = setTimeout(() => {
          void loadWorkspace(activeId);
          connect();
        }, 3000);
      };
    };

    connect();
    const poll = setInterval(() => void loadWorkspace(activeId), 15_000);
    return () => {
      source?.close();
      if (timer) clearTimeout(timer);
      clearInterval(poll);
    };
  }, [data?.activeBranch?.id, loadWorkspace]);

  async function runAction(
    key: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) {
    setBusyAction(key);
    setFeedback(null);
    try {
      const res = await fetch("/api/workspace/queue/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Action failed" });
        return false;
      }
      setFeedback({ type: "ok", text: successMsg });
      await loadWorkspace(data?.activeBranch?.id);
      return true;
    } catch {
      setFeedback({ type: "err", text: "Network error performing action." });
      return false;
    } finally {
      setBusyAction(null);
    }
  }

  async function handleWalkInSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.activeBranch || !walkInServiceId) return;
    const ok = await runAction(
      "walk_in",
      {
        action: "add_walk_in",
        branchId: data.activeBranch.id,
        serviceId: walkInServiceId,
        customerName: walkInName,
        phone: walkInPhone,
        preferredBarberId: walkInBarberId === "any" ? null : walkInBarberId,
        consentGranted: true,
      },
      `Walk-in customer ${walkInName} added to the unified queue.`
    );
    if (ok) {
      setWalkInName("");
      setWalkInPhone("");
      setShowWalkIn(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!data?.activeBranch) {
    return (
      <Card className="p-8 text-center">
        <h2 className="font-heading text-xl font-bold">No active branch found</h2>
        <p className="mt-2 text-sm text-charcoal-500">
          Create a branch in the Owner Dashboard to start operating your live queue.
        </p>
        <Link href="/owner/branches">
          <Button className="mt-4">Configure Branches</Button>
        </Link>
      </Card>
    );
  }

  const waitingTickets = data.tickets.filter(
    (t) => t.status === "waiting" || t.status === "notified"
  );
  const calledTickets = data.tickets.filter((t) => t.status === "called");
  const inServiceTickets = data.tickets.filter((t) => t.status === "in_service");
  const skippedTickets = data.tickets.filter((t) => t.status === "skipped");
  const availableBarbers = data.barbers.filter(
    (b) => b.is_active && b.availability_status === "available"
  );

  const selectedBarber = data.barbers.find((b) => b.id === selectedBarberId);
  const currentActiveTicket =
    inServiceTickets.find((t) => t.assigned_barber_id === selectedBarberId) ||
    calledTickets.find((t) => t.assigned_barber_id === selectedBarberId) ||
    inServiceTickets[0] ||
    calledTickets[0] ||
    null;

  const nextWaiting = waitingTickets[0] ?? null;
  const queueStatus = data.queue?.status ?? "closed";

  return (
    <div className="space-y-6">
      {/* Top Operational Toolbar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-charcoal/10 bg-white p-4 shadow-card xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {data.branches.length > 1 && (
            <Select
              aria-label="Select branch"
              value={data.activeBranch.id}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-56"
            >
              {data.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}

          <Badge
            variant={
              queueStatus === "open"
                ? "success"
                : queueStatus === "paused"
                  ? "warning"
                  : "danger"
            }
            className="px-3 py-1 text-xs"
          >
            Queue: {queueStatus.toUpperCase()}
          </Badge>

          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal-500">
            <Wifi
              className={`h-3.5 w-3.5 ${
                liveConnected ? "text-emerald-600" : "text-amber-500"
              }`}
            />
            {liveConnected ? "Realtime Live" : "Syncing"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            id="btn-add-walk-in"
            variant="lime"
            size="sm"
            onClick={() => setShowWalkIn((v) => !v)}
          >
            <UserPlus className="h-4 w-4" />
            Add Walk-in Customer
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowQr((v) => !v)}
          >
            <QrCode className="h-4 w-4" />
            Branch QR
          </Button>

          {queueStatus === "open" ? (
            <Button
              variant="outline"
              size="sm"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(
                  "pause_queue",
                  { action: "pause_queue", branchId: data.activeBranch!.id },
                  "Queue paused. New remote joins are temporarily held."
                )
              }
            >
              <PauseCircle className="h-4 w-4" />
              Pause Queue
            </Button>
          ) : (
            <Button
              variant="default"
              size="sm"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(
                  "resume_queue",
                  { action: "resume_queue", branchId: data.activeBranch!.id },
                  "Queue resumed and open for customers."
                )
              }
            >
              <PlayCircle className="h-4 w-4" />
              Resume Queue
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh queue"
            onClick={() => void loadWorkspace(data.activeBranch?.id)}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Confirmation Banner for Destructive Operations */}
      {confirmState && (
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-4 shadow-sm">
          <p className="font-heading text-sm font-bold text-red-900">
            {confirmState.title}
          </p>
          <p className="mt-1 text-xs text-red-800">{confirmState.description}</p>
          <div className="mt-3 flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              onClick={async () => {
                const fn = confirmState.onConfirm;
                setConfirmState(null);
                await fn();
              }}
            >
              Confirm Action
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmState(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* QR Code Display Drawer */}
      {showQr && (
        <Card className="border-forest/20 bg-forest-50/60">
          <CardContent className="flex flex-col items-center gap-5 p-6 sm:flex-row">
            <img
              src={data.qrDataUrl}
              alt={`QR code for ${data.activeBranch.name}`}
              className="h-44 w-44 rounded-2xl border border-forest/15 bg-white p-2 shadow-sm"
            />
            <div className="space-y-2 text-center sm:text-left">
              <Badge variant="default">In-Shop QR Check-In</Badge>
              <h3 className="font-heading text-lg font-bold text-forest">
                {data.activeBranch.name}
              </h3>
              <p className="text-xs text-charcoal-600">
                Display this QR code at reception or the front window. Walk-in
                customers scan it and enter the exact same fair queue.
              </p>
              <p className="break-all rounded-xl bg-white px-3 py-1.5 font-mono text-xs text-forest">
                {data.qrJoinUrl}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
                <a
                  href={data.qrDataUrl}
                  download={`${data.activeBranch.slug}-qr.png`}
                >
                  <Button size="sm" variant="default">
                    Download PNG
                  </Button>
                </a>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowQr(false)}
                >
                  Hide
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Walk-in Customer Intake Form */}
      {showWalkIn && (
        <Card className="border-2 border-forest/25">
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-forest" />
                Add Physical Walk-In Customer (Unified FIFO Queue)
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowWalkIn(false)}
              >
                Close
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.services.length === 0 ? (
              <p className="text-sm text-amber-800">
                Add at least one service first in Services before checking in a
                walk-in customer.
              </p>
            ) : (
              <form
                onSubmit={handleWalkInSubmit}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
              >
                <div className="space-y-1">
                  <Label htmlFor="walkin-name">Customer Name</Label>
                  <Input
                    id="walkin-name"
                    required
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    placeholder="e.g. David Mutua"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="walkin-phone">Kenyan Phone</Label>
                  <Input
                    id="walkin-phone"
                    required
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    placeholder="0722 000 111"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="walkin-service">Service</Label>
                  <Select
                    id="walkin-service"
                    value={walkInServiceId}
                    onChange={(e) => setWalkInServiceId(e.target.value)}
                  >
                    {data.services
                      .filter((s) => s.is_active)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatKES(s.price_kes)})
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="walkin-barber">Barber Preference</Label>
                  <Select
                    id="walkin-barber"
                    value={walkInBarberId}
                    onChange={(e) => setWalkInBarberId(e.target.value)}
                  >
                    <option value="any">Any Available Barber</option>
                    {data.barbers
                      .filter((b) => b.is_active)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.display_name}
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button
                    id="walkin-submit"
                    type="submit"
                    className="w-full"
                    disabled={busyAction === "walk_in"}
                  >
                    <Plus className="h-4 w-4" />
                    Issue Ticket
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Waiting", value: data.stats.waiting_count, tone: "text-forest" },
          { label: "In Chair / Called", value: data.stats.in_service_count + data.stats.called_count, tone: "text-forest" },
          { label: "Available Barbers", value: availableBarbers.length, tone: "text-emerald-700" },
          { label: "Avg Wait Today", value: `${data.stats.avg_wait_minutes_today}m`, tone: "text-charcoal" },
          { label: "Completed Today", value: data.stats.completed_today, tone: "text-emerald-700" },
          { label: "Cancelled", value: data.stats.cancelled_today, tone: "text-charcoal-500" },
        ].map((metric) => (
          <Card key={metric.label} className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-charcoal-500">
              {metric.label}
            </p>
            <p className={`mt-1 font-heading text-2xl font-extrabold ${metric.tone}`}>
              {metric.value}
            </p>
          </Card>
        ))}
      </div>

      {/* Main Tablet-First Chair Control + Queue Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Active Barber Chair Control */}
        <div className="space-y-5 lg:col-span-5">
          <Card className="border-forest/20">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Scissors className="h-5 w-5 text-forest" />
                  Active Barber Station
                </CardTitle>
                {selectedBarber && (
                  <Badge
                    variant={
                      selectedBarber.availability_status === "available"
                        ? "success"
                        : selectedBarber.availability_status === "busy"
                          ? "default"
                          : selectedBarber.availability_status === "on_break"
                            ? "warning"
                            : "muted"
                    }
                  >
                    {selectedBarber.availability_status.replace("_", " ")}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.barbers.length === 0 ? (
                <div className="rounded-xl bg-cream p-4 text-sm text-charcoal-600">
                  No barbers configured for this branch yet.{" "}
                  <Link href="/owner/barbers" className="font-semibold text-forest underline">
                    Add barbers
                  </Link>{" "}
                  to call customers.
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="active-barber-select">Operating as Barber</Label>
                    <Select
                      id="active-barber-select"
                      value={selectedBarberId}
                      onChange={(e) => setSelectedBarberId(e.target.value)}
                    >
                      {data.barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.display_name} ({b.availability_status.replace("_", " ")})
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Barber Availability / Break Controls */}
                  {selectedBarber && (
                    <div className="grid grid-cols-3 gap-2">
                      <Button
                        variant={
                          selectedBarber.availability_status === "available"
                            ? "default"
                            : "outline"
                        }
                        size="sm"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runAction(
                            "barber_avail",
                            {
                              action: "set_barber_status",
                              barberId: selectedBarber.id,
                              status: "available",
                            },
                            `${selectedBarber.display_name} is now Available.`
                          )
                        }
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Available
                      </Button>
                      <Button
                        variant={
                          selectedBarber.availability_status === "on_break"
                            ? "lime"
                            : "outline"
                        }
                        size="sm"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runAction(
                            "barber_break",
                            {
                              action: "set_barber_status",
                              barberId: selectedBarber.id,
                              status:
                                selectedBarber.availability_status === "on_break"
                                  ? "available"
                                  : "on_break",
                            },
                            selectedBarber.availability_status === "on_break"
                              ? `${selectedBarber.display_name} ended break.`
                              : `${selectedBarber.display_name} started break.`
                          )
                        }
                      >
                        <Coffee className="h-3.5 w-3.5" />
                        {selectedBarber.availability_status === "on_break"
                          ? "End Break"
                          : "Break"}
                      </Button>
                      <Button
                        variant={
                          selectedBarber.availability_status === "unavailable"
                            ? "destructive"
                            : "outline"
                        }
                        size="sm"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void runAction(
                            "barber_unavail",
                            {
                              action: "set_barber_status",
                              barberId: selectedBarber.id,
                              status: "unavailable",
                            },
                            `${selectedBarber.display_name} marked Unavailable.`
                          )
                        }
                      >
                        Off Duty
                      </Button>
                    </div>
                  )}

                  {/* Current Customer Card */}
                  {currentActiveTicket ? (
                    <div className="rounded-2xl bg-forest p-5 text-cream space-y-4">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-limebrand">
                            {currentActiveTicket.status === "in_service"
                              ? "Currently Serving"
                              : "Called to Chair"}
                          </p>
                          <p className="mt-1 font-heading text-3xl font-extrabold text-white">
                            {currentActiveTicket.ticket_number}
                          </p>
                          <p className="text-sm font-semibold text-cream">
                            {currentActiveTicket.customer_name}
                          </p>
                          <p className="text-xs text-cream/75">
                            {currentActiveTicket.service_name} &bull;{" "}
                            {formatKES(currentActiveTicket.service_price_kes)} &bull;{" "}
                            {currentActiveTicket.assigned_barber_name}
                          </p>
                        </div>
                        {currentActiveTicket.status === "in_service" && (
                          <div className="rounded-xl bg-white/10 px-3 py-2 text-right">
                            <p className="text-[10px] uppercase text-cream/70">
                              Elapsed
                            </p>
                            <p className="text-lg font-bold text-limebrand">
                              <ElapsedTimer
                                startedAt={currentActiveTicket.service_started_at}
                              />
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {currentActiveTicket.status === "called" && (
                          <Button
                            id="btn-start-service"
                            variant="lime"
                            className="flex-1"
                            disabled={busyAction !== null}
                            onClick={() =>
                              void runAction(
                                "start_service",
                                {
                                  action: "start_service",
                                  ticketId: currentActiveTicket.id,
                                },
                                `Started service for ${currentActiveTicket.ticket_number}.`
                              )
                            }
                          >
                            <PlayCircle className="h-4 w-4" />
                            Start Service
                          </Button>
                        )}

                        {currentActiveTicket.status === "in_service" && (
                          <Button
                            id="btn-complete-service"
                            variant="lime"
                            className="flex-1"
                            disabled={busyAction !== null}
                            onClick={() =>
                              void runAction(
                                "complete_service",
                                {
                                  action: "complete_service",
                                  ticketId: currentActiveTicket.id,
                                },
                                `Completed service for ${currentActiveTicket.ticket_number}.`
                              )
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Complete Service
                          </Button>
                        )}

                        {currentActiveTicket.status === "called" && (
                          <Button
                            variant="outline"
                            className="border-white/25 bg-white/10 text-white hover:bg-white/20"
                            disabled={busyAction !== null}
                            onClick={() =>
                              setConfirmState({
                                title: `Skip ${currentActiveTicket.ticket_number} (${currentActiveTicket.customer_name})?`,
                                description:
                                  "The customer will be marked as skipped/no-show and can still be recalled later.",
                                onConfirm: async () => {
                                  await runAction(
                                    "skip",
                                    {
                                      action: "skip",
                                      ticketId: currentActiveTicket.id,
                                      reason: "Customer no-show after grace period",
                                    },
                                    `Skipped ${currentActiveTicket.ticket_number}.`
                                  );
                                },
                              })
                            }
                          >
                            <SkipForward className="h-4 w-4" />
                            Skip / No-Show
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-charcoal/20 bg-cream p-5 text-center">
                      <p className="text-sm font-semibold text-charcoal">
                        Chair is ready for the next customer
                      </p>
                      <p className="mt-1 text-xs text-charcoal-500">
                        {nextWaiting
                          ? `Next up: ${nextWaiting.ticket_number} — ${nextWaiting.customer_name} (${nextWaiting.service_name})`
                          : "No customers currently waiting in the queue."}
                      </p>
                    </div>
                  )}

                  {/* Primary Call Next CTA */}
                  <Button
                    id="btn-call-next"
                    size="xl"
                    variant="default"
                    className="w-full"
                    disabled={
                      busyAction !== null ||
                      !selectedBarber ||
                      waitingTickets.length === 0
                    }
                    onClick={() =>
                      void runAction(
                        "call_next",
                        {
                          action: "call_next",
                          branchId: data.activeBranch!.id,
                          barberId: selectedBarber!.id,
                        },
                        `Called next eligible customer for ${selectedBarber!.display_name}.`
                      )
                    }
                  >
                    <Bell className="h-5 w-5" />
                    Call Next Customer ({waitingTickets.length} waiting)
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          {/* Recent Outbox Notifications */}
          {mode === "overview" && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold">
                  Recent Queue Notifications
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.recentNotifications.length === 0 ? (
                  <p className="text-xs text-charcoal-500">
                    Notifications sent to customers will appear here.
                  </p>
                ) : (
                  data.recentNotifications.slice(0, 5).map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-charcoal/10 bg-cream/60 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-forest">
                          {n.ticket_number || "Ticket"} &bull;{" "}
                          {n.event_type.replace("_", " ")}
                        </span>
                        <Badge
                          variant={
                            n.status === "delivered"
                              ? "success"
                              : n.status === "failed"
                                ? "danger"
                                : "muted"
                          }
                        >
                          {n.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-charcoal-600">{n.message_body}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Unified FIFO Queue Board */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-forest" />
                  Live Waiting Queue ({waitingTickets.length})
                </span>
                <span className="text-xs font-normal text-charcoal-500">
                  Online + Walk-in FIFO order
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {waitingTickets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-charcoal/15 bg-cream/50 p-10 text-center">
                  <Clock className="mx-auto h-8 w-8 text-charcoal-300" />
                  <p className="mt-3 font-heading text-base font-bold text-charcoal">
                    Queue is currently clear
                  </p>
                  <p className="mt-1 text-xs text-charcoal-500">
                    Online joins, QR scans, and walk-in customers will appear here
                    instantly.
                  </p>
                </div>
              ) : (
                waitingTickets.map((ticket, index) => (
                  <div
                    key={ticket.id}
                    data-testid={`queue-row-${ticket.ticket_number}`}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-charcoal/10 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-lg font-extrabold text-forest">
                          {ticket.ticket_number}
                        </span>
                        <Badge
                          variant={
                            ticket.entry_source === "walk_in"
                              ? "outline"
                              : ticket.entry_source === "qr"
                                ? "lime"
                                : "default"
                          }
                        >
                          {ticket.entry_source === "walk_in"
                            ? "Walk-in"
                            : ticket.entry_source === "qr"
                              ? "QR"
                              : "Online"}
                        </Badge>
                        {ticket.status === "notified" && (
                          <Badge variant="lime">Alert Sent</Badge>
                        )}
                        <span className="text-xs font-semibold text-charcoal-400">
                          #{index + 1} in line
                        </span>
                      </div>
                      <p className="text-sm font-bold text-charcoal">
                        {ticket.customer_name}{" "}
                        <span className="font-normal text-charcoal-500">
                          &bull; {ticket.service_name} ({ticket.service_duration_minutes}m)
                        </span>
                      </p>
                      <p className="text-xs text-charcoal-500">
                        Barber:{" "}
                        <strong>
                          {ticket.preferred_barber_name || "Any available"}
                        </strong>{" "}
                        &bull; ETA: {formatWaitMinutes(ticket.estimated_wait_minutes)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        aria-label={`Reassign ${ticket.ticket_number}`}
                        value={ticket.preferred_barber_id || "any"}
                        onChange={(e) =>
                          void runAction(
                            `reassign-${ticket.id}`,
                            {
                              action: "reassign",
                              ticketId: ticket.id,
                              newBarberId:
                                e.target.value === "any" ? null : e.target.value,
                            },
                            `Reassigned ${ticket.ticket_number}.`
                          )
                        }
                        className="h-9 w-40 text-xs"
                      >
                        <option value="any">Any Barber</option>
                        {data.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.display_name}
                          </option>
                        ))}
                      </Select>

                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() =>
                          setConfirmState({
                            title: `Cancel ticket ${ticket.ticket_number}?`,
                            description: `Remove ${ticket.customer_name} from the active queue.`,
                            onConfirm: async () => {
                              await runAction(
                                `cancel-${ticket.id}`,
                                {
                                  action: "cancel",
                                  ticketId: ticket.id,
                                  reason: "Cancelled by staff",
                                },
                                `Cancelled ${ticket.ticket_number}.`
                              );
                            },
                          })
                        }
                      >
                        <XCircle className="h-4 w-4" />
                        Cancel
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Skipped Customers (Recall Panel) */}
          {skippedTickets.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-amber-900">
                  Skipped / Missed Calls ({skippedTickets.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {skippedTickets.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-xl border border-amber-200 bg-white p-3"
                  >
                    <div>
                      <span className="font-heading font-bold text-forest">
                        {t.ticket_number}
                      </span>{" "}
                      <span className="text-sm font-medium text-charcoal">
                        {t.customer_name}
                      </span>
                      <span className="ml-2 text-xs text-charcoal-500">
                        {t.service_name}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(
                          `recall-${t.id}`,
                          { action: "recall", ticketId: t.id },
                          `Recalled ${t.ticket_number} to chair.`
                        )
                      }
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Recall Customer
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
