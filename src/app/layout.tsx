import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { FlowThemeProvider } from "@/components/providers/FlowThemeProvider";

export const metadata: Metadata = {
  title: "FLOW — The financial operating system for student clubs",
  description:
    "Secure treasury management, approvals, budgets, and reporting for verified student organizations.",
};

// Nonce-based CSP is generated per request in src/proxy.ts.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  const content = (
    <html lang="en" suppressHydrationWarning>
      <body><FlowThemeProvider>{children}</FlowThemeProvider></body>
    </html>
  );
  return clerkConfigured ? <ClerkProvider>{content}</ClerkProvider> : content;
}
