"use client";

import { Surface } from "../Surface";
import {
  Check,
  ChevronRight,
  Clock3,
  FileText,
  MessageSquareText,
  ReceiptText,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Decision = "APPROVED" | "REJECTED" | "REQUEST_CHANGES";
type ApprovalTransaction = {
  id: string;
  description: string;
  category: string;
  amount: string | number;
  status: string;
  referenceNumber: string;
  createdAt: string;
  submittedAt?: string | null;
  creator?: { name?: string | null } | null;
  submitter?: { name?: string | null } | null;
  event?: { id: string; name: string } | null;
  budget?: { id: string; name: string } | null;
  attachments?: Array<{ id: string; fileType: string }>;
  approvals?: Array<{
    id: string;
    approvalLevel: number;
    action: string;
    comment?: string | null;
    actedAt: string;
    approver?: { name?: string | null } | null;
  }>;
};
type ApiResponse = { data?: ApprovalTransaction[]; error?: { message?: string } };

function amount(value: string | number) {
  const numeric = Number(value);
  return Number.isFinite(numeric)
    ? new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(numeric)
    : "—";
}

function dateLabel(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not recorded"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function ageLabel(value?: string | null) {
  if (!value) return "Not submitted";
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const hours = Math.round(elapsed / 3_600_000);
  const days = Math.round(hours / 24);
  return hours < 24
    ? String(hours) + " hour" + (hours === 1 ? "" : "s")
    : String(days) + " day" + (days === 1 ? "" : "s");
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "—"
  );
}

function requester(transaction: ApprovalTransaction) {
  return transaction.submitter?.name || transaction.creator?.name || "Workspace member";
}

function decisionLabel(decision: Decision) {
  return decision === "APPROVED"
    ? "Approve request"
    : decision === "REJECTED"
      ? "Reject request"
      : "Request changes";
}

