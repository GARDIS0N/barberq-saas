import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

const WORKSPACE_NAV = [
  { href: "/workspace", label: "Live Desk", exact: true },
  { href: "/workspace/queue", label: "Queue Board" },
  { href: "/workspace/customers", label: "Customers" },
  { href: "/workspace/services", label: "Services" },
  { href: "/workspace/schedule", label: "Schedule & Barbers" },
  { href: "/workspace/reports", label: "Reports" },
  { href: "/workspace/settings", label: "Queue & QR Settings" },
];

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const membership = user.memberships[0];
  if (!membership) {
    redirect(user.isPlatformAdmin ? "/super-admin" : "/register");
  }

  const isOwnerOrManager =
    membership.role === "owner" || membership.role === "manager";

  return (
    <AppShell
      title="Barber Workspace"
      subtitle={membership.organizationName}
      roleLabel={membership.role.toUpperCase()}
      userEmail={user.email}
      navItems={WORKSPACE_NAV}
      organizations={user.memberships.map((m) => ({
        id: m.organizationId,
        name: m.organizationName,
        role: m.role,
      }))}
      activeOrganizationId={membership.organizationId}
      switcherLink={
        isOwnerOrManager
          ? { href: "/owner", label: "Owner Dashboard" }
          : undefined
      }
    >
      {children}
    </AppShell>
  );
}
