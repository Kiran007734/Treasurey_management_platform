"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CircleAlert, FileCheck2, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { Icon } from "./Icon";

type DashboardPayload = {
  role: string;
  organization: { id: string; name: string };
  metrics: Record<string, string | number>;
  transactions?: Array<{ id: string; description: string; category: string; amount: string; type: string; status: string; date: string }>;
  pendingApprovalItems?: Array<{ id: string; description: string; category: string; amount: string; status: string; submittedAt: string | null }>;
  budgets?: Array<{ id: string; name: string; totalAllocated: string; startDate: string; endDate: string; categories: Array<{ name: string; allocated: string; spent: string; remaining: string }> }>;
  events?: Array<{ id: string; name: string; startDate: string; endDate: string; status: string; location?: string | null }>;
  eventFinances?:Array<{id:string;name:string;income:string;expense:string;net:string}>;
  cashAccounts?:Array<{name:string;balance:string}>;
  updates?:Array<{id:string;title:string;createdAt:string;readAt:string|null}>;
  monthlyTrend?: Array<{ label: string; income: string; expense: string }>;
  categorySpending?: Array<{ category: string; amount: string }>;
  reimbursements?: Array<{ id: string; amount: string; category: string; description: string; status: string; createdAt: string }>;
  documents?: Array<{ id: string; fileName: string; status: string; createdAt: string }>;
};

function minor(value: string | number | undefined) {
  const raw=String(value??0);
  if(!/^-?\d+(\.\d{1,2})?$/.test(raw)) throw Error("Invalid monetary amount");
  const [whole,part=""]=raw.replace("-","").split(".");
  return (BigInt(whole)*100n+BigInt(part.padEnd(2,"0")))*(raw.startsWith("-")?-1n:1n);
}
function currency(value: string | number | bigint | undefined) {
  const amount=typeof value==="bigint"?value:minor(value);
  const abs=amount<0n?-amount:amount;
  return (amount<0n?"-":"")+"\u20b9"+(abs/100n).toLocaleString("en-IN")+"."+String(abs%100n).padStart(2,"0");
}

