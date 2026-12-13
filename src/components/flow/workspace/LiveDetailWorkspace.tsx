"use client";
import {CategoryManager,EvidenceList} from "./ClubFiles";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type DetailKind = "transaction" | "budget" | "event" | "sponsorship";
type RecordData = Record<string, unknown>;
type ApiResponse = { data?: RecordData; error?: { message?: string } };
type EventAction = "APPROVE" | "ACTIVATE" | "COMPLETE" | "CANCEL";
type SponsorshipStatus = "PROSPECT" | "NEGOTIATION" | "COMMITTED" | "PARTIAL" | "RECEIVED" | "CLOSED";

const endpoints: Record<DetailKind, string> = { transaction: "/api/transactions/", budget: "/api/budgets/", event: "/api/events/", sponsorship: "/api/sponsorships/" };
const backPaths: Record<DetailKind, string> = { transaction: "/dashboard/transactions", budget: "/dashboard/budgets", event: "/dashboard/events", sponsorship: "/dashboard/sponsorships" };
const labels: Record<DetailKind, string> = { transaction: "Transaction", budget: "Budget", event: "Event", sponsorship: "Sponsorship" };

async function mutationHeaders() {
  const response = await fetch("/api/auth/csrf", { cache: "no-store" });
  const payload = await response.json().catch(() => null) as { data?: { token?: string }; error?: { message?: string } } | null;
  const token = payload?.data?.token;
  if (!response.ok || !token) throw new Error(payload?.error?.message ?? "Your session could not issue a mutation token.");
  return { "content-type": "application/json", "x-csrf-token": token };
}

function value(input: unknown) {
  if (input === null || input === undefined || input === "") return "—";
  if (typeof input === "string" || typeof input === "number" || typeof input === "boolean") return String(input);
  return "";
}
function money(input: unknown) {
  const amount = Number(input);
  return Number.isFinite(amount) ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount) : "—";
}
function date(input: unknown) {
  if (!input) return "—";
  const parsed = new Date(String(input));
  return Number.isNaN(parsed.getTime()) ? "—" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}
function child(record: RecordData, key: string): RecordData {
  const item = record[key];
  return item && typeof item === "object" && !Array.isArray(item) ? item as RecordData : {};
}
function array(record: RecordData, key: string): RecordData[] {
  return Array.isArray(record[key]) ? record[key] as RecordData[] : [];
}
function rowsFor(kind: DetailKind, tab: string, record: RecordData): Array<[string, string]> {
  if (kind === "transaction" && tab === "Overview") {
    const account = child(record, "account");
    const event = child(record, "event");
    const budget = child(record, "budget");
    return [["Description", value(record.description)], ["Amount", money(record.amount)], ["Type", value(record.type)], ["Status", value(record.status)], ["Category", value(record.category)], ["Reference", value(record.referenceNumber)], ["Date", date(record.transactionDate)], ["Account", value(account.name)], ["Event", value(event.name)], ["Budget", value(budget.name)], ["Vendor", value(record.vendor)]];
  }
  if (kind === "transaction" && tab === "Approvals") return array(record, "approvals").map((item, index) => ["Approval " + String(index + 1), value(item.action) + " · " + value(item.approverId) + " · " + date(item.createdAt ?? item.actedAt)] as [string, string]);
  if (kind === "transaction" && tab === "Ledger") return array(record, "ledgerEntries").map((item, index) => ["Entry " + String(index + 1), value(item.entryType) + " · " + money(item.amount) + " · balance " + money(item.balanceAfterEntry ?? item.runningBalance)] as [string, string]);
  if (kind === "budget" && tab === "Overview") return [["Name", value(record.name)], ["Status", value(record.status)], ["Scope", value(record.scope)], ["Allocated", money(record.totalAllocated)], ["Start date", date(record.startDate)], ["End date", date(record.endDate)], ["Last updated", date(record.updatedAt)]];
  if (kind === "budget" && tab === "Categories") return array(record, "categories").map((item) => [value(item.category), "Allocated " + money(item.allocatedAmount) + " · spent " + money(item.spentAmount) + " · remaining " + money(item.remainingAmount)] as [string, string]);
  if (kind === "budget" && tab === "Alerts and changes") return [...array(record, "alerts").map((item) => ["Alert", value(item.alertType) + " · " + date(item.triggeredAt)] as [string, string]), ...array(record, "adjustments").map((item) => ["Adjustment", value(item.reason) + " · " + money(item.oldAmount) + " to " + money(item.newAmount)] as [string, string])];
  if (kind === "event" && tab === "Overview") return [["Name", value(record.name)], ["Status", value(record.status)], ["Location", value(record.location)], ["Start", date(record.startDate)], ["End", date(record.endDate)], ["Description", value(record.description)]];
  if (kind === "event" && tab === "Finances") {
    const summary = child(record, "summary");
    return Object.entries(summary).filter(([key]) => ["budget", "income", "expense", "profitLoss", "variance"].includes(key)).map(([key, amount]) => [key, money(amount)] as [string, string]);
  }
  if (kind === "event" && tab === "Sponsors") return array(record, "sponsorships").map((item) => [value(child(item, "sponsor").name), "Committed " + money(item.committedAmount) + " · received " + money(item.receivedAmount) + " · " + value(item.status)] as [string, string]);
  if (kind === "sponsorship" && tab === "Overview") {
    const sponsor = child(record, "sponsor");
    const event = child(record, "event");
    return [["Sponsor", value(sponsor.name)], ["Company", value(sponsor.company)], ["Contact", value(sponsor.contactPerson ?? sponsor.email)], ["Event", value(event.name)], ["Status", value(record.status)], ["Committed", money(record.committedAmount)], ["Received", money(record.receivedAmount)], ["Pending", money(record.pendingAmount)], ["Expected date", date(record.expectedDate)]];
  }
  if (kind === "sponsorship" && tab === "Installments") return array(record, "installments").map((item, index) => ["Installment " + String(index + 1), money(item.amount) + " · due " + date(item.dueDate) + " · " + value(item.status)] as [string, string]);
  return [];
}

