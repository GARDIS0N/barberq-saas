"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    shopName: "",
    town: "Nairobi",
    area: "",
    address: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed");
        return;
      }
      router.push(data.redirectTo || "/owner");
      router.refresh();
    } catch {
      setError("Network error while registering. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-xl">
          <CardHeader>
            <CardTitle className="text-2xl text-forest">
              Register Your Barbershop
            </CardTitle>
            <CardDescription>
              Launch your first branch, live virtual queue, and QR check-in code in
              under two minutes. Includes a 14-day free trial.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-fullname">Owner Full Name</Label>
                  <Input
                    id="reg-fullname"
                    required
                    value={form.fullName}
                    onChange={(e) =>
                      setForm({ ...form, fullName: e.target.value })
                    }
                    placeholder="e.g. Peter Wanjiku"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-phone">Kenyan Mobile Number</Label>
                  <Input
                    id="reg-phone"
                    required
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    placeholder="0712 345 678"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-email">Work Email</Label>
                  <Input
                    id="reg-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    placeholder="owner@westlandsfade.co.ke"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-password">Password (8+ chars)</Label>
                  <Input
                    id="reg-password"
                    type="password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value })
                    }
                    placeholder="Minimum 8 characters"
                  />
                </div>
              </div>

              <div className="border-t border-charcoal/10 pt-4">
                <p className="mb-3 text-xs font-bold uppercase tracking-wider text-forest">
                  Barbershop &amp; First Branch Details
                </p>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-shop">Barbershop Name</Label>
                    <Input
                      id="reg-shop"
                      required
                      value={form.shopName}
                      onChange={(e) =>
                        setForm({ ...form, shopName: e.target.value })
                      }
                      placeholder="e.g. Westlands Precision Barbers"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-town">Town / City</Label>
                      <Input
                        id="reg-town"
                        required
                        value={form.town}
                        onChange={(e) =>
                          setForm({ ...form, town: e.target.value })
                        }
                        placeholder="Nairobi"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-area">Estate / Area</Label>
                      <Input
                        id="reg-area"
                        value={form.area}
                        onChange={(e) =>
                          setForm({ ...form, area: e.target.value })
                        }
                        placeholder="e.g. Westlands, Kilimani, Nyali"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-address">Street Address / Landmark</Label>
                    <Input
                      id="reg-address"
                      value={form.address}
                      onChange={(e) =>
                        setForm({ ...form, address: e.target.value })
                      }
                      placeholder="e.g. Woodvale Grove, Ground Floor"
                    />
                  </div>
                </div>
              </div>

              <Button
                id="reg-submit"
                type="submit"
                size="lg"
                className="w-full"
                disabled={loading}
              >
                {loading
                  ? "Creating Barbershop..."
                  : "Create Barbershop & Open Queue"}
              </Button>

              <p className="text-center text-xs text-charcoal-500">
                By registering, you agree to the BarberQ{" "}
                <Link href="/terms" className="underline text-forest">
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="underline text-forest">
                  Privacy Policy
                </Link>
                .
              </p>
            </form>

            <div className="mt-5 border-t border-charcoal/10 pt-4 text-center text-sm text-charcoal-600">
              Already have a shop account?{" "}
              <Link
                href="/login"
                className="font-semibold text-forest hover:underline"
              >
                Sign in
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
