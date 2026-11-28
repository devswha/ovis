/**
 * The first message of a tab that continues a conversation with another agent: the turns the chat shows, as plain
 * text, newest kept first, under MAX_FIRST_MESSAGE_CHARS (the most a create request's `first_message` holds). Only
 * what was said is carried: thinking, tool calls and images are left out, and so is any character a queued message
 * may not carry (shared/launch-rules.ts firstMessageFault).
 */
import type { ConversationTurn } from "../../shared/protocol.ts";
import { MAX_FIRST_MESSAGE_CHARS } from "../../shared/launch-rules.ts";

const SPEAKER: Record<ConversationTurn["role"], string> = { user: "User", assistant: "Assistant" };
const CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/gu;
const GAP = "\n\n";

const said = (turn: ConversationTurn): string => turn.parts
  .flatMap((part) => part.kind === "text" && !part.failed ? [part.text.replace(CONTROLS, "").trim()] : [])
  .filter((text) => text !== "")
  .join(GAP);

/** The recap of `turns` for a tab of another agent, from a session of `agent`; null when no turn says anything. */
export function conversationRecap(turns: readonly ConversationTurn[], agent: string, max = MAX_FIRST_MESSAGE_CHARS): string | null {
  const header = `Continuing from a ${agent} session in this folder. Recent conversation:`;
  const blocks: string[] = [];
  let room = max - header.length;
  for (const turn of [...turns].reverse()) {
    const text = said(turn);
    if (text === "") continue;
    const label = `${SPEAKER[turn.role]}:\n`;
    if (GAP.length + label.length + text.length <= room) {
      blocks.unshift(label + text);
      room -= GAP.length + label.length + text.length;
      continue;
    }
    // the oldest turn that fits only in part keeps its end, which the turns after it follow on from
    const keep = room - GAP.length - label.length - 1;
    let tail = keep > 0 ? text.slice(text.length - keep) : "";
    if (/^[\udc00-\udfff]/u.test(tail)) tail = tail.slice(1);
    if (tail !== "") blocks.unshift(`${label}…${tail}`);
    break;
  }
  return blocks.length === 0 ? null : header + GAP + blocks.join(GAP);
}
