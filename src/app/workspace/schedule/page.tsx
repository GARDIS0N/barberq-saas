"use client";

import { useEffect, useState } from "react";
import { Calendar, Coffee, UserCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getDayName } from "@/lib/utils";

interface BranchSchedule {
  id: string;
  name: string;
  hours: Array<{
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_closed: boolean;
  }>;
}

interface BarberItem {
  id: string;
  display_name: string;
  specialty: string;
  branch_name: string;
  availability_status: "available" | "busy" | "on_break" | "unavailable";
}

export default function WorkspaceSchedulePage() {
  const [branches, setBranches] = useState<BranchSchedule[]>([]);
  const [barbers, setBarbers] = useState<BarberItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const [bRes, brRes] = await Promise.all([
      fetch("/api/owner/branches"),
      fetch("/api/owner/barbers"),
    ]);
    if (bRes.ok) {
      const d = await bRes.json();
      setBranches(d.branches || []);
    }
    if (brRes.ok) {
      const d = await brRes.json();
      setBarbers(d.barbers || []);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function setStatus(barberId: string, status: "available" | "on_break" | "unavailable") {
    const res = await fetch("/api/workspace/queue/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_barber_status", barberId, status }),
    });
    if (res.ok) {
      setMessage(`Updated barber availability to ${status.replace("_", " ")}.`);
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Staff Availability &amp; Opening Hours
        </h2>
        <p className="text-sm text-charcoal-500">
          Live barber chair availability feeds directly into queue ETA calculations.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Barber Chair Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {barbers.map((b) => (
              <div
                key={b.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-charcoal/10 bg-cream/50 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-heading font-bold text-charcoal">
                    {b.display_name}
                  </p>
                  <p className="text-xs text-charcoal-500">
                    {b.specialty} &bull; {b.branch_name}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={
                      b.availability_status === "available"
                        ? "success"
                        : b.availability_status === "on_break"
                          ? "warning"
                          : "muted"
                    }
                  >
                    {b.availability_status.replace("_", " ")}
                  </Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void setStatus(b.id, "available")}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Available
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void setStatus(b.id, "on_break")}
                  >
                    <Coffee className="h-3.5 w-3.5" />
                    Break
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void setStatus(b.id, "unavailable")}
                  >
                    Off
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-5 w-5 text-forest" />
              Branch Operating Hours (Africa/Nairobi)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {branches.map((branch) => (
              <div key={branch.id} className="space-y-2">
                <p className="font-heading text-sm font-bold text-forest">
                  {branch.name}
                </p>
                {branch.hours.map((h) => (
                  <div
                    key={h.day_of_week}
                    className="flex justify-between border-b border-charcoal/5 py-1 text-xs"
                  >
                    <span className="font-medium text-charcoal-700">
                      {getDayName(h.day_of_week)}
                    </span>
                    <span className="text-charcoal-500">
                      {h.is_closed
                        ? "Closed"
                        : `${String(h.open_time).slice(0, 5)} – ${String(
                            h.close_time
                          ).slice(0, 5)}`}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
