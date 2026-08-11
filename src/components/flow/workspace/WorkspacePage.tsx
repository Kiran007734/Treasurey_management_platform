"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Download,
  Filter,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ClientOnly } from "@/components/flow/ClientOnly";

export type WorkspaceKind =
  | "transactions"
  | "budgets"
  | "events"
  | "reimbursements"
  | "sponsorships"
  | "members"
  | "audit"
  | "security"
  | "settings";

type Metric = {
  label: string;
  value: string;
  detail: string;
  trend?: "up" | "down" | "neutral";
  tone?: "emerald" | "blue" | "amber" | "rose";
};
type Row = {
  id: string;
  primary: string;
  secondary: string;
  cells: string[];
  status: string;
  tone: "success" | "pending" | "neutral" | "danger";
  amount?: string;
  note: string;
};
type WorkspaceConfig = {
  eyebrow: string;
  title: string;
  description: string;
  action: { label: string; href: string };
  metrics: Metric[];
  tableTitle: string;
  columns: string[];
  rows: Row[];
  chartTitle: string;
  chartSubtitle: string;
  chartData: Array<{ label: string; primary: number; secondary: number }>;
  sideTitle: string;
  sideItems: Array<{ title: string; detail: string; tone: "emerald" | "blue" | "amber" | "rose" }>;
};

const transactionRows: Row[] = [
  {
    id: "TX-2087",
    primary: "Google India grant",
    secondary: "Grants · Primary HDFC",
    cells: ["09 Aug 2026", "FLOW-2087", "Grants", "Leadership Summit"],
    amount: "+ ₹75,000",
    status: "Reconciled",
    tone: "success",
    note: "Grant credited with verified bank reference and complete audit evidence.",
  },
  {
    id: "TX-2086",
    primary: "Campus cafe supplies",
    secondary: "Operations · Primary HDFC",
    cells: ["08 Aug 2026", "FLOW-2086", "Operations", "General"],
    amount: "− ₹12,480",
    status: "Reconciled",
    tone: "success",
    note: "Supplier invoice is attached and matched to the August operating budget.",
  },
  {
    id: "TX-2085",
    primary: "Inter-college travel",
    secondary: "Travel · Primary HDFC",
    cells: ["06 Aug 2026", "FLOW-2085", "Travel", "Leadership Summit"],
    amount: "− ₹8,650",
    status: "Approval",
    tone: "pending",
    note: "Awaiting President approval. The reimbursement receipt set is complete.",
  },
  {
    id: "TX-2084",
    primary: "Deloitte speaker session",
    secondary: "Events · Primary HDFC",
    cells: ["07 Aug 2026", "FLOW-2084", "Events", "Leadership Summit"],
    amount: "− ₹18,000",
    status: "Paid",
    tone: "neutral",
    note: "Paid against the approved event allocation; reconciliation is still outstanding.",
  },
];

