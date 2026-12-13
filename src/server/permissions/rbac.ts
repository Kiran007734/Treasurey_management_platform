import { AppError } from "@/server/errors/AppError";
import type { TenantContext } from "@/server/tenant/context";

export const permissions = {
  transactionsCreate: "transactions:create",
  transactionsView: "transactions:view",
  transactionsViewOwn: "transactions:view:own",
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
  documentsViewOwn: "documents:view:own",
  documentsUpload: "documents:upload",
  documentsDownload: "documents:download",
  documentsDelete: "documents:delete",
  reportsView: "reports:view",
  reportsExport: "reports:export",
  reimbursementsViewOwn: "reimbursements:view:own",
  notificationsView: "notifications:view",
  eventsView: "events:view",
  profileUpdate: "profile:update",
  auditView: "audit:view",
  settingsUpdate: "settings:update",
  organizationsVerify: "organizations:verify",
  organizationsSuspend: "organizations:suspend",
  securityManage: "security:manage",
  securityView: "security:view",
} as const;

export type Permission = (typeof permissions)[keyof typeof permissions];
export type RoleName = "PLATFORM_ADMIN" | "CLUB_ADMIN" | "TREASURER" | "PRESIDENT" | "SECRETARY" | "FACULTY_COORDINATOR" | "MEMBER";

const rolePermissions: Record<RoleName, readonly Permission[]> = {
  // Platform authority is granted by PlatformAdminGrant and checked by its own
  // guard. It never inherits organization-level financial permissions.
  PLATFORM_ADMIN: [],
  CLUB_ADMIN: [permissions.transactionsView, permissions.budgetsCreate, permissions.budgetsUpdate, permissions.membersInvite, permissions.membersRemove, permissions.membersManage, permissions.rolesAssign, permissions.eventsView, permissions.eventsManage, permissions.sponsorshipsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport, permissions.auditView, permissions.settingsUpdate, permissions.securityManage, permissions.securityView, permissions.notificationsView],
  TREASURER: [permissions.transactionsCreate, permissions.transactionsView, permissions.transactionsApprove, permissions.transactionsReverse, permissions.transactionsReconcile, permissions.budgetsCreate, permissions.budgetsUpdate, permissions.reimbursementsCreate, permissions.reimbursementsApprove, permissions.sponsorshipsManage, permissions.eventsView, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport, permissions.auditView, permissions.securityView, permissions.notificationsView],
  PRESIDENT: [permissions.transactionsView, permissions.transactionsApprove, permissions.transactionsReverse, permissions.budgetsUpdate, permissions.budgetsApprove, permissions.reimbursementsApprove, permissions.sponsorshipsManage, permissions.eventsView, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.documentsDelete, permissions.reportsView, permissions.reportsExport, permissions.auditView, permissions.securityView, permissions.notificationsView],
  SECRETARY: [permissions.transactionsView, permissions.eventsView, permissions.eventsManage, permissions.documentsView, permissions.documentsUpload, permissions.documentsDownload, permissions.reportsView, permissions.notificationsView],
  FACULTY_COORDINATOR: [permissions.transactionsView, permissions.transactionsApprove, permissions.budgetsApprove, permissions.reimbursementsApprove, permissions.eventsView, permissions.documentsView, permissions.documentsDownload, permissions.reportsView, permissions.auditView, permissions.securityView, permissions.notificationsView],
  MEMBER: [permissions.transactionsViewOwn, permissions.reimbursementsCreate, permissions.reimbursementsViewOwn, permissions.documentsViewOwn, permissions.documentsUpload, permissions.documentsDownload, permissions.eventsView, permissions.notificationsView, permissions.profileUpdate],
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

export function requireAnyPermission(context: TenantContext, required: readonly string[]) {
  if (!required.some((permission) => hasPermission(context, permission))) throw new AppError("FORBIDDEN", "Your role cannot access this resource.");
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

export function requireTreasurer(context: TenantContext) { requireRole(context, ["TREASURER"]); }
export function requirePresident(context: TenantContext) { requireRole(context, ["PRESIDENT"]); }
export function requireAdmin(context: TenantContext) { requireRole(context, ["CLUB_ADMIN"]); }
export function requireApprovalAuthority(context: TenantContext) { requirePermission(context, permissions.transactionsApprove); }
export function requireReportAccess(context: TenantContext) { requirePermission(context, permissions.reportsView); }
export function requireAuditAccess(context: TenantContext) { requirePermission(context, permissions.auditView); }
