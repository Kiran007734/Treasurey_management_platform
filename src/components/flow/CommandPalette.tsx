"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BrainCircuit, CalendarDays, Command, FileBarChart2, Landmark, Search, Users, WalletCards, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

type CommandItem = { label: string; description: string; href: string; icon: typeof Landmark; group: string };
const items: CommandItem[] = [
  { label: "New transaction", description: "Record an income, expense, or transfer", href: "/transactions/new", icon: WalletCards, group: "Create" },
  { label: "Approval inbox", description: "Review requests waiting for your decision", href: "/approvals", icon: Landmark, group: "Workspace" },
  { label: "Budget planning", description: "Review utilization and allocation", href: "/budgets", icon: FileBarChart2, group: "Workspace" },
  { label: "Event finance", description: "Open event plans and settlements", href: "/events", icon: CalendarDays, group: "Workspace" },
  { label: "Members", description: "Manage people, roles, and access", href: "/members", icon: Users, group: "Workspace" },
  { label: "Reports", description: "Explore financial intelligence", href: "/reports", icon: FileBarChart2, group: "Insights" },
  { label: "AI insights", description: "Ask questions and review explainable signals", href: "/ai", icon: BrainCircuit, group: "Insights" },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const close = () => { setQuery(""); onClose(); };
  const visible = useMemo(() => items.filter((item) => (item.label + " " + item.description).toLowerCase().includes(query.toLowerCase())), [query]);

  return <AnimatePresence>{open ? <motion.div className="command-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={close}>
    <motion.section className="command-palette" role="dialog" aria-modal="true" aria-label="Search FLOW" initial={{ opacity: 0, y: -12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12, scale: 0.98 }} onMouseDown={(event) => event.stopPropagation()}>
      <div className="command-search"><Search size={18} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search transactions, reports, people..." aria-label="Search FLOW" /><button type="button" onClick={close} aria-label="Close search"><X size={17} /></button></div>
      <div className="command-list">{visible.length ? visible.map((item) => { const ItemIcon = item.icon; return <Link key={item.label} href={item.href} className="command-item" onClick={close}><span className="command-item-icon"><ItemIcon size={17} /></span><span><strong>{item.label}</strong><small>{item.description}</small></span><span className="command-item-meta">{item.group}<ArrowRight size={14} /></span></Link>; }) : <div className="command-empty">No matching workspace actions.</div>}</div>
      <footer><span><Command size={13} /> K to open anytime</span><span>Esc to close</span></footer>
    </motion.section>
  </motion.div> : null}</AnimatePresence>;
}
