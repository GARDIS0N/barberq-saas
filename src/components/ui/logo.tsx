import Link from "next/link";
import { cn } from "@/lib/utils";

interface LogoProps {
  href?: string;
  inverted?: boolean;
  className?: string;
  compact?: boolean;
}

export function BarberQLogo({
  href = "/",
  inverted = false,
  className,
  compact = false,
}: LogoProps) {
  const inner = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-xl font-heading text-lg font-extrabold tracking-tight shadow-sm",
          inverted
            ? "bg-limebrand text-forest"
            : "bg-forest text-limebrand"
        )}
        aria-hidden="true"
      >
        Q
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "font-heading text-lg font-extrabold tracking-tight",
              inverted ? "text-white" : "text-forest"
            )}
          >
            BarberQ
          </span>
          <span
            className={cn(
              "text-[10px] font-medium tracking-wide",
              inverted ? "text-cream/70" : "text-charcoal-500"
            )}
          >
            Your turn. Your time.
          </span>
        </span>
      )}
    </span>
  );

  if (!href) return inner;
  return (
    <Link href={href} className="inline-flex items-center focus:outline-none">
      {inner}
    </Link>
  );
}