export function LiveDetailWorkspace({ kind, id, permissions=[] }: { kind: DetailKind; id: string;permissions?:string[] }) {
  const tabs = useMemo(() => kind === "transaction" ? ["Overview", "Approvals", "Ledger"] : kind === "budget" ? ["Overview", "Categories", "Alerts and changes"] : kind === "event" ? ["Overview", "Finances", "Sponsors"] : ["Overview", "Installments"], [kind]);
  const [tab, setTab] = useState("Overview");
  const [record, setRecord] = useState<RecordData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adjustmentCategoryId, setAdjustmentCategoryId] = useState("");
  const [adjustmentAmount, setAdjustmentAmount] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [adjustmentMessage, setAdjustmentMessage] = useState("");
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const [eventFailed, setEventFailed] = useState(false);
  const [eventMessage, setEventMessage] = useState("");
  const [savingEventAction, setSavingEventAction] = useState<EventAction | null>(null);
  const [financeBudget, setFinanceBudget] = useState("");
  const [financeIncome, setFinanceIncome] = useState("");
  const [financeExpense, setFinanceExpense] = useState("");
  const [financeFailed,setFinanceFailed]=useState(false);
  const [financeMessage, setFinanceMessage] = useState("");
  const [savingFinance, setSavingFinance] = useState(false);
  const [installmentAmount, setInstallmentAmount] = useState("");
  const [installmentDueDate, setInstallmentDueDate] = useState("");
  const [sponsorshipFailed, setSponsorshipFailed] = useState(false);
  const [sponsorshipMessage, setSponsorshipMessage] = useState("");
  const [savingSponsorship, setSavingSponsorship] = useState(false);
  const [banks,setBanks]=useState<{id:string;name:string}[]>([]);
  const [bank,setBank]=useState("");
  const [receiptRef,setReceiptRef]=useState("");
  useEffect(()=>{if(kind==="sponsorship"&&permissions.includes("transactions:create")) void fetch("/api/accounts").then(r=>r.json()).then(r=>setBanks(r.data??[])).catch(()=>setBanks([]));},[kind,permissions]);
  const [receiptAmount, setReceiptAmount] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id), { cache: "no-store" });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok || !body?.data) throw new Error(body?.error?.message ?? labels[kind] + " could not be loaded.");
      setRecord(body.data);
      if (kind === "event") {
        if("summary" in body.data){
          const response=await fetch("/api/events/"+encodeURIComponent(id)+"/finance",{cache:"no-store"});
          if(!response.ok)throw Error("Event totals unavailable. Please refresh.");
          const totals=await response.json();
          setRecord({...body.data,summary:totals.data.summary});
        }
        const summary = child(body.data, "summary");
        setFinanceBudget(String(summary.budget ?? ""));
        setFinanceIncome(String(summary.income ?? ""));
        setFinanceExpense(String(summary.expense ?? ""));
      }
    } catch (cause) {
      setRecord(null);
      setError(cause instanceof Error ? cause.message : labels[kind] + " could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [id, kind]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  const [submitting,setSubmitting]=useState(false);
  async function submitDraft(){
    if(submitting||!window.confirm("Submit this draft for review?"))return;
    setSubmitting(true);
    try{
      const response=await fetch("/api/transactions/"+encodeURIComponent(id),{method:"PATCH",headers:await mutationHeaders(),body:JSON.stringify({action:"SUBMIT"})});
      if(!response.ok)throw Error("Could not submit this draft. Refresh and check its current status.");
      await load();
    }catch{setError("Could not submit this draft. Refresh and check its current status.")}
    finally{setSubmitting(false)}
  }
  const recordRows = record ? rowsFor(kind, tab, record) : [];
  const categories = record ? array(record, "categories") : [];

  const submitAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (kind !== "budget" || savingAdjustment) return;
    setSavingAdjustment(true);
    setAdjustmentMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id), { method: "PATCH", headers: await mutationHeaders(), body: JSON.stringify({ action: "ADJUST", categoryId: adjustmentCategoryId, newAmount: adjustmentAmount, reason: adjustmentReason }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Budget adjustment could not be saved.");
      setAdjustmentMessage("Budget adjustment saved and added to the audit history.");
      setAdjustmentReason("");
      await load();
    } catch (cause) {
      setAdjustmentMessage(cause instanceof Error ? cause.message : "Budget adjustment could not be saved.");
    } finally {
      setSavingAdjustment(false);
    }
  };

  const transitionEvent = async (action: EventAction) => {
    if (kind !== "event") return;
    if (savingEventAction || (action === "CANCEL" && !window.confirm("Cancel this event? This cannot be undone."))) return;
    setEventFailed(false);
    setSavingEventAction(action);
    setEventMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id), { method: "PATCH", headers: await mutationHeaders(), body: JSON.stringify({ action }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Event status could not be updated.");
      setEventMessage("Event status updated and recorded in the audit history.");
      await load();
    } catch (cause) {
      setEventFailed(true);
      setEventMessage(cause instanceof Error ? cause.message : "Event status could not be updated.");
    } finally {
      setSavingEventAction(null);
    }
  };

  const updateEventFinance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (kind !== "event" || savingFinance) return;
    setFinanceFailed(false);
    setSavingFinance(true);
    setFinanceMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id) + "/finance", { method: "PATCH", headers: await mutationHeaders(), body: JSON.stringify({ budget: financeBudget, income: financeIncome, expense: financeExpense, status: String(record?.status ?? "ACTIVE") }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Event finance could not be saved.");
      setFinanceMessage("Event financial summary saved and audited.");
      await load();
    } catch (cause) {
      setFinanceFailed(true);
      setFinanceMessage(cause instanceof Error ? cause.message : "Event finance could not be saved.");
    } finally {
      setSavingFinance(false);
    }
  };

  const actions: EventAction[] = record?.status === "PLANNING" ? ["APPROVE", "CANCEL"] : record?.status === "APPROVED" ? ["ACTIVATE", "CANCEL"] : record?.status === "ACTIVE" ? ["COMPLETE", "CANCEL"] : [];
  const eventActions=actions.filter(action=>permissions.includes(action==="APPROVE"||action==="ACTIVATE"?"transactions:approve":"events:manage"));
  const sponsorshipActions: SponsorshipStatus[] = record?.status === "PROSPECT" ? ["NEGOTIATION", "CLOSED"] : record?.status === "NEGOTIATION" ? ["COMMITTED", "CLOSED"] : record?.status === "COMMITTED" || record?.status === "PARTIAL" || record?.status === "RECEIVED" ? ["CLOSED"] : [];

  const transitionSponsorship = async (status: SponsorshipStatus) => {
    if (kind !== "sponsorship" || savingSponsorship || (status==="CLOSED" && !window.confirm("Close this sponsorship? No more installments can be added."))) return;
    setSavingSponsorship(true);setSponsorshipFailed(false);
    setSponsorshipMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id), { method: "PATCH", headers: await mutationHeaders(), body: JSON.stringify({ status }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Sponsorship status could not be updated.");
      setSponsorshipMessage("Sponsorship status updated and audited.");
      await load();
    } catch (cause) {
      setSponsorshipFailed(true);setSponsorshipMessage(cause instanceof Error ? cause.message : "Sponsorship status could not be updated.");
    } finally {
      setSavingSponsorship(false);
    }
  };

  const addInstallment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (kind !== "sponsorship" || savingSponsorship || record?.status==="CLOSED") return;
    setSavingSponsorship(true);setSponsorshipFailed(false);
    setSponsorshipMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id) + "/installments", { method: "POST", headers: await mutationHeaders(), body: JSON.stringify({ amount: installmentAmount, dueDate: installmentDueDate }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Installment could not be saved.");
      setInstallmentAmount("");
      setInstallmentDueDate("");
      setSponsorshipMessage("Installment saved and added to the sponsorship schedule.");
      await load();
    } catch (cause) {
      setSponsorshipFailed(true);setSponsorshipMessage(cause instanceof Error ? cause.message : "Installment could not be saved.");
    } finally {
      setSavingSponsorship(false);
    }
  };

  const recordSponsorshipReceipt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (kind !== "sponsorship" || savingSponsorship || record?.status==="CLOSED") return;
    setSavingSponsorship(true);setSponsorshipFailed(false);
    setSponsorshipMessage("");
    try {
      const response = await fetch(endpoints[kind] + encodeURIComponent(id) + "/receipts", { method: "POST", headers: await mutationHeaders(), body: JSON.stringify({ receiptAmount,accountId:bank,referenceNumber:receiptRef }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "Sponsorship receipt could not be recorded.");
      setReceiptAmount("");
      setSponsorshipMessage("Draft saved. Submit it in Transactions for approval before recognizing income.");
      await load();
    } catch (cause) {
      setSponsorshipFailed(true);setSponsorshipMessage(cause instanceof Error ? cause.message : "Sponsorship receipt could not be recorded.");
    } finally {
      setSavingSponsorship(false);
    }
  };

  return <main className="detail-workspace">
    <header className="detail-heading"><Link href={backPaths[kind]}>← Back to {labels[kind].toLowerCase()}s</Link><div><div><p className="eyebrow">{labels[kind]} · {id}</p><h1>{record ? value(record.name ?? record.description) : labels[kind]}</h1><p>{record ? value(record.status) : "Details are loaded from the active workspace."}</p></div>{kind === "transaction" && record ? <div className="detail-amount"><strong>{money(record.amount)}</strong><span className="status-badge neutral">{value(record.status)}</span></div> : null}</div></header>
    {record ? <nav className="detail-tabs" aria-label={labels[kind] + " sections"}>{tabs.map((item) => <button key={item} type="button" className={tab === item ? "active" : ""} aria-pressed={tab===item} onClick={() => setTab(item)}>{item}</button>)}</nav> : null}
    {loading ? <section className="workspace-card dashboard-load-state"><RefreshCw className="portal-spinner" size={17} /> Loading saved record…</section> : null}
    {!loading && error ? <section className="workspace-card" role="alert"><strong>{labels[kind]} could not be loaded</strong><p>{error}</p><button className="button primary" type="button" onClick={() => void load()}>Try again</button></section> : null}
    {!loading && record ? <section className="workspace-card detail-overview"><header><div><h2>{tab}</h2><p>Details for this record.</p></div></header>{recordRows.length ? <dl className="detail-kpi-row">{recordRows.map(([name, item]) => <div key={name}><dt>{name}</dt><dd>{item}</dd></div>)}</dl> : <p>No {tab.toLowerCase()} records are saved for this {labels[kind].toLowerCase()}.</p>}</section> : null}
    {!loading && record && kind === "event" && eventActions.length ? <section className="workspace-card detail-action-card"><header><div><h2>Event governance</h2><p>Move this event through its approved lifecycle with an auditable decision.</p></div></header><div className="detail-action-buttons">{eventActions.map((action) => <button key={action} className={action === "CANCEL" ? "button danger" : "button primary"} type="button" disabled={savingEventAction !== null} onClick={() => void transitionEvent(action)}>{savingEventAction === action ? "Saving…" : action === "APPROVE" ? "Approve event" : action === "ACTIVATE" ? "Activate event" : action === "COMPLETE" ? "Complete event" : "Cancel event"}</button>)}</div></section> : null}
    {sponsorshipMessage && <p role={sponsorshipFailed?"alert":"status"} className="form-note">{sponsorshipMessage}</p>}
    {eventMessage && <p className="form-note" role={eventFailed ? "alert" : "status"}>{eventMessage}</p>}
    {!loading && record && kind === "event" && permissions.includes("events:manage") && record.status!=="CANCELLED" && "summary" in record ? <section className="workspace-card detail-action-card"><header><div><h2>Event snapshot</h2><p>Save a manual snapshot. The Finances tab shows current approved activity.</p></div></header><form onSubmit={updateEventFinance} className="detail-action-form"><label>Budget<input required min="0" step="0.01" inputMode="decimal" value={financeBudget} onChange={(event) => setFinanceBudget(event.target.value)} /></label><label>Income<input required min="0" step="0.01" inputMode="decimal" value={financeIncome} onChange={(event) => setFinanceIncome(event.target.value)} /></label><label>Expense<input required min="0" step="0.01" inputMode="decimal" value={financeExpense} onChange={(event) => setFinanceExpense(event.target.value)} /></label><button className="button primary" type="submit" disabled={savingFinance}>{savingFinance ? "Saving…" : "Save event finance"}</button>{financeMessage ? <p className="form-note" role={financeFailed?"alert":"status"}>{financeMessage}</p> : null}</form></section> : null}
    {!loading && record && kind === "sponsorship" && permissions.includes("sponsorships:manage") ? <section className="workspace-card detail-action-card"><header><div><h2>Sponsorship pipeline</h2><p>Advance the commitment only through an auditable status transition.</p></div></header>{sponsorshipActions.length ? <div className="detail-action-buttons">{sponsorshipActions.map((status) => <button key={status} className={status === "CLOSED" ? "button danger" : "button primary"} type="button" disabled={savingSponsorship} onClick={() => void transitionSponsorship(status)}>{savingSponsorship ? "Saving…" : status === "NEGOTIATION" ? "Move to negotiation" : status === "COMMITTED" ? "Mark committed" : "Close sponsorship"}</button>)}</div> : null}{record.status!=="CLOSED" && <form onSubmit={addInstallment} className="detail-action-form"><h3>Add installment</h3><label>Amount<input required min="0.01" step="0.01" inputMode="decimal" value={installmentAmount} onChange={(event) => setInstallmentAmount(event.target.value)} /></label><label>Due date<input required type="date" value={installmentDueDate} onChange={(event) => setInstallmentDueDate(event.target.value)} /></label><button className="button" type="submit" disabled={savingSponsorship}>{savingSponsorship ? "Saving…" : "Add installment"}</button></form>}</section> : null}
    {!loading && record && kind === "sponsorship" && record.status!=="CLOSED" && permissions.includes("transactions:create") ? <section className="workspace-card detail-action-card"><header><div><h2>Draft a sponsor receipt</h2><p>Receipt amount cannot exceed the committed sponsorship value.</p></div></header><form onSubmit={recordSponsorshipReceipt} className="detail-action-form"><label>Deposit account<select required value={bank} onChange={e=>setBank(e.target.value)}><option value="">Select account</option>{banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Bank reference<input required minLength={8} value={receiptRef} onChange={e=>setReceiptRef(e.target.value)}/></label><label>Receipt amount<input required min="0.01" step="0.01" inputMode="decimal" value={receiptAmount} onChange={(event) => setReceiptAmount(event.target.value)} /></label><button className="button primary" type="submit" disabled={savingSponsorship}>{savingSponsorship ? "Saving…" : "Create draft"}</button></form></section> : null}
    {!loading&&record?.status==="DRAFT"&&kind==="transaction"&&permissions.includes("transactions:create")&&<button className="button primary" disabled={submitting} onClick={()=>void submitDraft()}>{submitting?"Submitting...":"Submit for review"}</button>}
    {!loading && record && kind==="transaction" && <EvidenceList kind="transaction" id={id} key={id}/>}
    {!loading && record && kind==="budget" && record.canManage===true && record.status==="ACTIVE" && <CategoryManager add={record.canAdd===true} id={id} rows={categories} refresh={load}/>}
    {!loading && record && kind === "budget" && record.canAdjust===true && record.status==="ACTIVE" ? <section className="workspace-card detail-action-card"><header><div><h2>Adjust allocation</h2><p>Approved reallocations preserve spend history and record the reason.</p></div></header><form onSubmit={submitAdjustment} className="detail-action-form"><label>Category<select required value={adjustmentCategoryId} onChange={(event) => { const categoryId = event.target.value; setAdjustmentCategoryId(categoryId); const selected = categories.find((item) => item.id === categoryId); setAdjustmentAmount(selected ? String(selected.allocatedAmount ?? "") : ""); }}><option value="">Select a category</option>{categories.map((category) => <option key={String(category.id)} value={String(category.id)}>{value(category.category)}</option>)}</select></label><label>New allocation<input required min="0.01" step="0.01" inputMode="decimal" value={adjustmentAmount} onChange={(event) => setAdjustmentAmount(event.target.value)} /></label><label>Reason<textarea required minLength={3} maxLength={1000} value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} placeholder="Explain the approved reallocation…" /></label><button className="button primary" type="submit" disabled={savingAdjustment || !categories.length}>{savingAdjustment ? "Saving…" : "Save approved adjustment"}</button>{adjustmentMessage ? <p className="form-note" role="status">{adjustmentMessage}</p> : null}</form></section> : null}
  </main>;
}
