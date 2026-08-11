"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const stats = [
  {
    label: "Available balance",
    value: "₹2,48,680",
    meta: "↑ 12.8%",
    detail: "vs last month",
    icon: "wallet" as const,
    tone: "",
  },
  {
    label: "Income this month",
    value: "₹1,86,500",
    meta: "↑ 8.4%",
    detail: "vs last month",
    icon: "arrowDown" as const,
    tone: "blue",
  },
  {
    label: "Expenses this month",
    value: "₹74,290",
    meta: "↓ 3.1%",
    detail: "vs last month",
    icon: "arrowUp" as const,
    tone: "red",
  },
  {
    label: "Pending approvals",
    value: "08",
    meta: "2 urgent",
    detail: "need your attention",
    icon: "clock" as const,
    tone: "warning",
  },
];

const chartBars = [
  40, 55, 43, 68, 50, 61, 74, 58, 45, 64, 73, 87, 63, 70, 79, 56, 69, 84, 67, 76, 92, 73, 80, 89,
];
const budgetRows = [
  { name: "Events & programs", used: "₹82,400", total: "₹1,20,000", value: 69, tone: "" },
  { name: "Marketing", used: "₹31,250", total: "₹45,000", value: 69, tone: "amber" },
  { name: "Operations", used: "₹18,640", total: "₹40,000", value: 47, tone: "blue" },
  { name: "Member welfare", used: "₹8,900", total: "₹25,000", value: 36, tone: "red" },
];

function StatCard({ stat }: { stat: (typeof stats)[number] }) {
  return (
    <article className={`stat-card ${stat.tone}`}>
      <div className="stat-top">
        <span>{stat.label}</span>
        <span className="stat-icon">
          <Icon name={stat.icon} size={13} />
        </span>
      </div>
      <div className="stat-value">{stat.value}</div>
      <div className="stat-meta">
        <span
          className={
            stat.tone === "warning"
              ? "trend-neutral"
              : stat.tone === "red"
                ? "trend-down"
                : "trend-up"
          }
        >
          {stat.meta}
        </span>
        <span>{stat.detail}</span>
      </div>
    </article>
  );
}

