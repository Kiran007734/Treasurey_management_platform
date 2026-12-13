"use client";

import { FileCheck2, FileUp, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";

type DocumentRow = {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  documentType: string;
  status: string;
  createdAt: string;
  tags?: string[];
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function sha256(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function validateMagicBytes(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (file.type === "application/pdf") return starts(0x25, 0x50, 0x44, 0x46);
  if (file.type === "image/png") return starts(0x89, 0x50, 0x4e, 0x47);
  if (file.type === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (file.type === "text/csv") return true;
  if (file.type.includes("openxmlformats")) return starts(0x50, 0x4b, 0x03, 0x04);
  return false;
}

export function DocumentsWorkspace({ canUpload }: { canUpload: boolean }) {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const queryId = useRef(0);
  const retry = useRef<{ hash: string; id: string } | null>(null);
  const [loading, wait] = useState(true);
  const [issue, problem] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const id = ++queryId.current;
    wait(true);
    problem("");
    try {
      const response = await fetch(
        "/api/documents?search=" + encodeURIComponent(query.trim()) + "&offset=" + page * 100,
        {
          cache: "no-store",
        },
      );
      if (!response.ok) throw Error();
      const body = await response.json();
      if (id === queryId.current) {
        setDocuments(body.data ?? []);
        setMore(response.headers.get("x-flow-more") === "true");
      }
    } catch {
      if (id === queryId.current) {
        problem("Unable to load documents. Refresh to retry.");
        setDocuments([]);
      }
    } finally {
      if (id === queryId.current) wait(false);
    }
  }, [query, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const counts = useMemo(
    () => ({
      total: documents.length,
      approved: documents.filter((document) => ["APPROVED", "ARCHIVED"].includes(document.status))
        .length,
      scanning: documents.filter((document) => document.status === "SCANNING").length,
    }),
    [documents],
  );

  async function upload(file: File) {
    if (uploading || !canUpload) return;
    setUploading(true);
    setMessage("");
    problem("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrf = csrfResponse.ok
        ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token
        : undefined;
      if (!csrf) throw new Error("Your session could not issue an upload token.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller.");
      if (!(await validateMagicBytes(file)))
        throw new Error("The file contents do not match its declared type.");
      const fileHash = await sha256(file);
      if (retry.current?.hash !== fileHash) {
        const response = await fetch("/api/documents", {
          method: "POST",
          headers: { "content-type": "application/json", "x-csrf-token": csrf },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            fileSize: file.size,
            fileHash,
            documentType: file.name.toLowerCase().includes("receipt") ? "RECEIPT" : "GENERAL",
            tags: ["workspace-upload"],
          }),
        });
        const registered = (await response.json()) as {
          data?: { id?: string };
          error?: { message?: string };
        };
        if (!response.ok || !registered.data?.id)
          throw new Error(registered.error?.message ?? "Document upload could not be registered.");
        retry.current = { hash: fileHash, id: registered.data.id };
      }
      const endpoint = "/api/documents/" + retry.current.id + "/upload";
      const stored = await fetch(endpoint, {
        method: "POST",
        headers: { "x-csrf-token": csrf, "x-flow-transfer": "file", "content-type": file.type },
        body: file,
      });
      if (!stored.ok) throw Error("Unable to store this document. Select the file again to retry.");
      const complete = await fetch(endpoint, {
        method: "PATCH",
        headers: { "x-csrf-token": csrf },
      });
      if (!complete.ok)
        throw new Error("The document was stored but could not enter the scan queue.");
      retry.current = null;
      setMessage("Upload complete. Security scan queued.");
      await load();
    } catch (error) {
      problem(error instanceof Error ? error.message : "Upload could not be completed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Club records</p>
          <h1>Documents</h1>
          <p>Find club files and check their review status.</p>
        </div>
        {canUpload && (
          <label className="button primary">
            <FileUp size={15} />
            {uploading ? "Registering…" : "Upload document"}
            <input
              type="file"
              disabled={uploading}
              className="sr-only"
              accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
        )}
      </header>
      <section className="metric-grid">
        <article className="metric-card blue">
          <span>Documents</span>
          <strong>{counts.total}</strong>
          <small>Matches on this page</small>
        </article>
        <article className="metric-card emerald">
          <span>Verified</span>
          <strong>{counts.approved}</strong>
          <small>Approved or archived on this page</small>
        </article>
        <article className="metric-card amber">
          <span>Scanning</span>
          <strong>{counts.scanning}</strong>
          <small>Queued on this page</small>
        </article>
        <article className="metric-card rose">
          <span>Pending upload</span>
          <strong>{documents.filter((d) => d.status === "UPLOADING").length}</strong>
          <small>Awaiting a file on this page</small>
        </article>
      </section>
      <section className="workspace-card table-card">
        <div className="workspace-card-header table-card-header">
          <div>
            <h2>Document register</h2>
            <p>Page {page + 1} - up to 100 matches per page</p>
            <button
              className="quiet-button"
              disabled={loading || page === 0}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <button
              className="quiet-button"
              disabled={loading || !more}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
          <button className="quiet-button" type="button" onClick={() => void load()}>
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
        <div className="filter-bar">
          <label>
            <Search size={15} />
            <input
              aria-label="Search file names"
              type="search"
              value={query}
              onChange={(event) => {
                setPage(0);
                setQuery(event.target.value);
              }}
              placeholder="Search file names…"
            />
          </label>
        </div>
        {issue && (
          <p role="alert" className="form-note">
            {issue}
          </p>
        )}
        {message ? (
          <p role="status" className="form-note">
            {message}
          </p>
        ) : null}
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Size</th>
                <th>Uploaded</th>
                <th>Status</th>
                <th>Controls</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} role="status">
                    Loading documents...
                  </td>
                </tr>
              ) : documents.length ? (
                documents.map((document) => (
                  <tr key={document.id}>
                    <td>
                      <strong>{document.fileName}</strong>
                      <small>{document.mimeType}</small>
                    </td>
                    <td>{document.documentType}</td>
                    <td>{formatBytes(document.fileSize)}</td>
                    <td>{new Date(document.createdAt).toLocaleDateString("en-IN")}</td>
                    <td>
                      <span
                        className={`status-badge ${document.status === "APPROVED" ? "success" : document.status === "REJECTED" || document.status === "QUARANTINED" ? "danger" : "pending"}`}
                      >
                        {document.status}
                      </span>
                    </td>
                    <td>
                      {["APPROVED", "ARCHIVED"].includes(document.status) ? (
                        <a
                          href={"/api/documents/" + document.id + "/download?file=1"}
                          className="button"
                          download
                        >
                          Download
                        </a>
                      ) : (
                        <span>Unavailable</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>
                    <div className="empty-state">
                      <FileCheck2 size={20} />
                      <strong>{query ? "No matching documents" : "No documents yet"}</strong>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
