"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Job = {
  id: string;
  status: string;
  title: string;
  format: string;
  from?: string;
  to?: string;
  createdAt: string;
  expiresAt?: string;
};
const url = "/api/reports/exports";
export function BackgroundExports({ from, to }: { from: string; to: string }) {
  const [jobs, setJobs] = useState<Job[]>(),
    [error, fail] = useState(""),
    [statusError, problem] = useState(""),
    [busy, wait] = useState(""),
    [format, choose] = useState("csv");
  const version = useRef(0),
    pending = useRef<{ signature: string; key: string } | null>(null);
  const refresh = useCallback(async () => {
    const current = ++version.current;
    try {
      const r = await fetch(url, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw Error();
      if (current === version.current) {
        setJobs(body.data);
        problem("");
      }
    } catch {
      if (current === version.current) problem("Could not load exports. Refresh or sign in again.");
    }
  }, []);
  const active = jobs?.some((job) => ["Pending", "Processing", "Retrying"].includes(job.status));
  useEffect(() => {
    const invalidate = () => { version.current++; };
    const handler = () => void refresh();
    const timer = setTimeout(handler, 0);
    const poll = setInterval(handler, active ? 4000 : 60000);
    window.addEventListener("focus", handler);
    return () => {
      invalidate();
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("focus", handler);
    };
  }, [refresh, active]);
  async function queue() {
    if (busy) return;
    if (from && to && from > to) {
      fail("Select an end date on or after the start date.");
      return;
    }
    wait("queue");
    fail("");
    const signature = JSON.stringify({
      format,
      from: from || undefined,
      to: to || undefined,
      title: "Club summary",
      reason: "Workspace background export",
    });
    if (pending.current?.signature !== signature)
      pending.current = { signature, key: crypto.randomUUID() };
    try {
      const token = (await (await fetch("/api/auth/csrf", { cache: "no-store" })).json()).data
        ?.token;
      if (!token) throw Error();
      const r = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": token,
          "idempotency-key": pending.current.key,
        },
        body: signature,
      });
      if (!r.ok) {
        fail((await r.json()).error?.message || "Could not queue export.");
        return;
      }
      pending.current = null;
      await refresh();
    } catch {
      fail("Could not confirm the request. Try again with the same dates.");
    } finally {
      wait("");
    }
  }
  async function download(job: Job) {
    if (busy) return;
    wait(job.id);
    fail("");
    try {
      const r = await fetch(url + "?download=" + job.id, { cache: "no-store" });
      if (!r.ok) {
        fail(
          r.status === 410 || r.status === 404
            ? "This file is unavailable. Request a new export."
            : "Could not download. Refresh or sign in again.",
        );
        await refresh();
        return;
      }
      const href = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = "flow-" + job.id + "." + job.format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    } catch {
      fail("Download interrupted. Try again.");
    } finally {
      wait("");
    }
  }
  return (
    <section className="workspace-card">
      <h2>Background exports</h2>
      <p>
        Use the export dates above for a club summary. Files are available here for 24 hours after
        completion. Showing your 30 latest requests.
      </p>
      <div className="club-line">
        <label>
          Background format
          <select disabled={!!busy} value={format} onChange={(e) => choose(e.target.value)}>
            <option value="csv">CSV dataset</option>
            <option value="xlsx">Excel workbook</option>
            <option value="pdf">PDF brief</option>
          </select>
        </label>
        <button className="button primary" type="button" disabled={!!busy} onClick={queue}>
          {busy === "queue" ? "Requesting..." : "Queue export"}
        </button>
        <button className="button" type="button" onClick={refresh}>
          Refresh exports
        </button>
      </div>
      {(error || statusError) && <p role="alert">{error || statusError}</p>}
      {!statusError && !jobs && <p role="status">Loading exports...</p>}
      {jobs?.length === 0 && <p>No export requests yet.</p>}
      {!!jobs?.length && (
        <div className="data-table-wrap">
          <table className="data-table" aria-label="My background exports">
            <thead>
              <tr>
                <th>Report</th>
                <th>Dates (UTC)</th>
                <th>Requested</th>
                <th>Status</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    {job.title} ({job.format.toUpperCase()})
                  </td>
                  <td>
                    {job.from || "Start"} to {job.to || "Latest"}
                  </td>
                  <td>{new Date(job.createdAt).toLocaleString()}</td>
                  <td aria-live="polite">{job.status}</td>
                  <td>
                    {job.status === "Completed" ? (
                      <button className="button" disabled={!!busy} onClick={() => download(job)}>
                        {busy === job.id ? "Downloading..." : "Download"}
                      </button>
                    ) : ["Expired", "Failed"].includes(job.status) ? (
                      "Request a new export"
                    ) : (
                      "Preparing file"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