const configs: Record<WorkspaceKind, WorkspaceConfig> = {
  transactions: {
    eyebrow: "Treasury ledger",
    title: "Every financial decision, in one clear record.",
    description: "Search, verify, and act on your organization’s immutable treasury history.",
    action: { label: "New transaction", href: "/transactions/new" },
    metrics: [
      {
        label: "Available balance",
        value: "₹2,48,680",
        detail: "12.8% above last month",
        trend: "up",
      },
      {
        label: "Income this month",
        value: "₹1,86,500",
        detail: "8 settled receipts",
        trend: "up",
        tone: "blue",
      },
      {
        label: "Expenses this month",
        value: "₹74,290",
        detail: "3.1% lower than July",
        trend: "down",
        tone: "rose",
      },
      {
        label: "Reconciliation queue",
        value: "06",
        detail: "2 need a bank reference",
        tone: "amber",
      },
    ],
    tableTitle: "Transaction register",
    columns: ["Date", "Reference", "Category", "Event"],
    rows: transactionRows,
    chartTitle: "Treasury movement",
    chartSubtitle: "Verified income versus expenses over the last 30 days",
    chartData: [
      { label: "12 Jul", primary: 42, secondary: 28 },
      { label: "19 Jul", primary: 58, secondary: 37 },
      { label: "26 Jul", primary: 49, secondary: 31 },
      { label: "02 Aug", primary: 72, secondary: 44 },
      { label: "09 Aug", primary: 86, secondary: 35 },
    ],
    sideTitle: "Control room",
    sideItems: [
      { title: "3 high-value items", detail: "Need final documentation", tone: "amber" },
      { title: "No duplicate alerts", detail: "Last scan: just now", tone: "emerald" },
      { title: "Monthly close", detail: "21 days remaining", tone: "blue" },
    ],
  },
  budgets: {
    eyebrow: "Financial planning",
    title: "Give every rupee a job before it is spent.",
    description: "Track allocation, burn rate, and variance across active operating plans.",
    action: { label: "Create budget", href: "/budgets/new" },
    metrics: [
      { label: "Total allocated", value: "₹2,30,000", detail: "4 active budgets", tone: "blue" },
      { label: "Budget spent", value: "₹1,41,190", detail: "61.4% utilization", trend: "up" },
      { label: "Remaining", value: "₹88,810", detail: "Healthy allocation cover", tone: "emerald" },
      { label: "At-risk categories", value: "02", detail: "Need a steward review", tone: "amber" },
    ],
    tableTitle: "Budget portfolio",
    columns: ["Scope", "Allocated", "Spent", "Variance"],
    rows: [
      {
        id: "B-001",
        primary: "August 2026 operating plan",
        secondary: "Monthly operating budget",
        cells: ["Monthly", "₹2,30,000", "₹1,41,190", "₹88,810"],
        status: "On track",
        tone: "success",
        note: "Marketing and events are being monitored against their alert thresholds.",
      },
      {
        id: "B-002",
        primary: "Leadership Summit",
        secondary: "Event budget",
        cells: ["Event", "₹1,20,000", "₹82,400", "₹37,600"],
        status: "Watch",
        tone: "pending",
        note: "Travel is approaching the approval-policy guardrail.",
      },
      {
        id: "B-003",
        primary: "Member welfare",
        secondary: "Semester allocation",
        cells: ["Semester", "₹25,000", "₹8,900", "₹16,100"],
        status: "On track",
        tone: "success",
        note: "Run-rate remains below the expected semester curve.",
      },
    ],
    chartTitle: "Budget utilization",
    chartSubtitle: "Actual spend against the approved plan",
    chartData: [
      { label: "Events", primary: 69, secondary: 100 },
      { label: "Marketing", primary: 69, secondary: 100 },
      { label: "Operations", primary: 47, secondary: 100 },
      { label: "Welfare", primary: 36, secondary: 100 },
    ],
    sideTitle: "Budget intelligence",
    sideItems: [
      { title: "Marketing at 69%", detail: "₹13,750 remaining", tone: "amber" },
      { title: "Events burn rate stable", detail: "Forecast within plan", tone: "emerald" },
      { title: "2 suggestions ready", detail: "View recommended reallocation", tone: "blue" },
    ],
  },
  events: {
    eyebrow: "Event finance",
    title: "Command every event from plan to settlement.",
    description: "See budgets, sponsorships, revenue, and evidence in a single working view.",
    action: { label: "New event", href: "/events/new" },
    metrics: [
      {
        label: "Active event budgets",
        value: "₹1,68,000",
        detail: "3 active events",
        tone: "blue",
      },
      {
        label: "Event revenue",
        value: "₹1,15,500",
        detail: "Sponsor and registrations",
        trend: "up",
      },
      { label: "Event expenses", value: "₹63,290", detail: "Across open events", tone: "rose" },
      { label: "Projected surplus", value: "₹52,210", detail: "+11% versus plan", trend: "up" },
    ],
    tableTitle: "Event portfolio",
    columns: ["Date", "Budget", "Revenue", "P/L"],
    rows: [
      {
        id: "E-001",
        primary: "Leadership Summit 2026",
        secondary: "North Campus · 17 Aug",
        cells: ["17 Aug", "₹1,20,000", "₹90,000", "+ ₹25,400"],
        status: "Active",
        tone: "success",
        note: "Receipts, sponsor commitments, and reimbursement requests are linked to the event workspace.",
      },
      {
        id: "E-002",
        primary: "Social Impact Lab",
        secondary: "South Campus · 22 Aug",
        cells: ["22 Aug", "₹32,000", "₹18,500", "+ ₹4,700"],
        status: "Planning",
        tone: "pending",
        note: "Budget is pending confirmation before vendor payments can be released.",
      },
      {
        id: "E-003",
        primary: "Freshers Impact Day",
        secondary: "North Campus · 29 Aug",
        cells: ["29 Aug", "₹16,000", "₹7,000", "− ₹1,180"],
        status: "Watch",
        tone: "danger",
        note: "Revenue forecast needs adjustment before commitment dates.",
      },
    ],
    chartTitle: "Event profitability",
    chartSubtitle: "Revenue and expenses across the active programme",
    chartData: [
      { label: "Summit", primary: 90, secondary: 64 },
      { label: "Impact Lab", primary: 19, secondary: 14 },
      { label: "Freshers", primary: 7, secondary: 8 },
      { label: "Workshop", primary: 23, secondary: 12 },
    ],
    sideTitle: "Upcoming commitments",
    sideItems: [
      { title: "3 sponsor installments", detail: "Due before 20 August", tone: "amber" },
      { title: "5 linked reimbursements", detail: "₹24,650 awaiting review", tone: "blue" },
      { title: "Event close checklist", detail: "Ready for Leadership Summit", tone: "emerald" },
    ],
  },
  reimbursements: {
    eyebrow: "Member operations",
    title: "Make reimbursements fast, fair, and auditable.",
    description:
      "Guide every claim from receipt collection through approval, payment, and reconciliation.",
    action: { label: "New reimbursement", href: "/reimbursements/new" },
    metrics: [
      { label: "Awaiting review", value: "₹31,240", detail: "8 member claims", tone: "amber" },
      { label: "Approved to pay", value: "₹18,650", detail: "3 ready for transfer", tone: "blue" },
      { label: "Average cycle", value: "2.4d", detail: "0.8 days faster than July", trend: "up" },
      {
        label: "Missing receipts",
        value: "02",
        detail: "Prompt claimants before review",
        tone: "rose",
      },
    ],
    tableTitle: "Reimbursement queue",
    columns: ["Submitted", "Category", "Event", "Owner"],
    rows: [
      {
        id: "R-107",
        primary: "Rahul Mehta",
        secondary: "Inter-college travel",
        cells: ["09 Aug", "Travel", "Leadership Summit", "Aditi"],
        amount: "₹8,650",
        status: "Approval",
        tone: "pending",
        note: "Receipt bundle is attached; this claim requires the next approver’s decision.",
      },
      {
        id: "R-106",
        primary: "Nisha Kapoor",
        secondary: "Event supplies",
        cells: ["08 Aug", "Events", "Leadership Summit", "Aditi"],
        amount: "₹14,200",
        status: "Approved",
        tone: "success",
        note: "Approved claim waiting for a payment reference.",
      },
      {
        id: "R-105",
        primary: "Vikram Prasad",
        secondary: "Design tools",
        cells: ["07 Aug", "Software", "General", "Nisha"],
        amount: "₹2,450",
        status: "Needs receipt",
        tone: "danger",
        note: "One supporting invoice is still missing.",
      },
    ],
    chartTitle: "Claim flow",
    chartSubtitle: "Submissions versus completed reimbursements",
    chartData: [
      { label: "May", primary: 8, secondary: 6 },
      { label: "Jun", primary: 12, secondary: 10 },
      { label: "Jul", primary: 11, secondary: 9 },
      { label: "Aug", primary: 14, secondary: 6 },
    ],
    sideTitle: "Operations intelligence",
    sideItems: [
      { title: "Fastest approver", detail: "Nisha Kapoor · 4.2 hr median", tone: "emerald" },
      { title: "Travel volume rising", detail: "+18% month over month", tone: "blue" },
      { title: "2 policy prompts", detail: "Review potential duplicates", tone: "amber" },
    ],
  },
  sponsorships: {
    eyebrow: "Partner CRM",
    title: "Turn commitments into reliable collections.",
    description:
      "Manage the complete sponsorship pipeline, installments, and partner health in one place.",
    action: { label: "Add sponsorship", href: "/sponsorships/new" },
    metrics: [
      {
        label: "Committed",
        value: "₹4,50,000",
        detail: "7 active partner commitments",
        tone: "blue",
      },
      { label: "Collected", value: "₹2,75,000", detail: "61% collection rate", trend: "up" },
      {
        label: "Outstanding",
        value: "₹1,75,000",
        detail: "3 instalments due this month",
        tone: "amber",
      },
      {
        label: "Pipeline health",
        value: "82/100",
        detail: "Strong partner engagement",
        tone: "emerald",
      },
    ],
    tableTitle: "Sponsorship pipeline",
    columns: ["Event", "Committed", "Received", "Due date"],
    rows: [
      {
        id: "S-103",
        primary: "Google India",
        secondary: "Social impact grant partner",
        cells: ["Leadership Summit", "₹1,50,000", "₹75,000", "15 Aug"],
        status: "Partial",
        tone: "pending",
        note: "A ₹75,000 installment is due before the event date.",
      },
      {
        id: "S-102",
        primary: "Deloitte",
        secondary: "Knowledge partner",
        cells: ["Leadership Summit", "₹1,00,000", "₹1,00,000", "Complete"],
        status: "Received",
        tone: "success",
        note: "All documents and receipt references are complete.",
      },
      {
        id: "S-101",
        primary: "HDFC Bank",
        secondary: "Campus partner",
        cells: ["Impact Lab", "₹75,000", "₹0", "22 Aug"],
        status: "Committed",
        tone: "neutral",
        note: "First commitment is pending collection; relationship signal is healthy.",
      },
    ],
    chartTitle: "Collection velocity",
    chartSubtitle: "Committed value compared with cleared receipts",
    chartData: [
      { label: "May", primary: 58, secondary: 34 },
      { label: "Jun", primary: 72, secondary: 48 },
      { label: "Jul", primary: 88, secondary: 60 },
      { label: "Aug", primary: 98, secondary: 75 },
    ],
    sideTitle: "Pipeline signals",
    sideItems: [
      { title: "₹75,000 due soon", detail: "Google India · 15 August", tone: "amber" },
      { title: "Top relationship", detail: "Deloitte · 96 health score", tone: "emerald" },
      { title: "3 renewal opportunities", detail: "Open the relationship dashboard", tone: "blue" },
    ],
  },
  members: {
    eyebrow: "Organization directory",
    title: "Keep people, roles, and responsibility visible.",
    description: "Maintain clear access boundaries across the whole financial workspace.",
    action: { label: "Invite member", href: "/members/invite" },
    metrics: [
      { label: "Active members", value: "28", detail: "3 joined this semester", tone: "blue" },
      { label: "Financial approvers", value: "04", detail: "All require MFA", tone: "emerald" },
      { label: "Pending invites", value: "03", detail: "Expiring in 4 days", tone: "amber" },
      { label: "Access reviews", value: "01", detail: "Faculty role review due", tone: "rose" },
    ],
    tableTitle: "Member directory",
    columns: ["Role", "Email", "Last active", "Permissions"],
    rows: [
      {
        id: "M-001",
        primary: "Aditi Sharma",
        secondary: "Treasury owner",
        cells: ["Treasurer", "aditi@enactusdelhi.org", "Just now", "Financial control"],
        status: "Active",
        tone: "success",
        note: "Treasurer access is protected with an enrolled MFA factor.",
      },
      {
        id: "M-002",
        primary: "Nisha Kapoor",
        secondary: "Organization lead",
        cells: ["President", "nisha@enactusdelhi.org", "12 min", "Approvals"],
        status: "Active",
        tone: "success",
        note: "President is part of the high-value approval policy.",
      },
      {
        id: "M-003",
        primary: "Rahul Mehta",
        secondary: "Programme team",
        cells: ["Member", "rahul@enactusdelhi.org", "2 days", "Own claims"],
        status: "Active",
        tone: "neutral",
        note: "Member access is constrained to own reimbursements and visible documents.",
      },
    ],
    chartTitle: "Access activity",
    chartSubtitle: "Active members and financial actions",
    chartData: [
      { label: "Mon", primary: 17, secondary: 7 },
      { label: "Tue", primary: 21, secondary: 9 },
      { label: "Wed", primary: 19, secondary: 6 },
      { label: "Thu", primary: 24, secondary: 12 },
      { label: "Fri", primary: 22, secondary: 10 },
    ],
    sideTitle: "Access controls",
    sideItems: [
      { title: "MFA coverage: 100%", detail: "All privileged roles enrolled", tone: "emerald" },
      { title: "3 invitations pending", detail: "Review before they expire", tone: "amber" },
      { title: "Role review scheduled", detail: "Faculty Coordinator · 18 Aug", tone: "blue" },
    ],
  },
  audit: {
    eyebrow: "Immutable history",
    title: "Every sensitive action, easy to investigate.",
    description:
      "Review the tenant-scoped record of approvals, role changes, ledger actions, and security events.",
    action: { label: "Export audit log", href: "/reports" },
    metrics: [
      {
        label: "Audit coverage",
        value: "100%",
        detail: "Financial writes are logged",
        tone: "emerald",
      },
      { label: "This week", value: "148", detail: "Sensitive workspace actions", tone: "blue" },
      { label: "Policy exceptions", value: "02", detail: "Both resolved", tone: "amber" },
      { label: "Security events", value: "00", detail: "No open incidents", tone: "emerald" },
    ],
    tableTitle: "Audit timeline",
    columns: ["Timestamp", "Resource", "Actor", "Context"],
    rows: [
      {
        id: "A-880",
        primary: "Transaction reconciled",
        secondary: "FLOW-2087",
        cells: ["10 Aug · 09:42", "Transaction", "Aditi Sharma", "Primary HDFC"],
        status: "Verified",
        tone: "success",
        note: "The ledger entry and associated bank reference remain immutable.",
      },
      {
        id: "A-879",
        primary: "Approval recorded",
        secondary: "Inter-college travel",
        cells: ["09 Aug · 16:12", "Reimbursement", "Nisha Kapoor", "Leadership Summit"],
        status: "Logged",
        tone: "neutral",
        note: "Decision history includes approver context and the original claim evidence.",
      },
      {
        id: "A-878",
        primary: "Budget alert triggered",
        secondary: "Marketing allocation",
        cells: ["09 Aug · 12:30", "Budget", "FLOW automation", "August plan"],
        status: "Open",
        tone: "pending",
        note: "The system notified budget owners as spend crossed the configured threshold.",
      },
    ],
    chartTitle: "Governance activity",
    chartSubtitle: "Logged financial and security actions",
    chartData: [
      { label: "Mon", primary: 22, secondary: 4 },
      { label: "Tue", primary: 31, secondary: 7 },
      { label: "Wed", primary: 27, secondary: 3 },
      { label: "Thu", primary: 39, secondary: 9 },
      { label: "Fri", primary: 29, secondary: 5 },
    ],
    sideTitle: "Compliance pulse",
    sideItems: [
      {
        title: "Ledger integrity intact",
        detail: "No destructive changes detected",
        tone: "emerald",
      },
      { title: "2 exceptions closed", detail: "View policy resolution notes", tone: "blue" },
      { title: "Export policy active", detail: "Step-up required for CSV/PDF", tone: "amber" },
    ],
  },
  security: {
    eyebrow: "Security center",
    title: "Protect the people and money behind every decision.",
    description: "Manage MFA, active sessions, trusted devices, and workspace security policies.",
    action: { label: "Review sessions", href: "/security/sessions" },
    metrics: [
      {
        label: "Security score",
        value: "94/100",
        detail: "Strong organization posture",
        tone: "emerald",
      },
      {
        label: "MFA protected",
        value: "04/04",
        detail: "All privileged roles enrolled",
        tone: "blue",
      },
      { label: "Active sessions", value: "06", detail: "No unusual locations", tone: "emerald" },
      { label: "Trusted devices", value: "08", detail: "1 review recommended", tone: "amber" },
    ],
    tableTitle: "Recent security activity",
    columns: ["Time", "Device", "Location", "Policy"],
    rows: [
      {
        id: "SEC-1",
        primary: "MFA challenge completed",
        secondary: "Aditi Sharma",
        cells: ["09:42", "Chrome · Windows", "New Delhi", "Privileged action"],
        status: "Allowed",
        tone: "success",
        note: "Step-up verification is valid for the current financial session.",
      },
      {
        id: "SEC-2",
        primary: "New trusted device",
        secondary: "Nisha Kapoor",
        cells: ["Yesterday", "Safari · iOS", "New Delhi", "Device review"],
        status: "Review",
        tone: "pending",
        note: "Device was added from a recognized sign-in location.",
      },
      {
        id: "SEC-3",
        primary: "Report export requested",
        secondary: "Aditi Sharma",
        cells: ["08 Aug", "Chrome · Windows", "New Delhi", "Export control"],
        status: "Verified",
        tone: "success",
        note: "The export passed step-up authentication and audit logging.",
      },
    ],
    chartTitle: "Security posture",
    chartSubtitle: "Verified activity and policy events",
    chartData: [
      { label: "Mon", primary: 94, secondary: 4 },
      { label: "Tue", primary: 95, secondary: 6 },
      { label: "Wed", primary: 93, secondary: 3 },
      { label: "Thu", primary: 94, secondary: 5 },
      { label: "Fri", primary: 94, secondary: 2 },
    ],
    sideTitle: "Recommended actions",
    sideItems: [
      { title: "Review 1 device", detail: "Last active 14 days ago", tone: "amber" },
      { title: "Zero high-risk alerts", detail: "Last security scan completed", tone: "emerald" },
      { title: "Export policy enforced", detail: "PDF and Excel require step-up", tone: "blue" },
    ],
  },
  settings: {
    eyebrow: "Workspace control",
    title: "Tune the rules behind your financial operating system.",
    description:
      "Manage organization identity, approvals, notifications, data retention, and operational safeguards.",
    action: { label: "Save changes", href: "/settings" },
    metrics: [
      {
        label: "Approval threshold",
        value: "₹25,000",
        detail: "Faculty review above this level",
        tone: "blue",
      },
      { label: "Budget alert", value: "80%", detail: "Warn owners before overrun", tone: "amber" },
      {
        label: "Data retention",
        value: "7 years",
        detail: "Financial audit policy",
        tone: "emerald",
      },
      { label: "Connected services", value: "03", detail: "Clerk, email, storage", tone: "blue" },
    ],
    tableTitle: "Policy configuration",
    columns: ["Area", "Current rule", "Owner", "Last updated"],
    rows: [
      {
        id: "SET-1",
        primary: "Approval policy",
        secondary: "Multi-stage financial review",
        cells: ["Governance", "Treasurer → President → Faculty", "Club Admin", "08 Aug"],
        status: "Active",
        tone: "success",
        note: "High-value decisions follow sequential approval with required MFA.",
      },
      {
        id: "SET-2",
        primary: "Budget safeguards",
        secondary: "Spend control and alerts",
        cells: ["Treasury", "Alert at 80%; block overrun", "Treasurer", "06 Aug"],
        status: "Active",
        tone: "success",
        note: "Budget exceptions are recorded in the audit trail.",
      },
      {
        id: "SET-3",
        primary: "Export controls",
        secondary: "Reports and financial data",
        cells: ["Security", "Step-up required", "Club Admin", "01 Aug"],
        status: "Active",
        tone: "success",
        note: "Exports create audit records and apply a confidential watermark where supported.",
      },
    ],
    chartTitle: "Control adoption",
    chartSubtitle: "Workspace policy coverage this semester",
    chartData: [
      { label: "MFA", primary: 100, secondary: 100 },
      { label: "Audit", primary: 100, secondary: 100 },
      { label: "Budgets", primary: 86, secondary: 100 },
      { label: "Exports", primary: 92, secondary: 100 },
    ],
    sideTitle: "Configuration health",
    sideItems: [
      { title: "All core policies active", detail: "No configuration drift", tone: "emerald" },
      { title: "Branding is incomplete", detail: "Add a club mark to reports", tone: "blue" },
      { title: "Next review: 01 Sep", detail: "Approval policy owner", tone: "amber" },
    ],
  },
};

