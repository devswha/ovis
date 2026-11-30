import type { Friend } from "../../../shared/friends.ts";
import type { AgentStatus } from "../../../shared/protocol.ts";
import { AgentMark } from "../../components/AgentMark.tsx";
import { useSettings } from "../../lib/settings.ts";
import { useLoop, type LoopSpec } from "../office/loop.ts";
import "./AgentFriend.css";

// each picture named as a plain string, so Vite bundles it and scripts/ci-browser-parallel.ts can follow it
const PICTURES: Record<Friend, URL> = {
  hoshi: new URL("../../assets/friends/hoshi.png", import.meta.url),
  kokoro: new URL("../../assets/friends/kokoro.png", import.meta.url),
  kuma: new URL("../../assets/friends/kuma.png", import.meta.url),
  maru: new URL("../../assets/friends/maru.png", import.meta.url),
  mikan: new URL("../../assets/friends/mikan.png", import.meta.url),
  neko: new URL("../../assets/friends/neko.png", import.meta.url),
  sankaku: new URL("../../assets/friends/sankaku.png", import.meta.url),
  shikaku: new URL("../../assets/friends/shikaku.png", import.meta.url),
  usagi: new URL("../../assets/friends/usagi.png", import.meta.url),
};
const picture = (friend: Friend) => PICTURES[friend].href;

/* The motion stays within the box (percentages are of the friend's own size): a slot that clips, such as a tab, keeps it
   whole. Each stretch between two keyframes steps, as a CSS animation's timing function does. */
const BOUNCE: LoopSpec = {
  keyframes: [
    { offset: 0, transform: "translateY(0) scale(1, 1)", easing: "steps(6)" },
    { offset: 0.45, transform: "translateY(-4%) scale(0.96, 1)", easing: "steps(6)" },
    { offset: 0.9, transform: "translateY(0) scale(1, 0.94)", easing: "steps(6)" },
    { offset: 1, transform: "translateY(0) scale(1, 1)" },
  ],
  duration: 1100, easing: "linear",
};
const WOBBLE: LoopSpec = {
  keyframes: [
    { offset: 0, transform: "translateX(0)", easing: "steps(4)" },
    { offset: 0.25, transform: "translateX(-3%)", easing: "steps(4)" },
    { offset: 0.75, transform: "translateX(3%)", easing: "steps(4)" },
    { offset: 1, transform: "translateX(0)" },
  ],
  duration: 900, easing: "linear",
};

/**
 * An agent's friend (agents-app's friends), in place of its agent's mark: it bounces while the agent
 * works, hops and then waves while a finish waits to be read. An offline row dims it. It fills the box
 * its slot names (AgentFriend.css); with Harness badge on, its `agent`'s mark sits on its corner.
 */
export function AgentFriend({ friend, status, agent }: { friend: Friend; status?: AgentStatus; agent?: string }) {
  const badge = useSettings().settings.friendBadge;
  const mood = status === "working" ? "is-working" : status === "done" ? "is-done" : status === "blocked" ? "is-blocked" : "";
  // working it bounces and blocked it wobbles on and on, on the GPU (office/loop.ts); done hops and waves once (AgentFriend.css)
  const ref = useLoop<HTMLSpanElement>(status === "working" ? BOUNCE : status === "blocked" ? WOBBLE : null);
  return <span ref={ref} className={`agent-friend ${mood}`}>
    <img src={picture(friend)} alt="" draggable={false} />
    {badge && agent && <span className="agent-friend-badge"><AgentMark agent={agent} size={9} /></span>}
  </span>;
}