function CashFlowPanel() {
  return (
    <article className="panel chart-panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Cash flow</h2>
          <p className="panel-subtitle">Income versus expenses · Last 30 days</p>
        </div>
        <a className="panel-link" href="/reports">
          View report <Icon name="arrow" size={12} />
        </a>
      </div>
      <div className="chart-summary">
        <strong>₹1,12,210</strong>
        <span>
          +18.2% <Icon name="arrowUp" size={10} />
        </span>
      </div>
      <div className="chart-area">
        <div className="chart-axis">
          <span>₹2L</span>
          <span>₹1L</span>
          <span>₹0</span>
        </div>
        <div className="chart-plot">
          {chartBars.map((height, index) => (
            <div className="chart-bar-group" key={`${height}-${index}`}>
              <span
                className={`chart-bar ${index === chartBars.length - 1 ? "current" : ""}`}
                style={{ height: `${height}%` }}
              />
              <span
                className="chart-bar expense"
                style={{ height: `${Math.max(20, height - 27)}%` }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="chart-labels">
        <span>12 Jul</span>
        <span>19 Jul</span>
        <span>26 Jul</span>
        <span>02 Aug</span>
        <span>09 Aug</span>
      </div>
      <div className="chart-legend">
        <span className="legend-item">
          <i className="legend-dot" />
          Income
        </span>
        <span className="legend-item">
          <i className="legend-dot expense" />
          Expenses
        </span>
      </div>
    </article>
  );
}

function BudgetPanel() {
  return (
    <article className="panel budget-panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Budget pulse</h2>
          <p className="panel-subtitle">Active budgets · August 2026</p>
        </div>
        <Link className="panel-link" href="/budgets">
          Manage <Icon name="arrow" size={12} />
        </Link>
      </div>
      <div className="budget-list">
        {budgetRows.map((row) => (
          <div className="budget-row" key={row.name}>
            <div className="budget-row-head">
              <strong>{row.name}</strong>
              <span>
                <b>{row.used}</b> / {row.total}
              </span>
            </div>
            <div className="progress-track">
              <div className={`progress-bar ${row.tone}`} style={{ width: `${row.value}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="budget-footer">
        <span>Total allocated</span>
        <strong>₹2,30,000</strong>
        <span>36% remaining</span>
      </div>
    </article>
  );
}

type DashboardTransaction = {
  name: string;
  type: string;
  date: string;
  amount: string;
  status: string;
  initials: string;
  tone: string;
};

type DashboardPayload = {
  metrics?: {
    currentBalance?: string;
    income?: string;
    expense?: string;
    pendingApprovals?: number;
  };
  largestTransactions?: Array<{
    description?: string;
    amount?: string | number;
    status?: string;
    createdAt?: string;
    type?: string;
  }>;
};

const transactions: DashboardTransaction[] = [
  {
    name: "Google India grant",
    type: "Income",
    date: "09 Aug 2026",
    amount: "+ ₹75,000",
    status: "Cleared",
    initials: "G",
    tone: "grant",
  },
  {
    name: "Campus cafe supplies",
    type: "Operations",
    date: "08 Aug 2026",
    amount: "− ₹12,480",
    status: "Cleared",
    initials: "C",
    tone: "food",
  },
  {
    name: "Deloitte speaker session",
    type: "Events & programs",
    date: "07 Aug 2026",
    amount: "− ₹18,000",
    status: "Cleared",
    initials: "D",
    tone: "",
  },
  {
    name: "Inter-college travel",
    type: "Travel",
    date: "06 Aug 2026",
    amount: "− ₹8,650",
    status: "Reconciled",
    initials: "I",
    tone: "travel",
  },
];

function TransactionsPanel({ rows = transactions }: { rows?: DashboardTransaction[] }) {
  return (
    <article className="panel transactions-panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Recent transactions</h2>
          <p className="panel-subtitle">Your latest treasury activity</p>
        </div>
        <Link className="panel-link" href="/dashboard/transactions">
          View all <Icon name="arrow" size={12} />
        </Link>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>DESCRIPTION</th>
            <th>DATE</th>
            <th>STATUS</th>
            <th>AMOUNT</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((transaction) => (
            <tr key={transaction.name}>
              <td>
                <span className="transaction-name">
                  <i className={`transaction-logo ${transaction.tone}`}>{transaction.initials}</i>
                  {transaction.name}
                </span>
              </td>
              <td>{transaction.date}</td>
              <td>
                <span className="badge success">{transaction.status}</span>
              </td>
              <td className="amount">{transaction.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

const approvals = [
  {
    initials: "RM",
    name: "Rahul Mehta",
    description: "Travel reimbursement · Operations",
    amount: "₹8,650",
    tone: "",
  },
  {
    initials: "NK",
    name: "Nisha Kapoor",
    description: "Event supplies · TEDxDTU",
    amount: "₹14,200",
    tone: "blue",
  },
  {
    initials: "VP",
    name: "Vikram Prasad",
    description: "Vendor payment · Marketing",
    amount: "₹22,500",
    tone: "purple",
  },
];

function ApprovalsPanel({ pending = 8 }: { pending?: number }) {
  return (
    <article className="panel approvals-panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">
            Approval inbox{" "}
            <span className="badge pending">{String(pending).padStart(2, "0")} waiting</span>
          </h2>
          <p className="panel-subtitle">Requests requiring your review</p>
        </div>
        <a className="panel-link" href="/approvals">
          Open inbox <Icon name="arrow" size={12} />
        </a>
      </div>
      <div className="approval-list">
        {approvals.map((item) => (
          <a className="approval-item" href="/approvals" key={item.name}>
            <i className={`approval-avatar ${item.tone}`}>{item.initials}</i>
            <span className="approval-copy">
              <strong>{item.name}</strong>
              <span>{item.description}</span>
            </span>
            <span className="approval-amount">{item.amount}</span>
            <span className="approval-arrow">
              <Icon name="arrow" size={12} />
            </span>
          </a>
        ))}
      </div>
    </article>
  );
}

function Callouts() {
  return (
    <div className="callout-strip">
      <article className="callout emphasis">
        <span className="callout-illustration">
          <Icon name="spark" size={19} />
        </span>
        <span className="callout-copy">
          <strong>August close is in 21 days</strong>
          <p>Keep your records tidy before the monthly reconciliation.</p>
          <Link href="/reports">
            Review checklist <Icon name="arrow" size={10} />
          </Link>
        </span>
      </article>
      <article className="callout">
        <span className="callout-illustration amber">
          <Icon name="calendar" size={18} />
        </span>
        <span className="callout-copy">
          <strong>3 upcoming events</strong>
          <p>Next: Leadership Summit · 17 Aug</p>
          <Link href="/events">
            See event calendar <Icon name="arrow" size={10} />
          </Link>
        </span>
      </article>
      <article className="callout">
        <span className="callout-illustration blue">
          <Icon name="shield" size={18} />
        </span>
        <span className="callout-copy">
          <strong>Everything looks secure</strong>
          <p>MFA enabled · No unusual activity</p>
          <Link href="/security">
            Open security center <Icon name="arrow" size={10} />
          </Link>
        </span>
      </article>
    </div>
  );
}

export function DashboardHome() {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/reports/dashboard", { cache: "no-store" })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { data?: DashboardPayload }) : null,
      )
      .then((payload) => {
        if (active && payload?.data) setDashboard(payload.data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const liveStats = dashboard?.metrics
    ? stats.map((stat) => {
        if (stat.label === "Available balance" && dashboard.metrics?.currentBalance) {
          return { ...stat, value: dashboard.metrics.currentBalance };
        }
        if (stat.label === "Income this month" && dashboard.metrics?.income) {
          return { ...stat, value: dashboard.metrics.income };
        }
        if (stat.label === "Expenses this month" && dashboard.metrics?.expense) {
          return { ...stat, value: dashboard.metrics.expense };
        }
        if (
          stat.label === "Pending approvals" &&
          dashboard.metrics?.pendingApprovals !== undefined
        ) {
          return { ...stat, value: String(dashboard.metrics.pendingApprovals).padStart(2, "0") };
        }
        return stat;
      })
    : stats;
  const liveTransactions: DashboardTransaction[] = dashboard?.largestTransactions?.length
    ? dashboard.largestTransactions.map((transaction) => {
        const description = transaction.description ?? "Treasury transaction";
        const amount = String(transaction.amount ?? "0");
        const isIncome = transaction.type === "INCOME";
        return {
          name: description,
          type: transaction.type ?? "Treasury",
          date: transaction.createdAt
            ? new Date(transaction.createdAt).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "—",
          amount: `${isIncome ? "+" : "−"} ${amount}`,
          status: transaction.status ?? "Recorded",
          initials: description.slice(0, 1).toUpperCase(),
          tone: isIncome ? "grant" : "",
        };
      })
    : transactions;

  return (
    <main className="page-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Monday, 10 August 2026 · New Delhi</p>
          <h1>
            Good morning, <em>Aditi.</em>
          </h1>
          <p>Here’s what’s happening across Enactus Delhi today.</p>
        </div>
        <div className="heading-actions">
          <Link className="button" href="/dashboard/reports">
            <Icon name="download" size={13} />
            Export report
          </Link>
          <Link className="button primary" href="/dashboard/transactions/new">
            <Icon name="plus" size={14} />
            Add transaction
          </Link>
        </div>
      </div>
      <section className="stats-grid" aria-label="Treasury summary">
        {liveStats.map((stat) => (
          <StatCard key={stat.label} stat={stat} />
        ))}
      </section>
      <section className="content-grid">
        <CashFlowPanel />
        <BudgetPanel />
      </section>
      <section className="lower-grid">
        <TransactionsPanel rows={liveTransactions} />
        <ApprovalsPanel pending={dashboard?.metrics?.pendingApprovals} />
      </section>
      <Callouts />
    </main>
  );
}
