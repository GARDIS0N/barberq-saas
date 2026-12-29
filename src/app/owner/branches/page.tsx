"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Calendar, Clock, MapPin, Plus, QrCode, ExternalLink, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";
import { getDayName } from "@/lib/utils";

interface BranchHour {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
}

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
  hours: BranchHour[];
  qrJoinUrl: string;
  qrDataUrl: string;
}

interface ClosureRow {
  id: string;
  branch_id: string;
  branch_name: string;
  closure_date: string;
  reason: string;
}

export default function OwnerBranchesPage() {
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [closures, setClosures] = useState<ClosureRow[]>([]);
  const [limit, setLimit] = useState<{
    currentCount: number;
    maxAllowed: number;
    planName: string;
  } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchDraft, setBranchDraft] = useState({
    name: "",
    town: "",
    area: "",
    address: "",
    phone: "",
  });
  const [editingHoursBranchId, setEditingHoursBranchId] = useState<string | null>(null);
  const [hoursDraft, setHoursDraft] = useState<BranchHour[]>([]);
  const [form, setForm] = useState({
    name: "",
    town: "Nairobi",
    area: "",
    address: "",
    phone: "",
    description: "",
  });
  const [closureForm, setClosureForm] = useState({
    branchId: "",
    closureDate: "",
    reason: "",
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function saveBranchDetails(branchId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/branches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: branchId,
          name: branchDraft.name,
          town: branchDraft.town,
          area: branchDraft.area,
          address: branchDraft.address,
          phone: branchDraft.phone,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Could not update branch details");
        return;
      }
      setEditingBranchId(null);
      setNotice("Branch details updated.");
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function load() {
    const [res, cRes] = await Promise.all([
      fetch("/api/owner/branches"),
      fetch("/api/owner/closures"),
    ]);
    if (res.ok) {
      const data = await res.json();
      setBranches(data.branches || []);
      setLimit(data.limit || null);
      setClosureForm((prev) => ({
        ...prev,
        branchId: prev.branchId || data.branches?.[0]?.id || "",
      }));
    }
    if (cRes.ok) {
      const cd = await cRes.json();
      setClosures(cd.closures || []);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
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
      setNotice("Branch created with live queue and QR check-in code.");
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

  async function saveHours(branchId: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/owner/branches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: branchId, hours: hoursDraft }),
      });
      if (res.ok) {
        setEditingHoursBranchId(null);
        setNotice("Branch operating hours updated (Africa/Nairobi).");
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  async function addClosure(e: React.FormEvent) {
    e.preventDefault();
    if (!closureForm.branchId || !closureForm.closureDate) return;
    setError(null);
    const res = await fetch("/api/owner/closures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(closureForm),
    });
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Could not schedule closure");
      return;
    }
    setClosureForm((prev) => ({ ...prev, closureDate: "", reason: "" }));
    setNotice("Special closure date scheduled.");
    await load();
  }

  async function removeClosure(id: string) {
    await fetch(`/api/owner/closures?id=${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-extrabold text-forest">
            Branches, Hours &amp; QR Codes
          </h2>
          <p className="text-sm text-charcoal-500">
            {limit
              ? `Using ${limit.currentCount} of ${limit.maxAllowed} branch(es) on your ${limit.planName} plan.`
              : "Manage physical locations, opening hours, holiday closures, and QR codes."}
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" />
          Add Branch
        </Button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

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
        {branches.map((b) => {
          const editingHours = editingHoursBranchId === b.id;
          return (
            <Card key={b.id} className="p-6 space-y-5">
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
                    <Link
                      href={`/shops/${b.slug}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Public Profile
                    </Link>
                    <a
                      href={b.qrDataUrl}
                      download={`${b.slug}-qr.png`}
                      className={buttonVariants({ variant: "default", size: "sm" })}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Download QR
                    </a>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (editingBranchId === b.id) {
                          setEditingBranchId(null);
                        } else {
                          setEditingBranchId(b.id);
                          setBranchDraft({
                            name: b.name,
                            town: b.town,
                            area: b.area || "",
                            address: b.address || "",
                            phone: b.phone || "",
                          });
                        }
                      }}
                    >
                      {editingBranchId === b.id ? "Close Edit" : "Edit Details"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (editingHours) {
                          setEditingHoursBranchId(null);
                        } else {
                          setEditingHoursBranchId(b.id);
                          setHoursDraft(
                            b.hours.map((h) => ({
                              ...h,
                              open_time: String(h.open_time).slice(0, 5),
                              close_time: String(h.close_time).slice(0, 5),
                            }))
                          );
                        }
                      }}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {editingHours ? "Close Hours" : "Edit Hours"}
                    </Button>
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

              {editingBranchId === b.id && (
                <div className="grid gap-3 border-t border-charcoal/10 pt-4 text-xs sm:grid-cols-2">
                  <div>
                    <Label>Branch Name</Label>
                    <Input
                      value={branchDraft.name}
                      onChange={(e) =>
                        setBranchDraft({ ...branchDraft, name: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Town</Label>
                    <Input
                      value={branchDraft.town}
                      onChange={(e) =>
                        setBranchDraft({ ...branchDraft, town: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Area / Estate</Label>
                    <Input
                      value={branchDraft.area}
                      onChange={(e) =>
                        setBranchDraft({ ...branchDraft, area: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label>Phone (+254)</Label>
                    <Input
                      value={branchDraft.phone}
                      onChange={(e) =>
                        setBranchDraft({ ...branchDraft, phone: e.target.value })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Street Address</Label>
                    <Input
                      value={branchDraft.address}
                      onChange={(e) =>
                        setBranchDraft({ ...branchDraft, address: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex gap-2 sm:col-span-2">
                    <Button
                      size="sm"
                      disabled={saving}
                      onClick={() => void saveBranchDetails(b.id)}
                    >
                      {saving ? "Saving..." : "Save Branch Details"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingBranchId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {editingHours && (
                <div className="space-y-2.5 border-t border-charcoal/10 pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-forest">
                    Weekly Opening Hours (EAT)
                  </p>
                  <div className="space-y-2">
                    {hoursDraft.map((h, idx) => (
                      <div
                        key={h.day_of_week}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream px-3 py-2 text-xs"
                      >
                        <span className="w-24 font-semibold text-charcoal">
                          {getDayName(h.day_of_week)}
                        </span>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={h.is_closed}
                            onChange={(e) => {
                              const next = [...hoursDraft];
                              next[idx] = { ...h, is_closed: e.target.checked };
                              setHoursDraft(next);
                            }}
                          />
                          <span>Closed</span>
                        </label>
                        {!h.is_closed && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={h.open_time}
                              onChange={(e) => {
                                const next = [...hoursDraft];
                                next[idx] = { ...h, open_time: e.target.value };
                                setHoursDraft(next);
                              }}
                              className="rounded-lg border border-charcoal/20 bg-white px-2 py-1"
                            />
                            <span>to</span>
                            <input
                              type="time"
                              value={h.close_time}
                              onChange={(e) => {
                                const next = [...hoursDraft];
                                next[idx] = { ...h, close_time: e.target.value };
                                setHoursDraft(next);
                              }}
                              className="rounded-lg border border-charcoal/20 bg-white px-2 py-1"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => void saveHours(b.id)}
                  >
                    {saving ? "Saving..." : "Save Operating Hours"}
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Special Closures / Public Holidays */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-5 w-5 text-forest" />
            Special Closures &amp; Holiday Dates
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={addClosure}
            className="grid gap-3 rounded-2xl bg-cream p-4 sm:grid-cols-4"
          >
            <Select
              value={closureForm.branchId}
              onChange={(e) =>
                setClosureForm({ ...closureForm, branchId: e.target.value })
              }
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
            <Input
              type="date"
              required
              value={closureForm.closureDate}
              onChange={(e) =>
                setClosureForm({ ...closureForm, closureDate: e.target.value })
              }
            />
            <Input
              required
              placeholder="Reason (e.g. Jamhuri Day)"
              value={closureForm.reason}
              onChange={(e) =>
                setClosureForm({ ...closureForm, reason: e.target.value })
              }
            />
            <Button type="submit">Schedule Closure</Button>
          </form>

          {closures.length === 0 ? (
            <p className="text-xs text-charcoal-500">
              No special closure dates scheduled.
            </p>
          ) : (
            <div className="space-y-2">
              {closures.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-charcoal/10 bg-white px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-forest">{c.closure_date}</span>
                    <span className="ml-2 font-semibold text-charcoal">
                      {c.reason}
                    </span>
                    <span className="ml-2 text-charcoal-500">
                      &bull; {c.branch_name}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => void removeClosure(c.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
