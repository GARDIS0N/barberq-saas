"use client";

import { useEffect, useState } from "react";
import { QrCode, Settings } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";

interface BranchSettingsRow {
  id: string;
  name: string;
  slug: string;
  queue_status: "open" | "paused" | "closed";
  virtual_queue_enabled: boolean;
  walk_in_enabled: boolean;
  qr_enabled: boolean;
  allow_duplicate_active_tickets: boolean;
  enforce_opening_hours: boolean;
  notify_threshold_primary: number;
  notify_threshold_final: number;
  arrival_grace_minutes: number;
  allocation_mode: "fifo_fair" | "least_busy" | "preferred_first";
  qrJoinUrl: string;
  qrDataUrl: string;
}

export default function WorkspaceSettingsPage() {
  const [branch, setBranch] = useState<BranchSettingsRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/owner/branches")
      .then((r) => r.json())
      .then((d) => setBranch(d.branches?.[0] || null));
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!branch) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/owner/branches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: branch.id,
          queueSettings: {
            status: branch.queue_status,
            virtualQueueEnabled: branch.virtual_queue_enabled,
            walkInEnabled: branch.walk_in_enabled,
            qrEnabled: branch.qr_enabled,
            allowDuplicateActiveTickets: branch.allow_duplicate_active_tickets,
            enforceOpeningHours: branch.enforce_opening_hours,
            notifyThresholdPrimary: Number(branch.notify_threshold_primary),
            notifyThresholdFinal: Number(branch.notify_threshold_final),
            arrivalGraceMinutes: Number(branch.arrival_grace_minutes),
            allocationMode: branch.allocation_mode,
          },
        }),
      });
      if (res.ok) {
        setSavedMsg("Queue policy and notification thresholds saved.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (!branch) {
    return (
      <Card className="p-6 text-sm text-charcoal-500">
        Loading queue settings...
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Queue Policy &amp; QR Configuration
        </h2>
        <p className="text-sm text-charcoal-500">
          Configure remote alerts, arrival grace periods, and walk-in fairness
          rules for {branch.name}.
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {savedMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="h-5 w-5 text-forest" />
              Queue Rules
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveSettings} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Queue Status</Label>
                  <Select
                    value={branch.queue_status}
                    onChange={(e) =>
                      setBranch({
                        ...branch,
                        queue_status: e.target.value as "open" | "paused" | "closed",
                      })
                    }
                  >
                    <option value="open">Open</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Barber Allocation Rule</Label>
                  <Select
                    value={branch.allocation_mode}
                    onChange={(e) =>
                      setBranch({
                        ...branch,
                        allocation_mode: e.target.value as
                          | "fifo_fair"
                          | "least_busy"
                          | "preferred_first",
                      })
                    }
                  >
                    <option value="fifo_fair">Strict FIFO Fair Queue</option>
                    <option value="least_busy">Least Busy Barber</option>
                    <option value="preferred_first">Preferred Barber Priority</option>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>1st Alert (Ahead)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={branch.notify_threshold_primary}
                    onChange={(e) =>
                      setBranch({
                        ...branch,
                        notify_threshold_primary: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Final Alert (Ahead)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    value={branch.notify_threshold_final}
                    onChange={(e) =>
                      setBranch({
                        ...branch,
                        notify_threshold_final: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Grace Period (min)</Label>
                  <Input
                    type="number"
                    min={2}
                    max={60}
                    value={branch.arrival_grace_minutes}
                    onChange={(e) =>
                      setBranch({
                        ...branch,
                        arrival_grace_minutes: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid gap-2.5 pt-2 text-sm">
                {[
                  { key: "virtual_queue_enabled", label: "Allow online virtual queue joins" },
                  { key: "walk_in_enabled", label: "Allow reception walk-in check-ins" },
                  { key: "qr_enabled", label: "Allow QR code check-ins" },
                  {
                    key: "allow_duplicate_active_tickets",
                    label: "Allow duplicate active tickets per phone number",
                  },
                  {
                    key: "enforce_opening_hours",
                    label: "Strictly block joins outside configured business hours",
                  },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-center gap-3 rounded-xl border border-charcoal/10 bg-cream/60 px-3.5 py-2.5"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(
                        branch[toggle.key as keyof BranchSettingsRow]
                      )}
                      onChange={(e) =>
                        setBranch({
                          ...branch,
                          [toggle.key]: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded text-forest"
                    />
                    <span>{toggle.label}</span>
                  </label>
                ))}
              </div>

              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Queue Settings"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-5 w-5 text-forest" />
              Printable Shop QR Code
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center space-y-4 text-center">
            <img
              src={branch.qrDataUrl}
              alt="Shop QR Check-In Code"
              className="h-56 w-56 rounded-2xl border border-charcoal/15 bg-white p-3"
            />
            <p className="break-all rounded-xl bg-cream px-3 py-2 font-mono text-xs text-forest">
              {branch.qrJoinUrl}
            </p>
            <a href={branch.qrDataUrl} download={`${branch.slug}-barberq-qr.png`}>
              <Button variant="default">Download QR Poster PNG</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
