import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";

export const metadata = {
  title: "Privacy Policy",
  description:
    "BarberQ Privacy Policy aligned with the Kenya Data Protection Act, 2019.",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex-1 py-16">
        <article className="bq-container max-w-3xl space-y-6 rounded-3xl border border-charcoal/10 bg-white p-8 shadow-card sm:p-12">
          <div className="border-b border-charcoal/10 pb-6">
            <p className="text-xs font-bold uppercase tracking-widest text-forest-500">
              Kenya Data Protection Act, 2019 Compliance
            </p>
            <h1 className="mt-2 font-heading text-3xl font-extrabold text-forest">
              Privacy Policy
            </h1>
            <p className="mt-2 text-xs text-charcoal-500">
              Effective Date: January 1, 2026 &bull; Jurisdiction: Republic of Kenya
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              1. Minimal Data Collection
            </h2>
            <p>
              When you join a barbershop queue through BarberQ, we collect only the
              information strictly required to manage your place in the queue: your
              name, Kenyan mobile number (normalized to +254 format), selected service,
              optional barber preference, and explicit communication consent timestamp.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              2. Public Queue Ticket Privacy
            </h2>
            <p>
              Your live ticket URL uses a unique unguessable token and displays only
              your ticket number, shop/branch name, service, assigned barber, and queue
              position. Your phone number, visit history, and other customers&apos;
              personal details are never exposed on public ticket pages.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              3. Communication Consent &amp; Notifications
            </h2>
            <p>
              Queue alerts via SMS (Africa&apos;s Talking) or WhatsApp Cloud API are
              sent exclusively when explicit consent is recorded. You may revoke
              consent or opt out at any time, and failed message delivery will never
              cause your queue position to be automatically skipped.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              4. Multi-Tenant Isolation &amp; Data Retention
            </h2>
            <p>
              Each participating barbershop acts as a data controller for its own
              customers, strictly isolated via PostgreSQL Row Level Security. Queue
              event records are retained for operational integrity and analytics, and
              personal identifiers are erased or anonymized upon verified deletion
              request under the Kenya Data Protection Act, 2019.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-charcoal-700">
            <h2 className="font-heading text-lg font-bold text-charcoal">
              5. Your Data Rights
            </h2>
            <p>
              Under Kenyan law, you have the right to access, rectify, or request
              deletion of your personal data. Contact{" "}
              <span className="font-semibold text-forest">support@barberq.co.ke</span>{" "}
              or submit a Privacy Request via our Contact page.
            </p>
          </section>
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