function MetricCard({ metric, index }: { metric: Metric; index: number }) {
  return (
    <motion.article
      className={`metric-card ${metric.tone ?? "emerald"}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.045 }}
    >
      <span>{metric.label}</span>
      <strong>{metric.value}</strong>
      <small className={metric.trend ? `trend ${metric.trend}` : ""}>
        {metric.trend === "up" ? (
          <ArrowUpRight size={12} />
        ) : metric.trend === "down" ? (
          <ArrowDownRight size={12} />
        ) : null}
        {metric.detail}
      </small>
    </motion.article>
  );
}

function StatusBadge({ tone, children }: { tone: Row["tone"]; children: string }) {
  return <span className={`status-badge ${tone}`}>{children}</span>;
}

function WorkspaceChart({ config }: { config: WorkspaceConfig }) {
  const donutData = config.chartData.map((datum, index) => ({
    name: datum.label,
    value: datum.primary,
    color: ["#20b786", "#5375ee", "#f0a34b", "#9275dc", "#f0707a"][index % 5],
  }));
  return (
    <article className="workspace-card workspace-chart-card">
      <div className="workspace-card-header">
        <div>
          <h2>{config.chartTitle}</h2>
          <p>{config.chartSubtitle}</p>
        </div>
        <button className="quiet-button" type="button">
          Last 30 days <ChevronDown size={13} />
        </button>
      </div>
      <div className="workspace-chart">
        <ClientOnly>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={config.chartData} margin={{ top: 16, right: 4, bottom: 0, left: -18 }}>
              <defs>
                <linearGradient id="flowPrimary" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#20b786" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#20b786" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--chart-label)", fontSize: 10 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--chart-label)", fontSize: 10 }}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                  boxShadow: "0 12px 32px rgba(15, 23, 42, .12)",
                }}
              />
              <Area
                type="monotone"
                dataKey="primary"
                stroke="#20b786"
                strokeWidth={2.5}
                fill="url(#flowPrimary)"
              />
              <Area
                type="monotone"
                dataKey="secondary"
                stroke="#5375ee"
                strokeWidth={2}
                fill="transparent"
              />
            </AreaChart>
          </ResponsiveContainer>
        </ClientOnly>
      </div>
      <div className="chart-foot">
        <span>
          <i className="dot emerald" />
          Primary metric
        </span>
        <span>
          <i className="dot blue" />
          Comparison metric
        </span>
      </div>
      <div className="chart-mini-donut">
        <ClientOnly>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={donutData}
                innerRadius={29}
                outerRadius={47}
                paddingAngle={3}
                dataKey="value"
              >
                {donutData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </ClientOnly>
      </div>
    </article>
  );
}

const workspaceEndpoints: Partial<Record<WorkspaceKind, string>> = {
  transactions: "/api/transactions",
  budgets: "/api/budgets",
  events: "/api/events",
  reimbursements: "/api/reimbursements",
  sponsorships: "/api/sponsorships",
  members: "/api/members",
  audit: "/api/activity",
  security: "/api/security/incidents",
  settings: "/api/integrations",
};
function value(record: Record<string, unknown>, key: string) {
  return record[key];
}
function displayText(input: unknown, fallback = "—") {
  return input === null || input === undefined || input === "" ? fallback : String(input);
}
function displayDate(input: unknown) {
  const parsed = input ? new Date(String(input)) : null;
  return parsed && !Number.isNaN(parsed.getTime())
    ? parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";
}
function displayMoney(input: unknown) {
  const amount = Number(input ?? 0);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(amount)
    : "—";
}
function statusTone(status: string): Row["tone"] {
  if (/APPROVED|RECONCILED|ACTIVE|RECEIVED|RESOLVED|CONNECTED|DELIVERED/.test(status))
    return "success";
  if (/REJECTED|FAILED|SUSPENDED|CANCELLED|CRITICAL/.test(status)) return "danger";
  if (/PENDING|SUBMITTED|REVIEW|PARTIAL|OPEN|INVESTIGATING|QUEUED/.test(status)) return "pending";
  return "neutral";
}
function mapLiveRow(kind: WorkspaceKind, input: unknown): Row {
  const record = input as Record<string, unknown>;
  const account = value(record, "account") as Record<string, unknown> | undefined;
  const event = value(record, "event") as Record<string, unknown> | undefined;
  const sponsor = value(record, "sponsor") as Record<string, unknown> | undefined;
  const member = value(record, "user") as Record<string, unknown> | undefined;
  const status = displayText(value(record, "status"), "Recorded");
  if (kind === "transactions")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "description")),
      secondary: `${displayText(value(record, "category"))} · ${displayText(account?.name)}`,
      cells: [
        displayDate(value(record, "transactionDate")),
        displayText(value(record, "referenceNumber")),
        displayText(value(record, "category")),
        displayText(event?.name, "General"),
      ],
      amount: `${displayText(value(record, "type")) === "INCOME" ? "+" : "−"} ${displayMoney(value(record, "amount"))}`,
      status,
      tone: statusTone(status),
      note: "Tenant-scoped treasury transaction with its account, budget, and event links.",
    };
  if (kind === "budgets") {
    const categories = value(record, "categories") as Array<Record<string, unknown>> | undefined;
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "name")),
      secondary: "Financial allocation",
      cells: [
        displayText(value(record, "scope")),
        displayMoney(value(record, "totalAllocated")),
        displayMoney(
          categories?.reduce(
            (sum, category) => sum + Number(value(category, "spentAmount") ?? 0),
            0,
          ) ?? 0,
        ),
        displayMoney(
          categories?.reduce(
            (sum, category) => sum + Number(value(category, "remainingAmount") ?? 0),
            0,
          ) ?? 0,
        ),
      ],
      status,
      tone: statusTone(status),
      note: "Budget data is loaded from the active organization workspace.",
    };
  }
  if (kind === "events") {
    const summary = value(record, "summary") as Record<string, unknown> | undefined;
    const budget = value(record, "budget") as Record<string, unknown> | undefined;
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "name")),
      secondary: displayText(value(record, "location")),
      cells: [
        displayDate(value(record, "startDate")),
        displayMoney(value(summary ?? {}, "budget") ?? value(budget ?? {}, "totalAllocated")),
        displayMoney(value(summary ?? {}, "income")),
        displayMoney(value(summary ?? {}, "profitLoss")),
      ],
      status,
      tone: statusTone(status),
      note: "Event financial links are tenant-scoped and can be reviewed from the event workspace.",
    };
  }
  if (kind === "reimbursements")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "description")),
      secondary: displayText(value(record, "category")),
      cells: [
        displayDate(value(record, "submittedAt")),
        displayText(value(record, "category")),
        displayText(event?.name, "General"),
        "Member claim",
      ],
      amount: displayMoney(value(record, "amount")),
      status,
      tone: statusTone(status),
      note: "Reimbursement lifecycle and receipts are scoped to this organization.",
    };
  if (kind === "sponsorships")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(sponsor?.name),
      secondary: displayText(sponsor?.company, "Partner commitment"),
      cells: [
        displayText(event?.name, "General"),
        displayMoney(value(record, "committedAmount")),
        displayMoney(value(record, "receivedAmount")),
        displayDate(value(record, "expectedDate")),
      ],
      status,
      tone: statusTone(status),
      note: "Collection status is derived from the linked sponsorship record.",
    };
  if (kind === "members")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(member?.name),
      secondary: displayText(member?.email),
      cells: [
        displayText(value(record, "role")),
        displayText(member?.email),
        displayDate(member?.lastLoginAt),
        "Workspace scoped",
      ],
      status,
      tone: statusTone(status),
      note: "Membership and role are loaded from the active organization.",
    };
  if (kind === "audit")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "action")),
      secondary: displayText(value(record, "resourceType")),
      cells: [
        displayDate(value(record, "createdAt")),
        displayText(value(record, "resourceType")),
        "Workspace actor",
        displayText(value(record, "resourceId")),
      ],
      status: "Logged",
      tone: "neutral",
      note: "This activity event is part of the tenant audit history.",
    };
  if (kind === "security")
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "type")),
      secondary: displayText(value(record, "summary")),
      cells: [
        displayDate(value(record, "detectedAt")),
        "Security incident",
        "Workspace",
        displayText(value(record, "severity")),
      ],
      status,
      tone: statusTone(status),
      note: "Security incident data is protected by security-management permissions.",
    };
  return {
    id: displayText(value(record, "id")),
    primary: displayText(value(record, "provider")),
    secondary: "Integration connection",
    cells: [
      "Integration",
      displayText(value(record, "status")),
      "Workspace admin",
      displayDate(value(record, "updatedAt")),
    ],
    status,
    tone: statusTone(status),
    note: "Integration configuration is redacted before it reaches the browser.",
  };
}

export function WorkspacePage({ kind }: { kind: WorkspaceKind }) {
  const config = configs[kind];
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortAscending, setSortAscending] = useState(false);
  const [liveRows, setLiveRows] = useState<Row[] | null>(null);
  const rows = liveRows ?? config.rows;
  useEffect(() => {
    const endpoint = workspaceEndpoints[kind];
    if (!endpoint) return;
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { data?: unknown[] }) : null,
      )
      .then((payload) => {
        if (active && payload?.data)
          setLiveRows(payload.data.map((item) => mapLiveRow(kind, item)));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [kind]);
  const visibleRows = useMemo(
    () =>
      rows
        .filter((row) =>
          `${row.primary} ${row.secondary} ${row.cells.join(" ")} ${row.status}`
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .sort((left, right) =>
          sortAscending
            ? left.primary.localeCompare(right.primary)
            : right.primary.localeCompare(left.primary),
        ),
    [rows, query, sortAscending],
  );
  const selectRow = (id: string) =>
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((candidate) => candidate !== id) : [...current, id],
    );

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">{config.eyebrow}</p>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        <div className="workspace-heading-actions">
          <Link className="button primary" href={config.action.href}>
            <Plus size={15} />
            {config.action.label}
          </Link>
          <button className="button" type="button">
            <Download size={14} />
            Export
          </button>
        </div>
      </header>
      <section className="metric-grid">
        {config.metrics.map((metric, index) => (
          <MetricCard key={metric.label} metric={metric} index={index} />
        ))}
      </section>
      <section className="workspace-main-grid">
        <WorkspaceChart config={config} />
        <article className="workspace-card insight-card">
          <div className="workspace-card-header">
            <div>
              <h2>{config.sideTitle}</h2>
              <p>Contextual signals worth acting on</p>
            </div>
            <button className="icon-button" type="button" aria-label="More insights">
              <MoreHorizontal size={17} />
            </button>
          </div>
          <div className="insight-list">
            {config.sideItems.map((item) => (
              <button
                type="button"
                className="insight-item"
                key={item.title}
                onClick={() => setQuery(item.title.split(" ")[0])}
              >
                <span className={`insight-dot ${item.tone}`} />
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </span>
                <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
          <div className="insight-summary">
            <span>Live workspace health</span>
            <strong>Strong</strong>
            <i>
              <span />
            </i>
          </div>
        </article>
      </section>
      <section className="workspace-card table-card">
        <div className="workspace-card-header table-card-header">
          <div>
            <h2>{config.tableTitle}</h2>
            <p>{visibleRows.length} records visible · tenant-scoped data only</p>
          </div>
          <div className="table-actions">
            <button className="quiet-button" type="button">
              <SlidersHorizontal size={14} />
              Columns
            </button>
            <button className="quiet-button" type="button">
              <Filter size={14} />
              Filters
            </button>
          </div>
        </div>
        <div className="filter-bar">
          <label>
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${kind}…`}
            />
          </label>
          <button type="button" className={selectedIds.length ? "active" : ""}>
            {selectedIds.length ? `${selectedIds.length} selected` : "All records"}
            <ChevronDown size={13} />
          </button>
          <button type="button" onClick={() => setQuery("")}>
            Clear filters
          </button>
        </div>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={visibleRows.length > 0 && selectedIds.length === visibleRows.length}
                    onChange={() =>
                      setSelectedIds(
                        selectedIds.length === visibleRows.length
                          ? []
                          : visibleRows.map((row) => row.id),
                      )
                    }
                  />
                </th>
                <th>
                  <button type="button" onClick={() => setSortAscending((current) => !current)}>
                    Record <ChevronDown size={12} />
                  </button>
                </th>
                {config.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleRows.length ? (
                visibleRows.map((row) => (
                  <tr
                    key={row.id}
                    className={selectedIds.includes(row.id) ? "selected" : undefined}
                  >
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.primary}`}
                        checked={selectedIds.includes(row.id)}
                        onChange={() => selectRow(row.id)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="record-cell"
                        onClick={() => setSelected(row)}
                      >
                        <strong>{row.primary}</strong>
                        <small>{row.secondary}</small>
                      </button>
                    </td>
                    {row.cells.map((cell, index) => (
                      <td key={`${row.id}-cell-${index}`}>{cell}</td>
                    ))}
                    <td>
                      <StatusBadge tone={row.tone}>{row.status}</StatusBadge>
                    </td>
                    <td>
                      <button
                        className="row-action"
                        type="button"
                        onClick={() => setSelected(row)}
                        aria-label={`Open ${row.primary}`}
                      >
                        <MoreHorizontal size={17} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={config.columns.length + 4}>
                    No tenant-scoped records match the current search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="table-footer">
          <span>
            Showing {visibleRows.length} of {rows.length} records
          </span>
          <div>
            <button type="button">Previous</button>
            <button className="current" type="button">
              1
            </button>
            <button type="button">Next</button>
          </div>
        </footer>
      </section>
      <AnimatePresence>
        {selected ? (
          <motion.aside
            className="record-drawer"
            initial={{ opacity: 0, x: 34 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 34 }}
          >
            <button
              className="drawer-close"
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Close detail"
            >
              <X size={17} />
            </button>
            <p className="eyebrow">{config.eyebrow}</p>
            <h2>{selected.primary}</h2>
            <p>{selected.secondary}</p>
            {selected.amount ? <strong className="drawer-amount">{selected.amount}</strong> : null}
            <StatusBadge tone={selected.tone}>{selected.status}</StatusBadge>
            <div className="drawer-section">
              <span>Decision context</span>
              <p>{selected.note}</p>
            </div>
            <div className="drawer-section">
              <span>Secure next steps</span>
              <button type="button" className="button primary">
                Open full workspace <ArrowUpRight size={14} />
              </button>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </main>
  );
}

export function CompactAnalyticsChart({
  data,
}: {
  data: Array<{ label: string; primary: number; secondary: number }>;
}) {
  return (
    <ClientOnly>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--chart-label)", fontSize: 9 }}
          />
          <Tooltip
            cursor={{ fill: "rgba(32, 183, 134, .06)" }}
            contentStyle={{ borderRadius: 10, border: "1px solid var(--line)" }}
          />
          <Bar dataKey="primary" fill="#20b786" radius={[5, 5, 0, 0]} />
          <Bar dataKey="secondary" fill="#5676ee" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ClientOnly>
  );
}
