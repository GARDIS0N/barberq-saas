"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MapPin, Plus, QrCode, ExternalLink } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";

interface BranchRow {
  id: string;
  name: string;
  slug: string;
  town: string;
  area: string;
  address: string;
  phone: string | null;
  is_active: boolean;
  queue_status: string;
  barber_count: number;
  service_count: number;
  qrJoinUrl: string;
  qrDataUrl: string;
}

export default function OwnerBranchesPage() {
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [limit, setLimit] = useState<{
    currentCount: number;
    maxAllowed: number;
    planName: string;
  } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: "",
    town: "Nairobi",
    area: "",
    address: "",
    phone: "",
    description: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const res = await fetch("/api/owner/branches");
    if (res.ok) {
      const data = await res.json();
      setBranches(data.branches || []);
      setLimit(data.limit || null);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create branch");
        return;
      }
      setForm({
        name: "",
        town: "Nairobi",
        area: "",
        address: "",
        phone: "",
        description: "",
      });
      setShowCreate(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function toggleBranch(branch: BranchRow) {
    await fetch("/api/owner/branches", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: branch.id, isActive: !branch.is_active }),
    });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-extrabold text-forest">
            Branches &amp; QR Check-In Codes
          </h2>
          <p className="text-sm text-charcoal-500">
            {limit
              ? `Using ${limit.currentCount} of ${limit.maxAllowed} branch(es) on your ${limit.planName} plan.`
              : "Manage physical locations and printable QR queue codes."}
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" />
          Add Branch
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showCreate && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create New Branch</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Branch Name</Label>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Westlands Branch"
                />
              </div>
              <div className="space-y-1">
                <Label>Town / City</Label>
                <Input
                  required
                  value={form.town}
                  onChange={(e) => setForm({ ...form, town: e.target.value })}
                  placeholder="Nairobi"
                />
              </div>
              <div className="space-y-1">
                <Label>Area / Estate</Label>
                <Input
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  placeholder="Westlands"
                />
              </div>
              <div className="space-y-1">
                <Label>Kenyan Phone (optional)</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0712 345 678"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Street Address</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Woodvale Grove, Ground Floor"
                />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  {saving ? "Creating..." : "Create Branch"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreate(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {branches.map((b) => (
          <Card key={b.id} className="p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-lg font-bold text-forest">
                    {b.name}
                  </h3>
                  <Badge variant={b.is_active ? "success" : "muted"}>
                    {b.is_active ? "Active" : "Inactive"}
                  </Badge>
                  <Badge variant="lime">Queue: {b.queue_status}</Badge>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-charcoal-600">
                  <MapPin className="h-3.5 w-3.5 text-forest" />
                  {b.address || `${b.area}, ${b.town}`}
                </p>
                <p className="text-xs text-charcoal-500">
                  {b.barber_count} barbers &bull; {b.service_count} services
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link href={`/shops/${b.slug}`}>
                    <Button size="sm" variant="outline">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Public Profile
                    </Button>
                  </Link>
                  <a href={b.qrDataUrl} download={`${b.slug}-qr.png`}>
                    <Button size="sm" variant="default">
                      <QrCode className="h-3.5 w-3.5" />
                      Download QR
                    </Button>
                  </a>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void toggleBranch(b)}
                  >
                    {b.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </div>

              <div className="shrink-0 text-center">
                <img
                  src={b.qrDataUrl}
                  alt={`QR Code for ${b.name}`}
                  className="h-28 w-28 rounded-xl border border-charcoal/15 bg-white p-1.5"
                />
                <p className="mt-1 text-[10px] font-semibold text-charcoal-400">
                  Scan to join queue
                </p>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
