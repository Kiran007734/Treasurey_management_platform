"use client";
import {EvidenceInput} from "./ClubFiles";

import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, FileText, UploadCloud } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type CreateKind = "budget" | "event" | "reimbursement" | "sponsorship" | "member";
type Option = { id: string; name?: string; email?: string; user?: { name?: string; email?: string } };
const configs: Record<CreateKind, { eyebrow: string; title: string; description: string; fields: Array<{ key: string; label: string; type?: string; placeholder?: string }>; sideTitle: string; sideDetail: string; endpoint: string }> = {
  budget: { eyebrow: "Financial planning", title: "Create a budget", description: "Set an intentional allocation before the first rupee is committed.", fields: [{ key: "name", label: "Budget name" }, { key: "totalAllocated", label: "Total allocation", type: "number" }, { key: "startDate", label: "Start date", type: "date" }, { key: "endDate", label: "End date", type: "date" }], sideTitle: "Budget guardrails", sideDetail: "FLOW will alert owners at 80% utilization and block policy-defined overruns.", endpoint: "/api/budgets" },
  event: { eyebrow: "Event finance", title: "Plan a new event", description: "Create the financial workspace that connects commitments, sponsors, and settlement.", fields: [{ key: "name", label: "Event name" }, { key: "startDate", label: "Start date", type: "date" }, { key: "endDate", label: "End date", type: "date" }, { key: "location", label: "Location" }], sideTitle: "Event controls", sideDetail: "Every event can carry its own budgets, sponsorship receipts, and reimbursement evidence.", endpoint: "/api/events" },
  reimbursement: { eyebrow: "Member operations", title: "Submit a reimbursement", description: "Capture the claim, evidence, and policy context for a fast approval.", fields: [{ key: "memberId", label: "Claimant", type: "option" }, { key: "amount", label: "Amount", type: "number" }, { key: "category", label: "Category", placeholder: "Travel, supplies, software" }, { key: "description", label: "Claim description" }, { key: "expenseDate", label: "Expense date", type: "date" }], sideTitle: "Before you submit", sideDetail: "Attach a receipt and explain the business purpose so the next approver has complete context.", endpoint: "/api/reimbursements" },
  sponsorship: { eyebrow: "Partner CRM", title: "Add a sponsorship", description: "Turn a partner commitment into a visible collection plan.", fields: [{ key: "sponsorId", label: "Sponsor", type: "option" }, { key: "committedAmount", label: "Committed amount", type: "number" }, { key: "expectedDate", label: "Collection date", type: "date" }], sideTitle: "Collection controls", sideDetail: "Installments and receipts will be tracked against the linked event and sponsor health.", endpoint: "/api/sponsorships" },
  member: { eyebrow: "Organization directory", title: "Invite a member", description: "Give the right person the right access, with a clear role boundary.", fields: [{ key: "email", label: "Member email", type: "email", placeholder: "name@example.org" }, { key: "role", label: "Role", type: "role" }], sideTitle: "Access by default", sideDetail: "New members start with the minimum role needed and can be reviewed during handover.", endpoint: "/api/members" },
};

async function responseError(response: Response, fallback: string) {
  const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return payload?.error?.message ?? fallback;
}

