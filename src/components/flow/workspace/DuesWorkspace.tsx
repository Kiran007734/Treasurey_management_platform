"use client";
import { useEffect, useState, type FormEvent } from "react";
import { send } from "@/components/flow/workspace/ClubFiles";
import Link from "next/link";
type Option = { id: string; name: string };
type Row = {
  id: string;
  memberId: string;
  title: string;
  dueDate: string;
  expected: string;
  paid: string;
  outstanding: string;
  eventId: string | null;
  status: string;
  overdue: boolean;
  history: {
    id: string;
    referenceNumber: string;
    amount: string;
    status: string;
    transactionDate: string;
    net: string;
    corrections: string[];
  }[];
};
type Data = {
  rows: Row[];
  members: { id: string; user: { name: string }; status: string }[];
  events: Option[];
  accounts: Option[];
  own: boolean;
  manage: boolean;
  reverse: boolean;
};
function sum(rows: Row[], field: "paid" | "outstanding") {
  const n = rows.reduce((s, row) => s + BigInt(row[field].replace(".", "")), 0n);
  return String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
}
export default function Dues() {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [loading, setLoading] = useState(true),
    [message, show] = useState(""),
    [saving, busy] = useState(false);
  const [member, filter] = useState(""),
    [event, choose] = useState(""),
    [status, select] = useState("");
  async function refresh() {
    setLoading(true);
    try {
      const r = await fetch("/api/dues", { cache: "no-store" });
      if (!r.ok) throw Error("Contributions unavailable for this account.");
      set((await r.json()).data);
    } catch {
      set(undefined);
      fail("Contributions could not be loaded. Refresh to try again.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  async function save(e: FormEvent<HTMLFormElement>, row?: Row) {
    e.preventDefault();
    if (saving || loading) return;
    fail("");
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form));
    if (
      !confirm(
        row ? "Submit this receipt for independent approval?" : "Assign this contribution request?",
      )
    )
      return;
    busy(true);
    show("");
    try {
      if (row) {
        const tx = await send(
          "/api/transactions",
          {
            ...values,
            type: "MEMBERSHIP_COLLECTION",
            description: "Contribution for " + row.title,
            category: "Member contributions",
            dueId: row.id,
            linkedEventId: row.eventId ?? undefined,
            transactionDate: new Date().toISOString(),
          },
          "POST",
          { "idempotency-key": crypto.randomUUID() },
        );
        await send("/api/transactions/" + tx.id, { action: "SUBMIT" }, "PATCH");
      } else await send("/api/dues", { ...values, eventId: values.eventId || undefined });
      form.reset();
      show(
        row
          ? "Receipt submitted. Totals will update after approval."
          : "Contribution request saved.",
      );
    } catch (err) {
      fail((err as Error).message);
    } finally {
      await refresh();
      busy(false);
    }
  }
  const rows =
    data?.rows.filter(
      (r) =>
        (!member || r.memberId === member) &&
        (!event || event === r.eventId) &&
        (!status || (status === "Overdue" ? r.overdue : r.status === status)),
    ) ?? [];
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  const current = Math.min(page, pages);
  const displayed = rows.slice((current - 1) * 25, current * 25);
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
  const events = data?.events.map((e) => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  ));
  return (
    <main className="page-content club-dues">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Club contributions</p>
          <h1>{data?.own ? "My dues" : "Member dues"}</h1>
          <p>Only approved payments count toward collections.</p>
        </div>
        <button
          className="button"
          disabled={loading || saving}
          onClick={() => {
            fail("");
            show("");
            void refresh();
          }}
        >
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message || (loading ? "Loading contributions..." : "")}</p>
      {data?.manage && (
        <details className="club-files">
          <summary>New request</summary>
          <form onSubmit={(e) => save(e)} className="club-line">
            <label>
              Member
              <select name="memberId" required>
                <option value="">Select member</option>
                {data.members
                  .filter((m) => m.status === "ACTIVE")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.user.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Purpose
              <input required name="title" minLength={2} maxLength={100} />
            </label>
            <label>
              Expected amount
              <input type="number" min=".01" step=".01" name="expected" required />
            </label>
            <label>
              Due date
              <input type="date" name="dueDate" required />
            </label>
            <label>
              Event
              <select name="eventId">
                <option value="">General</option>
                {events}
              </select>
            </label>
            <button disabled={saving} className="button primary">
              Assign request
            </button>
          </form>
        </details>
      )}
      {data && (
        <>
          <div className="club-line">
            {!data.own && (
              <label>
                Member
                <select
                  value={member}
                  onChange={(e) => {
                    setPage(1);
                    filter(e.target.value);
                  }}
                >
                  <option value="">All members</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.user.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Event
              <select
                value={event}
                onChange={(e) => {
                  setPage(1);
                  choose(e.target.value);
                }}
              >
                <option value="">All events</option>
                {events}
              </select>
            </label>
            <label>
              Status
              <select
                value={status}
                onChange={(e) => {
                  setPage(1);
                  select(e.target.value);
                }}
              >
                <option value="">All requests</option>
                {["Pending", "Partially paid", "Paid", "Overdue"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="club-line">
            <b>Collected INR {sum(rows, "paid")}</b>
            <b>Outstanding INR {sum(rows, "outstanding")}</b>
            <b>
              Overdue INR{" "}
              {sum(
                rows.filter((r) => r.overdue),
                "outstanding",
              )}
            </b>
          </div>
          {!rows.length && <p className="empty-state">No matching contribution requests.</p>}
          {pager}
          {displayed.map((r) => (
            <details className="club-files" key={r.id}>
              <summary>
                {data.members.find((m) => m.id === r.memberId)?.user.name} / {r.title} /{" "}
                {data.events.find((e) => e.id === r.eventId)?.name ?? "General"}{" "}
                <span className={r.status === "Paid" ? "badge success" : "badge pending"}>
                  {r.status}
                  {r.overdue ? " - Overdue" : ""}
                </span>{" "}
                INR {r.outstanding} due by {r.dueDate.slice(0, 10)}
              </summary>
              <p>
                Expected INR {r.expected} / Collected INR {r.paid}
              </p>
              {r.history.map((p) => (
                <div key={p.id}>
                  {p.transactionDate.slice(0, 10)} / {p.referenceNumber} / INR {p.amount} /{" "}
                  {p.status} / Net INR {p.net} {p.corrections.join(", ")}{" "}
                  {!data.own && <Link href={"/dashboard/transactions/" + p.id}>View receipt</Link>}
                  {data.reverse &&
                    ["APPROVED", "PAID", "RECONCILED"].includes(p.status) &&
                    !p.corrections.length && (
                      <button
                        className="button"
                        disabled={saving || loading}
                        onClick={async () => {
                          const reason = prompt("Reason for reversing this receipt");
                          if (!reason?.trim() || !confirm("Reverse this approved payment?")) return;
                          busy(true);
                          fail("");
                          show("");
                          try {
                            await send(
                              "/api/transactions/" + p.id,
                              { action: "REVERSE", reason },
                              "PATCH",
                            );
                            await refresh();
                            show("Receipt reversed.");
                          } catch (e) {
                            fail((e as Error).message);
                          } finally {
                            busy(false);
                          }
                        }}
                      >
                        Reverse receipt
                      </button>
                    )}
                </div>
              ))}
              {data.manage && r.status !== "Paid" && (
                <form className="club-line" onSubmit={(e) => save(e, r)}>
                  <label>
                    Received into
                    <select name="accountId" required>
                      {data.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Payment
                    <input
                      name="amount"
                      type="number"
                      required
                      min=".01"
                      step=".01"
                      max={r.outstanding}
                    />
                  </label>
                  <label>
                    Receipt reference
                    <input name="referenceNumber" minLength={3} required />
                  </label>
                  <button disabled={saving} className="button primary">
                    Record payment
                  </button>
                </form>
              )}
            </details>
          ))}
        </>
      )}
    </main>
  );
}
