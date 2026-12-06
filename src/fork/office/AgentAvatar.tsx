import { AgentMark } from "../../components/AgentMark.tsx";
import type { KnownStatus } from "../../lib/status.ts";
import { AgentFace } from "./PetFace.tsx";

export interface AgentAvatarProps {
  agent: string;
  /** the agent's mark's px size; a pet fills its slot instead (office.css) */
  size?: number;
  /** the running agent's pane: without it the agent's mark is drawn */
  paneId?: string | null;
  status?: KnownStatus;
}

/**
 * What stands for a running agent: its harness pet with Pixel office, else the agent's mark. A harness's own
 * mark (the agent picker, the settings, the usage meters) stays an AgentMark: it names a harness, not
 * a running agent.
 */
export function AgentAvatar({ agent, size = 16, paneId, status }: AgentAvatarProps) {
  return paneId == null ? <AgentMark agent={agent} size={size} /> : <AgentFace agent={agent} size={size} status={status} />;
}
