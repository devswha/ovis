import type { ConversationPart, ConversationTurn, ServerMessage } from "../../shared/protocol.ts";
import { endedOnAnswer } from "./workBlocks.ts";

export type ConversationDeltaFrame = Extract<ServerMessage, { type: "conversation-delta" }>;

export interface LiveStreamOverlay {
  readonly historyId: string | undefined;
  readonly baseTurnCount: number;
  readonly text: string;
  readonly thinking: string;
  readonly textItemId?: string;
  readonly thinkingItemId?: string;
  readonly settling: boolean;
}

export function applyConversationDelta(
  current: LiveStreamOverlay | null,
  frame: ConversationDeltaFrame,
  context: { readonly historyId: string | undefined; readonly turnCount: number },
): LiveStreamOverlay | null {
  if (frame.reset === true) {
    if (current === null) return null;
    if (frame.final === true) {
      if (current.text === "" && current.thinking === "") return null;
      return current.settling ? current : { ...current, settling: true };
    }
    if (frame.kind === undefined) return null;
    if (frame.kind === "text") {
      return current.thinking === "" ? null : { ...current, text: "", textItemId: undefined };
    }
    return current.text === "" ? null : { ...current, thinking: "", thinkingItemId: undefined };
  }

  const delta = frame.delta;
  const kind = frame.kind;
  if (typeof delta !== "string" || delta === "" || (kind !== "text" && kind !== "thinking")) return current;

  if (current === null || current.settling || current.historyId !== context.historyId) {
    return {
      historyId: context.historyId,
      baseTurnCount: context.turnCount,
      text: kind === "text" ? delta : "",
      thinking: kind === "thinking" ? delta : "",
      ...(kind === "text" && frame.item_id !== undefined ? { textItemId: frame.item_id } : {}),
      ...(kind === "thinking" && frame.item_id !== undefined ? { thinkingItemId: frame.item_id } : {}),
      settling: false,
    };
  }

  if (kind === "text") {
    const newItem = frame.item_id !== undefined && current.textItemId !== undefined && frame.item_id !== current.textItemId;
    return {
      ...current,
      text: newItem ? delta : current.text + delta,
      textItemId: frame.item_id ?? current.textItemId,
    };
  }

  const newItem = frame.item_id !== undefined && current.thinkingItemId !== undefined && frame.item_id !== current.thinkingItemId;
  return {
    ...current,
    thinking: newItem ? delta : current.thinking + delta,
    thinkingItemId: frame.item_id ?? current.thinkingItemId,
  };
}

function assistantTailText(turn: ConversationTurn | undefined, kind: "text" | "thinking"): string {
  if (turn?.role !== "assistant") return "";
  for (let i = turn.parts.length - 1; i >= 0; i -= 1) {
    const part = turn.parts[i];
    if (part?.kind === kind) return part.text;
    if (kind === "text" && part?.kind === "tool") return "";
  }
  return "";
}

function textCovers(authoritative: string, streamed: string): boolean {
  if (streamed === "") return true;
  if (authoritative === "") return false;
  return authoritative === streamed || authoritative.startsWith(streamed) || authoritative.endsWith(streamed);
}

/**
 * Reconciles an active or settling live WebSocket overlay against an authoritative
 * `/api/pane/conversation` snapshot so the handoff is atomic with zero flicker or duplicate text.
 */
export function reconcileLiveStreamOverlay(
  overlay: LiveStreamOverlay | null,
  context: {
    readonly historyId: string | undefined;
    readonly turns: readonly ConversationTurn[];
    readonly liveStatus: boolean;
  },
): { readonly overlay: LiveStreamOverlay | null; readonly absorbedText: string | null } {
  if (overlay === null) return { overlay: null, absorbedText: null };
  if (overlay.historyId !== context.historyId) return { overlay: null, absorbedText: null };

  const last = context.turns.at(-1);
  const authoritativeText = assistantTailText(last, "text");
  const authoritativeThinking = assistantTailText(last, "thinking");
  const textCaughtUp = textCovers(authoritativeText, overlay.text);
  const thinkingCaughtUp = textCovers(authoritativeThinking, overlay.thinking);
  const newAssistantLanded = context.turns.length > overlay.baseTurnCount && last?.role === "assistant";

  if (overlay.settling) {
    if (newAssistantLanded || (last?.role === "assistant" && (textCaughtUp && thinkingCaughtUp)) || (last?.role === "assistant" && endedOnAnswer(last)) || !context.liveStatus) {
      return { overlay: null, absorbedText: overlay.text !== "" ? overlay.text : null };
    }
    return { overlay, absorbedText: null };
  }

  if (!context.liveStatus && last?.role === "assistant" && textCaughtUp && thinkingCaughtUp) {
    return { overlay: null, absorbedText: overlay.text !== "" ? overlay.text : null };
  }

  return { overlay, absorbedText: null };
}