function shortDate(value: string | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function roleTitle(role: string) {
  return role.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function StatCard({ label, value, detail, icon, tone = "" }: { label: string; value: string; detail: string; icon: "wallet" | "chart" | "receipt" | "calendar" | "users" | "check"; tone?: string }) {
  return <article className={`stat-card ${tone}`}><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon name={icon} size={14} /></span></div><div className="stat-value">{value}</div><div className="stat-meta"><span>{detail}</span></div></article>;
}

function CashFlowPanel({ rows }: { rows: NonNullable<DashboardPayload["monthlyTrend"]> }) {
  const visible = rows.slice(-6);
  const maximum = visible.flatMap(row=>[minor(row.income),minor(row.expense)]).reduce((a,b)=>a>b?a:b,1n);
  return <article className="panel chart-panel">
    <div className="panel-header"><div><h2 className="panel-title">Income and expenses</h2><p className="panel-subtitle">Club totals by month</p></div><Link prefetch={false} className="panel-link" href="/dashboard/reports">View report <Icon name="arrow" size={12} /></Link></div>
    {visible.length ? <><div className="chart-summary"><strong>{currency(visible.reduce((sum, item) => sum + minor(item.income) - minor(item.expense), 0n))}</strong><span>Income less expenses</span></div><div className="chart-area"><div className="chart-plot dashboard-live-bars">{visible.map((row) => <div className="dashboard-live-month" key={row.label}><div className="dashboard-live-bar-pair"><span className="chart-bar" title={`Income ${currency(row.income)}`} style={{ height: `${Math.max(3, Number(minor(row.income)*100n/maximum))}%` }} /><span className="chart-bar expense" title={`Expenses ${currency(row.expense)}`} style={{ height: `${Math.max(3, Number(minor(row.expense)*100n/maximum))}%` }} /></div><small>{row.label}</small></div>)}</div></div><div className="chart-legend"><span className="legend-item"><i className="legend-dot" />Income</span><span className="legend-item"><i className="legend-dot expense" />Expenses</span></div></> : <div className="empty-state"><Wallet size={20} /><strong>No activity yet</strong><span>Approved income and expenses will appear here.</span></div>}
  </article>;
}

function BudgetPanel({ budgets }: { budgets: NonNullable<DashboardPayload["budgets"]> }) {
  const rows = budgets.flatMap((budget) => budget.categories.map((category) => ({ ...category, budgetName: budget.name }))).slice(0, 5);
  return <article className="panel budget-panel"><div className="panel-header"><div><h2 className="panel-title">Budget utilization</h2><p className="panel-subtitle">Active allocations from this workspace</p></div><Link prefetch={false} className="panel-link" href="/dashboard/budgets">View budgets <Icon name="arrow" size={12} /></Link></div>
    {rows.length ? <div className="budget-list">{rows.map((row) => { const allocated=minor(row.allocated),spent=minor(row.spent); const percent=allocated>0n?Math.min(100,Number((spent*100n+allocated/2n)/allocated)):0; return <div className="budget-row" key={`${row.budgetName}-${row.name}`}><div className="budget-row-head"><strong>{row.name}</strong><span><b>{currency(row.spent)}</b> / {currency(row.allocated)}</span></div><div className="progress-track"><div className={`progress-bar${percent >= 80 ? " amber" : ""}`} style={{ width: `${percent}%` }} /></div><small className="dashboard-budget-caption">{row.budgetName} · {percent}% utilized</small></div>; })}</div> : <div className="empty-state"><CircleAlert size={20} /><strong>No active budgets</strong><span>Approved budgets will appear here.</span></div>}
  </article>;
}

function TransactionsPanel({ rows }: { rows: NonNullable<DashboardPayload["transactions"]> }) {
  return <article className="panel transactions-panel"><div className="panel-header"><div><h2 className="panel-title">Recent transactions</h2><p className="panel-subtitle">Original amounts before corrections</p></div><Link prefetch={false} className="panel-link" href="/dashboard/transactions">View all <Icon name="arrow" size={12} /></Link></div>
    {rows.length ? <div className="data-table-wrap"><table className="table"><thead><tr><th>Description</th><th>Date</th><th>Status</th><th>Amount</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><span className="transaction-name"><i className={`transaction-logo${["INCOME","MEMBERSHIP_COLLECTION","SPONSORSHIP_RECEIPT"].includes(row.type) ? " grant" : ""}`}>{row.description.slice(0, 1).toUpperCase()}</i>{row.description}<small>{row.category}</small></span></td><td>{shortDate(row.date)}</td><td><span className="badge success">{row.status.replaceAll("_", " ")}</span></td><td className="amount">{["INCOME","MEMBERSHIP_COLLECTION","SPONSORSHIP_RECEIPT"].includes(row.type) ? "+ " : ["TRANSFER","REVERSAL"].includes(row.type) ? "" : "- "}{currency(row.amount)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><Wallet size={20} /><strong>No posted transactions</strong><span>Approved transactions will appear here.</span></div>}
  </article>;
}

function ApprovalPanel({ rows }: { rows: NonNullable<DashboardPayload["pendingApprovalItems"]> }) {
  return <article className="panel approvals-panel"><div className="panel-header"><div><h2 className="panel-title">Approval inbox <span className="badge pending">{rows.length} shown</span></h2><p className="panel-subtitle">Submitted by other club members</p></div><Link prefetch={false} className="panel-link" href="/dashboard/approvals">Open inbox <Icon name="arrow" size={12} /></Link></div>
    {rows.length ? <div className="approval-list">{rows.map((item) => <Link prefetch={false} className="approval-item" href="/dashboard/approvals" key={item.id}><i className="approval-avatar">{item.description.slice(0, 1).toUpperCase()}</i><span className="approval-copy"><strong>{item.description}</strong><span>{item.category} · {item.status.replaceAll("_", " ")}</span></span><span className="approval-amount">{currency(item.amount)}</span><span className="approval-arrow"><Icon name="arrow" size={12} /></span></Link>)}</div> : <div className="empty-state"><ShieldCheck size={20} /><strong>No requests waiting for you</strong><span>New assigned approvals will appear here.</span></div>}
  </article>;
}

function OrganizationDashboard({ dashboard }: { dashboard: DashboardPayload }) {
  const metrics = dashboard.metrics;
  const role = dashboard.role;
  const common = role === "CLUB_ADMIN" ? [
    { label: "Active members", value: String(metrics.activeMembers ?? 0), detail: "Current organization roster", icon: "users" as const },
    { label: "Pending approvals", value: String(metrics.pendingApprovals ?? 0), detail: "Requests awaiting action", icon: "check" as const, tone: "warning" },
    { label: "Budget allocation", value: currency(metrics.budgetAllocated), detail: `${currency(metrics.budgetSpent)} spent`, icon: "chart" as const, tone: "blue" },
    { label: "Upcoming events", value: String(metrics.upcomingEvents ?? 0), detail: "Approved or planned events", icon: "calendar" as const },
  ] : role === "PRESIDENT" ? [
    { label: "Pending approvals", value: String(metrics.pendingApprovals ?? 0), detail: "Club transactions awaiting review", icon: "check" as const, tone: "warning" },
    { label: "Total funds available", value: currency(metrics.currentBalance), detail: "Cash and bank balances", icon: "wallet" as const },
    { label: "Reimbursements", value: String(metrics.pendingReimbursements ?? 0), detail: currency(metrics.pendingReimbursementAmount), icon: "receipt" as const, tone: "blue" },
    { label: "Sponsor commitments", value: currency(metrics.sponsorCommitted), detail: `${currency(metrics.sponsorReceived)} received`, icon: "chart" as const },
  ] : role === "SECRETARY" ? [
    { label: "Upcoming events", value: String(metrics.upcomingEvents ?? 0), detail: "Organization calendar", icon: "calendar" as const },
    { label: "Active members", value: String(metrics.activeMembers ?? 0), detail: "Current organization roster", icon: "users" as const },
    { label: "Open requests", value: String(metrics.pendingApprovals ?? 0), detail: "Organization workflow queue", icon: "check" as const },
    { label: "Unread notifications", value: String(metrics.unreadNotifications ?? 0), detail: "Your workspace updates", icon: "receipt" as const },
  ] : role === "FACULTY_COORDINATOR" ? [
    { label: "Reviews pending", value: String(metrics.pendingApprovals ?? 0), detail: "Requests awaiting review", icon: "check" as const, tone: "warning" },
    { label: "Budget utilization", value: metrics.budgetUtilizationPercent===undefined?"No budget":String(metrics.budgetUtilizationPercent)+"%", detail: `${currency(metrics.budgetSpent)} of ${currency(metrics.budgetAllocated)}`, icon: "chart" as const, tone: "blue" },
    { label: "Upcoming events", value: String(metrics.upcomingEvents ?? 0), detail: "Assigned organization calendar", icon: "calendar" as const },
    { label: "Open reimbursements", value: String(metrics.pendingReimbursements ?? 0), detail: currency(metrics.pendingReimbursementAmount), icon: "receipt" as const },
  ] : [
    { label: "Total funds available", value: currency(metrics.currentBalance), detail: "Cash and bank balances", icon: "wallet" as const },
    { label: "Total income", value: currency(metrics.totalIncome), detail: currency(metrics.incomeThisMonth)+" this month", icon: "chart" as const, tone: "blue" },
    { label: "Total expenses", value: currency(metrics.totalExpenses), detail: currency(metrics.expensesThisMonth)+" this month", icon: "receipt" as const, tone: "red" },
    {label:"Pending reimbursements",value:currency(metrics.pendingReimbursementAmount),detail:String(metrics.pendingReimbursements)+" awaiting review or payment",icon:"receipt" as const},
    {label:"Budget used",value:metrics.budgetUtilizationPercent===undefined?"No budget":String(metrics.budgetUtilizationPercent)+"%",detail:currency(metrics.budgetSpent)+" of "+currency(metrics.budgetAllocated),icon:"chart" as const},
    { label: "Pending approvals", value: String(metrics.pendingApprovals ?? 0), detail: "Club transactions awaiting review", icon: "check" as const, tone: "warning" },
  ];

  return <main className="page-content"><div className="page-heading"><div><p className="eyebrow">{roleTitle(role)} · {dashboard.organization.name}</p><h1>{role === "PRESIDENT" ? "Financial oversight" : role === "FACULTY_COORDINATOR" ? "Club financial review" : role === "SECRETARY" ? "Club activities" : role === "CLUB_ADMIN" ? "Club overview" : "Club finances"}</h1><p>{role==="SECRETARY"?"Coordinate club events, documents and members.":"Track club spending, budgets and upcoming decisions."}</p></div><div className="heading-actions"><Link prefetch={false} className="button" href="/dashboard/reports"><Icon name="report" size={13} />Reports</Link>{role === "TREASURER" ? <Link prefetch={false} className="button primary" href="/dashboard/transactions/new"><Icon name="plus" size={14} />Add transaction</Link> : null}</div></div>
    <section className={role==="TREASURER"?"stats-grid club-totals":"stats-grid"} aria-label={`${roleTitle(role)} workspace metrics`}>{common.map((stat) => <StatCard key={stat.label} {...stat} />)}</section>
    {role==="TREASURER" && <div className="heading-actions club-actions"><Link prefetch={false} className="button dues-summary" href="/dashboard/dues">Dues outstanding {currency(metrics.outstandingDues)} &middot; Collected {currency(metrics.paidDues)}</Link><Link prefetch={false} className="button" href="/dashboard/reimbursements">Review reimbursements</Link><Link prefetch={false} className="button" href="/dashboard/documents">Receipts and invoices</Link></div>}
    <section className="content-grid"><CashFlowPanel rows={dashboard.monthlyTrend ?? []} /><BudgetPanel budgets={dashboard.budgets ?? []} /></section>
    <section className="lower-grid"><TransactionsPanel rows={dashboard.transactions ?? []} />{dashboard.role === "TREASURER" || dashboard.role === "PRESIDENT" || dashboard.role === "FACULTY_COORDINATOR" ? <ApprovalPanel rows={dashboard.pendingApprovalItems ?? []} /> : <article className="panel"><div className="panel-header"><div><h2 className="panel-title">Upcoming events</h2><p className="panel-subtitle">Events saved in this workspace</p></div><Link prefetch={false} className="panel-link" href="/dashboard/events">Event list <Icon name="arrow" size={12} /></Link></div>{dashboard.events?.length ? <div className="dashboard-event-list">{dashboard.events.map((event) => <div key={event.id}><CalendarDays size={15} /><span><strong>{event.name}</strong><small>{shortDate(event.startDate)} · {event.status.replaceAll("_", " ")}</small></span></div>)}</div> : <div className="empty-state"><CalendarDays size={20} /><strong>No upcoming events</strong><span>Events will appear here when saved.</span></div>}</article>}</section>
    {role!=="SECRETARY" && <section className="lower-grid">
      <article className="panel"><div className="panel-header"><h2 className="panel-title">Event finances</h2><Link prefetch={false} className="panel-link" href="/dashboard/events">All events</Link></div>
      {dashboard.eventFinances?.length?<div className="data-table-wrap"><table className="table"><thead><tr><th>Event</th><th>Income</th><th>Expenses</th><th>Net</th></tr></thead><tbody>{dashboard.eventFinances.map(e=><tr key={e.id}><td>{e.name}</td><td>{currency(e.income)}</td><td>{currency(e.expense)}</td><td>{currency(e.net)}</td></tr>)}</tbody></table></div>:<p className="empty-state">Link income or expenses to an event to see its totals.</p>}</article>
      <article className="panel"><div className="panel-header"><h2 className="panel-title">{role==="TREASURER"?"Cash and bank accounts":"Club totals"}</h2></div>
      <div className="dashboard-event-list">{role==="TREASURER"?dashboard.cashAccounts?.length?dashboard.cashAccounts.map((a,i)=><div key={i}><span>{a.name}</span><strong>{currency(a.balance)}</strong></div>):<Link prefetch={false} href="/dashboard/accounting">Set up a club account</Link>:<><div>Total funds available <strong>{currency(metrics.currentBalance)}</strong></div><div>Total income <strong>{currency(metrics.totalIncome)}</strong></div><div>Total expenses <strong>{currency(metrics.totalExpenses)}</strong></div></>}</div></article>
    </section>}
  </main>;
}

function MemberDashboard({ dashboard }: { dashboard: DashboardPayload }) {
  const metrics = dashboard.metrics;
  return <main className="page-content"><div className="page-heading"><div><p className="eyebrow">Member workspace · {dashboard.organization.name}</p><h1>Your activity</h1><p>Private claims and documents are limited to your account.</p></div><div className="heading-actions"><Link prefetch={false} className="button primary" href="/dashboard/reimbursements/new"><Icon name="plus" size={14} />Submit a claim</Link></div></div>
    <section className="stats-grid" aria-label="Personal metrics"><StatCard label="My open claims" value={String(metrics.myOpenReimbursements ?? 0)} detail="Awaiting review or payment" icon="receipt" tone="warning" /><StatCard label="My claim total" value={currency(metrics.myClaimAmount)} detail="Your submitted reimbursements" icon="wallet" tone="blue" /><StatCard label="My documents" value={String(metrics.myDocuments ?? 0)} detail="Files uploaded by you" icon="chart" /><StatCard label="Upcoming events" value={String(metrics.upcomingEvents ?? 0)} detail="Organization events" icon="calendar" /></section>
    <section className="lower-grid"><article className="panel"><div className="panel-header"><div><h2 className="panel-title">My reimbursements</h2><p className="panel-subtitle">Only your submitted claims</p></div><Link prefetch={false} className="panel-link" href="/dashboard/reimbursements">Open claims <ArrowRight size={13} /></Link></div>{dashboard.reimbursements?.length ? <div className="data-table-wrap"><table className="table"><thead><tr><th>Claim</th><th>Submitted</th><th>Status</th><th>Amount</th></tr></thead><tbody>{dashboard.reimbursements.map((item) => <tr key={item.id}><td>{item.description}<small>{item.category}</small></td><td>{shortDate(item.createdAt)}</td><td><span className="badge pending">{item.status.replaceAll("_", " ")}</span></td><td className="amount">{currency(item.amount)}</td></tr>)}</tbody></table></div> : <div className="empty-state"><FileCheck2 size={20} /><strong>No claims submitted</strong><span>Start a claim when you need reimbursement for an organization expense.</span><Link prefetch={false} href="/dashboard/reimbursements/new">Submit reimbursement <ArrowRight size={13} /></Link></div>}</article><article className="panel"><div className="panel-header"><div><h2 className="panel-title">Club events</h2><p className="panel-subtitle">Upcoming club events</p></div><Link prefetch={false} className="panel-link" href="/dashboard/events">View events <ArrowRight size={13} /></Link></div>{dashboard.events?.length ? <div className="dashboard-event-list">{dashboard.events.map((event) => <div key={event.id}><CalendarDays size={15} /><span><strong>{event.name}</strong><small>{shortDate(event.startDate)} · {event.location ?? event.status}</small></span></div>)}</div> : <div className="empty-state"><CalendarDays size={20} /><strong>No upcoming events</strong><span>New organization events will appear here.</span></div>}</article></section>
    <section className="lower-grid">
      <article className="panel"><div className="panel-header"><h2 className="panel-title">My documents</h2><Link prefetch={false} className="panel-link" href="/dashboard/documents">View all files</Link></div>
      <div className="dashboard-event-list">{dashboard.documents?.length?dashboard.documents.map(d=><div key={d.id}><span>{d.fileName}</span><small>{shortDate(d.createdAt)}</small></div>):<p className="empty-state">Your uploaded files will appear here.</p>}</div></article>
      <article className="panel"><div className="panel-header"><h2 className="panel-title">Notifications</h2><span className="badge pending">{metrics.unreadNotifications} unread</span></div>
      <div className="dashboard-event-list">{dashboard.updates?.length?dashboard.updates.map(n=><div key={n.id}><span>{n.readAt?n.title:<strong>{n.title}</strong>}</span><small>{shortDate(n.createdAt)}</small></div>):<p className="empty-state">No club updates yet.</p>}</div></article>
    </section>
  </main>;
}

export function DashboardHome() {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const payload = await response.json() as { data?: DashboardPayload; error?: { message?: string } };
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? "Dashboard data is unavailable.");
      setDashboard(payload.data);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dashboard data is unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => { if (active) await refresh(); };
    void load();
    const source = new EventSource("/api/dashboard/stream");
    source.addEventListener("workspace-update", () => { if (active) void refresh(); });
    const fallback = window.setInterval(() => { if (active && source.readyState !== EventSource.OPEN) void refresh(); }, 15_000);
    return () => { active = false; source.close(); window.clearInterval(fallback); };
  }, [refresh]);

  if (!dashboard) return <main className="page-content"><section className="workspace-card dashboard-load-state">{loading ? <><RefreshCw className="portal-spinner" size={18} /><strong>Loading your workspace data…</strong><span>FLOW is reading saved organization records.</span></> : <><ShieldCheck size={19} /><strong>Dashboard data could not be loaded</strong><span role="alert">{error}</span><button className="button primary" type="button" onClick={() => { setLoading(true); void refresh(); }}>Try again</button></>}</section></main>;

  return dashboard.role === "MEMBER" ? <MemberDashboard dashboard={dashboard} /> : <OrganizationDashboard dashboard={dashboard} />;
}
