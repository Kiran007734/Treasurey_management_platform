import "server-only";
import {AppError} from "@/server/errors/AppError";
import {balances} from "@/server/club/dues";
import {books} from "@/server/accounting/posting";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import type { TenantContext } from "@/server/tenant/context";
import { minorToDecimal, aggregateTransactions } from "@/server/reports/analytics.service";
import { loadReportDataset } from "@/server/reports/report-data.service";
import { toMinorUnits } from "@/server/treasury/money";

const pendingStatuses = ["SUBMITTED", "UNDER_REVIEW"];
const openReimbursementStatuses = ["SUBMITTED", "UNDER_REVIEW", "APPROVED"];

export async function loadRoleDashboard(context: TenantContext) {
  if (context.role === "MEMBER") return loadMemberDashboard(context);

  const currentMonthStart = new Date();
  currentMonthStart.setUTCDate(1);
  currentMonthStart.setUTCHours(0, 0, 0, 0);
  const now = new Date();
  const datasetPromise = loadReportDataset(context);
  const transactionPromise = withDb((db) => delegate(db, "transaction").findMany({
    where: { organizationId: context.organizationId, status: { in: ["APPROVED", "PAID", "RECONCILED"] } },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    take: 6,
    select: { id: true, description: true, category: true, amount: true, type: true, status: true, transactionDate: true },
  }));
  const budgetPromise = withDb((db) => delegate(db, "budget").findMany({
    where: { organizationId: context.organizationId, deletedAt: null, status: "ACTIVE" },
    orderBy: { endDate: "asc" },
    select: { id: true, name: true, totalAllocated: true, startDate: true, endDate: true, categories: { select: { category: true, allocatedAmount: true, spentAmount: true, remainingAmount: true } } },
  }));
  const eventPromise = withDb((db) => delegate(db, "event").findMany({
    where: { organizationId: context.organizationId, deletedAt: null, endDate: { gte: now }, status: { in: ["PLANNING", "APPROVED", "ACTIVE"] } },
    orderBy: { startDate: "asc" }, take: 5,
    select: { id: true, name: true, startDate: true, endDate: true, status: true, location: true },
  }));
  const reimbursementPromise = withDb((db) => delegate(db, "reimbursement").findMany({
    where: { organizationId: context.organizationId, status: { in: openReimbursementStatuses } },
    select: { id: true, amount: true, status: true },
  }));
  const sponsorshipPromise = withDb((db) => delegate(db, "sponsorship").findMany({
    where: { organizationId: context.organizationId, status: { not: "CLOSED" } },
    select: { committedAmount: true, receivedAmount: true, pendingAmount: true },
  }));
  const countsPromise = withDb(async (db) => Promise.all([
    delegate(db, "transaction").count?.({ where: { organizationId: context.organizationId, status: { in: pendingStatuses } } }) ?? 0,
    delegate(db, "membership").count?.({ where: { organizationId: context.organizationId, status: "ACTIVE", deletedAt: null } }) ?? 0,
    delegate(db, "notification").count?.({ where: { organizationId: context.organizationId, userId: context.userId, readAt: null, archivedAt: null, deletedAt: null } }) ?? 0,
  ]));
  const pendingTransactionPromise = context.permissions?.includes("transactions:approve")
    ? withDb((db) => delegate(db, "transaction").findMany({
      where: { organizationId: context.organizationId, status: { in: pendingStatuses }, createdBy: { not: context.userId } },
      orderBy: { submittedAt: "asc" }, take: 5,
      select: { id: true, description: true, category: true, amount: true, status: true, submittedAt: true },
    }))
    : Promise.resolve([]);

  const [dataset, recentRows, budgets, events, reimbursements, sponsorships, counts, pendingRows] = await Promise.all([
    datasetPromise, transactionPromise, budgetPromise, eventPromise, reimbursementPromise, sponsorshipPromise, countsPromise, pendingTransactionPromise,
  ]);
  const totals=aggregateTransactions(dataset.transactions);
  const byEvent=new Map<string,typeof dataset.transactions>();
  for (const item of dataset.transactions) {
    if (!item.eventId) continue;
    const group=byEvent.get(item.eventId)??[];
    group.push(item);
    byEvent.set(item.eventId,group);
  }
  const linkedEvents=byEvent.size ? await withDb(db=>delegate(db,"event").findMany({
    where:{organizationId:context.organizationId,deletedAt:null,id:{in:[...byEvent.keys()]}},
    select:{id:true,name:true},orderBy:[{startDate:"desc"},{id:"asc"}]
  })) as Array<{id:string;name:string}> : [];
  const eventFinances=linkedEvents.map(event=>{
    const {income,expense,net}=aggregateTransactions(byEvent.get(event.id)??[]);
    return {...event,income,expense,net};
  });
  const monthly = aggregateTransactions(dataset.transactions, { start: currentMonthStart, end: now });
  const currentTransactions = recentRows as Array<{ id: string; description: string; category: string; amount: unknown; type: string; status: string; transactionDate: Date }>;
  const budgetRows = budgets as Array<{ id: string; name: string; totalAllocated: unknown; startDate: Date; endDate: Date; categories: Array<{ category: string; allocatedAmount: unknown; spentAmount: unknown; remainingAmount: unknown }> }>;
  const reimbursementRows = reimbursements as Array<{ id: string; amount: unknown; status: string }>;
  const sponsorshipRows = sponsorships as Array<{ committedAmount: unknown; receivedAmount: unknown; pendingAmount: unknown }>;
  const allocatedMinor = budgetRows.reduce((sum, budget) => sum + toMinorUnits(String(budget.totalAllocated)), 0n);
  const spentMinor = budgetRows.reduce((sum,b)=>sum+b.categories.reduce((s,c)=>s+toMinorUnits(String(c.spentAmount)),0n),0n);
  const committedMinor = sponsorshipRows.reduce((sum, item) => sum + toMinorUnits(String(item.committedAmount)), 0n);
  const receivedMinor = sponsorshipRows.reduce((sum, item) => sum + toMinorUnits(String(item.receivedAmount)), 0n);
  const reimbursementMinor = reimbursementRows.reduce((sum, item) => sum + toMinorUnits(String(item.amount)), 0n);
  const dues=context.role==="TREASURER"?await withDb(db=>balances(books(db),context.organizationId)):[];
  const [pendingApprovals, activeMembers, unreadNotifications] = counts as [number, number, number];

  return {
    role: context.role,
      organization: { id: context.organizationId, name: context.organizationName ?? "Workspace" },
    metrics: {
      ...(context.role==="TREASURER"?{outstandingDues:minorToDecimal(dues.reduce((sum,row)=>sum+toMinorUnits(row.outstanding),0n)),paidDues:minorToDecimal(dues.reduce((sum,row)=>sum+toMinorUnits(row.paid),0n))}:{}),
      totalIncome:totals.income,
      totalExpenses:totals.expense,
      budgetUtilizationPercent:allocatedMinor ? String((spentMinor*100n+allocatedMinor/2n)/allocatedMinor) : undefined,
      currentBalance: minorToDecimal(dataset.ledgerBalanceMinor),
      incomeThisMonth: monthly.income,
      expensesThisMonth: monthly.expense,
      pendingApprovals,
      pendingReimbursements: reimbursementRows.length,
      pendingReimbursementAmount: minorToDecimal(reimbursementMinor),
      budgetAllocated: minorToDecimal(allocatedMinor),
      budgetSpent: minorToDecimal(spentMinor),
      sponsorCommitted: minorToDecimal(committedMinor),
      sponsorReceived: minorToDecimal(receivedMinor),
      activeMembers,
      upcomingEvents: (events as unknown[]).length,
      unreadNotifications,
    },
    eventFinances,
    cashAccounts: context.role==="TREASURER"?dataset.cashAccounts:undefined,
    transactions: currentTransactions.map((transaction) => ({ id: transaction.id, description: transaction.description, category: transaction.category, amount: String(transaction.amount), type: transaction.type, status: transaction.status, date: transaction.transactionDate.toISOString() })),
    pendingApprovalItems: (pendingRows as Array<{ id: string; description: string; category: string; amount: unknown; status: string; submittedAt?: Date | null }>).map((item) => ({ id: item.id, description: item.description, category: item.category, amount: String(item.amount), status: item.status, submittedAt: item.submittedAt?.toISOString() ?? null })),
    budgets: budgetRows.map((budget) => ({ id: budget.id, name: budget.name, totalAllocated: String(budget.totalAllocated), startDate: budget.startDate.toISOString(), endDate: budget.endDate.toISOString(), categories: budget.categories.map((category) => ({ name: category.category, allocated: String(category.allocatedAmount), spent: String(category.spentAmount), remaining: String(category.remainingAmount) })) })),
    events: (events as Array<{ id: string; name: string; startDate: Date; endDate: Date; status: string; location?: string | null }>).map((event) => ({ ...event, startDate: event.startDate.toISOString(), endDate: event.endDate.toISOString() })),
    monthlyTrend: totals.monthlyTrend.map((item) => ({ label: item.label, income: item.income, expense: item.expense })),
    categorySpending: totals.categorySpending.map((item) => ({ category: item.category, amount: item.amount })),
    sponsorship: { committed: minorToDecimal(committedMinor), received: minorToDecimal(receivedMinor), pending: minorToDecimal(sponsorshipRows.reduce((sum, item) => sum + toMinorUnits(String(item.pendingAmount)), 0n)) },
  };
}

