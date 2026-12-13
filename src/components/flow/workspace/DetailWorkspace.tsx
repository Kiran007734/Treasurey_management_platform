"use client";

import { LiveDetailWorkspace } from "./LiveDetailWorkspace";

type DetailKind = "transaction" | "budget" | "event" | "sponsorship";

/**
 * Compatibility entry point for older imports. Detail pages must always render
 * persisted, tenant-scoped records rather than the former sample-data view.
 */
export function DetailWorkspace({ kind, id }: { kind: DetailKind; id: string }) {
  return <LiveDetailWorkspace kind={kind} id={id} />;
}
