export type Evidence = { sourceType: string; sourceId: string; label: string; value?: string };
export type ExplainableInsight = { id: string; type: string; title: string; narrative: string; severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; evidence: Evidence[]; recommendedAction?: string; modelVersion: string };
