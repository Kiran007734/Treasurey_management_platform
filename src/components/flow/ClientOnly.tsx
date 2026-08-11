"use client";

import { type ReactNode, useEffect, useState } from "react";

/** Prevent browser-measured visualizations from rendering during static prerendering. */
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(timer);
  }, []);
  return mounted ? children : fallback;
}
