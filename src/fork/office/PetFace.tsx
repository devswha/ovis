import type { AgentStatus } from "../../../shared/protocol.ts";
import { AgentMark } from "../../components/AgentMark.tsx";
import { useSettings } from "../../lib/settings.ts";
import type { KnownStatus } from "../../lib/status.ts";
import { moodOf, Pet, speciesOf } from "./Pet.tsx";
import "./office.css";

/** With Pixel office chosen, an agent's harness pet stands for it everywhere, as its friend does with Friends. */
export const useOfficeFaces = (): boolean => useSettings().settings.agentsView === "office";

/**
 * A running agent's pet without its desk, in its mood: it fills a friend's slot (AgentFriend.css), so a row, a
 * tab or the droplet keeps its geometry. Its harness colors are its own; an offline row dims it as it does a friend.
 */
export function PetFace({ agent, status }: { agent: string; status?: KnownStatus | AgentStatus }) {
  return <span className="agent-friend is-pet">
    <Pet species={speciesOf(agent)} mood={moodOf(status === "waiting" ? "working" : status)} face />
  </span>;
}

/** What stands for a running agent without a friend: its pet's head in the office mode, else its harness mark. */
export function AgentFace({ agent, size, status }: { agent: string; size: number; status?: KnownStatus | AgentStatus }) {
  return useOfficeFaces() ? <PetFace agent={agent} status={status} /> : <AgentMark agent={agent} size={size} />;
}
