import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Clock,
  MapPin,
  Phone,
  Scissors,
  Star,
  Users,
} from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { withServiceDb } from "@/lib/db/pool";
import { formatKES, formatWaitMinutes, getDayName } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ShopProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const shop = await withServiceDb(async (client) => {
    const branchRes = await client.query<{
      id: string;
      slug: string;
      branch_name: string;
      organization_name: string;
      town: string;
      area: string;
      address: string;
      phone: string | null;
      description: string;
      cover_image_url: string;
      queue_status: string;
      arrival_grace_minutes: number;
      notify_threshold_primary: number;
      notify_threshold_final: number;
    }>(
      `SELECT b.id, b.slug, b.name AS branch_name, o.name AS organization_name,
              b.town, b.area, b.address, b.phone, b.description,
              COALESCE(b.cover_image_url, o.cover_image_url, '/images/hero-shop.jpg') AS cover_image_url,
              COALESCE(q.status, 'closed') AS queue_status,
              COALESCE(q.arrival_grace_minutes, 10) AS arrival_grace_minutes,
              COALESCE(q.notify_threshold_primary, 3) AS notify_threshold_primary,
              COALESCE(q.notify_threshold_final, 1) AS notify_threshold_final
       FROM public.branches b
       JOIN public.organizations o ON o.id = b.organization_id
       LEFT JOIN public.queues q ON q.branch_id = b.id
       WHERE b.slug = $1 AND b.is_active = true AND b.deleted_at IS NULL
         AND o.status IN ('active', 'trial') AND o.deleted_at IS NULL`,
      [slug]
    );
    const branch = branchRes.rows[0];
    if (!branch) return null;

    const [barbersRes, servicesRes, hoursRes, statsRes, reviewsRes] =
      await Promise.all([
        client.query<{
          id: string;
          display_name: string;
          specialty: string;
          bio: string;
          availability_status: string;
          average_service_minutes: number;
        }>(
          `SELECT id, display_name, specialty, bio, availability_status, average_service_minutes
           FROM public.barbers
           WHERE branch_id = $1 AND is_active = true AND deleted_at IS NULL
           ORDER BY display_name ASC`,
          [branch.id]
        ),
        client.query<{
          id: string;
          name: string;
          description: string;
          category: string;
          price_kes: number;
          duration_minutes: number;
        }>(
          `SELECT id, name, description, category, price_kes, duration_minutes
           FROM public.services
           WHERE branch_id = $1 AND is_active = true AND deleted_at IS NULL
           ORDER BY sort_order ASC, price_kes ASC`,
          [branch.id]
        ),
        client.query<{
          day_of_week: number;
          open_time: string;
          close_time: string;
          is_closed: boolean;
        }>(
          `SELECT day_of_week, open_time, close_time, is_closed
           FROM public.business_hours
           WHERE branch_id = $1 ORDER BY day_of_week ASC`,
          [branch.id]
        ),
        client.query<{
          waiting_count: number;
          max_wait_minutes: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status IN ('waiting', 'notified'))::int AS waiting_count,
             COALESCE(MAX(estimated_wait_minutes) FILTER (WHERE status IN ('waiting', 'notified')), 0)::int AS max_wait_minutes
           FROM public.queue_tickets
           WHERE branch_id = $1`,
          [branch.id]
        ),
        client.query<{
          id: string;
          rating: number;
          comment: string;
          barber_name: string | null;
          created_at: string;
        }>(
          `SELECT r.id, r.rating, r.comment, r.created_at, br.display_name AS barber_name
           FROM public.reviews r
           LEFT JOIN public.barbers br ON br.id = r.barber_id
           WHERE r.branch_id = $1 AND r.is_public = true
           ORDER BY r.created_at DESC LIMIT 8`,
          [branch.id]
        ),
      ]);

    return {
      ...branch,
      barbers: barbersRes.rows,
      services: servicesRes.rows,
      hours: hoursRes.rows,
      stats: statsRes.rows[0] ?? { waiting_count: 0, max_wait_minutes: 0 },
      reviews: reviewsRes.rows,
    };
  });

  if (!shop) {
    notFound();
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-10">
        <div className="bq-container space-y-8">
          {/* Shop Banner */}
          <div className="overflow-hidden rounded-3xl border border-charcoal/10 bg-white shadow-card">
            <div className="grid lg:grid-cols-12">
              <div className="relative min-h-[240px] bg-forest lg:col-span-5">
                <img
                  src={shop.cover_image_url}
                  alt={shop.branch_name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 lg:col-span-7">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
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
                        ? "Virtual Queue Open"
                        : shop.queue_status === "paused"
                          ? "Queue Paused"
                          : "Queue Closed"}
                    </Badge>
                    <span className="text-xs font-medium text-charcoal-500">
                      {shop.organization_name}
                    </span>
                  </div>

                  <h1 className="font-heading text-3xl font-extrabold text-forest">
                    {shop.branch_name}
                  </h1>
                  <p className="text-sm leading-relaxed text-charcoal-600">
                    {shop.description}
                  </p>

                  <div className="flex flex-wrap gap-4 pt-1 text-xs text-charcoal-600">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-forest" />
                      {shop.address || `${shop.area}, ${shop.town}`}
                    </span>
                    {shop.phone && (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-4 w-4 text-forest" />
                        {shop.phone}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 rounded-2xl bg-cream p-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-charcoal-500">
                      In Queue
                    </p>
                    <p className="mt-0.5 font-heading text-2xl font-extrabold text-forest">
                      {shop.stats.waiting_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-charcoal-500">
                      Est. Wait
                    </p>
                    <p className="mt-0.5 font-heading text-lg font-bold text-charcoal">
                      {formatWaitMinutes(shop.stats.max_wait_minutes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase text-charcoal-500">
                      Grace Period
                    </p>
                    <p className="mt-0.5 font-heading text-lg font-bold text-charcoal">
                      {shop.arrival_grace_minutes} min
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/shops/${shop.slug}/join`}>
                    <Button
                      size="lg"
                      variant="default"
                      disabled={shop.queue_status !== "open"}
                    >
                      Join Virtual Queue
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link href="/explore">
                    <Button size="lg" variant="outline">
                      Back to Explore
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-12">
            {/* Services & Barbers */}
            <div className="space-y-8 lg:col-span-8">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Scissors className="h-5 w-5 text-forest" />
                    Services &amp; Pricing (KES)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {shop.services.length === 0 ? (
                    <p className="text-sm text-charcoal-500">
                      This branch has not published services yet.
                    </p>
                  ) : (
                    shop.services.map((svc) => (
                      <div
                        key={svc.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-charcoal/10 bg-cream/60 p-4 sm:flex-row sm:items-center"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-heading text-base font-bold text-charcoal">
                              {svc.name}
                            </h3>
                            <Badge variant="muted">{svc.category}</Badge>
                          </div>
                          {svc.description && (
                            <p className="mt-1 text-xs text-charcoal-600">
                              {svc.description}
                            </p>
                          )}
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-charcoal-500">
                            <Clock className="h-3.5 w-3.5" />
                            {svc.duration_minutes} minutes
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-heading text-lg font-extrabold text-forest">
                            {formatKES(svc.price_kes)}
                          </span>
                          <Link href={`/shops/${shop.slug}/join?serviceId=${svc.id}`}>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={shop.queue_status !== "open"}
                            >
                              Select
                            </Button>
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-forest" />
                    Barbers on Team
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  {shop.barbers.length === 0 ? (
                    <p className="text-sm text-charcoal-500">
                      No active barbers listed for this branch yet.
                    </p>
                  ) : (
                    shop.barbers.map((barber) => (
                      <div
                        key={barber.id}
                        className="rounded-2xl border border-charcoal/10 bg-white p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-heading text-base font-bold text-charcoal">
                              {barber.display_name}
                            </h3>
                            <p className="text-xs font-medium text-forest">
                              {barber.specialty}
                            </p>
                          </div>
                          <Badge
                            variant={
                              barber.availability_status === "available"
                                ? "success"
                                : barber.availability_status === "busy"
                                  ? "warning"
                                  : "muted"
                            }
                          >
                            {barber.availability_status.replace("_", " ")}
                          </Badge>
                        </div>
                        {barber.bio && (
                          <p className="mt-2 text-xs leading-relaxed text-charcoal-600">
                            {barber.bio}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Hours & Reviews */}
            <div className="space-y-6 lg:col-span-4">
              <Card>
                <CardHeader>
                  <CardTitle>Opening Hours (EAT)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {shop.hours.map((h) => (
                    <div
                      key={h.day_of_week}
                      className="flex items-center justify-between border-b border-charcoal/5 py-1.5 last:border-none"
                    >
                      <span className="font-medium text-charcoal-700">
                        {getDayName(h.day_of_week)}
                      </span>
                      <span className="text-xs text-charcoal-500">
                        {h.is_closed
                          ? "Closed"
                          : `${String(h.open_time).slice(0, 5)} – ${String(
                              h.close_time
                            ).slice(0, 5)}`}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Star className="h-5 w-5 text-forest" />
                    Verified Customer Reviews
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {shop.reviews.length === 0 ? (
                    <p className="text-xs text-charcoal-500">
                      No reviews submitted yet. Complete a visit to leave the first
                      verified review.
                    </p>
                  ) : (
                    shop.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-charcoal/10 bg-cream/60 p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-forest">
                            {"★".repeat(rev.rating)}
                            {"☆".repeat(5 - rev.rating)}
                          </span>
                          {rev.barber_name && (
                            <span className="text-[11px] text-charcoal-500">
                              Barber: {rev.barber_name}
                            </span>
                          )}
                        </div>
                        {rev.comment && (
                          <p className="mt-1.5 text-xs text-charcoal-700">
                            {rev.comment}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
