import { friendKey, type Friend } from "../../../shared/friends.ts";
import type { AgentStatus } from "../../../shared/protocol.ts";
import { AgentMark } from "../../components/AgentMark.tsx";
import { useMachineId } from "../../lib/machineContext.tsx";
import type { KnownStatus } from "../../lib/status.ts";
import { AgentFace } from "../office/PetFace.tsx";
import { AgentFriend } from "./AgentFriend.tsx";
import { useFriends } from "./friends.ts";

/** a friend's mood for a pane's status: a pane waiting on background work still works, an unknown one rests */
export const friendMood = (status: KnownStatus | undefined): AgentStatus | undefined =>
  status === "waiting" ? "working" : status === "unknown" ? undefined : status;

export interface AgentAvatarProps {
  agent: string;
  /** the agent's mark's px size; a friend fills its slot instead (AgentFriend.css) */
  size?: number;
  /** the running agent's pane: without it, or with no friend for it, the agent's mark is drawn */
  paneId?: string | null;
  /** the PC the pane is on: the context's when unset */
  machineId?: string;
  status?: KnownStatus;
}

/**
 * What stands for a running agent: its friend's picture with Friends chosen and the pane has one (with the
 * harness mark on its corner if Harness badge is on), its harness pet's head with Pixel office; else the agent's mark. A harness's own
 * mark (the agent picker, the settings, the usage meters) stays an AgentMark: it names a harness, not
 * a running agent.
 */
export function AgentAvatar({ agent, size = 16, paneId, machineId, status }: AgentAvatarProps) {
  const friends = useFriends();
  const context = useMachineId();
  const friend: Friend | undefined = paneId == null ? undefined : friends[friendKey(machineId ?? context, paneId)];
  if (friend) return <AgentFriend friend={friend} agent={agent} status={friendMood(status)} />;
  return paneId == null ? <AgentMark agent={agent} size={size} /> : <AgentFace agent={agent} size={size} status={status} />;
}
