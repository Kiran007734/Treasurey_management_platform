import type { ReactNode } from "react";

export function SectionPage({ eyebrow = "Workspace", title, description, children }: { eyebrow?: string; title: string; description: string; children?: ReactNode }) {
  return <main className="section-page"><p className="eyebrow">{eyebrow}</p><div className="panel"><h1>{title}</h1><p>{description}</p>{children}</div></main>;
}
