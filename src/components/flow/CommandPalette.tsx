"use client";

import { ArrowRight, Command, Landmark, Search, WalletCards, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { navigationFor } from "./Sidebar";
import type { RoleName } from "@/server/permissions/rbac";
type CommandItem = {
  label: string;
  description: string;
  href: string;
  icon: typeof Landmark;
  group: string;
};

export function CommandPalette({
  role,
  open,
  onClose,
}: {
  role: RoleName;
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const close = () => {
    setQuery("");
    onClose();
  };
  const visible = useMemo(() => {
    const items: CommandItem[] = navigationFor(role).flatMap((group) =>
      group.items.map(([label, , href]) => ({
        label,
        href,
        group: group.label,
        description: "Open " + label.toLowerCase(),
        icon: Landmark,
      })),
    );
    if (role === "TREASURER")
      items.unshift({
        label: "New transaction",
        description: "Record club income, collections or spending",
        href: "/dashboard/transactions/new",
        group: "Create",
        icon: WalletCards,
      });
    if (role === "MEMBER")
      items.unshift({
        label: "Submit a claim",
        description: "Request reimbursement",
        href: "/dashboard/reimbursements/new",
        group: "Create",
        icon: WalletCards,
      });
    return items.filter((item) =>
      (item.label + " " + item.description).toLowerCase().includes(query.toLowerCase()),
    );
  }, [query, role]);

  return open ? (
    <section className="command-palette">
      <div className="command-search">
        <Search size={18} />
        <input
          data-focus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search your menu..."
          aria-label="Search FLOW"
        />
        <button type="button" onClick={close} aria-label="Close search">
          <X size={17} />
        </button>
      </div>
      <div className="command-list">
        {visible.length ? (
          visible.map((item) => {
            const ItemIcon = item.icon;
            return (
              <Link
                prefetch={false}
                key={item.label}
                href={item.href}
                className="command-item"
                onClick={close}
              >
                <span className="command-item-icon">
                  <ItemIcon size={17} />
                </span>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
                <span className="command-item-meta">
                  {item.group}
                  <ArrowRight size={14} />
                </span>
              </Link>
            );
          })
        ) : (
          <div className="command-empty">No matching workspace actions.</div>
        )}
      </div>
      <footer>
        <span>
          <Command size={13} /> K to open anytime
        </span>
        <span>Esc to close</span>
      </footer>
    </section>
  ) : null;
}
