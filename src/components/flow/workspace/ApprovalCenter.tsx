"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronRight,
  Clock3,
  FileText,
  MessageSquareText,
  ReceiptText,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type ApprovalStatus = "Awaiting review" | "Approved" | "Changes requested" | "Rejected";
type Approval = {
  id: string;
  person: string;
  initials: string;
  title: string;
  category: string;
  amount: string;
  age: string;
  priority: "High" | "Normal";
  status: ApprovalStatus;
  event: string;
  budget: string;
  detail: string;
};

const initialQueue: Approval[] = [
  {
    id: "AP-2085",
    person: "Rahul Mehta",
    initials: "RM",
    title: "Inter-college travel",
    category: "Travel reimbursement",
    amount: "₹8,650",
    age: "8 hours",
    priority: "High",
    status: "Awaiting review",
    event: "Leadership Summit",
    budget: "Events & programs · 69% used",
    detail:
      "Rail tickets and local transport for the inter-college summit. Two receipts are attached and the claim is within the event allocation.",
  },
  {
    id: "AP-2084",
    person: "Nisha Kapoor",
    initials: "NK",
    title: "Event supplies",
    category: "Vendor payment",
    amount: "₹14,200",
    age: "1 day",
    priority: "High",
    status: "Awaiting review",
    event: "Leadership Summit",
    budget: "Events & programs · 69% used",
    detail:
      "Stage signage, attendee kits, and printing for the programme. This is the second approval in the configured workflow.",
  },
  {
    id: "AP-2083",
    person: "Vikram Prasad",
    initials: "VP",
    title: "Design tool renewal",
    category: "Software expense",
    amount: "₹2,450",
    age: "2 days",
    priority: "Normal",
    status: "Awaiting review",
    event: "General operations",
    budget: "Operations · 47% used",
    detail: "Annual creative software renewal used by the programme and communications teams.",
  },
];

