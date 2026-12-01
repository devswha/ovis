/**
 * Speak replies: an agent switched on from its row's menu reads each reply it ends aloud by itself, on this device
 * only, through the read-aloud queue (speech.ts). Every agent starts silent and a sub-agent inherits nothing.
 */
import { useEffect, useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import type { Machine } from "../../../shared/machines.ts";
import type { ConversationTurn } from "../../../shared/protocol.ts";
import type { RowMenuItem } from "../../components/RowMenu.tsx";
import { fetchPaneConversation } from "../../lib/api.ts";
import { useHiddenMachines } from "../../lib/hiddenMachines.ts";
import { useT, type Translate } from "../../lib/i18n.ts";
import { useSettings, type Settings } from "../../lib/settings.ts";
import { pruneSidebarPins, sidebarPinKey } from "../../lib/sidebarPins.ts";
import { turnSegments } from "../../lib/workBlocks.ts";
import type { ForkSettings } from "../settings/settings.ts";
import { dropSpeech, queueSpeech, stopSpeech, unlockSpeech } from "./speech.ts";

type Speaking = Pick<ForkSettings, "readAloud" | "speakingAgents">;
type Update = (change: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => void;

const speaks = (settings: Speaking, key: string): boolean => settings.readAloud && settings.speakingAgents.includes(key);

// the agents talked to in the office's talk mode (office/talk.tsx): they speak while it is open, their switch untouched
const talking = new Set<string>();
/** Agent `key` speaks its replies while talk mode is open; `null` closes it, stopping the replies only it asked for. */
export function talkTo(key: string | null, settings: Speaking): void {
  if (key !== null) { talking.add(key); return; }
  for (const held of talking) if (!speaks(settings, held)) dropSpeech(held);
  talking.clear();
}
const speaksNow = (settings: Speaking, key: string): boolean => speaks(settings, key) || (settings.readAloud && talking.has(key));

/** An agent row menu's Speak replies switch (AgentSidebar's menu, which the office's desks open too): only with Read aloud on. */
export function forkSpeakRepliesItem(key: string, settings: Speaking, update: Update, t: Translate): RowMenuItem[] {
  if (!settings.readAloud) return [];
  const on = settings.speakingAgents.includes(key);
  return [{
    id: "speak-replies", label: on ? t("Stop speaking replies") : t("Speak replies"), icon: on ? VolumeX : Volume2, checked: on,
    run: () => {
      // the tap is what lets later replies play with none (iOS)
      if (!on) unlockSpeech();
      update(({ speakingAgents }) => ({ speakingAgents: on ? speakingAgents.filter((held) => held !== key) : [...speakingAgents, key] }));
    },
  }];
}

/** The speaker on the row of an agent that speaks its replies. */
export function ForkSpeaksMark({ pinKey }: { pinKey: string | undefined }) {
  const t = useT();
  const { settings } = useSettings();
  if (pinKey === undefined || !speaks(settings, pinKey)) return null;
  return <span className="agent-muted" title={t("Speaks replies")}><Volume2 aria-hidden="true" /><span className="visually-hidden">{t("Speaks replies")}</span></span>;
}

/** Whether the office's desk of `key` wears the speaker. */
export function useSpeaksReplies(key: string): boolean {
  return speaks(useSettings().settings, key);
}

/**
 * The words read aloud for an agent turn, by SpeakButton under it and by an agent that speaks its replies, and their id:
 * only the turn's final message, the prose after its last work, not the progress notes between tool calls. A failed
 * request is not part of the reply: it is never spoken, so the button, which the row hides with it, and the agent agree.
 */
export function replyToSpeak(paneId: string, turn: ConversationTurn): { id: string; text: string } | null {
  const parts = turn.parts.filter((part) => part.kind !== "text" || part.failed !== true);
  const final = turnSegments(parts).filter((segment) => segment.kind === "answer").at(-1);
  const text = (final?.parts ?? []).map((part) => part.text).join("\n\n");
  return text.length === 0 ? null : { id: `${paneId}:${turn.ts ?? ""}:${text.length}`, text };
}

interface Pane { machineId: string; paneId: string; key: string }

/**
 * Each agent's status as this page last saw it, and the turns that ended or began since. A PC that is not connected is
 * forgotten, so what was there when it connects again, as on load, is never a turn that ended.
 */
export function observeTurns(seen: ReadonlyMap<string, string>, machines: readonly Machine[]): { seen: Map<string, string>; ended: Pane[]; began: string[] } {
  const next = new Map<string, string>(), ended: Pane[] = [], began: string[] = [];
  for (const machine of machines) {
    if (machine.state !== "connected") continue;
    for (const pane of machine.snapshot?.panes ?? []) {
      if (pane.agent == null) continue;
      const key = sidebarPinKey(machine.id, pane.pane_id), status = pane.agent_status, before = seen.get(key);
      next.set(key, status);
      // blocked is a turn waiting on the user, not one that ended
      if (before === "working" && (status === "idle" || status === "done")) ended.push({ machineId: machine.id, paneId: pane.pane_id, key });
      else if (before !== undefined && before !== "working" && status === "working") began.push(key);
    }
  }
  return { seen: next, ended, began };
}

/** How often, and how far apart, the conversation is read again while it does not hold the ended turn yet. */
const READS = 3;
const READ_AGAIN_MS = 1500;

/** Speaks the replies of the agents switched on, from the turn ends this page sees. Mounted once (useForkApp). */
export function useSpeakReplies(machines: readonly Machine[]): void {
  const { settings, update } = useSettings();
  const { readAloud, speakingAgents } = settings;
  const hidden = useHiddenMachines();
  const now = useRef({ settings, turns: new Map<string, number>(), spoken: new Map<string, string>() });
  now.current.settings = settings;
  const seen = useRef(new Map<string, string>());

  useEffect(() => {
    const observed = observeTurns(seen.current, machines);
    seen.current = observed.seen;
    const { turns, spoken } = now.current;
    for (const key of observed.began) {
      turns.set(key, (turns.get(key) ?? 0) + 1);
      dropSpeech(key);
    }
    for (const pane of observed.ended) {
      if (!speaksNow(now.current.settings, pane.key)) continue;
      const turn = turns.get(pane.key) ?? 0;
      const current = () => turns.get(pane.key) === turn && speaksNow(now.current.settings, pane.key);
      void (async () => {
        for (let read = 0; read < READS && current(); read++) {
          if (read > 0) await new Promise((resolve) => setTimeout(resolve, READ_AGAIN_MS));
          const conversation = await fetchPaneConversation(pane.paneId, pane.machineId, { prompts: 1, fresh: true }).catch(() => null);
          if (!current()) return;
          // the transcript may not hold the reply yet: its last turn is then the user's, or the reply already read
          const last = conversation?.turns.at(-1);
          const reply = last?.role === "assistant" ? replyToSpeak(pane.paneId, last) : null;
          if (reply === null || spoken.get(pane.key) === reply.id) continue;
          spoken.set(pane.key, reply.id);
          queueSpeech(pane.key, reply.id, reply.text, now.current.settings.speechVoice);
          return;
        }
      })();
    }
  }, [machines]);

  useEffect(() => { if (!readAloud) stopSpeech(); }, [readAloud]);
  const before = useRef(speakingAgents);
  useEffect(() => {
    for (const key of before.current) if (!speakingAgents.includes(key) && !talking.has(key)) dropSpeech(key);
    before.current = speakingAgents;
  }, [speakingAgents]);

  // a gone pane's key leaves, so a pane that later takes its id starts silent; a PC loading or hidden here is not judged
  useEffect(() => {
    if (speakingAgents.length === 0) return;
    const live = new Set(machines.flatMap((machine) => machine.snapshot?.panes.map((pane) => sidebarPinKey(machine.id, pane.pane_id)) ?? []));
    const kept = pruneSidebarPins(speakingAgents, live, machines, hidden);
    if (kept.length < speakingAgents.length) update({ speakingAgents: kept });
  }, [machines, hidden, speakingAgents]);
}
