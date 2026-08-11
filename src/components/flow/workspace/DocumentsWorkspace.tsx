"use client";

import { FileCheck2, FileUp, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

type DocumentRow = { id: string; fileName: string; mimeType: string; fileSize: number; documentType: string; status: string; createdAt: string; tags?: string[] };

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

export function DocumentsWorkspace() {
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/documents?search=${encodeURIComponent(query)}`, { cache: "no-store" });
    if (!response.ok) { setMessage("Documents are unavailable until the workspace session is ready."); return; }
    const body = await response.json() as { data?: DocumentRow[] };
    setDocuments(body.data ?? []);
  }, [query]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const counts = useMemo(() => ({ total: documents.length, approved: documents.filter((document) => ["APPROVED", "ARCHIVED"].includes(document.status)).length, scanning: documents.filter((document) => ["SCANNING", "UPLOADING"].includes(document.status)).length }), [documents]);

  async function upload(file: File) {
    setUploading(true); setMessage("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrf = csrfResponse.ok ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token : undefined;
      if (!csrf) throw new Error("Your session could not issue an upload token.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller.");
      if (!await validateMagicBytes(file)) throw new Error("The file contents do not match its declared type.");
      const fileHash = await sha256(file);
      const response = await fetch("/api/documents", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ fileName: file.name, mimeType: file.type, fileSize: file.size, fileHash, documentType: file.name.toLowerCase().includes("receipt") ? "RECEIPT" : "GENERAL", tags: ["workspace-upload"] }) });
      const registered = await response.json() as { data?: { id?: string }; error?: { message?: string } };
      if (!response.ok || !registered.data?.id) throw new Error(registered.error?.message ?? "Document upload could not be registered.");
      const signedResponse = await fetch(`/api/documents/${registered.data.id}/upload`, { method: "POST", headers: { "x-csrf-token": csrf } });
      const signed = await signedResponse.json() as { data?: { uploadUrl?: string; headers?: Record<string, string> }; error?: { message?: string } };
      if (!signedResponse.ok || !signed.data?.uploadUrl) throw new Error(signed.error?.message ?? "Object storage is not ready for uploads.");
      const stored = await fetch(signed.data.uploadUrl, { method: "PUT", headers: signed.data.headers, body: file });
      if (!stored.ok) throw new Error("Object storage rejected this file.");
      const complete = await fetch(`/api/documents/${registered.data.id}/upload`, { method: "PATCH", headers: { "x-csrf-token": csrf } });
      if (!complete.ok) throw new Error("The document was stored but could not enter the scan queue.");
      setMessage("Upload complete. Security scanning and receipt intelligence are now queued.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload could not be completed.");
    } finally {
      setUploading(false);
    }
  }

  return <main className="workspace-page"><header className="workspace-heading"><div><p className="eyebrow">Evidence vault</p><h1>Documents that stay attached to the decision.</h1><p>Upload receipts, invoices, contracts, and verification files with tenant-scoped access and a visible scan trail.</p></div><label className="button primary"><FileUp size={15} />{uploading ? "Registering…" : "Upload document"}<input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.currentTarget.value = ""; }} /></label></header><section className="metric-grid"><article className="metric-card blue"><span>Documents</span><strong>{counts.total}</strong><small>Tenant workspace records</small></article><article className="metric-card emerald"><span>Verified</span><strong>{counts.approved}</strong><small>Approved or archived</small></article><article className="metric-card amber"><span>Scanning</span><strong>{counts.scanning}</strong><small>Virus scan and OCR queue</small></article><article className="metric-card rose"><span>Access model</span><strong>Scoped</strong><small>Every view and download logged</small></article></section><section className="workspace-card table-card"><div className="workspace-card-header table-card-header"><div><h2>Evidence register</h2><p>Document lifecycle, retention, and access state</p></div><button className="quiet-button" type="button" onClick={() => void load()}><RefreshCw size={14} />Refresh</button></div><div className="filter-bar"><label><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search file names…" /></label></div>{message ? <p className="form-note">{message}</p> : null}<div className="data-table-wrap"><table className="data-table"><thead><tr><th>Document</th><th>Type</th><th>Size</th><th>Uploaded</th><th>Status</th><th>Controls</th></tr></thead><tbody>{documents.length ? documents.map((document) => <tr key={document.id}><td><strong>{document.fileName}</strong><small>{document.mimeType}</small></td><td>{document.documentType}</td><td>{formatBytes(document.fileSize)}</td><td>{new Date(document.createdAt).toLocaleDateString("en-IN")}</td><td><span className={`status-badge ${document.status === "APPROVED" ? "success" : document.status === "REJECTED" || document.status === "QUARANTINED" ? "danger" : "pending"}`}>{document.status}</span></td><td><span className="table-control-note"><ShieldCheck size={13} />Logged access</span></td></tr>) : <tr><td colSpan={6}><div className="empty-state"><FileCheck2 size={20} /><strong>No documents yet</strong><span>Upload a supporting file to start its scan and review pipeline.</span></div></td></tr>}</tbody></table></div></section></main>;
}
