"use client";
import {SettingsEditor} from "./SettingsEditor";

import { Surface } from "../Surface";
import { ArrowUpRight, Download, RefreshCw, Search, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mapLiveRow, workspaceEndpoints, type Row, type WorkspaceKind } from "./workspace-model";

const copy: Record<
  WorkspaceKind,
  {
    title: string;
    eyebrow: string;
    description: string;
    columns: string[];
    create?: { label: string; href: string };
  }
> = {
  transactions: {
    title: "Transactions",
    eyebrow: "Club finances",
    description: "Find club income, contributions and expenses.",
    columns: ["Date", "Reference", "Category", "Event"],
    create: { label: "New transaction", href: "/dashboard/transactions/new" },
  },
  budgets: {
    title: "Budgets",
    eyebrow: "Financial planning",
    description: "Review allocations and recorded spending for this workspace.",
    columns: ["Scope", "Allocated", "Spent", "Remaining"],
    create: { label: "Create budget", href: "/dashboard/budgets/new" },
  },
  events: {
    title: "Events",
    eyebrow: "Event operations",
    description: "Review dates, locations, and status for organization events.",
    columns: ["Start date", "End date", "Location", "Status"],
    create: { label: "New event", href: "/dashboard/events/new" },
  },
  reimbursements: {
    title: "Reimbursements",
    eyebrow: "Member operations",
    description: "Review submitted claims and their current approval status.",
    columns: ["Submitted", "Category", "Event", "Claimant"],
    create: { label: "Submit reimbursement", href: "/dashboard/reimbursements/new" },
  },
  sponsorships: {
    title: "Sponsorships",
    eyebrow: "Partner commitments",
    description: "Track sponsor commitments and received amounts.",
    columns: ["Event", "Committed", "Received", "Expected date"],
    create: { label: "Add sponsorship", href: "/dashboard/sponsorships/new" },
  },
  members: {
    title: "Members",
    eyebrow: "Organization directory",
    description: "Review active workspace memberships and assigned roles.",
    columns: ["Role", "Email", "Last login", "Workspace status"],
    create: { label: "Invite member", href: "/dashboard/members/invite" },
  },
  audit: {
    title: "Audit activity",
    eyebrow: "Workspace controls",
    description: "Review recorded actions in the active workspace.",
    columns: ["Date", "Resource", "Actor", "Resource ID"],
  },
  security: {
    title: "Security incidents",
    eyebrow: "Security operations",
    description: "Review incidents recorded for the active workspace.",
    columns: ["Detected", "Record type", "Workspace", "Severity"],
  },
  settings: {
    title: "Integrations",
    eyebrow: "Workspace connections",
    description: "Review integration connection status for the active workspace.",
    columns: ["Type", "Status", "Access", "Updated"],
  },
};

type ApiResponse = { data?: unknown[]; error?: { message?: string } };

function detailPath(kind: WorkspaceKind, id: string) {
  if (kind === "transactions" || kind === "budgets" || kind === "events" || kind === "sponsorships")
    return "/dashboard/" + kind + "/" + encodeURIComponent(id);
  return null;
}

