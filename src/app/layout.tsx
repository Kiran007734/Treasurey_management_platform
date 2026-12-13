import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./workspace-shell.css";
import { FlowThemeProvider } from "@/components/providers/FlowThemeProvider";

export const metadata: Metadata = {
  title: "FLOW — The financial operating system for student clubs",
  description: "Secure treasury management, approvals, budgets, and reporting for verified student organizations.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const content = <FlowThemeProvider nonce={nonce}>{children}</FlowThemeProvider>;
  return <html lang="en" suppressHydrationWarning><body>{content}</body></html>;
}

