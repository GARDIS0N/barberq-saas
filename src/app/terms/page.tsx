import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";

export const metadata = {
  title: "Terms of Service",
  description: "BarberQ Terms of Service for customers and barbershop subscribers in Kenya.",
};

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-16">
        <article className="bq-container max-w-3xl space-y-6 rounded-3xl border border-charcoal/10 bg-white p-8 shadow-card sm:p-12">
          <div className="border-b border-charcoal/10 pb-6">
            <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
              Platform Agreement
            </p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold text-forest">
              Terms of Service
            </h1>
            <p className="mt-2 text-xs text-charcoal-500">
              Effective Date: January 1, 2026 &bull; Governing Law: Republic of Kenya
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              1. Scope of Service
            </h2>
            <p>
              BarberQ provides cloud-based virtual queue management software to
              independent barbershops. Each barbershop is solely responsible for
              grooming services, in-shop pricing, staff availability, and honoring its
              published arrival grace periods.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              2. Estimated Waiting Times
            </h2>
            <p>
              Waiting times displayed on BarberQ are live algorithmic estimates based
              on active chairs and service durations. Actual wait times may shift due
              to complex cuts or walk-in adjustments.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              3. Barbershop Subscriptions &amp; M-Pesa Billing
            </h2>
            <p>
              Barbershop accounts begin with a free trial and convert to monthly
              subscriptions billed in Kenyan Shillings (KES) via Safaricom M-Pesa STK
              Push. Subscriptions activate only after backend payment verification.
              Expired accounts receive a configurable grace period prior to suspension.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              4. Acceptable Use &amp; Security
            </h2>
            <p>
              Users must not attempt to bypass queue fairness controls, create
              fraudulent duplicate tickets, scrape customer records, or access data
              belonging to other barbershop organizations.
            </p>
          </section>
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
