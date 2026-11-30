import type { ReactNode } from "react";
import type { HerdrPane, PaneInfo } from "../../../shared/protocol.ts";
import { friendKey } from "../../../shared/friends.ts";
import { useMachineId } from "../../lib/machineContext.tsx";
import { useSettings } from "../../lib/settings.ts";
import { paneStatus } from "../../lib/status.ts";
import { AgentFriend } from "./AgentFriend.tsx";
import { useFriends } from "./friends.ts";
import { AgentFace } from "../office/PetFace.tsx";

/**
 * A split's two friends, or with Pixel office its two pets, replace the ordinary status/agent marks, their moods
 * telling the status. Default keeps the marks, and so does Friends for a tab none of whose agents has a friend.
 */
export function TabFriends({ panes, children }: { panes: PaneInfo[]; children: ReactNode }) {
  const view = useSettings().settings.agentsView;
  const friends = useFriends();
  const machineId = useMachineId();
  const agents = panes.filter((pane) => pane.agent);
  const faces = view === "office" || (view === "friends" && agents.some((pane) => friends[friendKey(machineId, pane.pane_id)]));
  if (!faces || agents.length === 0) return children;
  return <span className={`tab-strip-faces${agents.length > 1 ? " is-split" : ""}`} aria-hidden="true">
    {agents.slice(0, 2).map((pane) => {
      const friend = friends[friendKey(machineId, pane.pane_id)];
      const status = paneStatus(pane as HerdrPane);
      return friend ? <AgentFriend key={pane.pane_id} friend={friend} agent={pane.agent!} status={status === "waiting" ? "working" : status === "unknown" ? undefined : status} />
        : <AgentFace key={pane.pane_id} agent={pane.agent!} size={16} status={status} />;
    })}
  </span>;
}
