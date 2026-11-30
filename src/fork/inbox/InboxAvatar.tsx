import { friendKey } from "../../../shared/friends.ts";
import type { HerdrPane } from "../../../shared/protocol.ts";
import { InboxAvatar } from "../../components/InboxList.tsx";
import { paneStatus } from "../../lib/status.ts";
import { AgentAvatar } from "../friends/AgentAvatar.tsx";
import { useForkRole } from "../friends/AgentRole.tsx";
import { useFriends } from "../friends/friends.ts";
import { useOfficeFaces } from "../office/PetFace.tsx";

/** Preserve the inbox's upstream face unless this agent has an assigned friend or the office's pet; a job agent shows no picture, its title says enough. */
export function ForkInboxAvatar({ row }: { row: { mark: string | null; pane: HerdrPane; machine: { id: string } } }) {
  const friends = useFriends();
  const office = useOfficeFaces();
  const role = useForkRole(row.pane.agent_role);
  if (role) return <span className="inbox-avatar" aria-hidden="true" />;
  if (row.mark === null || (!office && !friends[friendKey(row.machine.id, row.pane.pane_id)])) return <InboxAvatar mark={row.mark} />;
  // a friend or a pet replaces the mark, so its row never draws a harness tile (the badge sizes its own mark)
  return <span className="inbox-avatar" aria-hidden="true">
    <span className="inbox-avatar-face"><AgentAvatar agent={row.mark} size={32} paneId={row.pane.pane_id} machineId={row.machine.id} status={paneStatus(row.pane)} /></span>
  </span>;
}
