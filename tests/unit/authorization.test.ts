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
import { authorizeApproval, approvalPlanForAmount } from "@/server/governance/approval.service";
import { canAccessDocument } from "@/server/documents/document.service";
import { authorizeReimbursementDecision, createReimbursement } from "@/server/governance/reimbursement.service";
import { AppError, isUniqueConstraintError, statusForError, toPublicError } from "@/server/errors/AppError";

const organizationA = "org-a";
const organizationB = "org-b";

function context(role: RoleName): TenantContext {
  return { organizationId: organizationA, userId: "user-a", membershipId: "membership-a", role };
}

test("RBAC permission matrix preserves the intended authority boundaries", () => {
  const matrix: Array<{ role: RoleName; allowed: string[]; denied: string[] }> = [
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
    assert.ok(getPermissionsForRole(row.role).length > 0, `${row.role} has a configured permission set`);
    for (const permission of row.allowed)
      assert.equal(hasPermission(member, permission), true, `${row.role} may ${permission}`);
    for (const permission of row.denied)
      assert.equal(hasPermission(member, permission), false, `${row.role} may not ${permission}`);
  }
  assert.deepEqual(getPermissionsForRole("PLATFORM_ADMIN"), [], "platform grants do not grant organization permissions");
  const platformContext = context("PLATFORM_ADMIN");
  assert.equal(hasPermission(platformContext, permissions.transactionsCreate), false);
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
      permissions.documentsViewOwn,
      true,
    ),
    true,
  );
  assert.equal(
    canAccessResource(
      member,
      { organizationId: organizationA, ownerId: "user-b" },
      permissions.documentsViewOwn,
      true,
    ),
    false,
  );
});

test("a requester cannot approve their own transaction", () => {
  const treasurer = { ...context("TREASURER"), permissions: getPermissionsForRole("TREASURER") };
  assert.throws(() => authorizeApproval(treasurer, {
    organizationId: organizationA,
    plan: approvalPlanForAmount("100"),
    approvals: [],
    decision: "APPROVED",
    entityStatus: "SUBMITTED",
    requesterId: treasurer.userId,
  }), /cannot approve a transaction you submitted/i);
});

test("rejections and requested changes require an auditable explanation", () => {
  const treasurer = { ...context("TREASURER"), userId: "approver", permissions: getPermissionsForRole("TREASURER") };
  const base = { organizationId: organizationA, plan: approvalPlanForAmount("100"), approvals: [], entityStatus: "SUBMITTED", requesterId: "requester" };
  assert.throws(() => authorizeApproval(treasurer, { ...base, decision: "REJECTED" }), /rejection must include a reason/i);
  assert.throws(() => authorizeApproval(treasurer, { ...base, decision: "REQUEST_CHANGES" }), /request for changes must include a reason/i);
  assert.doesNotThrow(() => authorizeApproval(treasurer, { ...base, decision: "REQUEST_CHANGES", comment: "Please attach the missing receipt." }));
});

test("members can only read documents they uploaded", () => {
  const member = context("MEMBER");
  assert.doesNotThrow(() => canAccessDocument(member, { organizationId: organizationA, uploadedBy: member.userId, status: "APPROVED" }, "VIEW"));
  assert.throws(() => canAccessDocument(member, { organizationId: organizationA, uploadedBy: "another-user", status: "APPROVED" }, "VIEW"), /only access documents they uploaded/i);
});

test("member reimbursement creation always binds the signed-in membership", () => {
  const member = context("MEMBER");
  const input = { amount: "10.00", category: "Travel", description: "Campus transit receipt", expenseDate: new Date("2026-01-01"), receipts: 0 };
  assert.equal(createReimbursement(member, { ...input, memberId: member.membershipId! }).memberId, member.membershipId);
  assert.throws(() => createReimbursement(member, { ...input, memberId: "another-membership" }), /only submit their own/i);
});

test("reimbursement approvals are sequential, tenant scoped, and cannot self-approve", () => {
  const treasurer = { ...context("TREASURER"), permissions: getPermissionsForRole("TREASURER") };
  const first = authorizeReimbursementDecision(treasurer, {
    organizationId: organizationA,
    memberId: "membership-other",
    amount: "10000.00",
    status: "SUBMITTED",
    approvals: [],
    decision: "APPROVED",
  });
  assert.equal(first.complete, false);
  assert.equal(first.nextStatus, "UNDER_REVIEW");
  const president = { ...context("PRESIDENT"), userId: "president-a", permissions: getPermissionsForRole("PRESIDENT") };
  const second = authorizeReimbursementDecision(president, {
    organizationId: organizationA,
    memberId: "membership-other",
    amount: "10000.00",
    status: "UNDER_REVIEW",
    approvals: first.approvals,
    decision: "APPROVED",
  });
  assert.equal(second.complete, true);
  assert.equal(second.nextStatus, "APPROVED");
  assert.throws(() => authorizeReimbursementDecision(treasurer, {
    organizationId: organizationA,
    memberId: treasurer.membershipId ?? "",
    amount: "100.00",
    status: "SUBMITTED",
    approvals: [],
    decision: "APPROVED",
  }), /cannot approve your own reimbursement/i);
});

test("typed authorization and domain errors keep their HTTP status semantics", () => {
  assert.equal(statusForError(new AppError("UNAUTHENTICATED", "Sign in first.")), 401);
  assert.equal(statusForError(new AppError("FORBIDDEN", "Not permitted.")), 403);
  assert.equal(statusForError(new AppError("TENANT_MISMATCH", "Wrong workspace.")), 403);
  assert.equal(statusForError(new AppError("NOT_FOUND", "Missing.")), 404);
  assert.equal(statusForError(new AppError("CONFLICT", "Already exists.")), 409);
  assert.equal(statusForError(new AppError("BUSINESS_RULE", "Cannot approve your own request.")), 409);
  assert.equal(statusForError(new AppError("VALIDATION", "Invalid.")), 422);
  assert.equal(statusForError(new AppError("DATABASE", "Unavailable.")), 500);
  assert.equal(statusForError(new Error("Unexpected.")), 400);
  assert.equal(isUniqueConstraintError({ code: "P2002" }), true);
  assert.equal(isUniqueConstraintError({ code: "P2025" }), false);
  assert.deepEqual(toPublicError({ code: "NOT_FOUND", message: "Missing." }), { code: "NOT_FOUND", message: "Missing." });
  assert.deepEqual(toPublicError({ code: "INTERNAL", message: "Do not expose this." }), { code: "DATABASE", message: "Something went wrong. Please try again." });
});
