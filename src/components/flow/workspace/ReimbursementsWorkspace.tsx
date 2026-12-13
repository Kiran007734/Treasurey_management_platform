"use client";
import Link from "next/link";
import { EvidenceList } from "./ClubFiles";

import { Check, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type Reimbursement = {
  id: string;
  description: string;
  category: string;
  amount: string | number;
  status: string;
  submittedAt: string;
  expenseDate?: string | null;
  event?: { name: string } | null;
  member?: { user?: { name?: string | null; email?: string | null } | null } | null;
  receipts?: Array<{ id: string }>;
  approvals?: Array<{
    id: string;
    action: string;
    actedAt: string;
    approver?: { name?: string | null } | null;
  }>;
};
type ApiResponse = { data?: Reimbursement[]; error?: { message?: string } };

function money(value: string | number) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(numeric)
    : "—";
}

function date(value?: string | null) {
  if (!value) return "Not recorded";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(parsed);
}

function statusTone(status: string) {
  if (["APPROVED", "PAID", "RECONCILED"].includes(status)) return "success";
  if (["REJECTED"].includes(status)) return "danger";
  return "pending";
}

export function ReimbursementsWorkspace({ role }: { role: string }) {
  const [receiptId, showFiles] = useState("");
  const [rows, setRows] = useState<Reimbursement[]>([]);
  const canApprove = ["TREASURER", "PRESIDENT", "FACULTY_COORDINATOR"].includes(role);
  const [query, search] = useState(""),
    [status, filter] = useState("");
  const visible = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      [r.description, r.category, r.event?.name, r.member?.user?.name]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(visible.length / 25));
  const current = Math.min(page, pages);
  const displayed = visible.slice((current - 1) * 25, current * 25);
  const pager = pages > 1 && (
    <nav className="club-line" aria-label="Result pages">
      <button
        type="button"
        className="quiet-button"
        disabled={current <= 1}
        onClick={() => setPage(current - 1)}
      >
        Previous
      </button>
      <span aria-live="polite">
        Page {current} of {pages}
      </span>
      <button
        type="button"
        className="quiet-button"
        disabled={current >= pages}
        onClick={() => setPage(current + 1)}
      >
        Next
      </button>
    </nav>
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError("");
    try {
      const reimbursementResponse = await fetch("/api/reimbursements", { cache: "no-store" });
      const body = (await reimbursementResponse.json().catch(() => null)) as ApiResponse | null;
      if (!reimbursementResponse.ok || !Array.isArray(body?.data))
        throw new Error(body?.error?.message ?? "Reimbursements could not be loaded.");
      setRows(body.data);
    } catch (cause) {
      setLoadFailed(true);
      setRows([]);
      setError(cause instanceof Error ? cause.message : "Reimbursements could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const decide = async (row: Reimbursement, action: "APPROVE" | "REJECT" | "REQUEST_CHANGES") => {
    if (
      busyId ||
      (action === "APPROVE" &&
        !window.confirm("Approve " + money(row.amount) + " for " + row.description + "?"))
    )
      return;
    const comment =
      action === "APPROVE"
        ? ""
        : (window
            .prompt(
              action === "REJECT"
                ? "Reason for rejection"
                : "What must change before resubmission?",
            )
            ?.trim() ?? "");
    if (action !== "APPROVE" && !comment) return;
    setBusyId(row.id);
    setError("");
    setMessage("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrf = csrfResponse.ok
        ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token
        : undefined;
      if (!csrf) throw new Error("Your session could not issue an approval token.");
      const response = await fetch(`/api/reimbursements/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ action, ...(comment ? { comment } : {}) }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok)
        throw new Error(body?.error?.message ?? "The reimbursement decision could not be saved.");
      setMessage("Reimbursement decision recorded in the audit history.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The reimbursement decision could not be saved.",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="workspace-page live-workspace">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Member operations</p>
          <h1>Reimbursements</h1>
          <p>Track claims, supporting receipts and payments.</p>
        </div>
        {["TREASURER", "MEMBER"].includes(role) && (
          <Link className="button primary" href="/dashboard/reimbursements/new">
            Submit a claim
          </Link>
        )}
        <button
          className="button"
          type="button"
          onClick={() => void load()}
          disabled={loading || !!busyId}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </header>
      {error ? (
        <p className="form-note" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="form-note" role="status">
          {message}
        </p>
      ) : null}
      <section className="metric-grid live-record-summary">
        <article className="metric-card">
          <span>Claims</span>
          <strong>{loading ? "…" : rows.length}</strong>
          <small>Saved in this workspace</small>
        </article>
        <article className="metric-card">
          <span>Awaiting decision</span>
          <strong>
            {loading
              ? "…"
              : visible.filter((row) => ["SUBMITTED", "UNDER_REVIEW"].includes(row.status)).length}
          </strong>
          <small>Submission or review state</small>
        </article>
        <article className="metric-card">
          <span>Approved value</span>
          <strong>
            {loading
              ? "…"
              : money(
                  rows
                    .filter((row) => ["APPROVED", "PAID", "RECONCILED"].includes(row.status))
                    .reduce((total, row) => total + Number(row.amount), 0),
                )}
          </strong>
          <small>Approved, paid, or reconciled</small>
        </article>
      </section>
      <section className="workspace-card table-card">
        <div className="workspace-card-header table-card-header">
          <div>
            <h2>Claim register</h2>
            <p>
              {visible.length} of {rows.length} claims
            </p>
          </div>
        </div>
        <div className="filter-bar">
          <label>
            Search
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setPage(1);
                search(e.target.value);
              }}
            />
          </label>
          <select
            aria-label="Claim status"
            value={status}
            onChange={(e) => {
              setPage(1);
              filter(e.target.value);
            }}
          >
            <option value="">All statuses</option>
            {[...new Set(rows.map((r) => r.status))].map((s) => (
              <option key={s} value={s}>
                {s.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </div>
        {loading ? (
          <p className="dashboard-load-state">
            <RefreshCw className="portal-spinner" size={16} /> Loading saved reimbursements…
          </p>
        ) : loadFailed ? null : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Claim</th>
                  <th>Claimant</th>
                  <th>Submitted</th>
                  <th>Event</th>
                  <th>Receipts</th>
                  <th>Amount</th>
                  <th>Status</th>
                  {canApprove ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {displayed.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.description}</strong>
                      <small>{row.category}</small>
                    </td>
                    <td>
                      {row.member?.user?.name ?? row.member?.user?.email ?? "Workspace member"}
                    </td>
                    <td>{date(row.submittedAt)}</td>
                    <td>{row.event?.name ?? "No linked event"}</td>
                    <td>
                      {row.receipts?.length ? (
                        <>
                          <button
                            className="button"
                            type="button"
                            onClick={() => showFiles(receiptId === row.id ? "" : row.id)}
                          >
                            {row.receipts.length} receipts
                          </button>
                          {receiptId === row.id && (
                            <EvidenceList kind="reimbursement" id={row.id} />
                          )}
                        </>
                      ) : (
                        0
                      )}
                    </td>
                    <td>{money(row.amount)}</td>
                    <td>
                      <span className={`status-badge ${statusTone(row.status)}`}>
                        {row.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    {canApprove ? (
                      <td>
                        <div className="admin-row-actions">
                          {["SUBMITTED", "UNDER_REVIEW"].includes(row.status) ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void decide(row, "APPROVE")}
                              >
                                <Check size={12} /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyId !== null}
                                onClick={() => void decide(row, "REJECT")}
                              >
                                <X size={12} /> Reject
                              </button>
                            </>
                          ) : role === "TREASURER" && row.status === "APPROVED" ? (
                            <Link
                              className="button"
                              href={
                                "/dashboard/transactions/new?claim=" + encodeURIComponent(row.id)
                              }
                            >
                              Record payment
                            </Link>
                          ) : (
                            <span>Recorded</span>
                          )}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {!visible.length ? (
                  <tr>
                    <td colSpan={canApprove ? 8 : 7}>
                      <div className="empty-state">
                        <span>
                          {rows.length ? "No claims match the filters." : "No claims yet."}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !loadFailed && pager}
      </section>
      {canApprove &&
      !loading &&
      displayed.some((row) => ["SUBMITTED", "UNDER_REVIEW"].includes(row.status)) ? (
        <section className="workspace-card">
          <div className="workspace-card-header">
            <div>
              <h2>Reviewer follow-up</h2>
              <p>Return a claim for correction with an auditable explanation.</p>
            </div>
          </div>
          <div className="admin-row-actions">
            {displayed
              .filter((row) => ["SUBMITTED", "UNDER_REVIEW"].includes(row.status))
              .map((row) => (
                <button
                  key={row.id}
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void decide(row, "REQUEST_CHANGES")}
                >
                  Request changes: {row.description}
                </button>
              ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
