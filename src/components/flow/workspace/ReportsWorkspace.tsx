"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarRange, ChevronDown, FileDown, FileSpreadsheet, FileText, Gauge, LineChart, LoaderCircle, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ClientOnly } from "@/components/flow/ClientOnly";

const reportTypes = [
  { title: "Executive overview", detail: "Treasury health, cash flow, and decisions", icon: Gauge, tone: "emerald" },
  { title: "Cash flow statement", detail: "Inflow, outflow, runway, and forecast", icon: LineChart, tone: "blue" },
  { title: "Budget intelligence", detail: "Actuals, burn rate, variance, and risk", icon: FileSpreadsheet, tone: "amber" },
  { title: "Audit & compliance", detail: "Approvals, exceptions, and security history", icon: FileText, tone: "rose" },
] as const;

type ExportFormat = "pdf" | "xlsx" | "csv";
type MetricTone = "emerald" | "blue" | "amber";
type Metric = { label: string; value: string; detail: string; tone: MetricTone };
type CashFlowPoint = { label: string; income: number; expense: number };
type CategoryPoint = { name: string; value: number; color: string };

const defaultMetrics: Metric[] = [
  { label: "Treasury balance", value: "₹2,48,680", detail: "Healthy liquidity cover", tone: "emerald" },
  { label: "30-day net cash flow", value: "+ ₹1,12,210", detail: "18.2% ahead of prior period", tone: "blue" },
  { label: "Budget utilization", value: "61.4%", detail: "2 categories need attention", tone: "amber" },
  { label: "Financial health", value: "94/100", detail: "Strong governance posture", tone: "emerald" },
];

const defaultCashFlow: CashFlowPoint[] = [
  { label: "May", income: 84, expense: 46 },
  { label: "Jun", income: 118, expense: 72 },
  { label: "Jul", income: 105, expense: 81 },
  { label: "Aug", income: 186, expense: 74 },
];

const categoryColors = ["#20b786", "#5575ef", "#f0a34b", "#8e72d9", "#e56a8a"];
const defaultCategories: CategoryPoint[] = [
  { name: "Events", value: 42, color: categoryColors[0] },
  { name: "Travel", value: 21, color: categoryColors[1] },
  { name: "Operations", value: 18, color: categoryColors[2] },
  { name: "Marketing", value: 19, color: categoryColors[3] },
];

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

