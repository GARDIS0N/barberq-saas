"use client";

import { useEffect, useState } from "react";
import { Clock, Plus, Scissors, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";
import { formatKES } from "@/lib/utils";

interface ServiceRow {
  id: string;
  name: string;
  description: string;
  category: string;
  price_kes: number;
  duration_minutes: number;
  is_active: boolean;
  branch_name: string;
}

export default function OwnerServicesPage() {
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [form, setForm] = useState({
    branchId: "",
    name: "",
    category: "Haircut",
    priceKes: 600,
    durationMinutes: 30,
    description: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [bRes, sRes] = await Promise.all([
      fetch("/api/owner/branches"),
      fetch("/api/owner/services"),
    ]);
    if (bRes.ok) {
      const bd = await bRes.json();
      setBranches(bd.branches || []);
      setForm((prev) => ({
        ...prev,
        branchId: prev.branchId || bd.branches?.[0]?.id || "",
      }));
    }
    if (sRes.ok) {
      const sd = await sRes.json();
      setServices(sd.services || []);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          priceKes: Number(form.priceKes),
          durationMinutes: Number(form.durationMinutes),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create service");
        return;
      }
      setForm((prev) => ({ ...prev, name: "", description: "" }));
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function toggleService(svc: ServiceRow) {
    await fetch("/api/owner/services", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: svc.id, isActive: !svc.is_active }),
    });
    await load();
  }

  async function deleteService(id: string) {
    await fetch(`/api/owner/services?id=${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Services &amp; Pricing (KES)
        </h2>
        <p className="text-sm text-charcoal-500">
          Service durations power your live queue waiting-time estimates.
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
            Add a Grooming Service
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAddService}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div className="space-y-1">
              <Label htmlFor="svc-branch">Branch</Label>
              <Select
                id="svc-branch"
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
              <Label htmlFor="svc-name">Service Name</Label>
              <Input
                id="svc-name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Executive Skin Fade"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="svc-category">Category</Label>
              <Select
                id="svc-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="Haircut">Haircut</option>
                <option value="Shave">Shave</option>
                <option value="Beard">Beard</option>
                <option value="Combo">Combo</option>
                <option value="Kids">Kids</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="svc-price">Price (KES)</Label>
              <Input
                id="svc-price"
                type="number"
                min={0}
                required
                value={form.priceKes}
                onChange={(e) =>
                  setForm({ ...form, priceKes: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="svc-duration">Duration (min)</Label>
              <Input
                id="svc-duration"
                type="number"
                min={5}
                max={240}
                required
                value={form.durationMinutes}
                onChange={(e) =>
                  setForm({ ...form, durationMinutes: Number(e.target.value) })
                }
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-5">
              <Button id="svc-submit" type="submit" disabled={saving || !form.branchId}>
                {saving ? "Saving..." : "Add Service"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {services.length === 0 ? (
          <Card className="p-8 text-center text-sm text-charcoal-500 md:col-span-2 lg:col-span-3">
            <Scissors className="mx-auto h-8 w-8 text-charcoal-300" />
            <p className="mt-2">No services created yet. Add your first service above.</p>
          </Card>
        ) : (
          services.map((s) => (
            <Card key={s.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-heading text-base font-bold text-charcoal">
                    {s.name}
                  </h3>
                  <p className="text-xs text-charcoal-500">
                    {s.category} &bull; {s.branch_name}
                  </p>
                </div>
                <Badge variant={s.is_active ? "success" : "muted"}>
                  {s.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-heading text-xl font-extrabold text-forest">
                  {formatKES(s.price_kes)}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-charcoal-500">
                  <Clock className="h-3.5 w-3.5" />
                  {s.duration_minutes} min
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-charcoal/10 pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void toggleService(s)}
                >
                  {s.is_active ? "Deactivate" : "Activate"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => void deleteService(s.id)}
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
