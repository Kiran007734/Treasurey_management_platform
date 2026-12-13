"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { statements } from "@/server/accounting/reports";
import styles from "./books.module.css";

type Data = Omit<ReturnType<typeof statements>, "register"> & {
  register: (ReturnType<typeof statements>["register"][number] & { returnEvidence?: string })[];
  manage: boolean;
  create: boolean;
  reverse: boolean;
  organization: string;
  purposes: string[];
};
const actions = {
  PARTIAL: "Partial reversal",
  REFUND: "Refund received or paid",
  REPAYMENT: "Record repayment and reopen payable",
  ADVANCE_RETURN: "Return unused advance",
  OPENING: "Reverse opening balance",
};
const tabs = [
  "Journals",
  "General ledger",
  "Trial balance",
  "Statements",
  "Chart of accounts",
  "Integrity",
];
function inr(n: string) {
  const [whole, fraction = "00"] = n.split(".");
  return (
    (n.startsWith("-") ? "-" : "") +
    "\u20b9" +
    BigInt(whole.replace("-", "")).toLocaleString("en-IN") +
    "." +
    fraction
  );
}
export default function Books() {
  const [data, setData] = useState<Data>(),
    [tab, setTab] = useState(tabs[0]),
    [query, setQuery] = useState("");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [account, setAccount] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, refresh] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/accounting?" + new URLSearchParams({ from, to }), {
      cache: "no-store",
      signal: ctl.signal,
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.error?.message || "Accounting access denied.");
        if (!ctl.signal.aborted) setData(body.data);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [from, to, revision]);
  function reload() {
    setError("");
    setData(undefined);
    refresh((v) => v + 1);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const body: Record<string, unknown> = Object.fromEntries(new FormData(form));
    if (!body.parentId) delete body.parentId;
    if (body.action === "ACTIVE") body.active = body.active === "true";
    const reverse = body.action === "REVERSE";
    const confirmation = reverse ? "Reverse this posted transaction in full?"
      : body.originalId ? "Post this linked correction to the club accounts?"
      : body.action === "ACTIVE" && !body.active ? "Deactivate this account for future postings?"
      : body.action === "OPENING" ? "Post this opening balance?" : "";
    if (confirmation && !window.confirm(confirmation)) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const csrf = await (await fetch("/api/auth/csrf")).json();
      const response = await fetch(
        reverse
          ? "/api/transactions/" + form.dataset.tx
          : body.originalId
            ? "/api/accounting/returns"
            : "/api/accounting",
        {
          method: reverse ? "PATCH" : "POST",
          headers: { "content-type": "application/json", "x-csrf-token": csrf.data.token },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok)
        throw Error((await response.json()).error?.message || "Could not save changes.");
      setNotice("Saved. Refreshing accounting records.");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  const matches = (...parts: string[]) =>
    parts.join(" ").toLowerCase().includes(query.toLowerCase());
  const name = (id: string) => data?.trial.find((a) => a.id === id)?.name ?? "Unmapped";
  const rows =
    data?.register
      .slice()
      .reverse()
      .filter(
        (j) =>
          matches(j.reference, j.description, ...j.lines.map((l) => name(l.accountId))) &&
          (!account || j.lines.some((l) => l.accountId === account)),
      ) ?? [];
  const trial = data?.trial.filter((a) => matches(a.name, a.code, a.classification)) ?? [];
  const options = data?.trial.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name} · {a.classification}
    </option>
  ));
  const lines = (list: Data["register"]) => (
    <div className={styles.scroll}>
      <table>
        <thead>
          <tr>
            <th>Journal</th>
            <th>Account</th>
            <th>Debit</th>
            <th>Credit</th>
          </tr>
        </thead>
        <tbody>
          {list.flatMap((j) =>
            j.lines
              .filter((l) => tab !== "General ledger" || !account || account === l.accountId)
              .map((l, i) => (
                <tr key={j.id + i}>
                  <td>
                    {j.reference}
                    <small>{String(j.postingDate).slice(0, 10)}</small>
                  </td>
                  <td>
                    {name(l.accountId)}
                    <small>{l.description}</small>
                  </td>
                  <td>{inr(l.debit)}</td>
                  <td>{inr(l.credit)}</td>
                </tr>
              )),
          )}
        </tbody>
      </table>
    </div>
  );
  return (
    <main className={"page-content " + styles.books}>
      <small>FLOW / {data?.organization ?? "Current workspace"} / INR</small>
      <h1>Accounting</h1>
      <nav>
        {tabs
          .filter((t) => t !== "Integrity" || data?.audit)
          .map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setAccount("");
                setQuery("");
              }}
            >
              {t}
            </button>
          ))}
      </nav>
      <div className={styles.controls}>
        {["Journals", "General ledger", "Trial balance", "Chart of accounts"].includes(tab) && (
          <input
            type="search"
            aria-label="Search"
            placeholder="Search records"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {["General ledger", "Journals"].includes(tab) && (
          <select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">All accounts</option>
            {options}
          </select>
        )}
        {["Journals", "General ledger", "Statements"].includes(tab) && (
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                reload();
              }}
            />
          </label>
        )}
        {tab !== "Integrity" && tab !== "Chart of accounts" && (
          <label>
            Through
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                reload();
              }}
            />
          </label>
        )}
        <button onClick={reload}>Refresh</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Reading journals...</p>}
      {data && (
        <>
          {!data.complete && (
            <p role="status">
              {data.audit?.errors.length
                ? "Incomplete records. Review the integrity findings before relying on totals."
                : "No posted journals through this date. Statements are unavailable."}
            </p>
          )}
          {tab === "Journals" &&
            rows.map((j) => {
              const reversed = data.register.find((r) => r.reversalOf === j.id);
              return (
                <details key={j.id}>
                  <summary>
                    {j.reference} · {String(j.postingDate).slice(0, 10)} · {j.description}{" "}
                    <b>
                      {j.kind} / {j.status}
                    </b>
                  </summary>
                  {lines([j])}
                  {j.transactionId && (
                    <Link href={"/dashboard/transactions/" + j.transactionId}>
                      Source transaction
                    </Link>
                  )}
                  {(j.reversalOf || j.correctionOf) && (
                    <p>
                      Original{" "}
                      {data.register.find((r) => r.id === (j.reversalOf || j.correctionOf))
                        ?.reference ?? "outside period"}
                    </p>
                  )}
                  {j.returnOf && (
                    <p>
                      Original {j.originalReference} / {j.returnMode}
                      {j.returnEvidence && " / Evidence " + j.returnEvidence}
                    </p>
                  )}
                  {j.hasReturns && <p>Remaining reversible amount {inr(j.remaining)}</p>}
                  {data.reverse &&
                    j.returnModes.length > 0 &&
                    (!j.returnModes.includes("OPENING") || data.manage) && (
                      <>
                        <p>
                          {j.kind === "OPENING"
                            ? "Correct opening equity in full. No cash movement."
                            : j.returnModes.includes("REPAYMENT")
                              ? "Confirm full receipt of returned funds. The claim will be payable again."
                              : "Use the original accounts only. Document the correction or confirmed movement of funds."}
                        </p>
                        <form onSubmit={submit} data-return={j.id}>
                          <input type="hidden" name="originalId" value={j.id} />
                          <label>
                            Action
                            <select name="mode">
                              {j.returnModes.map((m) => (
                                <option key={m} value={m}>
                                  {actions[m]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Amount (up to {inr(j.remaining)})
                            <input
                              name="amount"
                              required
                              type="number"
                              min="0.01"
                              step="0.01"
                              max={j.remaining}
                              {...(j.kind === "OPENING" || j.returnModes.includes("REPAYMENT")
                                ? { readOnly: true, defaultValue: j.remaining }
                                : {})}
                            />
                          </label>
                          <label>
                            Statement or evidence reference
                            <input required name="evidence" minLength={6} maxLength={100} />
                          </label>
                          <label>
                            Reason
                            <input required name="reason" minLength={8} maxLength={500} />
                          </label>
                          <button disabled={busy}>Post linked return</button>
                        </form>
                      </>
                    )}
                  {data.reverse &&
                    j.transactionId &&
                    !j.hasReturns &&
                    !j.fullyReversed &&
                    !j.returnModes.includes("REPAYMENT") &&
                    j.kind !== "REVERSAL" && (
                      <form onSubmit={submit} data-tx={j.transactionId}>
                        <input type="hidden" name="action" value="REVERSE" />
                        <input
                          required
                          minLength={5}
                          name="reason"
                          placeholder="Reason for reversal"
                          aria-label="Reason for reversal"
                        />
                        <button disabled={busy}>Reverse in full</button>
                      </form>
                    )}
                  {reversed &&
                    data.create &&
                    !data.register.some((r) => r.correctionOf === j.id) && (
                      <Link href={"/dashboard/transactions/new?corrects=" + j.transactionId}>
                        Create correction draft
                      </Link>
                    )}
                </details>
              );
            })}
          {["Journals", "General ledger"].includes(tab) && !rows.length && (
            <p>No matching journals.</p>
          )}
          {tab === "General ledger" && rows.length > 0 && lines(rows)}
          {tab === "Trial balance" && data.complete && (
            <div className={styles.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Debit</th>
                    <th>Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {trial.map((a) => (
                    <tr key={a.id}>
                      <td>{a.name}</td>
                      <td>{inr(a.debit)}</td>
                      <td>{inr(a.credit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th>All accounts</th>
                    <th>{inr(data.summary.debit)}</th>
                    <th>{inr(data.summary.credit)}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {tab === "Statements" && data.complete && (
            <>
              <h2>Income statement · selected period</h2>
              <section>
                {(["income", "expenses", "net"] as const).map((k) => (
                  <article key={k}>
                    {k}
                    <strong>{inr(data.summary[k])}</strong>
                  </article>
                ))}
              </section>
              <h2>Balance sheet · through {to || "latest posting"}</h2>
              <section>
                {(["assets", "liabilities", "equity", "cash"] as const).map((k) => (
                  <article key={k}>
                    {k}
                    <strong>{inr(data.summary[k])}</strong>
                  </article>
                ))}
              </section>
              <p>
                Equity includes cumulative earnings. Cash and bank balances are included in assets.
              </p>
              {data.trial
                .filter((a) => a.treasuryId)
                .map((a) => (
                  <p key={a.id}>
                    {a.name} · {inr(a.balance)}
                  </p>
                ))}
            </>
          )}
          {tab === "Chart of accounts" && (
            <>
              {trial.map((a) => (
                <details key={a.id}>
                  <summary>
                    {a.name} · {a.classification} · {a.active ? "Active" : "Inactive"}
                  </summary>
                  <p>
                    {a.code} · Normal {a.normal} {a.parentId && " · Parent " + name(a.parentId)}
                  </p>
                  {data.manage && (
                    <form onSubmit={submit}>
                      <input type="hidden" name="action" value="ACTIVE" />
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="active" value={String(!a.active)} />
                      <button disabled={busy}>{a.active ? "Deactivate" : "Activate"}</button>
                    </form>
                  )}
                </details>
              ))}
              {!trial.length && (
                <p>No accounts match. System accounts are resolved on first use.</p>
              )}
              {data.manage && (
                <>
                  {data.create && (
                    <>
                      <h2>Bank and cash accounts</h2>
                      <form onSubmit={submit}>
                        <input name="action" type="hidden" value="TREASURY" />
                        <input
                          required
                          name="name"
                          minLength={2}
                          aria-label="Treasury account name"
                          placeholder="Account name"
                        />
                        <select name="accountType" aria-label="Treasury type">
                          <option value="BANK_ACCOUNT">Bank</option>
                          <option value="CASH">Cash</option>
                          <option value="WALLET">Wallet</option>
                        </select>
                        <button disabled={busy}>Create INR account</button>
                      </form>
                    </>
                  )}
                  <h2>New chart account</h2>
                  <form onSubmit={submit}>
                    <input type="hidden" name="action" value="CREATE" />
                    <input name="code" placeholder="Code" aria-label="Code" required />
                    <input name="name" placeholder="Name" aria-label="Name" required />
                    <select name="classification" aria-label="Classification">
                      {["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                    <select name="parentId" aria-label="Parent">
                      <option value="">No parent</option>
                      {options}
                    </select>
                    <button disabled={busy}>Create account</button>
                  </form>
                  <h2>Posting rules</h2>
                  {data.mappings.map((m) => (
                    <p key={m.purpose}>
                      {m.purpose} · {name(m.accountId)}
                    </p>
                  ))}
                  <form onSubmit={submit}>
                    <input type="hidden" name="action" value="MAP" />
                    <select name="purpose" aria-label="Purpose">
                      {data.purposes.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                    <select required name="id" aria-label="Target account">
                      {options}
                    </select>
                    <button disabled={busy}>Map future postings</button>
                  </form>
                  <h2>Opening balance</h2>
                  <p>Only for an unused INR account with a documented opening statement.</p>
                  <form onSubmit={submit}>
                    <input type="hidden" name="action" value="OPENING" />
                    <select required name="bank" aria-label="Bank">
                      {data.banks
                        .filter((b) => b.isActive && b.currency === "INR")
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                    <input
                      name="amount"
                      aria-label="Amount"
                      required
                      placeholder="INR"
                      inputMode="decimal"
                    />
                    <input name="date" aria-label="Opening date" type="date" required />
                    <input
                      name="reason"
                      required
                      minLength={8}
                      placeholder="Statement reference"
                      aria-label="Evidence"
                    />
                    <button disabled={busy}>Post opening</button>
                  </form>
                </>
              )}
            </>
          )}
          {tab === "Integrity" && data.audit && (
            <>
              <h2>Reconciliation · all dates</h2>
              <p>
                {data.organization} · {new Date(data.audit.at).toLocaleString()} ·{" "}
                {data.audit.history}
              </p>
              <section>
                {Object.entries(data.audit)
                  .filter(([, v]) => typeof v === "number")
                  .map(([k, v]) => (
                    <article key={k}>
                      {k}
                      <strong>{String(v)}</strong>
                    </article>
                  ))}
              </section>
              {data.audit.errors.map((e, i) => (
                <p key={i}>
                  {e.code} · {e.source}
                  {data.register.some(
                    (j) => j.reference === e.source || j.transactionId === e.source,
                  ) && (
                    <button
                      onClick={() => {
                        setQuery(
                          data.register.find(
                            (j) => j.reference === e.source || j.transactionId === e.source,
                          )?.reference ?? "",
                        );
                        setAccount("");
                        setTab("Journals");
                      }}
                    >
                      Inspect journal
                    </button>
                  )}
                </p>
              ))}
              {!data.audit.errors.length && data.audit.posted > 0 && (
                <p>No discrepancies detected.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