export function ApprovalCenter() {
  const [queue, setQueue] = useState(initialQueue);
  const [selectedId, setSelectedId] = useState(initialQueue[0].id);
  const [comment, setComment] = useState("");
  const [actionOpen, setActionOpen] = useState<"reject" | "changes" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/approvals", { cache: "no-store" })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { data?: Array<Record<string, unknown>> }) : null,
      )
      .then((payload) => {
        if (!active || !payload?.data?.length) return;
        const liveQueue = payload.data.map((transaction) => {
          const amount = Number(transaction.amount ?? 0);
          const createdAt = new Date(String(transaction.createdAt ?? Date.now()));
          const ageHours = Math.max(0, Math.round((Date.now() - createdAt.getTime()) / 3_600_000));
          const status = String(transaction.status ?? "SUBMITTED");
          return {
            id: String(transaction.id),
            person: "Workspace member",
            initials: "WM",
            title: String(transaction.description ?? "Transaction approval"),
            category: String(transaction.category ?? "Treasury"),
            amount: new Intl.NumberFormat("en-IN", {
              style: "currency",
              currency: "INR",
              maximumFractionDigits: 0,
            }).format(amount),
            age: ageHours < 24 ? `${ageHours} hours` : `${Math.round(ageHours / 24)} days`,
            priority: ageHours >= 24 ? "High" : "Normal",
            status: status === "APPROVED" ? "Approved" : "Awaiting review",
            event:
              ((transaction.account as Record<string, unknown> | undefined)?.name as
                string | undefined) ?? "General operations",
            budget: "Policy-linked workspace budget",
            detail:
              "Supporting evidence and approval history are available on the transaction record.",
          } satisfies Approval;
        });
        setQueue(liveQueue);
        setSelectedId(liveQueue[0].id);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const selected = useMemo(
    () => queue.find((item) => item.id === selectedId) ?? queue[0],
    [queue, selectedId],
  );
  const act = async (status: ApprovalStatus) => {
    if (!selected) return;
    setMessage(null);
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    const csrfPayload = (await csrfResponse.json().catch(() => null)) as {
      data?: { token?: string };
    } | null;
    const decision =
      status === "Approved" ? "APPROVED" : status === "Rejected" ? "REJECTED" : "REQUEST_CHANGES";
    if (!csrfResponse.ok || !csrfPayload?.data?.token) {
      setMessage("Your session could not issue an approval token.");
      return;
    }
    const response = await fetch("/api/approvals", {
      method: "POST",
      headers: { "content-type": "application/json", "x-csrf-token": csrfPayload.data.token },
      body: JSON.stringify({ transactionId: selected.id, decision, comment: comment || undefined }),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setMessage(payload?.error?.message ?? "The approval could not be recorded.");
      return;
    }
    setQueue((current) =>
      current.map((item) => (item.id === selectedId ? { ...item, status } : item)),
    );
    setComment("");
    setActionOpen(null);
    setMessage("Decision recorded in the tenant audit history.");
  };

  return (
    <main className="approval-center">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Governance command center</p>
          <h1>Decide with context, not guesswork.</h1>
          <p>
            Work through policy-aware decisions with the financial evidence, budget impact, and
            approval history in view.
          </p>
        </div>
        <div className="approval-heading-meta">
          <span>
            <i /> {queue.filter((item) => item.status === "Awaiting review").length} waiting
          </span>
          <small>Average decision time: 4.2 hr</small>
        </div>
      </header>
      {message ? (
        <p className="form-note" role="status">
          {message}
        </p>
      ) : null}
      <section className="approval-layout">
        <aside className="approval-queue">
          <header>
            <div>
              <h2>Approval queue</h2>
              <p>Prioritized by value, policy, and age</p>
            </div>
            <button type="button">Newest</button>
          </header>
          <div className="approval-queue-list">
            {queue.map((item) => (
              <button
                className={`approval-queue-item${item.id === selectedId ? " selected" : ""}${item.status !== "Awaiting review" ? " resolved" : ""}`}
                type="button"
                key={item.id}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="approval-person">{item.initials}</span>
                <span className="approval-queue-copy">
                  <strong>{item.title}</strong>
                  <small>
                    {item.person} · {item.category}
                  </small>
                  <em>
                    {item.priority === "High" ? "High priority" : "Standard review"} · {item.age}
                  </em>
                </span>
                <span className="approval-queue-amount">{item.amount}</span>
              </button>
            ))}
          </div>
          <footer>
            <span>
              <ShieldCheck size={14} /> Policy checks enabled
            </span>
          </footer>
        </aside>
        {selected ? (
          <section className="approval-detail">
            <header className="approval-detail-header">
              <div>
                <p className="eyebrow">
                  {selected.id} · {selected.category}
                </p>
                <h2>{selected.title}</h2>
                <p>
                  Requested by {selected.person} · {selected.age} ago
                </p>
              </div>
              <strong>{selected.amount}</strong>
            </header>
            <div className="approval-stat-row">
              <article>
                <span>Budget impact</span>
                <strong>{selected.budget}</strong>
              </article>
              <article>
                <span>Linked event</span>
                <strong>{selected.event}</strong>
              </article>
              <article>
                <span>Workflow</span>
                <strong>Treasurer → President</strong>
              </article>
            </div>
            <section className="approval-evidence">
              <div className="approval-section-title">
                <div>
                  <ReceiptText size={16} />
                  <span>Supporting evidence</span>
                </div>
                <button type="button">
                  Open receipts <ChevronRight size={14} />
                </button>
              </div>
              <p>{selected.detail}</p>
              <div className="receipt-preview">
                <FileText size={22} />
                <span>
                  <strong>travel-receipts.pdf</strong>
                  <small>2 verified pages · uploaded today</small>
                </span>
                <button type="button">Preview</button>
              </div>
            </section>
            <section className="approval-timeline">
              <div className="approval-section-title">
                <div>
                  <Clock3 size={16} />
                  <span>Approval timeline</span>
                </div>
              </div>
              <ol>
                <li>
                  <i className="complete">
                    <Check size={10} />
                  </i>
                  <div>
                    <strong>Request submitted</strong>
                    <small>Rahul added supporting receipts · 09 Aug, 08:40</small>
                  </div>
                </li>
                <li>
                  <i className="current" />
                  <div>
                    <strong>Your review is next</strong>
                    <small>The request passes amount and budget policy checks.</small>
                  </div>
                </li>
                <li>
                  <i />
                  <div>
                    <strong>President approval</strong>
                    <small>Required because the request exceeds ₹5,000.</small>
                  </div>
                </li>
              </ol>
            </section>
            <section className="approval-comment">
              <label htmlFor="approval-comment">
                <MessageSquareText size={15} />
                Decision note <small>Visible in the permanent audit history</small>
              </label>
              <textarea
                id="approval-comment"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Add context for the requester or future reviewers…"
              />
            </section>
            <footer className="approval-actions">
              <button
                type="button"
                className="button danger"
                onClick={() => setActionOpen("reject")}
              >
                Reject
              </button>
              <button type="button" className="button" onClick={() => setActionOpen("changes")}>
                Request changes
              </button>
              <button type="button" className="button primary" onClick={() => act("Approved")}>
                <Check size={15} />
                Approve request
              </button>
            </footer>
          </section>
        ) : null}
      </section>
      <AnimatePresence>
        {actionOpen ? (
          <motion.div
            className="approval-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.section
              className="approval-modal"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
            >
              <button
                className="modal-close"
                type="button"
                onClick={() => setActionOpen(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
              <p className="eyebrow">Confirm decision</p>
              <h2>{actionOpen === "reject" ? "Reject this request?" : "Ask for changes?"}</h2>
              <p>
                {actionOpen === "reject"
                  ? "A rejection must include a clear reason in the audit history."
                  : "The requester will receive your note and can update the evidence before resubmitting."}
              </p>
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Explain the decision…"
                autoFocus
              />
              <button
                className="button primary"
                type="button"
                onClick={() => act(actionOpen === "reject" ? "Rejected" : "Changes requested")}
              >
                <Send size={14} />
                Confirm and notify
              </button>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
