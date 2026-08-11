import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessResource,
  getPermissionsForRole,
  hasPermission,
  permissions,
  type RoleName,
} from "@/server/permissions/rbac";
import { scopedWhere, type TenantContext } from "@/server/tenant/context";

const organizationA = "org-a";
const organizationB = "org-b";

function context(role: RoleName): TenantContext {
  return { organizationId: organizationA, userId: "user-a", membershipId: "membership-a", role };
}

test("RBAC permission matrix preserves the intended authority boundaries", () => {
  const matrix: Array<{ role: RoleName; allowed: string[]; denied: string[] }> = [
    {
      role: "PLATFORM_ADMIN",
      allowed: [
        permissions.organizationsVerify,
        permissions.organizationsSuspend,
        permissions.securityManage,
      ],
      denied: [permissions.transactionsCreate, permissions.transactionsReverse],
    },
    {
      role: "CLUB_ADMIN",
      allowed: [permissions.membersManage, permissions.rolesAssign, permissions.settingsUpdate],
      denied: [permissions.transactionsApprove, permissions.transactionsReverse],
    },
    {
      role: "TREASURER",
      allowed: [
        permissions.transactionsCreate,
        permissions.transactionsReverse,
        permissions.transactionsReconcile,
        permissions.reportsExport,
      ],
      denied: [permissions.membersManage, permissions.settingsUpdate],
    },
    {
      role: "PRESIDENT",
      allowed: [permissions.transactionsApprove, permissions.budgetsApprove, permissions.auditView],
      denied: [permissions.transactionsCreate, permissions.membersManage],
    },
    {
      role: "SECRETARY",
      allowed: [permissions.eventsManage, permissions.documentsUpload, permissions.reportsView],
      denied: [permissions.transactionsApprove, permissions.reportsExport],
    },
    {
      role: "FACULTY_COORDINATOR",
      allowed: [
        permissions.transactionsApprove,
        permissions.budgetsApprove,
        permissions.reimbursementsApprove,
      ],
      denied: [permissions.transactionsCreate, permissions.reportsExport],
    },
    {
      role: "MEMBER",
      allowed: [permissions.reimbursementsCreate, permissions.documentsUpload],
      denied: [permissions.transactionsApprove, permissions.budgetsUpdate, permissions.reportsView],
    },
  ];

  for (const row of matrix) {
    const member = context(row.role);
    assert.ok(
      getPermissionsForRole(row.role).length > 0,
      `${row.role} has a configured permission set`,
    );
    for (const permission of row.allowed)
      assert.equal(hasPermission(member, permission), true, `${row.role} may ${permission}`);
    for (const permission of row.denied)
      assert.equal(hasPermission(member, permission), false, `${row.role} may not ${permission}`);
  }
});

test("resource access and query scopes deny cross-tenant data for every role", () => {
  const roles: RoleName[] = [
    "PLATFORM_ADMIN",
    "CLUB_ADMIN",
    "TREASURER",
    "PRESIDENT",
    "SECRETARY",
    "FACULTY_COORDINATOR",
    "MEMBER",
  ];
  for (const role of roles) {
    const member = context(role);
    assert.equal(
      canAccessResource(member, { organizationId: organizationB }, permissions.transactionsView),
      false,
      `${role} cannot access a transaction from another organization`,
    );
    assert.equal(
      canAccessResource(
        member,
        { organizationId: organizationB, ownerId: "user-a" },
        permissions.documentsView,
        true,
      ),
      false,
      `${role} cannot access an owned document once its tenant differs`,
    );
    assert.deepEqual(scopedWhere(member, { id: "resource-a" }), {
      id: "resource-a",
      organizationId: organizationA,
    });
  }
});

test("own-resource checks require both the matching tenant and owner", () => {
  const member = context("MEMBER");
  assert.equal(
    canAccessResource(
      member,
      { organizationId: organizationA, ownerId: "user-a" },
      permissions.documentsView,
      true,
    ),
    true,
  );
  assert.equal(
    canAccessResource(
      member,
      { organizationId: organizationA, ownerId: "user-b" },
      permissions.documentsView,
      true,
    ),
    false,
  );
});