async function loadMemberDashboard(context: TenantContext) {
  if(!context.membershipId)throw new AppError("FORBIDDEN","Choose your club to view personal activity.");
  const now = new Date();
  const [reimbursements, documents, events, unreadNotifications, updates, documentCount] = await withDb(async (db) => Promise.all([
    delegate(db, "reimbursement").findMany({ where: { organizationId: context.organizationId, memberId: context.membershipId }, orderBy: { createdAt: "desc" }, select: { id: true, amount: true, category: true, description: true, status: true, createdAt: true } }),
    delegate(db, "document").findMany({ where: { organizationId: context.organizationId, uploadedBy: context.userId, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, fileName: true, status: true, createdAt: true } }),
    delegate(db, "event").findMany({ where: { organizationId: context.organizationId, deletedAt: null, endDate: { gte: now }, status: { in: ["APPROVED", "ACTIVE"] } }, orderBy: { startDate: "asc" }, take: 6, select: { id: true, name: true, startDate: true, endDate: true, status: true, location: true } }),
    delegate(db, "notification").count?.({ where: { organizationId: context.organizationId, userId: context.userId, readAt: null, archivedAt: null, deletedAt: null } }) ?? 0,
    delegate(db,"notification").findMany({where:{organizationId:context.organizationId,userId:context.userId,archivedAt:null,deletedAt:null},orderBy:{createdAt:"desc"},take:4,select:{id:true,title:true,readAt:true,createdAt:true}}),
    delegate(db,"document").count?.({where:{organizationId:context.organizationId,uploadedBy:context.userId,deletedAt:null}})??0,
  ]));
  const reimbursementRows = reimbursements as Array<{ id: string; amount: unknown; category: string; description: string; status: string; createdAt: Date }>;
  const documentRows = documents as Array<{ id: string; fileName: string; status: string; createdAt: Date }>;
  const eventRows = events as Array<{ id: string; name: string; startDate: Date; endDate: Date; status: string; location?: string | null }>;
  return {
    role: context.role,
      organization: { id: context.organizationId, name: context.organizationName ?? "Workspace" },
    metrics: {
      myReimbursements: reimbursementRows.length,
      myOpenReimbursements: reimbursementRows.filter((item) => ["SUBMITTED", "UNDER_REVIEW", "APPROVED"].includes(item.status)).length,
      myClaimAmount: minorToDecimal(reimbursementRows.reduce((sum, item) => sum + toMinorUnits(String(item.amount)), 0n)),
      myDocuments: Number(documentCount),
      upcomingEvents: eventRows.length,
      unreadNotifications: Number(unreadNotifications),
    },
    updates,
    reimbursements: reimbursementRows.slice(0,10).map((item) => ({ id: item.id, amount: String(item.amount), category: item.category, description: item.description, status: item.status, createdAt: item.createdAt.toISOString() })),
    documents: documentRows.map((item) => ({ id: item.id, fileName: item.fileName, status: item.status, createdAt: item.createdAt.toISOString() })),
    events: eventRows.map((event) => ({ ...event, startDate: event.startDate.toISOString(), endDate: event.endDate.toISOString() })),
  };
}
