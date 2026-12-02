import type { AgentStatus } from "../../../shared/protocol.ts";
import { AgentMark } from "../../components/AgentMark.tsx";
import { agentGroup } from "../../lib/agentRoster.ts";
import { useSettings } from "../../lib/settings.ts";
import type { KnownStatus } from "../../lib/status.ts";
import { moodOf, Pet, speciesOf } from "./Pet.tsx";
import "../friends/AgentFriend.css";
import "./office.css";

/** With Pixel office chosen, an agent's harness pet stands for it everywhere, as its friend does with Friends. */
export const useOfficeFaces = (): boolean => useSettings().settings.agentsView === "office";

/**
 * A running agent's pet as at its desk, laptop or mug included, in the mood its desk shows (Office.tsx), as Pixel HQ's rows
 * draw duckMood: across a friend's slot (AgentFriend.css), so a row, a tab or the droplet keeps its geometry (office.css).
 * Its species names the harness, so it wears no Harness badge; resting it keeps still, so an idle list runs no animation,
 * and an offline row dims it as it does a friend.
 */
export function PetFace({ agent, status }: { agent: string; status?: KnownStatus | AgentStatus }) {
  const mood = moodOf(agentGroup(status));
  return <span className="agent-friend is-pet">
    <Pet species={speciesOf(agent)} mood={mood} still={mood === "content"} />
  </span>;
}

/** What stands for a running agent without a friend: its pet in the office mode, else its harness mark. */
export function AgentFace({ agent, size, status }: { agent: string; size: number; status?: KnownStatus | AgentStatus }) {
  return useOfficeFaces() ? <PetFace agent={agent} status={status} /> : <AgentMark agent={agent} size={size} />;
}
