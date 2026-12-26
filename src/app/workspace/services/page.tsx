"use client";

import { useEffect, useState } from "react";
import { Clock, Scissors } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/input";
import { formatKES } from "@/lib/utils";

interface ServiceItem {
  id: string;
  name: string;
  description: string;
  category: string;
  price_kes: number;
  duration_minutes: number;
  is_active: boolean;
  branch_name: string;
}

export default function WorkspaceServicesPage() {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/owner/services")
      .then((r) => r.json())
      .then((d) => setServices(d.services || []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-extrabold text-forest">
          Branch Service Menu
        </h2>
        <p className="text-sm text-charcoal-500">
          Configured services, KES prices, and durations used for live ETA
          calculations.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : services.length === 0 ? (
        <Card className="p-8 text-center text-sm text-charcoal-500">
          No services configured yet. Owners can add services under Owner
          Dashboard &rarr; Services.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Card key={s.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Scissors className="h-4 w-4 text-forest" />
                  <h3 className="font-heading text-base font-bold text-charcoal">
                    {s.name}
                  </h3>
                </div>
                <Badge variant={s.is_active ? "success" : "muted"}>
                  {s.is_active ? "Active" : "Paused"}
                </Badge>
              </div>
              {s.description && (
                <p className="text-xs text-charcoal-600">{s.description}</p>
              )}
              <div className="flex items-center justify-between border-t border-charcoal/10 pt-3">
                <span className="font-heading text-lg font-extrabold text-forest">
                  {formatKES(s.price_kes)}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-charcoal-500">
                  <Clock className="h-3.5 w-3.5" />
                  {s.duration_minutes} min
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
