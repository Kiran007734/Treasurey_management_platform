import { dashboardContext } from "@/server/auth/dashboard-access";
import type { ReactNode } from "react";

import { DashboardShell } from "@/components/layouts/DashboardShell";

import { isAuthConfigured } from "@/server/auth/config";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const context = await dashboardContext();
  return (
    <DashboardShell
      userName={context.name}
      userEmail={context.email}
      role={context.role}
      organizationName={context.organizationName}
      authConfigured={isAuthConfigured()}
    >
      {children}
    </DashboardShell>
  );
}
