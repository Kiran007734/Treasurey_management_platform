"use client";
import {BackgroundExports} from "./BackgroundExports";

import { AnimatePresence, motion } from "framer-motion";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarRange, FileDown, FileSpreadsheet, FileText, Gauge, LineChart, LoaderCircle, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ClientOnly } from "@/components/flow/ClientOnly";

const reportTypes = [
  { title: "Club summary", detail: "Monthly club totals", icon: Gauge, tone: "emerald" },
  { title: "Money in and out", detail: "Account activity", icon: LineChart, tone: "blue" },
  { title: "Budget use", detail: "Spending against allocations", icon: FileSpreadsheet, tone: "amber" },
  { title: "Audit history", detail: "Approvals, exceptions, and security history", icon: FileText, tone: "rose" },
] as const;

type ExportFormat = "pdf" | "xlsx" | "csv";
type MetricTone = "emerald" | "blue" | "amber";
type Metric = { label: string; value: string; detail: string; tone: MetricTone };
type CashFlowPoint = { label: string; income: number; expense: number };
type CategoryPoint = { name: string; value: number; color: string };
type DashboardPayload = { data?: { metrics?: { currentBalance: string; income:string; expense:string; budgetUtilization: number | null; healthScore: number | null; pendingApprovals: number; pendingReimbursements: string }; health?: { score: number | null; direction: string; availableIndicators: number; totalIndicators: number; recommendations: string[] }; monthlyTrend?: Array<{ label: string; income: string; expense: string }>; categorySpending?: Array<{ category: string; amount: string }> } };
type ExecutivePayload = { data?: { narrative?: string; health?: { recommendations?: string[] } } };

const categoryColors = ["#20b786", "#5575ef", "#f0a34b", "#8e72d9", "#e56a8a"];
function asNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function errorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = payload.error;
    if (typeof error === "string") return error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  }
  return fallback;
}

async function getCsrfToken() {
  const response = await fetch("/api/auth/csrf");
  if (!response.ok) return undefined;
  const payload = await response.json() as { data?: { token?: string } };
  return payload.data?.token;
}

