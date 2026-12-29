import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

const OWNER_NAV = [
  { href: "/owner", label: "Overview", exact: true },
  { href: "/owner/branches", label: "Branches & QR" },
  { href: "/owner/barbers", label: "Barbers" },
  { href: "/owner/services", label: "Services (KES)" },
  { href: "/owner/analytics", label: "Analytics & Reports" },
  { href: "/owner/billing", label: "Subscription & M-Pesa" },
  { href: "/owner/settings", label: "Shop Profile" },
];

export default async function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const membership = user.memberships.find(
    (m) => m.role === "owner" || m.role === "manager"
  );
  if (!membership) {
    if (user.isPlatformAdmin) redirect("/super-admin");
    if (user.memberships.length > 0) redirect("/workspace");
    redirect("/register");
  }

  return (
    <AppShell
      title="Owner Dashboard"
      subtitle={membership.organizationName}
      roleLabel={membership.role.toUpperCase()}
      userEmail={user.email}
      navItems={OWNER_NAV}
      organizations={user.memberships.map((m) => ({
        id: m.organizationId,
        name: m.organizationName,
        role: m.role,
      }))}
      activeOrganizationId={membership.organizationId}
      switcherLink={{ href: "/workspace", label: "Open Live Queue Desk" }}
    >
      {children}
    </AppShell>
  );
}