export function ReportsWorkspace() {
  const [activeReport, setActiveReport] = useState<(typeof reportTypes)[number]["title"]>("Executive overview");
  const [dateRange, setDateRange] = useState("Last 30 days");
  const [accountFilter, setAccountFilter] = useState("All accounts");
  const [eventFilter, setEventFilter] = useState("All events");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleFrequency, setScheduleFrequency] = useState("MONTHLY");
  const [scheduleFormat, setScheduleFormat] = useState<ExportFormat>("pdf");
  const [scheduleRecipients, setScheduleRecipients] = useState("treasurer@enactusdelhi.org");
  const [scheduling, setScheduling] = useState(false);
  const [metrics, setMetrics] = useState<Metric[]>(defaultMetrics);
  const [cashFlow, setCashFlow] = useState<CashFlowPoint[]>(defaultCashFlow);
  const [categories, setCategories] = useState<CategoryPoint[]>(defaultCategories);

  useEffect(() => {
    let mounted = true;

    fetch("/api/reports/dashboard")
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!mounted || !payload?.data) return;
        const data = payload.data;

        if (data.metrics) {
          setMetrics([
            { label: "Treasury balance", value: data.metrics.currentBalance, detail: "Tenant-scoped ledger balance", tone: "emerald" },
            { label: "30-day net cash flow", value: data.metrics.netCashFlow, detail: "Settled financial movement", tone: "blue" },
            { label: "Budget utilization", value: String(data.metrics.budgetUtilization) + "%", detail: "Actual expense versus allocation", tone: "amber" },
            { label: "Financial health", value: String(data.metrics.healthScore) + "/100", detail: "Governance and liquidity score", tone: "emerald" },
          ]);
        }

        if (Array.isArray(data.monthlyTrend) && data.monthlyTrend.length) {
          setCashFlow(data.monthlyTrend.map((point: { label: string; income: string; expense: string }) => ({
            label: point.label,
            income: asNumber(point.income),
            expense: asNumber(point.expense),
          })));
        }

        if (Array.isArray(data.categorySpending) && data.categorySpending.length) {
          const values = data.categorySpending.map((point: { amount: string }) => asNumber(point.amount));
          const total = values.reduce((sum: number, value: number) => sum + value, 0);
          setCategories(data.categorySpending.slice(0, 5).map((point: { category: string; amount: string }, index: number) => ({
            name: point.category,
            value: total ? Math.max(1, Math.round((asNumber(point.amount) / total) * 100)) : 0,
            color: categoryColors[index % categoryColors.length],
          })));
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, []);

  const insight = useMemo(() => {
    if (activeReport === "Cash flow statement") return "Income is outpacing expenses, and the projected month-end balance remains above the liquidity buffer.";
    if (activeReport === "Budget intelligence") return "Marketing and events deserve a review before their next commitments are approved.";
    if (activeReport === "Audit & compliance") return "Audit coverage is complete, with no unresolved high-risk security signals.";
    return "August is tracking to a healthy surplus, supported by sponsor collections and disciplined event spending.";
  }, [activeReport]);

  const selectedSpend = useMemo(() => categories.reduce((sum, category) => sum + category.value, 0), [categories]);
  const cycle = (value: string, values: readonly string[], setValue: (next: string) => void) => setValue(values[(values.indexOf(value) + 1) % values.length]);

  const exportReport = async (format: ExportFormat) => {
    setExporting(format);
    setMessage(null);

    try {
      const csrf = await getCsrfToken();
      if (!csrf) throw new Error("Your session could not issue an export token.");

      const response = await fetch("/api/reports/export", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ format, title: activeReport + " · " + dateRange, reason: "Workspace report export" }),
      });
      if (!response.ok) throw new Error(errorMessage(await response.json().catch(() => null), "Export needs a verified privileged session."));

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "flow-" + activeReport.toLowerCase().replaceAll(" ", "-") + "." + format;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setMessage(format.toUpperCase() + " export downloaded and logged.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Export unavailable right now.");
    } finally {
      setExporting(null);
    }
  };

  const createSchedule = async () => {
    setScheduling(true);
    setMessage(null);

    try {
      const csrf = await getCsrfToken();
      if (!csrf) throw new Error("Your session could not issue a schedule token.");

      const reportType = activeReport === "Cash flow statement"
        ? "CASH_FLOW"
        : activeReport === "Budget intelligence"
          ? "BUDGET_UTILIZATION"
          : activeReport === "Audit & compliance"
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
          filters: { dateRange, accountFilter, eventFilter, categoryFilter },
        }),
      });
      if (!response.ok) throw new Error(errorMessage(await response.json().catch(() => null), "Schedule creation needs a verified privileged session and valid recipients."));

      setScheduleOpen(false);
      setMessage("Recurring report scheduled and added to the delivery queue.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Schedule unavailable right now.");
    } finally {
      setScheduling(false);
    }
  };

  return (
    <main className="reports-workspace">
      <header className="workspace-heading">
        <div>
          <p className="eyebrow">Financial intelligence</p>
          <h1>Turn financial activity into clearer decisions.</h1>
          <p>Explore treasury performance, forecasts, and governance signals—then export a professional, tenant-scoped report.</p>
        </div>
        <div className="workspace-heading-actions">
          <button className="button" type="button" onClick={() => setScheduleOpen(true)}>
            <CalendarRange size={14} />
            Schedule report
          </button>
          <button className="button primary" type="button" onClick={() => exportReport("pdf")} disabled={Boolean(exporting)}>
            {exporting === "pdf" ? <LoaderCircle className="spin" size={14} /> : <FileDown size={14} />}
            Export PDF
          </button>
        </div>
      </header>

      <section className="report-filterbar" aria-label="Report filters">
        <button type="button" onClick={() => cycle(dateRange, ["Last 30 days", "This semester", "This financial year"], setDateRange)}>
          <CalendarRange size={15} />
          {dateRange}
          <ChevronDown size={13} />
        </button>
        <button type="button" onClick={() => cycle(accountFilter, ["All accounts", "Operating account", "Reserve account"], setAccountFilter)}>
          {accountFilter}
          <ChevronDown size={13} />
        </button>
        <button type="button" onClick={() => cycle(eventFilter, ["All events", "Flagship summit", "Campus drive"], setEventFilter)}>
          {eventFilter}
          <ChevronDown size={13} />
        </button>
        <button type="button" onClick={() => cycle(categoryFilter, ["All categories", "Events", "Operations", "Marketing"], setCategoryFilter)}>
          {categoryFilter}
          <ChevronDown size={13} />
        </button>
        <span>Last refreshed just now</span>
      </section>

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

      <section className="metric-grid report-metric-grid">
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
              <h2>{activeReport}</h2>
              <p>{dateRange} · Income and expense performance</p>
            </div>
            <button className="quiet-button" type="button" onClick={() => cycle(dateRange, ["Last 30 days", "This semester", "This financial year"], setDateRange)}>
              {dateRange}
              <ChevronDown size={13} />
            </button>
          </div>
          <div className="report-chart">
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
          </div>
          <div className="report-chart-legend">
            <span><i className="dot emerald" />Income</span>
            <span><i className="dot blue" />Expenses</span>
            <strong>Projected month-end: ₹2.86L</strong>
          </div>
        </article>

        <article className="workspace-card report-insight">
          <div className="workspace-card-header">
            <div>
              <h2>Executive insight</h2>
              <p>Generated from live financial signals</p>
            </div>
            <Sparkles size={17} />
          </div>
          <div className="insight-narrative">
            <span>“</span>
            <p>{insight}</p>
          </div>
          <ul>
            <li><i className="up" />Sponsor collection rate is up 18%.</li>
            <li><i className="watch" />Marketing is nearing its alert threshold.</li>
            <li><i className="up" />Approval velocity improved this month.</li>
          </ul>
          <button className="quiet-button" type="button" onClick={() => setMessage("Recommendations are available in the executive report.")}>
            View all recommendations
          </button>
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
          <div className="category-donut">
            <ClientOnly><ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categories} dataKey="value" innerRadius={50} outerRadius={77} paddingAngle={4}>
                  {categories.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer></ClientOnly>
            <div>
              <strong>{"₹" + selectedSpend.toFixed(1) + "K"}</strong>
              <small>August spend</small>
            </div>
          </div>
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

        <article className="workspace-card report-forecast">
          <div className="workspace-card-header">
            <div>
              <h2>Cash forecast</h2>
              <p>30-day moving average with confidence band</p>
            </div>
            <span className="status-badge success">Low risk</span>
          </div>
          <div className="forecast-kpis">
            <div><span>Projected balance</span><strong>₹2.86L</strong></div>
            <div><span>Cash runway</span><strong>8.4 mo</strong></div>
            <div><span>Confidence</span><strong>84%</strong></div>
          </div>
          <div className="forecast-bars">
            {[45, 51, 58, 63, 69, 72, 77, 81, 85, 89].map((height, index) => (
              <i key={index} style={{ height: String(height) + "%" }} className={index > 6 ? "forecasted" : ""} />
            ))}
          </div>
          <button type="button" className="quiet-button" onClick={() => setMessage("Scenario modelling is available through the forecast endpoint.")}>
            Open scenario model
          </button>
        </article>

        <article className="workspace-card report-export">
          <div>
            <p className="eyebrow">Secure exports</p>
            <h2>Take the detail with you.</h2>
            <p>Every report is tenant-scoped, watermarked where applicable, and logged in the audit history.</p>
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
        </article>
      </section>

      {message ? (
        <div className="report-toast" role="status">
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
              <h2>Deliver a recurring financial brief.</h2>
              <p>Set a cadence and recipients; the schedule API maintains the next secure delivery.</p>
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
