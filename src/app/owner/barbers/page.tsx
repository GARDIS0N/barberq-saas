"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";

interface BarberRow {
  id: string;
  display_name: string;
  specialty: string;
  bio: string;
  branch_id: string;
  branch_name: string;
  availability_status: string;
  average_service_minutes: number;
  total_completed: number;
  avg_rating: string | null;
}

export default function OwnerBarbersPage() {
  const [barbers, setBarbers] = useState<BarberRow[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [limit, setLimit] = useState<{
    currentCount: number;
    maxAllowed: number;
    planName: string;
  } | null>(null);
  const [form, setForm] = useState({
    branchId: "",
    displayName: "",
    specialty: "Skin Fades & Lineups",
    bio: "",
    phone: "",
    averageServiceMinutes: 30,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [bRes, brRes] = await Promise.all([
      fetch("/api/owner/branches"),
      fetch("/api/owner/barbers"),
    ]);
    if (bRes.ok) {
      const bd = await bRes.json();
      setBranches(bd.branches || []);
      setForm((prev) => ({
        ...prev,
        branchId: prev.branchId || bd.branches?.[0]?.id || "",
      }));
    }
    if (brRes.ok) {
      const d = await brRes.json();
      setBarbers(d.barbers || []);
      setLimit(d.limit || null);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAddBarber(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/barbers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          averageServiceMinutes: Number(form.averageServiceMinutes),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not add barber");
        return;
      }
      setForm((prev) => ({
        ...prev,
        displayName: "",
        bio: "",
        phone: "",
      }));
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function removeBarber(id: string) {
    await fetch(`/api/owner/barbers?id=${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Barber Team Management
        </h2>
        <p className="text-sm text-charcoal-500">
          {limit
            ? `Using ${limit.currentCount} of ${limit.maxAllowed} barber chair(s) on your ${limit.planName} plan.`
            : "Add barbers, assign them to branches, and monitor performance."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-5 w-5 text-forest" />
            Add a Barber Profile
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAddBarber}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1">
              <Label htmlFor="barber-branch">Branch</Label>
              <Select
                id="barber-branch"
                value={form.branchId}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="barber-name">Barber Name</Label>
              <Input
                id="barber-name"
                required
                value={form.displayName}
                onChange={(e) =>
                  setForm({ ...form, displayName: e.target.value })
                }
                placeholder="e.g. Samuel Otieno"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="barber-specialty">Specialty</Label>
              <Input
                id="barber-specialty"
                value={form.specialty}
                onChange={(e) =>
                  setForm({ ...form, specialty: e.target.value })
                }
                placeholder="Skin Fades & Beard Trim"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="barber-duration">Avg Cut Time (min)</Label>
              <Input
                id="barber-duration"
                type="number"
                min={5}
                max={180}
                value={form.averageServiceMinutes}
                onChange={(e) =>
                  setForm({
                    ...form,
                    averageServiceMinutes: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Button id="barber-submit" type="submit" disabled={saving || !form.branchId}>
                {saving ? "Adding..." : "Add Barber to Branch"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {barbers.length === 0 ? (
          <Card className="p-8 text-center text-sm text-charcoal-500 md:col-span-2 lg:col-span-3">
            <Users className="mx-auto h-8 w-8 text-charcoal-300" />
            <p className="mt-2">No barbers added yet. Add your first barber above.</p>
          </Card>
        ) : (
          barbers.map((b) => (
            <Card key={b.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-heading text-base font-bold text-charcoal">
                    {b.display_name}
                  </h3>
                  <p className="text-xs font-medium text-forest">{b.specialty}</p>
                  <p className="text-xs text-charcoal-500">{b.branch_name}</p>
                </div>
                <Badge
                  variant={
                    b.availability_status === "available"
                      ? "success"
                      : b.availability_status === "busy"
                        ? "default"
                        : "muted"
                  }
                >
                  {b.availability_status.replace("_", " ")}
                </Badge>
              </div>
              <div className="flex items-center justify-between border-t border-charcoal/10 pt-3 text-xs text-charcoal-600">
                <span>
                  {b.total_completed} cuts completed
                  {b.avg_rating ? ` • ★ ${b.avg_rating}` : ""}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => void removeBarber(b.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
