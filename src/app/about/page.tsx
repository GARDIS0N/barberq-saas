import Link from "next/link";
import { Clock, ShieldCheck, Users } from "lucide-react";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "About",
  description:
    "Why BarberQ exists: eliminating wasted waiting hours in Kenyan barbershops with fair, real-time virtual queues.",
};

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-16 sm:py-20">
        <div className="bq-container max-w-4xl space-y-12">
          <div className="space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
              About BarberQ
            </p>
            <h1 className="font-heading text-4xl font-extrabold text-forest sm:text-5xl">
              Built to respect both the barber&apos;s craft and the customer&apos;s time.
            </h1>
            <p className="text-base leading-relaxed text-charcoal-600 sm:text-lg">
              Across Nairobi, Mombasa, Kisumu, Nakuru, and Eldoret, getting a great
              haircut often means spending two unpredictable hours sitting on a waiting
              bench. BarberQ replaces guesswork with a real-time virtual queue engine
              tailored to how Kenyan barbershops actually work.
            </p>
          </div>

          <div className="overflow-hidden rounded-3xl border border-charcoal/10 shadow-card">
            <img
              src="/images/craft-fade.jpg"
              alt="Kenyan barber delivering a precision haircut"
              className="aspect-[16/9] w-full object-cover"
            />
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                icon: Clock,
                title: "Queue-First, Not Rigid Slots",
                body: "Haircuts vary in duration. Unlike rigid calendar booking tools that fall behind by noon, BarberQ dynamically recalculates real-time wait times after every service.",
              },
              {
                icon: Users,
                title: "Fairness for Walk-Ins",
                body: "Online customers and physical walk-ins join the exact same sequence. No confusion at reception, no arguments over who was next.",
              },
              {
                icon: ShieldCheck,
                title: "Privacy & Multi-Tenant Trust",
                body: "Built with Kenya Data Protection Act (2019) principles, explicit customer notification consent, and strict database isolation between barbershops.",
              },
            ].map((item) => (
              <Card key={item.title} className="p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-50 text-forest">
                  <item.icon className="h-5 w-5" />
                </span>
                <h2 className="mt-4 font-heading text-lg font-bold text-charcoal">
                  {item.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-charcoal-600">
                  {item.body}
                </p>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 rounded-3xl bg-forest p-8 text-cream">
            <div className="flex-1 space-y-2">
              <h2 className="font-heading text-2xl font-extrabold text-white">
                Ready to modernize your barbershop queue?
              </h2>
              <p className="text-sm text-cream/80">
                Set up your branches, barbers, services, and QR code in minutes.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link href="/register">
                <Button variant="lime">Register Your Barbershop</Button>
              </Link>
              <Link href="/explore">
                <Button variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10">
                  Find a Barbershop
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
