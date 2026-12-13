import type { RoleName } from "@/server/permissions/rbac";

export const loginPortals = [
  { slug: "platform-admin", role: "PLATFORM_ADMIN", title: "Platform Admin", description: "Global organization verification, platform health, and security operations.", icon: "shield", destination: "/admin/analytics" },
  { slug: "club-admin", role: "CLUB_ADMIN", title: "Club Admin", description: "Club settings, members, budgets, events, and records.", icon: "users", destination: "/dashboard" },
  { slug: "treasurer", role: "TREASURER", title: "Treasurer", description: "Track club funds, contributions, expenses and reimbursements.", icon: "wallet", destination: "/dashboard" },
  { slug: "president", role: "PRESIDENT", title: "President", description: "Review club spending, budgets and approval requests.", icon: "check", destination: "/dashboard" },
  { slug: "secretary", role: "SECRETARY", title: "Secretary", description: "Events, documents, meeting records, and administration.", icon: "file", destination: "/dashboard" },
  { slug: "faculty-coordinator", role: "FACULTY_COORDINATOR", title: "Faculty Coordinator", description: "Review club finances and requests for faculty approval.", icon: "landmark", destination: "/dashboard" },
  { slug: "member", role: "MEMBER", title: "Member", description: "Your claims, receipts, assigned events, and notifications.", icon: "user", destination: "/dashboard" },
] as const;

export type LoginPortalSlug = (typeof loginPortals)[number]["slug"];
export type PortalRole = RoleName;

export function getLoginPortal(slug: string) {
  return loginPortals.find((portal) => portal.slug === slug);
}

export function getPortalForRole(role: RoleName) {
  return loginPortals.find((portal) => portal.role === role);
}

export function roleMatchesPortal(role: RoleName, slug: string) {
  return getLoginPortal(slug)?.role === role;
}