export function CreateWorkspaceRecord({ kind }: { kind: CreateKind }) {
  const config = configs[kind];
  const [values, setValues] = useState<Record<string, string>>(() => {
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + 30);
    return { startDate: today.toISOString().slice(0, 10), endDate: endDate.toISOString().slice(0, 10), expenseDate: today.toISOString().slice(0, 10) };
  });
  const [message, setMessage] = useState<string | null>(null);
  const [events,setEvents]=useState<Option[]>([]);
  useEffect(()=>{if(kind==="reimbursement")void fetch("/api/events").then(r=>r.json()).then(b=>{if(!b.data)throw Error();setEvents(b.data)}).catch(()=>setMessage("Could not load events. Retry before submitting an event expense."))},[kind]);
  const [options, setOptions] = useState<Option[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [evidenceIds,change]=useState<string[]>([]),[uploading,busy]=useState(false);
  const [saving, setSaving] = useState(false);
  const backHref = `/dashboard/${kind === "member" ? "members" : kind === "budget" ? "budgets" : kind === "event" ? "events" : kind === "reimbursement" ? "reimbursements" : "sponsorships"}`;

  useEffect(() => {
    const source = kind === "reimbursement" ? "/api/members" : kind === "sponsorship" ? "/api/sponsors" : null;
    if (!source) return;
    fetch(source, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((payload: { data?: Option[] } | null) => {
      const nextOptions = (payload?.data ?? []).map((option) => ({ ...option, name: option.name ?? option.user?.name, email: option.email ?? option.user?.email }));
      setOptions(nextOptions);
      if (kind === "reimbursement" && nextOptions.length === 1) setValues((current) => current.memberId ? current : { ...current, memberId: nextOptions[0].id });
    }).catch(() => undefined);
  }, [kind]);

  const optionLabel = useMemo(() => new Map(options.map((option) => [option.id, option.name ?? option.email ?? option.id])), [options]);
  const setValue = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const payloadForKind = () => {
    if (kind === "budget") return { name: values.name, totalAllocated: values.totalAllocated, startDate: values.startDate, endDate: values.endDate, scope: "CUSTOM", categories: [{ category: values.categoryName||"General", allocatedAmount: values.totalAllocated }] };
    if (kind === "event") return { name: values.name, startDate: values.startDate, endDate: values.endDate, location: values.location, description: values.description };
    if (kind === "reimbursement") return { memberId: values.memberId, amount: values.amount, category: values.category, description: values.description, expenseDate: values.expenseDate, evidenceIds,eventId:values.eventId||undefined };
    if (kind === "sponsorship") return { sponsorId: values.sponsorId, committedAmount: values.committedAmount, expectedDate: values.expectedDate };
    return { email: values.email, role: values.role || "MEMBER" };
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || uploading) return;
    setSaving(true);
    setMessage(null);
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfPayload = await csrfResponse.json().catch(() => null) as { data?: { token?: string } } | null;
      const csrf = csrfPayload?.data?.token;
      if (!csrfResponse.ok || !csrf) throw new Error("Your session could not issue a mutation token.");
      const response = await fetch(config.endpoint, { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(payloadForKind()) });
      if (!response.ok) throw new Error(await responseError(response, `${config.title} could not be saved.`));
      setSubmitted(true);
      setMessage(`${config.title} saved to the workspace.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `${config.title} could not be saved.`);
    } finally {
      setSaving(false);
    }
  };

  return <main className="transaction-form-page workspace-create-page"><Link className="detail-heading-back" href={backHref}><ArrowLeft size={13} /> Back to workspace</Link><header className="workspace-heading"><div><p className="eyebrow">{config.eyebrow}</p><h1>{submitted ? "Ready for the next workflow step." : config.title}</h1><p>{submitted ? message : config.description}</p></div><span className="draft-indicator"><i />{submitted ? "Saved to workspace" : "Validated on submit"}</span></header>{submitted ? <section className="workspace-create-success"><CheckCircle2 size={23} /><h2>{config.title} saved</h2><p>The record is now tenant-scoped and available in the workspace workflow.</p><Link className="button primary" href={backHref}>Return to workspace <ArrowRight size={14} /></Link></section> : <div className="transaction-form-layout"><form className="transaction-form-card" onSubmit={submit}><section><div className="form-section-heading"><span>01</span><div><h2>Record details</h2><p>Keep the core information precise and easy to audit.</p></div></div><div className="form-grid two">{config.fields.map((field) => <label key={field.key}>{field.label}{field.type === "option" ? <select required value={values[field.key] ?? ""} onChange={(event) => setValue(field.key, event.target.value)}><option value="">Select {field.label.toLowerCase()}</option>{options.map((option) => <option key={option.id} value={option.id}>{optionLabel.get(option.id)}</option>)}</select> : field.type === "role" ? <select required value={values[field.key] ?? "MEMBER"} onChange={(event) => setValue(field.key, event.target.value)}><option value="MEMBER">Member</option><option value="SECRETARY">Secretary</option><option value="TREASURER">Treasurer</option><option value="PRESIDENT">President</option><option value="FACULTY_COORDINATOR">Faculty coordinator</option><option value="CLUB_ADMIN">Club admin</option></select> : <input required step={field.type==="number"?"0.01":undefined} min={field.type==="number"?"0.01":undefined} value={values[field.key] ?? ""} onChange={(event) => setValue(field.key, event.target.value)} placeholder={field.placeholder ?? `Enter ${field.label.toLowerCase()}`} type={field.type === "option" || field.type === "role" ? "text" : field.type ?? "text"} />}</label>)}</div></section><section><div className="form-section-heading"><span>02</span><div><h2>Evidence and context</h2><p>Give reviewers enough context to make a confident decision.</p></div></div><label className="workspace-create-textarea">Notes<textarea value={values.notes ?? ""} onChange={(event) => setValue("notes", event.target.value)} placeholder="Add context for the next reviewer..." /></label>{kind==="reimbursement"?<><label>Club event<select value={values.eventId??""} onChange={e=>setValue("eventId",e.target.value)}><option value="">No linked event</option>{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><EvidenceInput change={change} busy={busy} disabled={saving}/></>:kind==="budget"?<label>Initial category<input required defaultValue="General" onChange={e=>setValue("categoryName",e.target.value)}/></label>:<Link className="upload-zone" href="/dashboard/documents"><UploadCloud size={17} /><span><strong>Attach supporting evidence</strong><small>Upload files in the evidence vault after saving.</small></span><FileText size={14} /></Link>}</section><footer><Link className="button" href={backHref}>Cancel</Link><button className="button primary" type="submit" disabled={saving||uploading}>{saving ? "Saving…" : "Save to workspace"} <ArrowRight size={14} /></button></footer>{message ? <p className="form-note" role="alert">{message}</p> : null}</form><aside className="transaction-live-summary"><div className="live-summary-header"><div><p className="eyebrow">Review preview</p><h2>{config.sideTitle}</h2><p>{config.sideDetail}</p></div></div><div className="live-impact-row"><span>Workflow</span><strong>{kind === "member" ? "Invite review" : "Policy review"}</strong><small className="positive"><CheckCircle2 size={11} /> Server validation runs on submit</small></div><div className="live-policy"><CheckCircle2 size={16} /><span><strong>Protected workspace</strong><small>All changes are captured in the tenant audit history.</small></span></div></aside></div>}</main>;
}
