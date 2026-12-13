import type { ReactNode } from "react";
import { redirect, notFound } from "next/navigation";
import { DashboardShell } from "@/components/layouts/DashboardShell";
import { createAuthRequestProvider } from "@/server/auth/provider";
import { resolvePlatformAdminContext } from "@/server/auth/auth.service";
import { isAuthConfigured } from "@/server/auth/config";
import { AppError } from "@/server/errors/AppError";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const provider = createAuthRequestProvider();
  const session = await provider.getSession();
  if (!session) redirect("/login/platform-admin");
  let context;
  try {
    context = await resolvePlatformAdminContext(provider);
  } catch (error) {
    if (error instanceof AppError && error.code === "MFA_ENROLLMENT_REQUIRED")
      redirect("/auth/two-factor");
    if (error instanceof AppError && error.code === "FORBIDDEN") notFound();
    throw error;
  }
  return (
    <DashboardShell
      scope="platform"
      role="PLATFORM_ADMIN"
      userName={context.name}
      userEmail={context.email}
      organizationName="FLOW Platform"
      authConfigured={isAuthConfigured()}
    >
      {children}
    </DashboardShell>
  );
}
