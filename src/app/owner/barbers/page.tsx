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
  service_ids?: string[];
}

interface BranchServiceOption {
  id: string;
  branch_id: string;
  name: string;
}

export default function OwnerBarbersPage() {
  const [barbers, setBarbers] = useState<BarberRow[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [services, setServices] = useState<BranchServiceOption[]>([]);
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
  const [editingBarberId, setEditingBarberId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    displayName: "",
    specialty: "",
    averageServiceMinutes: 30,
    serviceIds: [] as string[],
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [bRes, brRes, sRes] = await Promise.all([
      fetch("/api/owner/branches"),
      fetch("/api/owner/barbers"),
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
    if (brRes.ok) {
      const d = await brRes.json();
      setBarbers(d.barbers || []);
      setLimit(d.limit || null);
    }
    if (sRes.ok) {
      const sd = await sRes.json();
      setServices(sd.services || []);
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

  async function saveBarberEdit(id: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/owner/barbers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          displayName: editDraft.displayName,
          specialty: editDraft.specialty,
          averageServiceMinutes: Number(editDraft.averageServiceMinutes),
          serviceIds: editDraft.serviceIds,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        setError(d.error || "Could not update barber");
        return;
      }
      setEditingBarberId(null);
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
            : "Add barbers, assign them to branches, configure services, and monitor performance."}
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
          barbers.map((b) => {
            const isEditing = editingBarberId === b.id;
            const branchServices = services.filter((s) => s.branch_id === b.branch_id);
            return (
              <Card key={b.id} className="p-5 space-y-3">
                {isEditing ? (
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <Label>Barber Name</Label>
                      <Input
                        value={editDraft.displayName}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, displayName: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label>Specialty</Label>
                      <Input
                        value={editDraft.specialty}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, specialty: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label>Avg Cut Time (min)</Label>
                      <Input
                        type="number"
                        min={5}
                        max={240}
                        value={editDraft.averageServiceMinutes}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            averageServiceMinutes: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    {branchServices.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <Label>Assigned Services (leave unchecked for all)</Label>
                        <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl bg-cream p-2.5">
                          {branchServices.map((svc) => {
                            const checked = editDraft.serviceIds.includes(svc.id);
                            return (
                              <label
                                key={svc.id}
                                className="flex items-center gap-2 text-xs text-charcoal-700"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...editDraft.serviceIds, svc.id]
                                      : editDraft.serviceIds.filter((x) => x !== svc.id);
                                    setEditDraft({ ...editDraft, serviceIds: next });
                                  }}
                                />
                                <span>{svc.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        disabled={saving}
                        onClick={() => void saveBarberEdit(b.id)}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingBarberId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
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
                    <p className="text-[11px] text-charcoal-500">
                      Services:{" "}
                      {b.service_ids && b.service_ids.length > 0
                        ? `${b.service_ids.length} assigned`
                        : "All branch services"}
                    </p>
                    <div className="flex items-center justify-between border-t border-charcoal/10 pt-3 text-xs text-charcoal-600">
                      <span>
                        {b.total_completed} cuts
                        {b.avg_rating ? ` • ★ ${b.avg_rating}` : ""}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingBarberId(b.id);
                            setEditDraft({
                              displayName: b.display_name,
                              specialty: b.specialty,
                              averageServiceMinutes: b.average_service_minutes,
                              serviceIds: b.service_ids || [],
                            });
                          }}
                        >
                          Edit &amp; Skills
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50"
                          onClick={() => void removeBarber(b.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </Card>
            );
          })
        )}
      </div>

      {/* Staff Workspace Login Invitations */}
      <StaffAccessPanel branches={branches} barbers={barbers} />
    </div>
  );
}

function StaffAccessPanel({
  branches,
  barbers,
}: {
  branches: Array<{ id: string; name: string }>;
  barbers: BarberRow[];
}) {
  const [staff, setStaff] = useState<
    Array<{
      id: string;
      full_name: string;
      email: string;
      role: string;
      branch_name: string | null;
    }>
  >([]);
  const [invite, setInvite] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    role: "barber" as "manager" | "barber" | "receptionist",
    branchId: "",
    linkBarberId: "",
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadStaff() {
    const res = await fetch("/api/owner/staff");
    if (res.ok) {
      const d = await res.json();
      setStaff(d.staff || []);
    }
  }

  useEffect(() => {
    void loadStaff();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const res = await fetch("/api/owner/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: invite.fullName,
          email: invite.email,
          phone: invite.phone,
          password: invite.password,
          role: invite.role,
          branchId: invite.branchId || branches[0]?.id || null,
          linkBarberId: invite.linkBarberId || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErrMsg(d.error || "Could not provision staff account");
        return;
      }
      setStatusMsg(
        `Staff login created for ${invite.email} (${invite.role}). They can now sign in at /login.`
      );
      setInvite({
        fullName: "",
        email: "",
        phone: "",
        password: "",
        role: "barber",
        branchId: branches[0]?.id || "",
        linkBarberId: "",
      });
      await loadStaff();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          Staff Workspace Logins &amp; Role Access ({staff.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {statusMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {errMsg}
          </div>
        )}

        <form
          onSubmit={handleInvite}
          className="grid gap-3 rounded-2xl bg-cream p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <Input
            required
            placeholder="Staff Full Name"
            value={invite.fullName}
            onChange={(e) => setInvite({ ...invite, fullName: e.target.value })}
          />
          <Input
            required
            type="email"
            placeholder="staff@shop.co.ke"
            value={invite.email}
            onChange={(e) => setInvite({ ...invite, email: e.target.value })}
          />
          <Input
            required
            type="password"
            minLength={8}
            placeholder="Temp password (8+)"
            value={invite.password}
            onChange={(e) => setInvite({ ...invite, password: e.target.value })}
          />
          <Select
            value={invite.role}
            onChange={(e) =>
              setInvite({
                ...invite,
                role: e.target.value as "manager" | "barber" | "receptionist",
              })
            }
          >
            <option value="barber">Barber</option>
            <option value="receptionist">Receptionist</option>
            <option value="manager">Manager</option>
          </Select>
          <Select
            value={invite.linkBarberId}
            onChange={(e) =>
              setInvite({ ...invite, linkBarberId: e.target.value })
            }
          >
            <option value="">Link to chair (optional)</option>
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.display_name}
              </option>
            ))}
          </Select>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Adding..." : "Invite Staff"}
          </Button>
        </form>

        <div className="space-y-2">
          {staff.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-charcoal/10 bg-white px-4 py-2.5 text-xs"
            >
              <div>
                <span className="font-bold text-charcoal">{m.full_name}</span>
                <span className="ml-2 text-charcoal-500">{m.email}</span>
                {m.branch_name && (
                  <span className="ml-2 text-charcoal-400">
                    &bull; {m.branch_name}
                  </span>
                )}
              </div>
              <Badge variant={m.role === "owner" ? "default" : "lime"}>
                {m.role}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
