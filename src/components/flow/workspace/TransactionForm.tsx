"use client";

import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, FileText, Landmark, ReceiptText, Save, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const categories = ["Events & programs", "Operations", "Travel", "Marketing", "Member welfare", "Sponsorship"];
const transactionTypes = ["EXPENSE", "INCOME", "TRANSFER", "ADJUSTMENT"] as const;
type Account = { id: string; name: string; currency: string; isPrimary: boolean };
type Option = { id: string; name: string };

async function errorFor(response: Response, fallback: string) {
  const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return payload?.error?.message ?? fallback;
}

export function TransactionForm() {
  const [amount, setAmount] = useState("0");
  const [type, setType] = useState<(typeof transactionTypes)[number]>("EXPENSE");
  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [vendor, setVendor] = useState("");
  const [transactionDate, setTransactionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState("");
  const [eventId, setEventId] = useState("");
  const [budgetId, setBudgetId] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [events, setEvents] = useState<Option[]>([]);
  const [budgets, setBudgets] = useState<Option[]>([]);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const numericAmount = Number(amount.replace(/,/g, "")) || 0;
  const balance = 248_680 + (type === "INCOME" ? numericAmount : -numericAmount);
  const utilization = Math.min(100, 69 + Math.round((numericAmount / 120_000) * 100));
  const formatted = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(numericAmount);
  const balanceFormatted = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(balance);
  const impact = useMemo(() => type === "INCOME" ? "Increases available treasury" : "Reduces available treasury", [type]);

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/accounts", { cache: "no-store" }), fetch("/api/events", { cache: "no-store" }), fetch("/api/budgets", { cache: "no-store" })])
      .then(async ([accountsResponse, eventsResponse, budgetsResponse]) => {
        if (!active) return;
        const [accountsPayload, eventsPayload, budgetsPayload] = await Promise.all([accountsResponse.json().catch(() => null), eventsResponse.json().catch(() => null), budgetsResponse.json().catch(() => null)]) as [{ data?: Account[] } | null, { data?: Array<{ id: string; name: string }> } | null, { data?: Array<{ id: string; name: string }> } | null];
        const loadedAccounts = accountsResponse.ok ? accountsPayload?.data ?? [] : [];
        setAccounts(loadedAccounts);
        setAccountId(loadedAccounts.find((account) => account.isPrimary)?.id ?? loadedAccounts[0]?.id ?? "");
        setEvents(eventsResponse.ok ? (eventsPayload?.data ?? []).map((event) => ({ id: event.id, name: event.name })) : []);
        setBudgets(budgetsResponse.ok ? (budgetsPayload?.data ?? []).map((budget) => ({ id: budget.id, name: budget.name })) : []);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const save = async (submitForReview: boolean) => {
    setSaving(true);
    setMessage(null);
    try {
      if (!accountId) throw new Error("Select a treasury account before saving.");
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfPayload = await csrfResponse.json().catch(() => null) as { data?: { token?: string } } | null;
      const csrf = csrfPayload?.data?.token;
      if (!csrfResponse.ok || !csrf) throw new Error("Your session could not issue a mutation token.");
      const response = await fetch("/api/transactions", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ accountId, amount, type, category, description, referenceNumber, vendor: vendor || undefined, transactionDate, linkedEventId: eventId || undefined, linkedBudgetId: budgetId || undefined }) });
      if (!response.ok) throw new Error(await errorFor(response, "Transaction could not be created."));
      const payload = await response.json() as { data?: { id?: string } };
      if (submitForReview && payload.data?.id) {
        const transition = await fetch(`/api/transactions/${payload.data.id}`, { method: "PATCH", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ action: "SUBMIT" }) });
        if (!transition.ok) throw new Error(await errorFor(transition, "Draft was created but could not be submitted."));
      }
      setSaved(true);
      setMessage(submitForReview ? "Transaction submitted for policy review." : "Transaction draft saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transaction could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return <main className="transaction-form-page"><header className="workspace-heading"><div><p className="eyebrow">Treasury entry</p><h1>Record a transaction with confidence.</h1><p>Every field feeds the approval workflow, budget controls, and the immutable ledger.</p></div><span className="draft-indicator"><i />{saved ? "Saved to workspace" : "Tenant-scoped draft"}</span></header><div className="transaction-form-layout"><motion.form className="transaction-form-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} onSubmit={(event) => { event.preventDefault(); void save(true); }}><section><div className="form-section-heading"><span>1</span><div><h2>Transaction essentials</h2><p>Tell FLOW what moved and where it belongs.</p></div></div><div className="form-grid two"><label>Transaction type<select value={type} onChange={(event) => setType(event.target.value as (typeof transactionTypes)[number])}>{transactionTypes.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label><label>Treasury account<select required value={accountId} onChange={(event) => setAccountId(event.target.value)}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></label></div><label className="currency-field">Amount<div><span>₹</span><input required min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0.00" aria-label="Amount" /></div></label><div className="form-grid two"><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label>Linked event<select value={eventId} onChange={(event) => setEventId(event.target.value)}><option value="">No linked event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label></div><label>Linked budget<select value={budgetId} onChange={(event) => setBudgetId(event.target.value)}><option value="">No linked budget</option>{budgets.map((budget) => <option key={budget.id} value={budget.id}>{budget.name}</option>)}</select></label></section><section><div className="form-section-heading"><span>2</span><div><h2>Context and evidence</h2><p>Make the financial decision reviewable.</p></div></div><label>Description<textarea required minLength={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this transaction for? Include the vendor, purpose, and approval context." /></label><div className="form-grid two"><label>Payment reference<input required minLength={3} value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} placeholder="UTR, invoice, or receipt number" /></label><label>Transaction date<input required type="date" value={transactionDate} onChange={(event) => setTransactionDate(event.target.value)} /></label></div><label>Vendor<input value={vendor} onChange={(event) => setVendor(event.target.value)} placeholder="Optional vendor or counterparty" /></label><Link className="upload-zone" href="/documents"><FileText size={19} /><span><strong>Attach supporting evidence</strong><small>Upload receipts in the evidence vault after saving.</small></span><ArrowRight size={16} /></Link></section><footer><button className="button" type="button" onClick={() => void save(false)} disabled={saving}><Save size={14} />Save draft</button><button className="button primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Submit for review"} <ArrowRight size={14} /></button>{message ? <span className="form-success" role="status"><ShieldCheck size={14} />{message}</span> : null}</footer></motion.form><aside className="transaction-live-summary"><div className="live-summary-header"><div><p className="eyebrow">Live financial impact</p><h2>{formatted}</h2><p>{impact}</p></div><Landmark size={21} /></div><div className="live-impact-row"><span>Projected balance</span><strong>{balanceFormatted}</strong><small className={type === "INCOME" ? "positive" : "negative"}>{type === "INCOME" ? "+" : "−"}{formatted}</small></div><div className="live-budget-impact"><div><span>Budget impact</span><strong>{category}</strong></div><b>{utilization}%</b><i><span style={{ width: `${utilization}%` }} /></i><small>{utilization >= 80 ? <><AlertCircle size={13} />This request will trigger a budget alert.</> : "Within the current category allocation."}</small></div><div className="live-policy"><ReceiptText size={17} /><span><strong>Approval policy</strong><small>{numericAmount > 25_000 ? "Treasurer, President, and Faculty review" : numericAmount > 5_000 ? "Treasurer and President review" : "Treasurer review"}</small></span></div><div className="live-policy"><ShieldCheck size={17} /><span><strong>Ledger protection</strong><small>Posted changes create a reversal, never an edit.</small></span></div></aside></div></main>;
}
