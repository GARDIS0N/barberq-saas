"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import {
  MapPin,
  Search,
  Star,
  Ticket,
  Users,
  ArrowRight,
  Scissors,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select, Skeleton } from "@/components/ui/input";
import { formatKES, formatWaitMinutes } from "@/lib/utils";

interface ShopCard {
  id: string;
  slug: string;
  branch_name: string;
  organization_name: string;
  town: string;
  area: string;
  address: string;
  description: string;
  cover_image_url: string;
  queue_status: "open" | "paused" | "closed";
  virtual_queue_enabled: boolean;
  waiting_count: number;
  active_barbers_count: number;
  min_price_kes: number | null;
  estimated_wait_minutes: number;
  average_rating: string | null;
  review_count: number;
}

interface RecentTicket {
  publicToken: string;
  ticketNumber: string;
  shopName: string;
  serviceName: string;
  joinedAt: string;
}

export default function ExplorePage() {
  const [shops, setShops] = useState<ShopCard[]>([]);
  const [towns, setTowns] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [town, setTown] = useState("all");
  const [loading, setLoading] = useState(true);
  const [recentTickets, setRecentTickets] = useState<RecentTicket[]>([]);

  const loadShops = useCallback(async (searchText: string, selectedTown: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchText.trim()) params.set("q", searchText.trim());
      if (selectedTown && selectedTown !== "all") params.set("town", selectedTown);
      const res = await fetch(`/api/public/shops?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setShops(data.shops || []);
        setTowns(data.towns || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShops("", "all");
    try {
      const stored = localStorage.getItem("barberq_recent_tickets");
      if (stored) {
        setRecentTickets(JSON.parse(stored));
      }
    } catch {
      // Ignore storage errors
    }
  }, [loadShops]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    void loadShops(query, town);
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-10 sm:py-14">
        <div className="bq-container space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
              Explore Participating Barbershops
            </p>
            <h1 className="font-heading text-3xl font-extrabold text-forest sm:text-4xl">
              Find a barbershop and join the live queue.
            </h1>
            <p className="max-w-2xl text-sm text-charcoal-600">
              Compare live waiting counts, barbers on duty, and service prices in KES—no
              account required.
            </p>
          </div>

          {/* Recent Customer Tickets (Previous Visits) */}
          {recentTickets.length > 0 && (
            <div className="rounded-2xl border border-forest/15 bg-forest-50/70 p-4">
              <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest">
                <Ticket className="h-4 w-4" />
                <span>Your Recent Queue Tickets</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {recentTickets.slice(0, 4).map((t) => (
                  <Link
                    key={t.publicToken}
                    href={`/queue/${t.publicToken}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-forest/15 bg-white px-3.5 py-2 text-xs font-medium text-charcoal shadow-sm transition hover:border-forest"
                  >
                    <span className="font-heading font-extrabold text-forest">
                      {t.ticketNumber}
                    </span>
                    <span className="text-charcoal-600">{t.shopName}</span>
                    <span className="text-charcoal-400">&bull; {t.serviceName}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Search & Town Filter */}
          <form
            onSubmit={handleSearch}
            className="grid gap-3 rounded-2xl border border-charcoal/10 bg-white p-4 shadow-card sm:grid-cols-12"
          >
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" />
              <Input
                id="explore-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by shop name, estate, or area (e.g. Kilimani, Nyali)..."
                className="pl-10"
              />
            </div>
            <div className="sm:col-span-3">
              <Select
                id="explore-town"
                aria-label="Filter by town"
                value={town}
                onChange={(e) => {
                  const val = e.target.value;
                  setTown(val);
                  void loadShops(query, val);
                }}
              >
                <option value="all">All Towns in Kenya</option>
                {towns.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" className="w-full">
                Search Barbershops
              </Button>
            </div>
          </form>

          {/* Results Grid */}
          {loading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <Card key={n} className="overflow-hidden">
                  <Skeleton className="h-44 w-full rounded-none" />
                  <div className="space-y-3 p-5">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                </Card>
              ))}
            </div>
          ) : shops.length === 0 ? (
            <Card className="p-12 text-center">
              <Scissors className="mx-auto h-10 w-10 text-charcoal-300" />
              <h2 className="mt-4 font-heading text-xl font-bold text-charcoal">
                No matching barbershops found
              </h2>
              <p className="mt-2 text-sm text-charcoal-500">
                Try clearing your search filter or exploring all towns in Kenya.
              </p>
              <Button
                variant="outline"
                className="mt-5"
                onClick={() => {
                  setQuery("");
                  setTown("all");
                  void loadShops("", "all");
                }}
              >
                Reset filters
              </Button>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => (
                <Card
                  key={shop.id}
                  className="flex flex-col overflow-hidden transition-shadow hover:shadow-elevated"
                >
                  <div className="relative h-44 w-full bg-forest">
                    <img
                      src={shop.cover_image_url || "/images/hero-shop.jpg"}
                      alt={shop.branch_name}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute left-3 top-3 flex items-center gap-2">
                      <Badge
                        variant={
                          shop.queue_status === "open"
                            ? "lime"
                            : shop.queue_status === "paused"
                              ? "warning"
                              : "muted"
                        }
                      >
                        {shop.queue_status === "open"
                          ? "Queue Open"
                          : shop.queue_status === "paused"
                            ? "Queue Paused"
                            : "Queue Closed"}
                      </Badge>
                    </div>
                  </div>

                  <CardContent className="flex flex-1 flex-col justify-between gap-5 p-5">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-heading text-lg font-bold text-charcoal">
                            {shop.branch_name}
                          </h2>
                          <p className="flex items-center gap-1 text-xs text-charcoal-500">
                            <MapPin className="h-3.5 w-3.5 text-forest" />
                            <span>
                              {shop.area ? `${shop.area}, ` : ""}
                              {shop.town}
                            </span>
                          </p>
                        </div>
                        {shop.average_rating && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-cream px-2 py-1 text-xs font-bold text-forest">
                            <Star className="h-3.5 w-3.5 fill-forest text-forest" />
                            {shop.average_rating}
                          </span>
                        )}
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-charcoal-600">
                        {shop.description || shop.address}
                      </p>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-cream p-3 text-center">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-charcoal-500">
                            Waiting
                          </p>
                          <p className="mt-0.5 font-heading text-base font-extrabold text-forest">
                            {shop.waiting_count}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-charcoal-500">
                            Est. Wait
                          </p>
                          <p className="mt-0.5 font-heading text-sm font-bold text-charcoal">
                            {formatWaitMinutes(shop.estimated_wait_minutes)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-charcoal-500">
                            From
                          </p>
                          <p className="mt-0.5 font-heading text-sm font-bold text-charcoal">
                            {shop.min_price_kes !== null
                              ? formatKES(shop.min_price_kes)
                              : "—"}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs text-charcoal-500">
                        <Users className="h-3.5 w-3.5 text-forest" />
                        {shop.active_barbers_count} barber
                        {shop.active_barbers_count === 1 ? "" : "s"} on duty
                      </span>
                      <div className="flex gap-2">
                        <Link href={`/shops/${shop.slug}`}>
                          <Button variant="outline" size="sm">
                            Profile
                          </Button>
                        </Link>
                        <Link href={`/shops/${shop.slug}/join`}>
                          <Button
                            variant="default"
                            size="sm"
                            disabled={shop.queue_status !== "open"}
                          >
                            Join Queue
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
