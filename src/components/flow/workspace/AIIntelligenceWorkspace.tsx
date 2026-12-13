"use client";

import { Bot, BrainCircuit, RefreshCw, Send, ShieldAlert, Sparkles } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type Insight = { id: string; title: string; narrative: string; severity: string; recommendedAction?: string; evidence?: Array<{ label: string; value?: string }> };

export function AIIntelligenceWorkspace() {
  const [anomalies, setAnomalies] = useState<Insight[]>([]);
  const [recommendations, setRecommendations] = useState<Insight[]>([]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ answer?: string; explanation?: string; evidence?: Array<{ label: string }> }>({});
  const [loading, setLoading] = useState(false);

  async function loadInsights() {
    const [anomalyResponse, recommendationResponse] = await Promise.all([fetch("/api/ai/anomalies", { cache: "no-store" }), fetch("/api/ai/recommendations", { cache: "no-store" })]);
    if (anomalyResponse.ok) setAnomalies(((await anomalyResponse.json()) as { data?: { insights?: Insight[] } }).data?.insights ?? []);
    if (recommendationResponse.ok) setRecommendations(((await recommendationResponse.json()) as { data?: { insights?: Insight[] } }).data?.insights ?? []);
  }
  useEffect(() => { const timer = window.setTimeout(() => { void loadInsights(); }, 0); return () => window.clearTimeout(timer); }, []);

  async function ask(event: FormEvent) {
    event.preventDefault(); if (!question.trim()) return; setLoading(true);
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    const csrf = csrfResponse.ok ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token : undefined;
    const response = await fetch("/api/ai/query", { method: "POST", headers: { "content-type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: JSON.stringify({ query: question }) });
    setLoading(false);
    if (response.ok) setAnswer(((await response.json()) as { data: typeof answer }).data);
  }

  const insightCard = (insight: Insight) => <article className="workspace-card insight-card" key={insight.id}><div className="workspace-card-header"><div><span className={`status-badge ${insight.severity === "HIGH" || insight.severity === "CRITICAL" ? "danger" : "pending"}`}>{insight.severity} signal</span><h2>{insight.title}</h2><p>{insight.narrative}</p></div><ShieldAlert size={18} /></div>{insight.recommendedAction ? <div className="insight-summary"><span>Recommended next step</span><strong>{insight.recommendedAction}</strong></div> : null}</article>;

  return <main className="workspace-page"><header className="workspace-heading"><div><p className="eyebrow">Explainable intelligence</p><h1>See the signal before it becomes a surprise.</h1><p>Rules-based financial intelligence highlights anomalies, cash pressure, and review actions with evidence you can inspect.</p></div><button className="button" type="button" onClick={() => void loadInsights()}><RefreshCw size={14} />Refresh signals</button></header><section className="metric-grid"><article className="metric-card blue"><span>Signals found</span><strong>{anomalies.length}</strong><small>Unusual amount and duplicate checks</small></article><article className="metric-card amber"><span>Actions ready</span><strong>{recommendations.length}</strong><small>Explainable treasury recommendations</small></article><article className="metric-card emerald"><span>Insights with evidence</span><strong>{[...anomalies, ...recommendations].filter((insight) => Boolean(insight.evidence?.length)).length}</strong><small>Signals linked to retrieved records</small></article><article className="metric-card rose"><span>Automation stance</span><strong>Review</strong><small>Human approval remains required</small></article></section><section className="workspace-main-grid"><article className="workspace-card insight-card"><div className="workspace-card-header"><div><h2>Ask the treasury assistant</h2><p>Search indexed financial records in the active workspace.</p></div><Bot size={18} /></div><form className="ai-query-form" onSubmit={ask}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Which approved travel expenses are above ₹10,000?" /><button className="button primary" type="submit" disabled={loading}><Send size={14} />{loading ? "Thinking…" : "Ask"}</button></form>{answer.answer ? <div className="ai-answer"><strong>{answer.answer}</strong><p>{answer.explanation}</p>{answer.evidence?.length ? <small>Evidence: {answer.evidence.map((item) => item.label).join(" · ")}</small> : null}</div> : <div className="empty-state"><Sparkles size={20} /><span>Ask a question to get a concise, evidence-linked answer.</span></div>}</article><article className="workspace-card insight-card"><div className="workspace-card-header"><div><h2>How FLOW reasons</h2><p>Transparent signals for accountable decisions.</p></div><BrainCircuit size={18} /></div><div className="insight-list"><div className="insight-item"><span className="insight-dot emerald" /><span><strong>Tenant-scoped records</strong><small>Only the active organization dataset is queried.</small></span></div><div className="insight-item"><span className="insight-dot blue" /><span><strong>Evidence attached</strong><small>Every anomaly names the transaction or ledger source.</small></span></div><div className="insight-item"><span className="insight-dot amber" /><span><strong>Human-in-the-loop</strong><small>Suggestions never approve, pay, or reverse funds.</small></span></div></div></article></section><section className="workspace-main-grid"><div><h2 className="section-title">Anomalies</h2>{anomalies.length ? anomalies.map(insightCard) : <article className="workspace-card empty-state"><span>No anomaly signals are currently active.</span></article>}</div><div><h2 className="section-title">Recommendations</h2>{recommendations.length ? recommendations.map(insightCard) : <article className="workspace-card empty-state"><span>No recommendations need attention.</span></article>}</div></section></main>;
}
