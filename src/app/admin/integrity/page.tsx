"use client";
import { useEffect, useState } from "react";
import styles from "../../dashboard/accounting/books.module.css";
const labels = {
  posted: "Posted journals",
  balanced: "Balanced",
  unbalanced: "Unbalanced",
  orphaned: "Orphaned",
  duplicates: "Duplicate postings",
  reversals: "Reversal issues",
  balances: "Balance issues",
  issues: "All findings",
};
type Row = Record<keyof typeof labels, number> & { id: string; name: string; history: string };
export default function Integrity() {
  const [data, setData] = useState<{ rows: Row[]; at: string }>(),
    [org, select] = useState(""),
    [error, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/platform/integrity", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setData((await r.json()).data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, []);
  const rows = data?.rows.filter((r) => !org || org === r.id) ?? [];
  return (
    <main className={"page-content " + styles.books}>
      <h1>Financial integrity</h1>
      <p>Read-only monitoring. Inspect source records in the authorized workspace.</p>
      {!data ? (
        <p role="status">{error ? "Unable to read audit results." : "Checking journals..."}</p>
      ) : (
        <>
          <label>
            Organization
            <select value={org} onChange={(e) => select(e.target.value)}>
              <option value="">All organizations</option>
              {data.rows.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            Organizations checked {rows.length} / {new Date(data.at).toLocaleString()}
          </p>
          <section>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
              <article key={k}>
                {labels[k]}
                <strong>{rows.reduce((n, r) => n + r[k], 0)}</strong>
              </article>
            ))}
          </section>
          <h2>Historical coverage</h2>
          {rows.map((r) => (
            <p key={r.id}>
              {r.name} / {r.history} / {r.issues} findings
            </p>
          ))}
        </>
      )}
    </main>
  );
}
