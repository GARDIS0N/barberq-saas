import Link from "next/link";
import { Check, Smartphone } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { withServiceDb } from "@/lib/db/pool";
import { formatKES } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pricing",
  description:
    "Transparent monthly BarberQ subscription plans in Kenyan Shillings (KES) with M-Pesa billing.",
};

export default async function PricingPage() {
  const plans = await withServiceDb(async (client) => {
    const res = await client.query<{
      id: string;
      code: string;
      name: string;
      description: string;
      price_kes: number;
      max_branches: number;
      max_barbers: number;
      includes_notifications: boolean;
      includes_analytics: boolean;
      includes_advanced_reports: boolean;
      is_custom: boolean;
      features: string[];
    }>(
      `SELECT * FROM public.subscription_plans WHERE is_active = true ORDER BY sort_order ASC`
    );
    return res.rows;
  });

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-16 sm:py-20">
        <div className="bq-container">
          <div className="mx-auto max-w-2xl text-center">
            <Badge variant="lime" className="mb-4">
              14-Day Free Trial &bull; Pay via M-Pesa
            </Badge>
            <h1 className="font-heading text-4xl font-extrabold text-forest sm:text-5xl">
              Transparent pricing for Kenyan barbershops.
            </h1>
            <p className="mt-4 text-base text-charcoal-600">
              No setup fees or long-term lock-ins. Start free, run your live queue,
              and upgrade as you add barbers and branches.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const featured = plan.code === "growth";
              return (
                <Card
                  key={plan.id}
                  className={
                    featured
                      ? "flex flex-col justify-between border-2 border-forest bg-forest text-cream shadow-elevated"
                      : "flex flex-col justify-between"
                  }
                >
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className={featured ? "text-white" : undefined}>
                        {plan.name}
                      </CardTitle>
                      {featured && <Badge variant="lime">Most Popular</Badge>}
                    </div>
                    <div className="pt-4">
                      <span
                        className={`font-heading text-3xl font-extrabold ${
                          featured ? "text-limebrand" : "text-forest"
                        }`}
                      >
                        {plan.is_custom ? "Custom" : formatKES(plan.price_kes)}
                      </span>
                      {!plan.is_custom && (
                        <span
                          className={`text-xs ${
                            featured ? "text-cream/70" : "text-charcoal-500"
                          }`}
                        >
                          {" "}
                          / month
                        </span>
                      )}
                    </div>
                    <p
                      className={`pt-2 text-xs leading-relaxed ${
                        featured ? "text-cream/80" : "text-charcoal-500"
                      }`}
                    >
                      {plan.description}
                    </p>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between space-y-6">
                    <div className="space-y-3">
                      <div
                        className={`rounded-xl p-3 text-xs ${
                          featured
                            ? "bg-white/10 text-cream"
                            : "bg-cream text-charcoal-700"
                        }`}
                      >
                        <div className="flex justify-between">
                          <span>Branch limit</span>
                          <span className="font-bold">
                            {plan.is_custom ? "Custom" : plan.max_branches}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between">
                          <span>Barber limit</span>
                          <span className="font-bold">
                            {plan.is_custom ? "Custom" : plan.max_barbers}
                          </span>
                        </div>
                      </div>
                      <ul className="space-y-2 text-xs">
                        {(Array.isArray(plan.features) ? plan.features : []).map(
                          (f) => (
                            <li key={f} className="flex items-start gap-2">
                              <Check
                                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                  featured ? "text-limebrand" : "text-forest"
                                }`}
                              />
                              <span>{f}</span>
                            </li>
                          )
                        )}
                      </ul>
                    </div>
                    <Link href={plan.is_custom ? "/contact" : "/register"}>
                      <Button
                        variant={featured ? "lime" : "default"}
                        className="w-full"
                      >
                        {plan.is_custom ? "Contact Sales" : "Get Started"}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card className="mt-12 p-6 sm:p-8">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest">
                  <Smartphone className="h-6 w-6" />
                </span>
                <div>
                  <h2 className="font-heading text-lg font-bold text-charcoal">
                    Seamless Safaricom M-Pesa STK Push Billing
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm text-charcoal-600">
                    Renew or upgrade directly from your Owner Dashboard with M-Pesa.
                    Subscriptions include a grace period so live shop queues are never
                    disrupted abruptly.
                  </p>
                </div>
              </div>
              <Link href="/register">
                <Button variant="outline">Create Shop Account</Button>
              </Link>
            </div>
          </Card>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
