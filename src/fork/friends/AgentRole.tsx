import type { ReactNode } from "react";
import type { HerdrPane } from "../../../shared/protocol.ts";
import { useSettings } from "../../lib/settings.ts";

export type AgentRole = NonNullable<HerdrPane["agent_role"]>;

/** A job agent's role while Fold sub-agents is on (the setting that folds job agent tabs too); otherwise none. */
export function useForkRole(role: AgentRole | undefined): AgentRole | undefined {
  const { settings } = useSettings();
  return settings.foldSubAgents ? role : undefined;
}

/** The sidebar row's picture: none for a job agent, whose title says enough (its parent row wears the friend), else the row's own (children). */
export function ForkRolePicture({ role, children }: { role: AgentRole | undefined; children: ReactNode }) {
  return useForkRole(role) ? null : <>{children}</>;
}
