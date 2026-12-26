"use client";

import { useState } from "react";
import { CheckCircle2, Mail, MapPin, Phone } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";

export default function ContactPage() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    shopName: "",
    topic: "Barbershop Onboarding",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit your inquiry.");
        return;
      }
      setSubmittedMsg(data.message);
      setForm({
        name: "",
        email: "",
        phone: "",
        shopName: "",
        topic: "Barbershop Onboarding",
        message: "",
      });
    } catch {
      setError("Network error while sending message. Please retry.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-16">
        <div className="bq-container grid gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
                Contact BarberQ
              </p>
              <h1 className="mt-2 font-heading text-4xl font-extrabold text-forest">
                Talk to our Kenya team.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-charcoal-600">
                Need help onboarding multiple branches, configuring Enterprise billing,
                or submitting a privacy/data request? Send us a message directly.
              </p>
            </div>

            <Card className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 text-forest" />
                <div>
                  <p className="text-sm font-semibold text-charcoal">Location</p>
                  <p className="text-xs text-charcoal-500">
                    Nairobi, Kenya (EAT / Africa/Nairobi)
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-5 w-5 text-forest" />
                <div>
                  <p className="text-sm font-semibold text-charcoal">Support &amp; Privacy</p>
                  <p className="text-xs text-charcoal-500">support@barberq.co.ke</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="mt-0.5 h-5 w-5 text-forest" />
                <div>
                  <p className="text-sm font-semibold text-charcoal">Support Hours</p>
                  <p className="text-xs text-charcoal-500">
                    Monday – Saturday, 08:00 – 19:00 EAT
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle>Send us a message</CardTitle>
              </CardHeader>
              <CardContent>
                {submittedMsg ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900">
                    <div className="flex items-center gap-2 font-heading font-bold">
                      <CheckCircle2 className="h-5 w-5" />
                      <span>Message received</span>
                    </div>
                    <p className="mt-2 text-sm">{submittedMsg}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => setSubmittedMsg(null)}
                    >
                      Send another message
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {error && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {error}
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-name">Full Name</Label>
                        <Input
                          id="contact-name"
                          required
                          value={form.name}
                          onChange={(e) =>
                            setForm({ ...form, name: e.target.value })
                          }
                          placeholder="e.g. Samuel Njoroge"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-email">Email Address</Label>
                        <Input
                          id="contact-email"
                          type="email"
                          required
                          value={form.email}
                          onChange={(e) =>
                            setForm({ ...form, email: e.target.value })
                          }
                          placeholder="samuel@shop.co.ke"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-phone">Phone (optional)</Label>
                        <Input
                          id="contact-phone"
                          value={form.phone}
                          onChange={(e) =>
                            setForm({ ...form, phone: e.target.value })
                          }
                          placeholder="0712 345 678"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="contact-shop">Barbershop Name (optional)</Label>
                        <Input
                          id="contact-shop"
                          value={form.shopName}
                          onChange={(e) =>
                            setForm({ ...form, shopName: e.target.value })
                          }
                          placeholder="Westlands Grooming Lounge"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contact-topic">Topic</Label>
                      <Select
                        id="contact-topic"
                        value={form.topic}
                        onChange={(e) =>
                          setForm({ ...form, topic: e.target.value })
                        }
                      >
                        <option>Barbershop Onboarding</option>
                        <option>Enterprise / Multi-Branch Plan</option>
                        <option>M-Pesa Billing Support</option>
                        <option>Data Privacy / Deletion Request (Kenya DPA)</option>
                        <option>Technical Support</option>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contact-message">Message</Label>
                      <Textarea
                        id="contact-message"
                        required
                        minLength={10}
                        value={form.message}
                        onChange={(e) =>
                          setForm({ ...form, message: e.target.value })
                        }
                        placeholder="Tell us how we can help..."
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={submitting}
                      className="w-full sm:w-auto"
                    >
                      {submitting ? "Sending..." : "Send Message"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
