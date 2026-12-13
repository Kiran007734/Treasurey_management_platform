import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const organizationId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The demo seed is disabled in production.");
  if (process.env.FLOW_ALLOW_DEMO_SEED !== "true") throw new Error("Set FLOW_ALLOW_DEMO_SEED=true explicitly before writing demo records to a local database.");

  const organization = await prisma.organization.upsert({
    where: { slug: "enactus-delhi" },
    update: { status: "ACTIVE", verificationStatus: "APPROVED" },
    create: {
      id: organizationId,
      name: "Enactus Delhi",
      slug: "enactus-delhi",
      institution: "University of Delhi",
      department: "Student Affairs",
      category: "Social entrepreneurship",
      establishedYear: 2014,
      contactEmail: "treasury@enactusdelhi.org",
      contactPhone: "+91 98765 43210",
      status: "ACTIVE",
      verificationStatus: "APPROVED",
      approvalThreshold1: 10000,
      approvalThreshold2: 50000,
      settings: { create: { budgetAlertThreshold: 80, enableMFA: true } },
    },
  });

  const user = await prisma.user.upsert({
    where: { email: "aditi.sharma@example.com" },
    update: { isActive: true, email: "aditi.sharma@example.com", name: "Aditi Sharma" },
    create: { id: userId, email: "aditi.sharma@example.com", name: "Aditi Sharma", phone: "+91 98100 11223", emailVerified: true },
  });
  const membership = await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: user.id } },
    update: { role: "TREASURER", status: "ACTIVE" },
    create: { organizationId: organization.id, userId: user.id, role: "TREASURER", status: "ACTIVE" },
  });

  const demoRoles = [
    { email: "club.admin@example.com", name: "Club Admin", role: "CLUB_ADMIN" as const },
    { email: "president@example.com", name: "Club President", role: "PRESIDENT" as const },
    { email: "secretary@example.com", name: "Club Secretary", role: "SECRETARY" as const },
    { email: "faculty.coordinator@example.com", name: "Faculty Coordinator", role: "FACULTY_COORDINATOR" as const },
    { email: "member@example.com", name: "Workspace Member", role: "MEMBER" as const },
  ];
  for (const demoRole of demoRoles) {
    const demoUser = await prisma.user.upsert({
      where: { email: demoRole.email },
      update: { isActive: true, email: demoRole.email, name: demoRole.name },
      create: { email: demoRole.email, name: demoRole.name, emailVerified: true },
    });
    await prisma.membership.upsert({
      where: { organizationId_userId: { organizationId: organization.id, userId: demoUser.id } },
      update: { role: demoRole.role, status: "ACTIVE", deletedAt: null },
      create: { organizationId: organization.id, userId: demoUser.id, role: demoRole.role, status: "ACTIVE" },
    });
  }
  const platformUser = await prisma.user.upsert({
    where: { email: "platform.admin@example.com" },
    update: { isActive: true, email: "platform.admin@example.com", name: "Platform Admin" },
    create: { email: "platform.admin@example.com", emailVerified: true, name: "Platform Admin" },
  });
  await prisma.platformAdminGrant.upsert({
    where: { userId: platformUser.id },
    update: { revokedAt: null, grantedById: user.id },
    create: { userId: platformUser.id, grantedById: user.id },
  });

  const existingAccount = await prisma.treasuryAccount.findFirst({ where: { organizationId: organization.id, name: "Primary HDFC account" } });
  const account = existingAccount ?? await prisma.treasuryAccount.create({ data: { organizationId: organization.id, name: "Primary HDFC account", accountType: "BANK_ACCOUNT", bankName: "HDFC Bank", accountNumberMasked: "•••• 4821", ifscMasked: "HDFC••214", currency: "INR", openingBalance: 173680, isPrimary: true } });
  const existingBudget = await prisma.budget.findFirst({ where: { organizationId: organization.id, name: "August 2026 operating plan" } });
  const budget = existingBudget ?? await prisma.budget.create({ data: { organizationId: organization.id, name: "August 2026 operating plan", scope: "CUSTOM", status: "ACTIVE", totalAllocated: 230000, startDate: new Date("2026-08-01"), endDate: new Date("2026-08-31"), createdBy: user.id, categories: { create: [{ organizationId: organization.id, category: "Events & programs", allocatedAmount: 120000, remainingAmount: 120000 }, { organizationId: organization.id, category: "Marketing", allocatedAmount: 45000, remainingAmount: 45000 }] } } });
  const existingEvent = await prisma.event.findFirst({ where: { organizationId: organization.id, name: "Leadership Summit 2026" } });
  const event = existingEvent ?? await prisma.event.create({ data: { organizationId: organization.id, name: "Leadership Summit 2026", description: "Annual student leadership and social impact summit.", location: "North Campus, New Delhi", startDate: new Date("2026-08-17T09:00:00+05:30"), endDate: new Date("2026-08-17T18:00:00+05:30"), status: "APPROVED", budgetId: budget.id, createdBy: user.id } });

  const referenceNumber = "FLOW-SEED-2026-001";
  const existingTransaction = await prisma.transaction.findFirst({ where: { organizationId: organization.id, referenceNumber } });
  const transaction = existingTransaction ?? await prisma.transaction.create({ data: { organizationId: organization.id, accountId: account.id, createdBy: user.id, submittedBy: user.id, approvedBy: user.id, amount: 75000, type: "INCOME", status: "RECONCILED", category: "Grants", description: "Google India social impact grant", referenceNumber, linkedEventId: event.id, linkedBudgetId: budget.id, transactionDate: new Date("2026-08-09"), submittedAt: new Date("2026-08-09"), approvedAt: new Date("2026-08-09"), paidAt: new Date("2026-08-09"), reconciledAt: new Date("2026-08-10") } });
  const existingEntry = await prisma.ledgerEntry.findFirst({ where: { organizationId: organization.id, transactionId: transaction.id, sequenceNumber: 1n } });
  if (!existingEntry) await prisma.ledgerEntry.create({ data: { organizationId: organization.id, transactionId: transaction.id, accountId: account.id, entryType: "CREDIT", amount: 75000, runningBalance: 248680, balanceAfterEntry: 248680, sequenceNumber: 1n } });

  const existingSponsor = await prisma.sponsor.findFirst({ where: { organizationId: organization.id, name: "Google India" } });
  const sponsor = existingSponsor ?? await prisma.sponsor.create({ data: { organizationId: organization.id, name: "Google India", company: "Google India Private Limited", contactPerson: "Priya Menon", email: "partnerships@example.com", website: "https://about.google/intl/en_in/" } });
  const existingSponsorship = await prisma.sponsorship.findFirst({ where: { organizationId: organization.id, sponsorId: sponsor.id, eventId: event.id } });
  if (!existingSponsorship) await prisma.sponsorship.create({ data: { organizationId: organization.id, sponsorId: sponsor.id, eventId: event.id, committedAmount: 150000, receivedAmount: 75000, pendingAmount: 75000, status: "PARTIAL", expectedDate: new Date("2026-08-15") } });
  const existingReimbursement = await prisma.reimbursement.findFirst({ where: { organizationId: organization.id, memberId: membership.id, description: "Inter-college summit travel reimbursement" } });
  if (!existingReimbursement) await prisma.reimbursement.create({ data: { organizationId: organization.id, memberId: membership.id, amount: 8650, category: "Travel", description: "Inter-college summit travel reimbursement", status: "SUBMITTED" } });
  const existingAudit = await prisma.auditLog.findFirst({ where: { organizationId: organization.id, resourceId: transaction.id, action: "SEED_POSTED_TRANSACTION" } });
  if (!existingAudit) await prisma.auditLog.create({ data: { organizationId: organization.id, actorId: user.id, resourceType: "TRANSACTION", resourceId: transaction.id, action: "SEED_POSTED_TRANSACTION", integritySequence: 0, metadata: { source: "development-seed", referenceNumber } } });
  console.info(`Seeded ${organization.name} with six workspace roles, a platform admin identity, and sample treasury records.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
