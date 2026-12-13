"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
type Snapshot = { values: Record<string, string | null>; membershipId: string; updatedAt: string };
export function SettingsEditor({
  club = false,
  onSave,
}: {
  club?: boolean;
  onSave?: (values: Snapshot["values"]) => void;
}) {
  const url = "/api/workspace-settings?kind=" + (club ? "club" : "profile");
  const router = useRouter();
  const [snapshot, set] = useState<Snapshot>(),
    [editing, edit] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [message, show] = useState("");
  const locked = useRef(false);
  const label = club ? "club details" : "profile";
  const fields = club
    ? [
        ["name", "Club name"],
        ["contactEmail", "Contact email"],
        ["contactPhone", "Contact phone"],
        ["description", "Description"],
      ]
    : [
        ["name", "Full name"],
        ["phone", "Phone number"],
      ];
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set((await r.json()).data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("Settings unavailable. Reload this page to try again.");
      });
    return () => controller.abort();
  }, [url]);
  async function save(form: HTMLFormElement) {
    if (locked.current || !snapshot) return;
    const values = Object.fromEntries(new FormData(form));
    locked.current = true;
    wait(true);
    fail("");
    show("");
    try {
      const token = (await (await fetch("/api/auth/csrf", { cache: "no-store" })).json()).data
        ?.token;
      if (!token) throw Error();
      const r = await fetch(url, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": token },
        body: JSON.stringify({ ...snapshot, values }),
      });
      const body = await r.json();
      if (!r.ok) {
        fail(
          r.status === 409
            ? "Settings changed. Reload before saving."
            : body.error?.message || "Check the entered details.",
        );
        return;
      }
      set(body.data);
      onSave?.(body.data.values);
      edit(false);
      show("Changes saved.");
      router.refresh();
    } catch {
      fail("Save could not be confirmed. Reload to check the latest values.");
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  return (
    <section className="workspace-card">
      <h2>{club ? "Club details" : "Personal details"}</h2>
      {error && <p role="alert">{error}</p>}
      {!snapshot && !error && <p role="status">Loading settings...</p>}
      {message && <p role="status">{message}</p>}
      {snapshot &&
        (editing ? (
          <form
            className="club-line"
            onSubmit={(e) => {
              e.preventDefault();
              void save(e.currentTarget);
            }}
          >
            {fields.map(([key, title]) => (
              <label key={key}>
                {title}
                {key === "description" ? (
                  <textarea
                    name={key}
                    disabled={busy}
                    maxLength={800}
                    defaultValue={snapshot.values[key] ?? ""}
                  />
                ) : (
                  <input
                    name={key}
                    type={key === "contactEmail" ? "email" : key === "name" ? "text" : "tel"}
                    disabled={busy}
                    minLength={key === "name" ? 2 : undefined}
                    maxLength={key === "name" ? 100 : key === "contactEmail" ? 254 : 24}
                    required={key === "name" || key === "contactEmail"}
                    defaultValue={snapshot.values[key] ?? ""}
                  />
                )}
              </label>
            ))}
            <button className="button primary" type="submit" disabled={busy}>
              {busy ? "Saving..." : "Save changes"}
            </button>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => {
                edit(false);
                fail("");
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            {club && (
              <dl className="profile-details">
                {fields.map(([key, title]) => (
                  <div key={key}>
                    <dt>{title}</dt>
                    <dd>{snapshot.values[key] || "Not provided"}</dd>
                  </div>
                ))}
              </dl>
            )}
            <button
              className="button"
              type="button"
              onClick={() => {
                edit(true);
                show("");
              }}
            >
              Edit {label}
            </button>
          </>
        ))}
    </section>
  );
}
