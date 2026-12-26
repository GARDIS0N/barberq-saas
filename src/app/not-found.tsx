import Link from "next/link";
import { PublicNavbar } from "@/components/layout/public-navbar";
import { PublicFooter } from "@/components/layout/public-footer";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cream">
      <PublicNavbar />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <p className="font-heading text-6xl font-extrabold text-forest">404</p>
        <h1 className="mt-3 font-heading text-2xl font-bold text-charcoal">
          Page or Barbershop Not Found
        </h1>
        <p className="mt-2 max-w-md text-sm text-charcoal-600">
          The barbershop profile, queue ticket, or page you requested could not
          be found.
        </p>
        <div className="mt-6 flex gap-3">
          <Link href="/explore">
            <Button>Find a Barbershop</Button>
          </Link>
          <Link href="/">
            <Button variant="outline">Return Home</Button>
          </Link>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
