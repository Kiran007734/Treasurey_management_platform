"use client";

import { PlatformAdminWorkspace, type PlatformAdminView } from "./PlatformAdminWorkspace";

function viewForTitle(title: string): PlatformAdminView {
  const normalized = title.toLowerCase();
  if (normalized.includes("verification")) return "verification";
  if (normalized.includes("user")) return "users";
  if (normalized.includes("security")) return "security";
  if (normalized.includes("analytic")) return "analytics";
  return "organizations";
}

/** Compatibility entry point that preserves the old props without rendering sample data. */
export function AdminPage({ title, description }: { title: string; description: string }) {
  return <PlatformAdminWorkspace view={viewForTitle(title)} description={description} />;
}
