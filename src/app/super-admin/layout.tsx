import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

const ADMIN_NAV = [
  { href: "/super-admin", label: "Platform Overview", exact: true },
];

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (!user.isPlatformAdmin) {
    redirect("/owner");
  }

  return (
    <AppShell
      title="BarberQ Super Administration"
      subtitle="Platform Governance & Multi-Tenant Control"
      roleLabel="PLATFORM ADMIN"
      userEmail={user.email}
      navItems={ADMIN_NAV}
    >
      {children}
    </AppShell>
  );
}
