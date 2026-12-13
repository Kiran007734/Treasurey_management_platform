"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

export function FlowThemeProvider({ children, nonce }: { children: ReactNode; nonce?: string }) {
  return <ThemeProvider nonce={nonce} attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>{children}</ThemeProvider>;
}
