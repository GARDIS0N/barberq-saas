"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream p-6 text-center">
      <div className="max-w-md space-y-4 rounded-3xl border border-charcoal/10 bg-white p-8 shadow-card">
        <p className="text-xs font-bold uppercase tracking-widest text-red-600">
          Unexpected Error
        </p>
        <h1 className="font-heading text-2xl font-extrabold text-forest">
          Something interrupted this view.
        </h1>
        <p className="text-sm text-charcoal-600">
          {error.message || "Please retry or return to the BarberQ homepage."}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Button onClick={reset}>Try Again</Button>
          <Link href="/">
            <Button variant="outline">Back to Home</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