export function ReportsWorkspace({canExport}:{canExport:boolean}) {
  const [activeReport, setActiveReport] = useState<(typeof reportTypes)[number]["title"]>("Club summary");
  const dateRange = "All recorded activity";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [failed, setFailed] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleFrequency, setScheduleFrequency] = useState("MONTHLY");
  const [scheduleFormat, setScheduleFormat] = useState<ExportFormat>("pdf");
  const [scheduleRecipients, setScheduleRecipients] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [cashFlow, setCashFlow] = useState<CashFlowPoint[]>([]);
  const [categories, setCategories] = useState<CategoryPoint[]>([]);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [insight, setInsight] = useState("Report insights will appear when authorized workspace data is available.");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const [dashboardResponse, executiveResponse] = await Promise.all([
          fetch("/api/reports/dashboard", { cache: "no-store" }),
          fetch("/api/reports/analytics", { cache: "no-store" }),
        ]);
        if (!dashboardResponse.ok) {
          const body = await dashboardResponse.json().catch(() => null);
          throw new Error(errorMessage(body, "Report data could not be loaded."));
        }
        const dashboard = await dashboardResponse.json() as DashboardPayload;
        const data = dashboard.data;
        if (!data?.metrics || !mounted) return;
        const health = data.health;
        setMetrics([
          { label: "Total funds available", value: data.metrics.currentBalance, detail: "Current cash and bank balances", tone: "emerald" },
          { label: "Total income", value: data.metrics.income, detail: "Includes sponsorships and member contributions", tone: "blue" },
          { label: "Total expenses", value: data.metrics.expense, detail: "Includes approved claims", tone: "amber" },
          { label: "Pending reimbursements", value: data.metrics.pendingReimbursements, detail: "Awaiting approval or payment", tone: "emerald" },
        ]);
        setRecommendations(health?.recommendations ?? []);
        setCashFlow((data.monthlyTrend ?? []).map((point) => ({ label: point.label, income: asNumber(point.income), expense: asNumber(point.expense) })));
        const categoryRows = data.categorySpending ?? [];
        const categoryTotal = categoryRows.reduce((sum, point) => sum + asNumber(point.amount), 0);
        setCategories(categoryRows.slice(0, 5).map((point, index) => ({
          name: point.category,
          value: categoryTotal > 0 ? Number(((asNumber(point.amount) / categoryTotal) * 100).toFixed(1)) : 0,
          color: categoryColors[index % categoryColors.length],
        })));

        if (executiveResponse.ok) {
          const executive = await executiveResponse.json() as ExecutivePayload;
          setInsight(executive.data?.narrative ?? "The executive summary is unavailable for this workspace.");
        } else {
          setInsight("The executive summary could not be loaded from current workspace data.");
        }

      } catch (error) {
        if (mounted) setLoadError(error instanceof Error ? error.message : "Report data could not be loaded.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);
  const exportReport = async (format: ExportFormat) => {
    if(exporting) return;
    if(from && to && from>to){setFailed(true);setMessage("The export end date must be on or after the start date.");return;}
    setFailed(false);
    setExporting(format);
    setMessage(null);

    try {
      const csrf = await getCsrfToken();
      if (!csrf) throw new Error("Your session could not issue an export token.");

      const response = await fetch("/api/reports/export", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ format, from: from || undefined, to: to || undefined, title: "Club summary" + " · " + (from || to ? (from || "Start") + " to " + (to || "Latest") : dateRange), reason: "Workspace report export" }),
      });
      if (!response.ok) throw new Error(errorMessage(await response.json().catch(() => null), "Export needs a verified privileged session."));

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "flow-" + "club-summary" + "." + format;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setMessage(format.toUpperCase() + " export generated. Download requested.");
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Export unavailable right now.");
    } finally {
      setExporting(null);
    }
  };

  const createSchedule = async () => {
    if(scheduling) return;
    setFailed(false);
    setScheduling(true);
    setMessage(null);

    try {
      const csrf = await getCsrfToken();
      if (!csrf) throw new Error("Your session could not issue a schedule token.");

      const reportType = activeReport === "Money in and out"
        ? "CASH_FLOW"
        : activeReport === "Budget use"
          ? "BUDGET_UTILIZATION"
          : activeReport === "Audit history"
            ? "AUDIT_TRAIL"
            : "MONTHLY_CLOSE";
      const recipients = scheduleRecipients.split(",").map((recipient) => recipient.trim()).filter(Boolean);
      const response = await fetch("/api/reports/schedules", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({
          name: activeReport + " recurring report",
          reportType,
          frequency: scheduleFrequency,
          format: scheduleFormat === "xlsx" ? "XLSX" : scheduleFormat.toUpperCase(),
          recipients,
          filters: { dateRange },
        }),
      });
      if (!response.ok) throw new Error(errorMessage(await response.json().catch(() => null), "Schedule creation needs a verified privileged session and valid recipients."));

      setScheduleOpen(false);
      setMessage("Recurring report schedule saved.");
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Schedule unavailable right now.");
    } finally {
      setScheduling(false);
    }
  };

  return (
    <main className="reports-workspace">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Club finances</p>
          <h1>Financial reports</h1>
          <p>Review club funds, spending and budget use.</p>
        </div>
        {canExport && <div className="workspace-heading-actions">
          <button className="button" type="button" onClick={() => setScheduleOpen(true)}>
            <CalendarRange size={14} />
            Schedule report
          </button>
          <button className="button primary" type="button" onClick={() => exportReport("pdf")} disabled={Boolean(exporting)}>
            {exporting === "pdf" ? <LoaderCircle className="spin" size={14} /> : <FileDown size={14} />}
            Export PDF
          </button>
        </div>}
      </header>

      <section className="report-filterbar" aria-label="Report scope">
        <span>{dateRange}</span>
        <span>{loading ? "Loading club records…" : loadError ? "Report data unavailable" : "Approved club activity and current balance"}</span>
      </section>

      {loadError ? <p className="form-note" role="alert">{loadError}</p> : null}



      <section className="metric-grid report-metric-grid">
        {loading && metrics.length === 0 ? <p role="status">Loading organization report data…</p> : null}
        {!loading && !loadError && metrics.length === 0 ? <p className="empty-state">No report metrics are available for this workspace.</p> : null}
        {metrics.map((metric, index) => (
          <motion.article
            className={"metric-card " + metric.tone}
            key={metric.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.04 }}
          >
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.detail}</small>
          </motion.article>
        ))}
      </section>

      <section className="reports-main-grid">
        <article className="workspace-card report-cashflow">
          <div className="workspace-card-header">
            <div>
              <h2>Income and expenses</h2>
              <p>{dateRange} · Income and expense performance</p>
            </div>
          </div>
          {cashFlow.length ? <div className="report-chart">
            <ClientOnly><ResponsiveContainer width="100%" height="100%">
              <AreaChart data={cashFlow} margin={{ top: 16, right: 7, left: -17, bottom: 0 }}>
                <defs>
                  <linearGradient id="incomeFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#20b786" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#20b786" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="expenseFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#5475ee" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#5475ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--chart-label)", fontSize: 10 }} />
                <Tooltip contentStyle={{ borderRadius: 10, border: "1px solid var(--line)" }} />
                <Area type="monotone" dataKey="income" stroke="#20b786" strokeWidth={2.5} fill="url(#incomeFill)" />
                <Area type="monotone" dataKey="expense" stroke="#5475ee" strokeWidth={2.2} fill="url(#expenseFill)" />
              </AreaChart>
            </ResponsiveContainer></ClientOnly>
          </div> : <div className="report-chart empty-state" role="status">{loading ? "Loading settled transaction history…" : "No settled transaction history is available for this workspace."}</div>}
          <div className="report-chart-legend">
            <span><i className="dot emerald" />Income</span>
            <span><i className="dot blue" />Expenses</span>
            <strong>Source: settled transaction history</strong>
          </div>
        </article>

        <article className="workspace-card report-insight">
          <div className="workspace-card-header">
            <div>
              <h2>Club summary</h2>
          <p>Derived from this workspace&apos;s settled records</p>
            </div>
            <Sparkles size={17} />
          </div>
          <div className="insight-narrative">
            <span>“</span>
            <p>{insight}</p>
          </div>
          {recommendations.length ? <ul>{recommendations.map((recommendation) => <li key={recommendation}><i className="watch" />{recommendation}</li>)}</ul> : <p className="empty-state">No evidence-backed recommendations are available from current records.</p>}
        </article>
      </section>

      <section className="reports-secondary-grid">
        <article className="workspace-card report-category">
          <div className="workspace-card-header">
            <div>
              <h2>Category spending</h2>
              <p>Settled expenses by allocation</p>
            </div>
          </div>
          {categories.length ? <div className="category-donut">
            <ClientOnly><ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categories} dataKey="value" innerRadius={50} outerRadius={77} paddingAngle={4}>
                  {categories.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer></ClientOnly>
            <div>
              <strong>{categories.length}</strong>
              <small>categories</small>
            </div>
          </div> : <div className="category-donut empty-state" role="status">{loading ? "Loading expense categories…" : "No settled expense categories are recorded."}</div>}
          <ul>
            {categories.map((item) => (
              <li key={item.name}>
                <i style={{ background: item.color }} />
                {item.name}
                <span>{item.value}%</span>
              </li>
            ))}
          </ul>
        </article>



        {canExport && <article className="workspace-card report-export">
          <div>
            <p className="eyebrow">Secure exports</p>
            <h2>Take the detail with you.</h2>
            <div className="club-line">
              <label>Export from (UTC)<input type="date" value={from} onChange={e=>setFrom(e.target.value)} /></label>
              <label>Export through (UTC)<input type="date" value={to} onChange={e=>setTo(e.target.value)} /></label>
            </div>
            <p>Exports include only this club and are recorded in the audit history.</p>
          </div>
          <div>
            <button type="button" onClick={() => exportReport("xlsx")} disabled={Boolean(exporting)}>
              <FileSpreadsheet size={17} />
              <span><strong>Excel workbook</strong><small>Summary, data, and filters</small></span>
            </button>
            <button type="button" onClick={() => exportReport("csv")} disabled={Boolean(exporting)}>
              <FileText size={17} />
              <span><strong>CSV dataset</strong><small>Clean transaction-level export</small></span>
            </button>
          </div>
        </article>}
      </section>

      {canExport && <BackgroundExports from={from} to={to}/>}
      {message ? (
        <div className="report-toast" role={failed ? "alert" : "status"}>
          {message}
          <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss notification"><X size={14} /></button>
        </div>
      ) : null}

      <AnimatePresence>
        {scheduleOpen ? (
          <motion.div className="approval-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.section className="approval-modal schedule-modal" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.98 }}>
              <button className="modal-close" type="button" onClick={() => setScheduleOpen(false)} aria-label="Close"><X size={16} /></button>
              <p className="eyebrow">Scheduled report</p>
              <h2>Schedule a club report</h2>
              <p>Choose a report, frequency and recipients.</p>
      <section className="report-type-grid" aria-label="Report type">
        {reportTypes.map((report) => {
          const ReportIcon = report.icon;
          return (
            <button
              className={["report-type-card", report.tone, activeReport === report.title ? "active" : ""].filter(Boolean).join(" ")}
              type="button"
              key={report.title}
              onClick={() => setActiveReport(report.title)}
            >
              <span><ReportIcon size={18} /></span>
              <strong>{report.title}</strong>
              <small>{report.detail}</small>
            </button>
          );
        })}
      </section>
              <label>
                Frequency
                <select value={scheduleFrequency} onChange={(event) => setScheduleFrequency(event.target.value)}>
                  <option value="MONTHLY">Monthly</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="SEMESTER">Semester</option>
                </select>
              </label>
              <label>
                Delivery format
                <select value={scheduleFormat} onChange={(event) => setScheduleFormat(event.target.value as ExportFormat)}>
                  <option value="pdf">PDF brief</option>
                  <option value="xlsx">Excel workbook</option>
                  <option value="csv">CSV dataset</option>
                </select>
              </label>
              <label>
                Recipients
                <input value={scheduleRecipients} onChange={(event) => setScheduleRecipients(event.target.value)} placeholder="finance@example.org, president@example.org" />
              </label>
              <button className="button primary" type="button" disabled={scheduling} onClick={createSchedule}>
                {scheduling ? <LoaderCircle className="spin" size={14} /> : <Plus size={14} />}
                Create schedule
              </button>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
