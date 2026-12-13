"use client";

import { LiveWorkspacePage } from "./LiveWorkspacePage";
export { mapLiveRow, workspaceEndpoints } from "./workspace-model";
export type { Row, WorkspaceKind } from "./workspace-model";
import type { WorkspaceKind } from "./workspace-model";

/**
 * Compatibility entry point for older imports. Workspace views are backed by
 * the active organization's API records; sample dashboard data is not used.
 */
export function WorkspacePage({ kind }: { kind: WorkspaceKind }) {
  return <LiveWorkspacePage kind={kind} />;
}
