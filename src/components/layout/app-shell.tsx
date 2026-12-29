"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut, Menu, X, ExternalLink } from "lucide-react";
import { BarberQLogo } from "@/components/ui/logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
}

interface AppShellProps {
  title: string;
  subtitle?: string;
  roleLabel: string;
  userEmail: string;
  navItems: NavItem[];
  switcherLink?: { href: string; label: string };
  organizations?: Array<{ id: string; name: string; role: string }>;
  activeOrganizationId?: string;
  children: React.ReactNode;
}

export function AppShell({
  title,
  subtitle,
  roleLabel,
  userEmail,
  navItems,
  switcherLink,
  organizations,
  activeOrganizationId,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleSwitchOrg(orgId: string) {
    const res = await fetch("/api/auth/switch-org", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: orgId }),
    });
    if (res.ok) {
      window.location.reload();
    }
  }

  return (
    <div className="flex min-h-screen bg-cream">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-forest-800 bg-forest text-cream lg:flex">
        <div>
          <div className="border-b border-white/10 p-5">
            <BarberQLogo href="/" inverted />
            <div className="mt-4 flex items-center gap-2">
              <Badge variant="lime">{roleLabel}</Badge>
            </div>
            {organizations && organizations.length > 1 ? (
              <select
                aria-label="Switch barbershop organization"
                value={activeOrganizationId}
                onChange={(e) => void handleSwitchOrg(e.target.value)}
                className="mt-2.5 w-full rounded-xl border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-limebrand"
              >
                {organizations.map((org) => (
                  <option
                    key={org.id}
                    value={org.id}
                    className="bg-forest text-white"
                  >
                    {org.name} ({org.role})
                  </option>
                ))}
              </select>
            ) : (
              subtitle && (
                <p className="mt-2 text-xs leading-snug text-cream/75">{subtitle}</p>
              )
            )}
          </div>

          <nav className="space-y-1 p-3" aria-label={title}>
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-limebrand text-forest font-bold"
                      : "text-cream/80 hover:bg-white/10 hover:text-white"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-white/10 p-4">
          {switcherLink && (
            <Link
              href={switcherLink.href}
              className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-limebrand hover:bg-white/15"
            >
              <span>{switcherLink.label}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          <div className="px-1 pt-1">
            <p className="truncate text-xs text-cream/70">{userEmail}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start text-cream/85 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Mobile/Tablet Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-charcoal/10 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-charcoal/15 lg:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
            <div>
              <h1 className="font-heading text-base font-extrabold text-forest sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden text-xs text-charcoal-500 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {switcherLink && (
              <Link
                href={switcherLink.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "hidden sm:inline-flex"
                )}
              >
                {switcherLink.label}
              </Link>
            )}
            <Link
              href="/explore"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Public Site
            </Link>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-b border-charcoal/10 bg-forest p-4 text-cream lg:hidden">
            <nav className="grid grid-cols-2 gap-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-xl px-3 py-2 text-xs font-semibold",
                    pathname === item.href
                      ? "bg-limebrand text-forest"
                      : "bg-white/10 text-cream"
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
              <span className="text-xs text-cream/70">{userEmail}</span>
              <Button
                variant="lime"
                size="sm"
                onClick={handleLogout}
              >
                Sign Out
              </Button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
