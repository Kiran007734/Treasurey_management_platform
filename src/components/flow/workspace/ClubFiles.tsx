"use client";
import { useState, useEffect, type FormEvent } from "react";

export async function send(
  path: string,
  body: unknown,
  method = "POST",
  extra: Record<string, string> = {},
) {
  const token = (await (await fetch("/api/auth/csrf", { cache: "no-store" })).json()).data.token;
  const r = await fetch(path, {
    method,
    headers: { "content-type": "application/json", "x-csrf-token": token, ...extra },
    body: JSON.stringify(body),
  });
  const b = await r.json();
  if (!r.ok) throw Error(b.error?.message || "Unable to save changes.");
  return b.data;
}
type Upload = { id: string; fileName: string };
export function EvidenceInput({
  change,
  busy,
  disabled = false,
}: {
  change: (ids: string[]) => void;
  busy: (value: boolean) => void;
  disabled?: boolean;
}) {
  const [files, set] = useState<Upload[]>([]),
    [progress, show] = useState(""),
    [error, warn] = useState("");
  function update(rows: Upload[]) {
    set(rows);
    change(rows.map((f) => f.id));
  }
  async function upload(batch: File[]) {
    if (!batch.length) return;
    busy(true);
    warn("");
    const next = [...files];
    try {
      if (next.length + batch.length > 5) throw Error("Choose up to five attachments.");
      const token = (await (await fetch("/api/auth/csrf")).json()).data.token;
      for (const file of batch) {
        if (
          !file.size ||
          file.size > 10000000 ||
          !["image/png", "image/jpeg", "application/pdf"].includes(file.type)
        )
          throw Error("Select PDF, JPEG or PNG files up to 10 MB.");
        show("Uploading " + file.name);
        const result = await new Promise<Upload>((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open("POST", "/api/evidence");
          x.setRequestHeader("x-csrf-token", token);
          x.setRequestHeader("x-file-name", encodeURIComponent(file.name));
          x.setRequestHeader("content-type", file.type);
          x.responseType = "json";
          x.upload.onprogress = (e) =>
            show(
              e.loaded === e.total
                ? "Checking " + file.name
                : "Uploading " + Math.round((100 * e.loaded) / e.total) + "%",
            );
          x.onload = () =>
            x.status === 201
              ? resolve(x.response.data)
              : reject(Error(x.response?.error?.message || "Upload failed."));
          x.onerror = () => reject(Error("Connection lost during upload."));
          x.send(file);
        });
        next.push(result);
        update([...next]);
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      show("");
      busy(false);
    }
  }
  return (
    <div className="club-files">
      <label>
        Receipts and invoices
        <input
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png"
          disabled={disabled || !!progress}
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>
      <small>Up to 5 private files, 10 MB each. PDF, JPG or PNG.</small>
      <div role="status">{progress}</div>
      {error && <p role="alert">{error}</p>}
      {files.map((f) => (
        <div key={f.id}>
          Uploaded {f.fileName}{" "}
          <button
            type="button"
            disabled={disabled || !!progress}
            onClick={() => update(files.filter((v) => v.id !== f.id))}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
export function EvidenceList({ kind, id }: { kind: "transaction" | "reimbursement"; id: string }) {
  const [data, set] = useState<{ files: Upload[]; editable: boolean }>(),
    [revision, reload] = useState(0),
    [error, warn] = useState("");
  const [ids, change] = useState<string[]>([]),
    [saving, busy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/evidence?" + kind + "Id=" + id)
      .then((r) => r.json())
      .then((b) => {
        if (live) {
          if (b.data) set(b.data);
          else warn("Attachments unavailable for this record.");
        }
      })
      .catch(() => {
        if (live) warn("Cannot load files.");
      });
    return () => {
      live = false;
    };
  }, [kind, id, revision]);
  return (
    <section className="club-files">
      <h3>Receipts and invoices</h3>
      {data?.files.map((f) => (
        <div key={f.id}>
          {f.fileName}{" "}
          <a href={"/api/evidence/" + f.id} target="_blank" rel="noopener noreferrer">
            View
          </a>{" "}
          <a href={"/api/evidence/" + f.id + "?download"}>Download</a>
        </div>
      ))}
      {data && !data.files.length && <small>No files attached.</small>}
      {data?.editable && data.files.length < 5 && (
        <>
          <EvidenceInput key={revision} busy={busy} change={change} disabled={saving} />
          <button
            className="button"
            disabled={saving || !ids.length}
            onClick={async () => {
              busy(true);
              try {
                await send("/api/evidence", { ids, transactionId: id }, "PATCH");
                change([]);
                reload((v) => v + 1);
                warn("");
              } catch (e) {
                warn((e as Error).message);
              } finally {
                busy(false);
              }
            }}
          >
            Save attachments
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function CategoryManager({
  id,
  rows,
  refresh,
  add,
}: {
  add: boolean;
  id: string;
  rows: Record<string, unknown>[];
  refresh: () => Promise<void>;
}) {
  const [failed, setFailed] = useState(false);
  const [message, set] = useState(""),
    [saving, busy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>, row?: Record<string, unknown>) {
    e.preventDefault();
    if (saving) return;
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (
      !confirm(
        row
          ? row.active && !values.active
            ? "Deactivate this category for future spending?"
            : "Save changes to this category?"
          : "Add this allocation to the budget total?",
      )
    )
      return;
    busy(true);
    setFailed(false);
    set("");
    try {
      await send(
        "/api/budgets/" + id,
        row
          ? {
              action: "EDIT",
              categoryId: row.id,
              category: values.category,
              active: values.active === "on",
            }
          : { action: "ADD", ...values },
        "PATCH",
      );
      await refresh();
      if (!row) form.reset();
      set("Category saved.");
    } catch (e) {
      setFailed(true);
      set((e as Error).message);
    } finally {
      busy(false);
    }
  }
  return (
    <section className="workspace-card club-files">
      <h2>Budget categories</h2>
      <p>
        Deactivate a category to stop new spending. Its history and allocation stay on the budget.
      </p>
      {rows.map((row) => (
        <form
          className="club-line"
          key={String(row.id) + String(row.active) + String(row.category)}
          onSubmit={(e) => save(e, row)}
        >
          <label>
            Category name
            <input name="category" required defaultValue={String(row.category)} />
          </label>
          <label>
            <input type="checkbox" name="active" defaultChecked={!!row.active} /> Active
          </label>
          <button className="button" disabled={saving}>
            Save category
          </button>
        </form>
      ))}
      {add && (
        <form className="club-line" onSubmit={(e) => save(e)}>
          <label>
            New category
            <input name="category" required />
          </label>
          <label>
            Additional allocation
            <input name="amount" type="number" step=".01" min=".01" required />
          </label>
          <button className="button" disabled={saving}>
            Add category
          </button>
        </form>
      )}
      <p role={failed ? "alert" : "status"}>{message}</p>
    </section>
  );
}
