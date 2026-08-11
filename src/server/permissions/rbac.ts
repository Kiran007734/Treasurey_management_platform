import { AppError } from "@/server/errors/AppError";
import type { TenantContext } from "@/server/tenant/context";

export const permissions = {
  transactionsCreate: "transactions:create",
  transactionsView: "transactions:view",
  transactionsApprove: "transactions:approve",
  transactionsReverse: "transactions:reverse",
  transactionsReconcile: "transactions:reconcile",
  budgetsCreate: "budgets:create",
  budgetsUpdate: "budgets:update",
  budgetsApprove: "budgets:approve",
  membersInvite: "members:invite",
  membersRemove: "members:remove",
  membersManage: "members:manage",
  rolesAssign: "roles:assign",
  reimbursementsCreate: "reimbursements:create",
  reimbursementsApprove: "reimbursements:approve",
  sponsorshipsManage: "sponsorships:manage",
  eventsManage: "events:manage",
  documentsView: "documents:view",
  documentsUpload: "documents:upload",
  documentsDownload: "documents:download",
  documentsDelete: "documents:delete",
  reportsView: "reports:view",
  reportsExport: "reports:export",
  auditView: "audit:view",
  settingsUpdate: "settings:update",
  organizationsVerify: "organizations:verify",
  organizationsSuspend: "organizations:suspend",
  securityManage: "security:manage",
} as const;

export type Permission = (typeof permissions)[keyof typeof permissions];
export type RoleName = "PLATFORM_ADMIN" | "CLUB_ADMIN" | "TREASURER" | "PRESIDENT" | "SECRETARY" | "FACULTY_COORDINATOR" | "MEMBER";

const allPermissions = Object.values(permissions) as Permission[];
const rolePermissions: Record<RoleName, readonly Permission[]> = {
  PLATFORM_ADMIN: allPermissions.filter((permission) => !([permissions.transactionsCreate, permissions.transactionsReverse] as readonly string[]).includes(permission)),
  CLUB_ADMIN: [permissions.transactionsView, permissions.budgetsCreate, permissions.budgetsUpdate, permissions.membersInvite, permissions.membersRemove, permissions.membersManage, permissions.rolesAssign, permissions.eventsManage, permissions.sponsorshipsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport, permissions.auditView, permissions.settingsUpdate, permissions.securityManage],
  TREASURER: [permissions.transactionsCreate, permissions.transactionsView, permissions.transactionsApprove, permissions.transactionsReverse, permissions.transactionsReconcile, permissions.budgetsCreate, permissions.budgetsUpdate, permissions.reimbursementsCreate, permissions.reimbursementsApprove, permissions.sponsorshipsManage, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport],
  PRESIDENT: [permissions.transactionsView, permissions.transactionsApprove, permissions.transactionsReverse, permissions.budgetsUpdate, permissions.budgetsApprove, permissions.reimbursementsApprove, permissions.sponsorshipsManage, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport, permissions.auditView],
  SECRETARY: [permissions.transactionsView, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.reportsView],
  FACULTY_COORDINATOR: [permissions.transactionsView, permissions.transactionsApprove, permissions.budgetsApprove, permissions.reimbursementsApprove, permissions.documentsView, permissions.documentsDownload, permissions.reportsView, permissions.auditView],
  MEMBER: [permissions.transactionsView, permissions.reimbursementsCreate, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload],
};

export function getPermissionsForRole(role: string): readonly Permission[] {
  return rolePermissions[role as RoleName] ?? [];
}

function resolvedPermissions(context: TenantContext) {
  return context.permissions?.length ? context.permissions : rolePermissions[context.role as RoleName] ?? [];
}

export function hasPermission(context: TenantContext, permission: string) {
  return resolvedPermissions(context).includes(permission as Permission);
}

export function can(context: TenantContext, permission: string) {
  return hasPermission(context, permission);
}

export function requirePermission(context: TenantContext, permission: string) {
  if (!hasPermission(context, permission)) throw new AppError("FORBIDDEN", `Missing permission: ${permission}.`);
}

export function hasAnyPermission(context: TenantContext, required: readonly string[]) {
  return required.some((permission) => hasPermission(context, permission));
}

export function hasAllPermissions(context: TenantContext, required: readonly string[]) {
  return required.every((permission) => hasPermission(context, permission));
}

export function requireRole(context: TenantContext, roles: readonly RoleName[]) {
  if (!roles.includes(context.role as RoleName)) throw new AppError("FORBIDDEN", "Your role cannot perform this action.");
}

export function canAccessResource(context: TenantContext, resource: { organizationId: string; ownerId?: string; memberId?: string }, permission: string, ownResource = false) {
  if (resource.organizationId !== context.organizationId) return false;
  if (ownResource && resource.ownerId !== context.userId && resource.memberId !== context.membershipId) return false;
  return hasPermission(context, permission);
}

export function requireResourceAccess(context: TenantContext, resource: { organizationId: string; ownerId?: string; memberId?: string }, permission: string, ownResource = false) {
  if (!canAccessResource(context, resource, permission, ownResource)) throw new AppError("FORBIDDEN", "You cannot access this resource.");
}

export function requireTreasurer(context: TenantContext) { requireRole(context, ["TREASURER", "CLUB_ADMIN", "PLATFORM_ADMIN"]); }
export function requirePresident(context: TenantContext) { requireRole(context, ["PRESIDENT", "CLUB_ADMIN", "PLATFORM_ADMIN"]); }
export function requireAdmin(context: TenantContext) { requireRole(context, ["CLUB_ADMIN", "PLATFORM_ADMIN"]); }
export function requireApprovalAuthority(context: TenantContext) { requirePermission(context, permissions.transactionsApprove); }
export function requireReportAccess(context: TenantContext) { requirePermission(context, permissions.reportsView); }
export function requireAuditAccess(context: TenantContext) { requirePermission(context, permissions.auditView); }
