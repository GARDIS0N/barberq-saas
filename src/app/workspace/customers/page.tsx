"use client";

import { useEffect, useState } from "react";
import { Search, Star, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Skeleton } from "@/components/ui/input";
import { formatNairobiDateTime } from "@/lib/utils";

interface CustomerRow {
  id: string;
  full_name: string;
  phone_e164: string;
  total_visits: number;
  total_tickets: number;
  preferred_barber_name: string | null;
  last_visit_at: string | null;
  has_consent: boolean;
}

interface ReviewRow {
  id: string;
  rating: number;
  comment: string;
  customer_name: string | null;
  barber_name: string | null;
  created_at: string;
}

export default function WorkspaceCustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  async function load(search = "") {
    setLoading(true);
    try {
      const qs = search ? `?q=${encodeURIComponent(search)}` : "";
      const res = await fetch(`/api/owner/customers${qs}`);
      if (res.ok) {
        const data = await res.json();
        setCustomers(data.customers || []);
        setReviews(data.reviews || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-2xl font-extrabold text-forest">
            Customers &amp; Visit History
          </h2>
          <p className="text-sm text-charcoal-500">
            Strictly scoped to your barbershop organization.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              void load(e.target.value);
            }}
            placeholder="Search name or +254..."
            className="pl-9"
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-5 w-5 text-forest" />
            Customer Records ({customers.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : customers.length === 0 ? (
            <p className="py-8 text-center text-sm text-charcoal-500">
              No customers recorded yet. Customers appear here automatically as
              they join your queue.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-charcoal/10 text-xs uppercase text-charcoal-500">
                  <tr>
                    <th className="py-3 pr-4">Customer</th>
                    <th className="py-3 pr-4">Phone</th>
                    <th className="py-3 pr-4">Completed Visits</th>
                    <th className="py-3 pr-4">Preferred Barber</th>
                    <th className="py-3 pr-4">Consent</th>
                    <th className="py-3 pr-4">Last Visit</th>
                    <th className="py-3">Kenya DPA Privacy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-charcoal/5">
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4 font-semibold text-charcoal">
                        {c.full_name}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-charcoal-600">
                        {c.phone_e164}
                      </td>
                      <td className="py-3 pr-4 font-bold text-forest">
                        {c.total_visits} ({c.total_tickets} tickets)
                      </td>
                      <td className="py-3 pr-4 text-charcoal-600">
                        {c.preferred_barber_name || "Any"}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={c.has_consent ? "success" : "muted"}>
                          {c.has_consent ? "Consented" : "No Consent"}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-xs text-charcoal-500">
                        {c.last_visit_at
                          ? formatNairobiDateTime(c.last_visit_at)
                          : "—"}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <a
                            href={`/api/owner/customers/${c.id}/privacy`}
                            download={`barberq-customer-${c.id.slice(0, 8)}.json`}
                            className="rounded-lg border border-charcoal/20 px-2.5 py-1 text-xs font-semibold text-forest hover:bg-forest-50"
                          >
                            Export JSON
                          </a>
                          <button
                            type="button"
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `Erase all personal data for ${c.full_name} under Kenya DPA 2019? This cannot be undone.`
                                )
                              ) {
                                return;
                              }
                              const res = await fetch(
                                `/api/owner/customers/${c.id}/privacy`,
                                { method: "DELETE" }
                              );
                              if (res.ok) {
                                void load(q);
                              }
                            }}
                            className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            Erase PII
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Star className="h-5 w-5 text-forest" />
            Customer Feedback ({reviews.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {reviews.length === 0 ? (
            <p className="text-sm text-charcoal-500">
              No verified customer reviews yet.
            </p>
          ) : (
            reviews.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-charcoal/10 bg-cream/60 p-4"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-forest">
                    {"★".repeat(r.rating)}
                    {"☆".repeat(5 - r.rating)}
                  </span>
                  <span className="text-charcoal-500">
                    {r.barber_name || "Shop"}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-charcoal-700">
                  {r.comment || "Rated without written comment."}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
