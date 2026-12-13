"use client";
import {EvidenceInput} from "./ClubFiles";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Landmark, ReceiptText, Save, ShieldCheck } from "lucide-react";

import { useEffect, useMemo, useRef, useState } from "react";

const categories = ["Events & programs", "Operations", "Travel", "Marketing", "Member welfare", "Sponsorship"];
const transactionTypes = ["EXPENSE", "INCOME", "TRANSFER", "SPONSORSHIP_RECEIPT", "REIMBURSEMENT_PAYMENT", "MEMBERSHIP_COLLECTION", "PRIZE_DISBURSEMENT", "VENDOR_PAYMENT", "TRAVEL_ADVANCE"] as const;
type Account = { id: string; name: string; currency: string; isPrimary: boolean };
type Option = { id: string; name: string;status?:string; categories?:{category:string;active:boolean}[] };
type ApiBody<T> = { data?: T; error?: { message?: string } };

async function readError(response: Response, fallback: string) {
  const payload = await response.json().catch(() => null) as ApiBody<unknown> | null;
  return payload?.error?.message ?? fallback;
}

export function TransactionForm({initialClaim=""}:{initialClaim?:string}) {
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<(typeof transactionTypes)[number]>(initialClaim?"REIMBURSEMENT_PAYMENT":"EXPENSE");
  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [vendor, setVendor] = useState("");
  const [transactionDate, setTransactionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState<string | null>(null);
  const [eventId, setEventId] = useState("");
  const [claimId,setClaim]=useState("");
  const [pledge,setPledge]=useState("");
  const [claims,setClaims]=useState<{id:string;status:string;description:string;amount:string}[]>([]);
  const [pledges,setPledges]=useState<{id:string;sponsor:{name:string};pendingAmount:string;eventId:string|null}[]>([]);
  useEffect(()=>{
    const ctrl=new AbortController();
    const url=type==="REIMBURSEMENT_PAYMENT"?"/api/reimbursements":type==="SPONSORSHIP_RECEIPT"?"/api/sponsorships":null;
    if(url) void fetch(url,{signal:ctrl.signal}).then(r=>r.json()).then(body=>{
      if(!ctrl.signal.aborted){
        if(type==="REIMBURSEMENT_PAYMENT"){
 setClaims(body.data??[]);
 const selected=body.data?.find((r:{id:string;status:string})=>r.id===initialClaim&&r.status==="APPROVED");
 if(selected){setClaim(selected.id);setAmount(selected.amount);setDescription(selected.description);setEventId(selected.eventId??"")}
 else if(initialClaim)setMessage("This claim is unavailable or no longer approved.");
 }
        else setPledges(body.data??[]);
      }
    }).catch(()=>{if(!ctrl.signal.aborted)setMessage("Unable to load payment sources.");});
    return ()=>ctrl.abort();
  },[type,initialClaim]);
  const [destination,setDestination]=useState("");
  const [accountId, setAccountId] = useState("");
  const [budgetId, setBudgetId] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [events, setEvents] = useState<Option[]>([]);
  const [budgets, setBudgets] = useState<Option[]>([]);
  const [saved, setSaved] = useState(false);
 const [recordId,setRecordId]=useState("");
  const [evidenceIds,change]=useState<string[]>([]),[uploading,busy]=useState(false);
  const [saving, setSaving] = useState(false);
  const idempotency = useRef<{ payload: string; key: string } | null>(null);
  const [whole,fraction=""]=amount.replace(/,/g,"").split(".");
  const numericAmount=/^\d+$/.test(whole) && /^\d{0,2}$/.test(fraction)?BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0")):0n;
  const formatted="INR "+(numericAmount/100n).toLocaleString("en-IN")+"."+String(numericAmount%100n).padStart(2,"0");
  const impact = useMemo(() => ["INCOME","MEMBERSHIP_COLLECTION","SPONSORSHIP_RECEIPT"].includes(type) ? "Adds to club funds after approval." : type==="TRANSFER"?"Moves funds between club accounts without changing the total.":"Reduces the account balance after approval.",[type]);
  const approvalSummary = numericAmount > 2500000n ? "Treasurer, President, and Faculty review" : numericAmount > 500000n ? "Treasurer and President review" : "Treasurer review";

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/accounts", { cache: "no-store" }),
      fetch("/api/events", { cache: "no-store" }),
      fetch("/api/budgets", { cache: "no-store" }),
    ]).then(async ([accountResponse, eventResponse, budgetResponse]) => {
      const [accountBody, eventBody, budgetBody] = await Promise.all([
        accountResponse.json().catch(() => null) as Promise<ApiBody<Account[]> | null>,
        eventResponse.json().catch(() => null) as Promise<ApiBody<Option[]> | null>,
        budgetResponse.json().catch(() => null) as Promise<ApiBody<Option[]> | null>,
      ]);
      if (!active) return;
      const accountOptions = accountResponse.ok ? accountBody?.data ?? [] : [];
      setAccounts(accountOptions);
      setAccountId(accountOptions.find((account) => account.isPrimary)?.id ?? accountOptions[0]?.id ?? "");
      setEvents(eventResponse.ok ? eventBody?.data ?? [] : []);
      setBudgets(budgetResponse.ok ? budgetBody?.data ?? [] : []);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const save = async (submitForReview: boolean) => {
    if(uploading||saved||saving)return;
    setSaving(true);
    setMessage(null);
    try {
      if (!accountId) throw new Error("Select an active treasury account before saving.");
      if(type==="REIMBURSEMENT_PAYMENT"&&!claimId)throw Error("Select an approved claim.");
      if(type==="SPONSORSHIP_RECEIPT"&&!pledge)throw Error("Select a sponsor commitment.");
      const body = { evidenceIds,accountId,claimId:type==="REIMBURSEMENT_PAYMENT"?claimId:undefined,
        linkedSponsorshipId:type==="SPONSORSHIP_RECEIPT"?pledge:undefined, destinationId:type==="TRANSFER"?destination:undefined, correctsId:new URLSearchParams(window.location.search).get("corrects")||undefined, amount, type, category, description, referenceNumber, vendor: vendor || undefined, transactionDate, linkedEventId: eventId || undefined, linkedBudgetId: budgetId || undefined };
      const serialized = JSON.stringify(body);
      if (idempotency.current?.payload !== serialized) idempotency.current = { payload: serialized, key: crypto.randomUUID() };
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfBody = await csrfResponse.json().catch(() => null) as ApiBody<{ token?: string }> | null;
      const csrf = csrfBody?.data?.token;
      if (!csrfResponse.ok || !csrf) throw new Error("Your session could not issue a mutation token.");
      const response = await fetch("/api/transactions", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf, "Idempotency-Key": idempotency.current.key },
        body: serialized,
      });
      if (!response.ok) throw new Error(await readError(response, "Transaction could not be created."));
      const created = await response.json() as ApiBody<{ id?: string; status?: string }>;
      if(created.data?.id)setRecordId(created.data.id);
      if (submitForReview && created.data?.id && created.data.status === "DRAFT") {
        const transition = await fetch("/api/transactions/" + created.data.id, {
          method: "PATCH",
          headers: { "content-type": "application/json", "x-csrf-token": csrf },
          body: JSON.stringify({ action: "SUBMIT" }),
        });
        if (!transition.ok) throw new Error(await readError(transition, "Draft was created but could not be submitted."));
      }
      setSaved(true);
      setMessage(submitForReview ? "Transaction submitted for policy review." : "Transaction draft saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transaction could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="transaction-form-page">
      <header className="workspace-heading"><div><p className="eyebrow">Club finances</p><h1>Record a transaction</h1><p>Choose the club account and add a receipt or reference for review.</p></div><span className="draft-indicator"><i />{saved ? "Saved to workspace" : "Club draft"}</span></header>
      <div className="transaction-form-layout">
        <motion.form className="transaction-form-card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} onSubmit={(event) => { event.preventDefault(); void save(true); }}>
          <section><div className="form-section-heading"><span>1</span><div><h2>Transaction essentials</h2><p>Tell FLOW what moved and where it belongs.</p></div></div>
            <div className="form-grid two">
              <label>Transaction type<select value={type} onChange={(event) => setType(event.target.value as (typeof transactionTypes)[number])}>{transactionTypes.map((value) => <option key={value} value={value}>{value==="MEMBERSHIP_COLLECTION"?"Member contribution":value==="SPONSORSHIP_RECEIPT"?"Sponsorship income":value.replaceAll("_", " ").toLowerCase()}</option>)}</select></label>
              {type==="REIMBURSEMENT_PAYMENT" && <label>Approved claim<select required value={claimId} onChange={e=>{
                const c=claims.find(row=>row.id===e.target.value);setClaim(e.target.value);if(c)setAmount(c.amount);
              }}><option value="">Choose claim</option>{claims.filter(c=>c.status==="APPROVED").map(c=><option key={c.id} value={c.id}>{c.description} · INR {c.amount}</option>)}</select></label>}
              {type==="SPONSORSHIP_RECEIPT" && <label>Commitment<select required value={pledge} onChange={e=>{
                const p=pledges.find(row=>row.id===e.target.value);setPledge(e.target.value);setEventId(p?.eventId??"");
              }}><option value="">Choose commitment</option>{pledges.map(p=><option key={p.id} value={p.id}>{p.sponsor.name} · INR {p.pendingAmount} pending</option>)}</select></label>}
              {type==="TRANSFER" && <label>Destination account<select required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Select destination</option>{accounts.filter(a=>a.id!==accountId).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
              <label>Treasury account<select required value={accountId} onChange={(event) => setAccountId(event.target.value)}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></label>
            </div>
            <label className="currency-field">Amount<div><span>₹</span><input required min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0.00" aria-label="Amount" /></div></label>
            <div className="form-grid two">
              <label>Category<select required value={category} onChange={(event) => setCategory(event.target.value)}>{(budgetId?budgets.find(b=>b.id===budgetId)?.categories?.filter(c=>c.active).map(c=>c.category)??[]:categories).map((item) => <option key={item}>{item}</option>)}</select></label>
              <label>Linked event<select value={eventId} onChange={(event) => setEventId(event.target.value)}><option value="">No linked event</option>{events.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>
            </div>
            <label>Linked budget<select value={budgetId} onChange={(event) => {const id=event.target.value;setBudgetId(id);setCategory(id?budgets.find(b=>b.id===id)?.categories?.find(c=>c.active)?.category??"":categories[0])}}><option value="">No budget selected</option>{budgets.filter(b=>b.status==="ACTIVE").map((budget) => <option key={budget.id} value={budget.id}>{budget.name}</option>)}</select></label>
          </section>
          <section><div className="form-section-heading"><span>2</span><div><h2>Context and evidence</h2><p>Make the financial decision reviewable.</p></div></div>
            <label>Description<textarea required minLength={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this transaction for? Include the vendor, purpose, and approval context." /></label>
            <div className="form-grid two"><label>Payment reference<input required minLength={3} value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} placeholder="UTR, invoice, or receipt number" /></label><label>Transaction date<input required type="date" value={transactionDate} onChange={(event) => setTransactionDate(event.target.value)} /></label></div>
            <label>Vendor<input value={vendor} onChange={(event) => setVendor(event.target.value)} placeholder="Optional vendor or counterparty" /></label>
            <EvidenceInput change={change} busy={busy} disabled={saving||saved}/>
          </section>
          <footer><button className="button" type="button" onClick={() => void save(false)} disabled={saving||uploading||saved}><Save size={14} />Save draft</button><button className="button primary" type="submit" disabled={saving||uploading||saved}>{saving ? "Saving…" : "Submit for review"} <ArrowRight size={14} /></button>{recordId&&<Link href={"/dashboard/transactions/"+recordId} className="button">Open transaction</Link>}{message ? <span className={saved?"form-success":"form-note"} role={saved?"status":"alert"}><ShieldCheck size={14} />{message}</span> : null}</footer>
        </motion.form>
        <aside className="transaction-live-summary">
          <div className="live-summary-header"><div><p className="eyebrow">Transaction summary</p><h2>{formatted}</h2><p>{impact}</p></div><Landmark size={21} /></div>
          <div className="live-impact-row"><span>Transaction type</span><strong>{type.replaceAll("_", " ")}</strong><small>Drafts do not change club funds.</small></div>
          <div className="live-budget-impact"><div><span>Linked budget</span><strong>{budgets.find((budget) => budget.id === budgetId)?.name ?? "No budget selected"}</strong></div><small>Budget effects are calculated from approved records.</small></div>
          <div className="live-policy"><ReceiptText size={17} /><span><strong>Approval policy</strong><small>{approvalSummary}</small></span></div>
          <div className="live-policy"><ShieldCheck size={17} /><span><strong>Ledger protection</strong><small>Posted changes create a reversal, never an edit.</small></span></div>
        </aside>
      </div>
    </main>
  );
}
