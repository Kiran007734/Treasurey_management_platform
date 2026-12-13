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

export type Row = {
  id: string;
  primary: string;
  secondary: string;
  cells: string[];
  status: string;
  tone: "success" | "pending" | "neutral" | "danger";
  amount?: string;
  note: string;
};

export const workspaceEndpoints: Partial<Record<WorkspaceKind, string>> = {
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
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount)
    : "—";
}

function statusTone(status: string): Row["tone"] {
  if (/APPROVED|RECONCILED|ACTIVE|RECEIVED|RESOLVED|CONNECTED|DELIVERED/.test(status)) return "success";
  if (/REJECTED|FAILED|SUSPENDED|CANCELLED|CRITICAL/.test(status)) return "danger";
  if (/PENDING|SUBMITTED|REVIEW|PARTIAL|OPEN|INVESTIGATING|QUEUED/.test(status)) return "pending";
  return "neutral";
}

export function mapLiveRow(kind: WorkspaceKind, input: unknown): Row {
  const record = input as Record<string, unknown>;
  const account = value(record, "account") as Record<string, unknown> | undefined;
  const event = value(record, "event") as Record<string, unknown> | undefined;
  const sponsor = value(record, "sponsor") as Record<string, unknown> | undefined;
  const member = value(record, "user") as Record<string, unknown> | undefined;
  const status = displayText(value(record, "status"), "Recorded");

  if (kind === "transactions") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "description")),
      secondary: displayText(value(record, "category")) + " · " + displayText(account?.name),
      cells: [displayDate(value(record, "transactionDate")), displayText(value(record, "referenceNumber")), displayText(value(record, "category")), displayText(event?.name, "General")],
      amount: (displayText(value(record, "type")) === "INCOME" ? "+" : "−") + " " + displayMoney(value(record, "amount")),
      status,
      tone: statusTone(status),
      note: "Tenant-scoped treasury transaction with its account, budget, and event links.",
    };
  }

  if (kind === "budgets") {
    const categories = value(record, "categories") as Array<Record<string, unknown>> | undefined;
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "name")),
      secondary: "Financial allocation",
      cells: [displayText(value(record, "scope")), displayMoney(value(record, "totalAllocated")), displayMoney(categories?.reduce((sum, category) => sum + Number(value(category, "spentAmount") ?? 0), 0) ?? 0), displayMoney(categories?.reduce((sum, category) => sum + Number(value(category, "remainingAmount") ?? 0), 0) ?? 0)],
      status,
      tone: statusTone(status),
      note: "Budget data is loaded from the active organization workspace.",
    };
  }

  if (kind === "events") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "name")),
      secondary: displayText(value(record, "location")),
      cells: [displayDate(value(record, "startDate")), displayDate(value(record, "endDate")), displayText(value(record, "location")), status],
      status,
      tone: statusTone(status),
      note: "Event financial links are tenant-scoped and can be reviewed from the event workspace.",
    };
  }

  if (kind === "reimbursements") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "description")),
      secondary: displayText(value(record, "category")),
      cells: [displayDate(value(record, "submittedAt")), displayText(value(record, "category")), displayText(event?.name, "General"), "Member claim"],
      amount: displayMoney(value(record, "amount")),
      status,
      tone: statusTone(status),
      note: "Reimbursement lifecycle and receipts are scoped to this organization.",
    };
  }

  if (kind === "sponsorships") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(sponsor?.name),
      secondary: displayText(sponsor?.company, "Partner commitment"),
      cells: [displayText(event?.name, "General"), displayMoney(value(record, "committedAmount")), displayMoney(value(record, "receivedAmount")), displayDate(value(record, "expectedDate"))],
      status,
      tone: statusTone(status),
      note: "Collection status is derived from the linked sponsorship record.",
    };
  }

  if (kind === "members") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(member?.name),
      secondary: displayText(member?.email),
      cells: [displayText(value(record, "role")), displayText(member?.email), displayDate(member?.lastLoginAt), "Workspace scoped"],
      status,
      tone: statusTone(status),
      note: "Membership and role are loaded from the active organization.",
    };
  }

  if (kind === "audit") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "action")),
      secondary: displayText(value(record, "resourceType")),
      cells: [displayDate(value(record, "createdAt")), displayText(value(record, "resourceType")), "Workspace actor", displayText(value(record, "resourceId"))],
      status: "Logged",
      tone: "neutral",
      note: "This activity event is part of the tenant audit history.",
    };
  }

  if (kind === "security") {
    return {
      id: displayText(value(record, "id")),
      primary: displayText(value(record, "type")),
      secondary: displayText(value(record, "summary")),
      cells: [displayDate(value(record, "detectedAt")), "Security incident", "Workspace", displayText(value(record, "severity"))],
      status,
      tone: statusTone(status),
      note: "Security incident data is protected by security-management permissions.",
    };
  }

  return {
    id: displayText(value(record, "id")),
    primary: displayText(value(record, "provider")),
    secondary: "Integration connection",
    cells: ["Integration", displayText(value(record, "status")), "Workspace admin", displayDate(value(record, "updatedAt"))],
    status,
    tone: statusTone(status),
    note: "Integration configuration is redacted before it reaches the browser.",
  };
}
