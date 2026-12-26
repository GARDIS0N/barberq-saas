import Link from "next/link";
import { BarberQLogo } from "@/components/ui/logo";

export function PublicFooter() {
  return (
    <footer className="border-t border-charcoal/10 bg-forest text-cream">
      <div className="bq-container py-14">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="space-y-4 md:col-span-2">
            <BarberQLogo href="/" inverted />
            <p className="max-w-md text-sm leading-relaxed text-cream/80">
              Virtual queue management built for modern barbershops in Kenya.
              Synchronize online check-ins and physical walk-ins into one fair,
              real-time queue.
            </p>
            <p className="text-xs text-cream/60">
              Kenya (EAT / Africa/Nairobi) &bull; Currency: KES
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="font-heading text-sm font-bold uppercase tracking-wider text-limebrand">
              Platform
            </h4>
            <ul className="space-y-2 text-sm text-cream/80">
              <li>
                <Link href="/explore" className="hover:text-white transition-colors">
                  Find a Barbershop
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-white transition-colors">
                  Pricing &amp; Plans
                </Link>
              </li>
              <li>
                <Link href="/register" className="hover:text-white transition-colors">
                  Register Your Barbershop
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  Staff &amp; Owner Sign In
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="font-heading text-sm font-bold uppercase tracking-wider text-limebrand">
              Company &amp; Legal
            </h4>
            <ul className="space-y-2 text-sm text-cream/80">
              <li>
                <Link href="/about" className="hover:text-white transition-colors">
                  About BarberQ
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white transition-colors">
                  Contact Support
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-white transition-colors">
                  Privacy Policy (Kenya DPA)
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-white transition-colors">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-cream/60 sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} BarberQ. All rights reserved.</p>
          <p>Your turn. Your time.</p>
        </div>
      </div>
    </footer>
  );
}