export function ApprovalCenter({ canAct = false }: { canAct?: boolean }) {
  const [queue, setQueue] = useState<ApprovalTransaction[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [actionOpen, setActionOpen] = useState<Decision | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newestFirst, setNewestFirst] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/approvals", { cache: "no-store" });
      const payload = (await response.json().catch(() => null)) as ApiResponse | null;
      if (!response.ok || !Array.isArray(payload?.data))
        throw new Error(payload?.error?.message ?? "Approvals could not be loaded.");
      setQueue(payload.data);
      setSelectedId((current) =>
        payload.data?.some((transaction) => transaction.id === current)
          ? current
          : (payload.data?.[0]?.id ?? null),
      );
    } catch (cause) {
      setQueue([]);
      setSelectedId(null);
      setError(cause instanceof Error ? cause.message : "Approvals could not be loaded.");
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

  const orderedQueue = useMemo(
    () =>
      [...queue].sort((left, right) => {
        const first = new Date(left.submittedAt ?? left.createdAt).getTime();
        const second = new Date(right.submittedAt ?? right.createdAt).getTime();
        return newestFirst ? second - first : first - second;
      }),
    [newestFirst, queue],
  );
  const selected = orderedQueue.find((transaction) => transaction.id === selectedId) ?? null;

  const act = async (decision: Decision) => {
    if (!selected || saving) return;
    if (decision !== "APPROVED" && !comment.trim()) {
      setError(
        decision === "REJECTED"
          ? "A rejection requires a reason."
          : "A request for changes requires a reason.",
      );
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfPayload = (await csrfResponse.json().catch(() => null)) as {
        data?: { token?: string };
        error?: { message?: string };
      } | null;
      const token = csrfPayload?.data?.token;
      if (!csrfResponse.ok || !token)
        throw new Error(
          csrfPayload?.error?.message ?? "Your session could not issue an approval token.",
        );
      const response = await fetch("/api/approvals", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": token },
        body: JSON.stringify({
          transactionId: selected.id,
          decision,
          comment: comment.trim() || undefined,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok)
        throw new Error(payload?.error?.message ?? "The approval could not be recorded.");
      setComment("");
      setActionOpen(null);
      setMessage(decisionLabel(decision) + " recorded. The live approval queue was refreshed.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The approval could not be recorded.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="approval-center">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Club finances</p>
          <h1>Approvals</h1>
          <p>Review submitted transactions and their supporting documents.</p>
        </div>
        <div className="approval-heading-meta">
          <span>
            <i /> {loading ? "Loading" : orderedQueue.length} waiting
          </span>
          <small>{canAct ? "Review each request before deciding." : "Read-only overview"}</small>
        </div>
      </header>
      {message ? (
        <p className="form-note" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="form-note" role="alert">
          {error}
        </p>
      ) : null}
      <section className="approval-layout">
        <aside className="approval-queue">
          <header>
            <div>
              <h2>Approval queue</h2>
              <p>Saved transactions awaiting review</p>
            </div>
            <button type="button" onClick={() => setNewestFirst((current) => !current)}>
              {newestFirst ? "Newest" : "Oldest"}
            </button>
          </header>
          {loading ? (
            <p className="dashboard-load-state">
              <RefreshCw className="portal-spinner" size={16} /> Loading saved approvals…
            </p>
          ) : null}
          {!loading && !error ? (
            <div className="approval-queue-list">
              {orderedQueue.map((item) => {
                const name = requester(item);
                const submitted = item.submittedAt ?? item.createdAt;
                return (
                  <button
                    className={"approval-queue-item" + (item.id === selectedId ? " selected" : "")}
                    type="button"
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span className="approval-person">{initials(name)}</span>
                    <span className="approval-queue-copy">
                      <strong>{item.description}</strong>
                      <small>
                        {name} · {item.category}
                      </small>
                      <em>{ageLabel(submitted)} awaiting review</em>
                    </span>
                    <span className="approval-queue-amount">{amount(item.amount)}</span>
                  </button>
                );
              })}
              {!orderedQueue.length ? (
                <div className="empty-state">
                  <ShieldCheck size={20} />
                  <strong>No approvals are waiting.</strong>
                  <span>
                    Submitted transactions will appear here when the active workspace has a pending
                    decision.
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
          <footer>
            <span>
              <ShieldCheck size={14} /> Server policy checks enabled
            </span>
            <button
              type="button"
              className="quiet-button"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={13} />
              Refresh
            </button>
          </footer>
        </aside>
        {selected ? (
          <section className="approval-detail">
            <header className="approval-detail-header">
              <div>
                <p className="eyebrow">
                  {selected.referenceNumber} · {selected.category}
                </p>
                <h2>{selected.description}</h2>
                <p>
                  Requested by {requester(selected)} · submitted{" "}
                  {dateLabel(selected.submittedAt ?? selected.createdAt)}
                </p>
              </div>
              <strong>{amount(selected.amount)}</strong>
            </header>
            <div className="approval-stat-row">
              <article>
                <span>Budget</span>
                <strong>{selected.budget?.name ?? "No linked budget"}</strong>
              </article>
              <article>
                <span>Linked event</span>
                <strong>{selected.event?.name ?? "No linked event"}</strong>
              </article>
              <article>
                <span>Current status</span>
                <strong>{selected.status.replaceAll("_", " ")}</strong>
              </article>
            </div>
            <section className="approval-evidence">
              <div className="approval-section-title">
                <div>
                  <ReceiptText size={16} />
                  <span>Supporting evidence</span>
                </div>
                <Link href={"/dashboard/transactions/" + encodeURIComponent(selected.id)}>
                  Open transaction <ChevronRight size={14} />
                </Link>
              </div>
              <p>
                {selected.attachments?.length
                  ? String(selected.attachments.length) +
                    " saved transaction attachment" +
                    (selected.attachments.length === 1 ? " is" : "s are") +
                    " available on the transaction record."
                  : "No transaction attachments are saved for this request."}
              </p>
            </section>
            <section className="approval-timeline">
              <div className="approval-section-title">
                <div>
                  <Clock3 size={16} />
                  <span>Recorded timeline</span>
                </div>
              </div>
              <ol>
                <li>
                  <i className="complete">
                    <Check size={10} />
                  </i>
                  <div>
                    <strong>Transaction submitted</strong>
                    <small>{dateLabel(selected.submittedAt ?? selected.createdAt)}</small>
                  </div>
                </li>
                {(selected.approvals ?? []).map((approval) => (
                  <li key={approval.id}>
                    <i className="complete">
                      <Check size={10} />
                    </i>
                    <div>
                      <strong>
                        {approval.action.replaceAll("_", " ")} by{" "}
                        {approval.approver?.name || "workspace approver"}
                      </strong>
                      <small>
                        {dateLabel(approval.actedAt)}
                        {approval.comment ? " · " + approval.comment : ""}
                      </small>
                    </div>
                  </li>
                ))}
                <li>
                  <i className="current" />
                  <div>
                    <strong>Current authorized review</strong>
                    <small>The server determines who may take the next decision.</small>
                  </div>
                </li>
              </ol>
            </section>
            {canAct && (
              <>
                <section className="approval-comment">
                  <label htmlFor="approval-comment">
                    <MessageSquareText size={15} />
                    Decision note <small>Required for a rejection or requested changes</small>
                  </label>
                  <textarea
                    id="approval-comment"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="Add decision context for the requester and audit history…"
                  />
                </section>
                <footer className="approval-actions">
                  <button
                    type="button"
                    className="button danger"
                    disabled={saving}
                    onClick={() => setActionOpen("REJECTED")}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={saving}
                    onClick={() => setActionOpen("REQUEST_CHANGES")}
                  >
                    Request changes
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={saving}
                    onClick={() => setActionOpen("APPROVED")}
                  >
                    <Check size={15} />
                    {saving ? "Recording…" : "Approve request"}
                  </button>
                </footer>
              </>
            )}
          </section>
        ) : (
          <section className="approval-detail">
            <div className="empty-state">
              <FileText size={22} />
              <strong>
                {loading
                  ? "Loading approvals…"
                  : error
                    ? "Approvals are unavailable"
                    : "No transaction selected"}
              </strong>
              <span>
                {loading
                  ? "Retrieving saved workspace decisions."
                  : error
                    ? "Refresh after resolving the workspace error."
                    : "New submitted transactions will appear here."}
              </span>
            </div>
          </section>
        )}
      </section>
      {actionOpen && selected ? (
        <Surface
          kind="decision-panel"
          title="Confirm decision"
          close={() => {
            if (!saving) setActionOpen(null);
          }}
        >
          <section className="approval-modal">
            {error && <p role="alert">{error}</p>}
            <button
              className="modal-close"
              disabled={saving}
              type="button"
              onClick={() => setActionOpen(null)}
              aria-label="Close"
            >
              <X size={16} />
            </button>
            <p className="eyebrow">Confirm decision</p>
            <h2>
              {actionOpen === "APPROVED"
                ? "Approve this request?"
                : actionOpen === "REJECTED"
                  ? "Reject this request?"
                  : "Request changes?"}
            </h2>
            <p>
              {actionOpen === "APPROVED"
                ? selected.description
                : actionOpen === "REJECTED"
                  ? "A clear reason is required and will be recorded in the audit history."
                  : "Explain what must change before this request can be resubmitted."}
            </p>
            <textarea
              aria-label="Decision note"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Add a note…"
              autoFocus
            />
            <button
              className="button primary"
              type="button"
              disabled={saving || (actionOpen !== "APPROVED" && !comment.trim())}
              onClick={() => void act(actionOpen)}
            >
              <Send size={14} />
              {saving ? "Recording…" : "Confirm decision"}
            </button>
          </section>
        </Surface>
      ) : null}
    </main>
  );
}