/**
 * Merges a live WebSocket delta overlay into the displayed turns:
 * - Extends an already-running trailing assistant turn in place when one exists.
 * - Appends a synthetic live assistant turn when the authoritative transcript has not yet created it
 *   (or when the last turn in the transcript is the previous completed answer).
 */
export function mergeLiveStreamTurns(
  turns: readonly ConversationTurn[],
  overlay: LiveStreamOverlay | null,
  finishedBeforeSend: ConversationTurn | null,
): { readonly turns: readonly ConversationTurn[]; readonly syntheticAssistant: boolean } {
  if (overlay === null || (overlay.text === "" && overlay.thinking === "")) {
    return { turns, syntheticAssistant: false };
  }

  const last = turns.at(-1);
  const extendExisting = last !== undefined
    && last.role === "assistant"
    && last !== finishedBeforeSend
    && !endedOnAnswer(last);

  if (!extendExisting) {
    const parts: ConversationPart[] = [];
    if (overlay.thinking !== "") parts.push({ kind: "thinking", text: overlay.thinking });
    if (overlay.text !== "") parts.push({ kind: "text", text: overlay.text });
    return {
      turns: [...turns, { role: "assistant", ts: null, parts }],
      syntheticAssistant: true,
    };
  }

  const parts: ConversationPart[] = [...last.parts];
  let changed = false;

  if (overlay.thinking !== "") {
    const tail = parts.at(-1);
    if (tail?.kind === "thinking") {
      if (overlay.thinking.length > tail.text.length && overlay.thinking.startsWith(tail.text)) {
        parts[parts.length - 1] = { ...tail, text: overlay.thinking };
        changed = true;
      } else if (!textCovers(tail.text, overlay.thinking)) {
        parts[parts.length - 1] = { ...tail, text: overlay.thinking };
        changed = true;
      }
    } else if (overlay.text === "" && !textCovers(assistantTailText(last, "thinking"), overlay.thinking)) {
      parts.push({ kind: "thinking", text: overlay.thinking });
      changed = true;
    }
  }

  if (overlay.text !== "") {
    const tail = parts.at(-1);
    if (tail?.kind === "text") {
      if (overlay.text.length > tail.text.length && overlay.text.startsWith(tail.text)) {
        parts[parts.length - 1] = { ...tail, text: overlay.text };
        changed = true;
      } else if (!textCovers(tail.text, overlay.text)) {
        if (overlay.textItemId !== undefined) {
          parts.push({ kind: "text", text: overlay.text });
        } else {
          parts[parts.length - 1] = { ...tail, text: overlay.text };
        }
        changed = true;
      }
    } else {
      parts.push({ kind: "text", text: overlay.text });
      changed = true;
    }
  }

  if (!changed) return { turns, syntheticAssistant: false };
  return {
    turns: [...turns.slice(0, -1), { ...last, parts }],
    syntheticAssistant: false,
  };
}

/**
 * Checks whether a newly arrived authoritative answer text was already shown live via
 * WebSocket `conversation-delta` so Option A smooth reveal does not replay it from character 0.
 */
export function matchesAbsorbedStreamText(answerText: string, absorbedText: string | null): boolean {
  if (absorbedText === null || absorbedText === "" || answerText === "") return false;
  const normalizedAnswer = answerText.trim();
  const normalizedAbsorbed = absorbedText.trim();
  if (normalizedAnswer === "" || normalizedAbsorbed === "") return false;
  return normalizedAnswer === normalizedAbsorbed
    || normalizedAnswer.startsWith(normalizedAbsorbed)
    || normalizedAbsorbed.startsWith(normalizedAnswer)
    || normalizedAnswer.endsWith(normalizedAbsorbed);
}