function csvCell(value: string) {
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function LiveWorkspacePage({
  kind,
  canAct = false,
}: {
  kind: WorkspaceKind;
  canAct?: boolean;
}) {
  const content = copy[kind];
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [ascending, setAscending] = useState(false);
  const endpoint =
    kind === "transactions" ? "/api/transactions?limit=200" : workspaceEndpoints[kind];

  const load = useCallback(async () => {
    if (!endpoint) {
      setError("This workspace view has no configured data source.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const records = new Map<string, ReturnType<typeof mapLiveRow>>();
      const paged = ["transactions", "events", "members"].includes(kind);
      for (let offset = 0; ; offset += 200) {
        const path = offset
          ? endpoint + (endpoint.includes("?") ? "&" : "?") + "offset=" + offset
          : endpoint;
        const response = await fetch(path, { cache: "no-store" });
        const payload = (await response.json().catch(() => null)) as ApiResponse | null;
        if (!response.ok || !Array.isArray(payload?.data))
          throw new Error(payload?.error?.message ?? "Workspace records could not be loaded.");
        const size = records.size;
        for (const item of payload.data) {
          const record = mapLiveRow(kind, item);
          records.set(record.id, record);
        }
        if (!paged || payload.data.length < 200) break;
        if (records.size === size)
          throw new Error("Records changed during loading. Refresh to try again.");
      }
      setRows([...records.values()]);
      setSelectedIds([]);
    } catch (cause) {
      setRows([]);
      setError(cause instanceof Error ? cause.message : "Workspace records could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [endpoint, kind]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visibleRows = useMemo(
    () =>
      rows
        .filter((row) => !status || row.status === status)
        .filter((row) =>
          (row.primary + " " + row.secondary + " " + row.cells.join(" ") + " " + row.status)
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .sort((left, right) =>
          ascending
            ? left.primary.localeCompare(right.primary)
            : right.primary.localeCompare(left.primary),
        ),
    [ascending, query, rows, status],
  );
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(visibleRows.length / 15));
  const current = Math.min(page, pages);
  const shown = visibleRows.slice(15 * (current - 1), 15 * current);
  const allShown = shown.length > 0 && shown.every((row) => selectedIds.includes(row.id));
  const statuses = useMemo(() => [...new Set(rows.map((row) => row.status))].sort(), [rows]);
  const pendingCount = rows.filter((row) =>
    /PENDING|SUBMITTED|REVIEW|OPEN|INVESTIGATING|QUEUED/i.test(row.status),
  ).length;

  const exportCsv = () => {
    const exportRows = selectedIds.length
      ? visibleRows.filter((row) => selectedIds.includes(row.id))
      : visibleRows;
    const lines = [
      ["Record", "Details", ...content.columns, "Amount", "Status"].map(csvCell).join(","),
      ...exportRows.map((row) =>
        [row.primary, row.secondary, ...row.cells, row.amount ?? "", row.status]
          .map(csvCell)
          .join(","),
      ),
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = kind + "-workspace.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const toggleRow = (id: string) =>
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const toggleAll = () =>
    setSelectedIds((ids) =>
      allShown
        ? ids.filter((id) => !shown.some((r) => r.id === id))
        : [...new Set([...ids, ...shown.map((r) => r.id)])],
    );

  return (
    <main className="workspace-page live-workspace">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">{content.eyebrow}</p>
          <h1>{content.title}</h1>
          <p>{content.description}</p>
        </div>
        <div className="workspace-heading-actions">
          {canAct && content.create ? (
            <Link className="button primary" href={content.create.href}>
              {content.create.label}
            </Link>
          ) : null}
          <button
            className="button"
            type="button"
            onClick={exportCsv}
            disabled={loading || !visibleRows.length}
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>
      </header>
      {kind==="settings" && <SettingsEditor club/>}
      <section className="metric-grid live-record-summary">
        <article className="metric-card">
          <span>Records</span>
          <strong>{loading ? "…" : rows.length}</strong>
          <small>Loaded from this club</small>
        </article>
        <article className="metric-card">
          <span>Pending</span>
          <strong>{loading ? "…" : pendingCount}</strong>
          <small>Current open or review states</small>
        </article>
        <article className="metric-card">
          <span>Visible</span>
          <strong>{visibleRows.length}</strong>
          <small>After search and status filters</small>
        </article>
      </section>
      <section className="workspace-card table-card">
        <div className="workspace-card-header table-card-header">
          <div>
            <h2>{content.title} register</h2>
            <p>
              {selectedIds.length ? selectedIds.length + " selected · " : ""}
              {visibleRows.length} matches
            </p>
          </div>
          <button
            type="button"
            className="quiet-button"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
        <div className="filter-bar">
          <label>
            <Search size={15} />
            <input
              aria-label={"Search " + content.title}
              value={query}
              onChange={(event) => {
                setPage(1);
                setSelectedIds([]);
                setQuery(event.target.value);
              }}
              placeholder={"Search " + content.title.toLowerCase()}
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => {
              setPage(1);
              setSelectedIds([]);
              setStatus(event.target.value);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setSelectedIds([]);
              setQuery("");
              setStatus("");
            }}
          >
            Clear filters
          </button>
        </div>
        {error ? (
          <p className="form-note" role="alert">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="dashboard-load-state">
            <RefreshCw className="portal-spinner" size={16} /> Loading saved workspace records…
          </p>
        ) : null}
        {!loading && !error ? (
          <div className="data-table-wrap">
            <table className="data-table" aria-label={content.title}>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select visible rows"
                      checked={allShown}
                      onChange={toggleAll}
                    />
                  </th>
                  <th aria-sort={ascending ? "ascending" : "descending"}>
                    <button type="button" onClick={() => setAscending((current) => !current)}>
                      Record <span aria-hidden="true">{ascending ? "↑" : "↓"}</span>
                    </button>
                  </th>
                  {content.columns.map((column) => (
                    <th key={column}>{column}</th>
                  ))}
                  <th>Amount</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Select " + row.primary}
                        checked={selectedIds.includes(row.id)}
                        onChange={() => toggleRow(row.id)}
                      />
                    </td>
                    <td>
                      <button
                        className="record-cell"
                        type="button"
                        onClick={() => setSelected(row)}
                      >
                        <strong>{row.primary}</strong>
                        <small>{row.secondary}</small>
                      </button>
                    </td>
                    {row.cells.map((cell, index) => (
                      <td key={row.id + "-cell-" + index}>{cell}</td>
                    ))}
                    <td>{row.amount ?? "—"}</td>
                    <td>
                      <span className={"status-badge " + row.tone}>{row.status}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="row-action"
                        onClick={() => setSelected(row)}
                        aria-label={"Open " + row.primary}
                      >
                        <ArrowUpRight size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={content.columns.length + 5}>
                      No saved records match these filters.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
        <footer className="table-footer">
          <span>{visibleRows.length} matching records</span>
          {pages > 1 && (
            <nav aria-label="Pages">
              <button disabled={current === 1} onClick={() => setPage(current - 1)}>
                Previous
              </button>{" "}
              {current} / {pages}{" "}
              <button disabled={current === pages} onClick={() => setPage(current + 1)}>
                Next
              </button>
            </nav>
          )}
          <button
            type="button"
            className="quiet-button"
            onClick={exportCsv}
            disabled={loading || !visibleRows.length}
          >
            <Download size={13} />
            {selectedIds.length ? "Export selected" : "Export visible"}
          </button>
        </footer>
      </section>
      {selected ? (
        <Surface title="Record details" kind="record-panel" close={() => setSelected(null)}>
          <aside className="record-drawer">
            <button
              className="drawer-close"
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Close detail"
            >
              <X size={17} />
            </button>
            <p className="eyebrow">{content.eyebrow}</p>
            <h2>{selected.primary}</h2>
            <p>{selected.secondary}</p>
            {selected.amount ? <strong className="drawer-amount">{selected.amount}</strong> : null}
            <span className={"status-badge " + selected.tone}>{selected.status}</span>
            <div className="drawer-section">
              <span>Workspace record</span>
              <p>{selected.note}</p>
            </div>
            {detailPath(kind, selected.id) ? (
              <Link className="button primary" href={detailPath(kind, selected.id) ?? "#"}>
                Open full record <ArrowUpRight size={14} />
              </Link>
            ) : null}
          </aside>
        </Surface>
      ) : null}
    </main>
  );
}
