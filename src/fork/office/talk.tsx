/**
 * Talk mode: the Pixel office over the whole screen, to talk to its agents. A tap on a desk listens through the
 * composer's dictation engine (lib/voice.ts, the Voice input setting's), a second tap sends the words to that agent's
 * pane as the composer's send does, and its next reply is read aloud through Speak replies (voice/speakReplies.tsx).
 */
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { errorNote } from "../../components/VoiceInput.tsx";
import { paneStorageId } from "../../../shared/machines.ts";
import { composerMessage, submitNote } from "../../lib/compose.ts";
import { draftIsEmpty, restoreDraft } from "../../lib/draft.ts";
import { useT } from "../../lib/i18n.ts";
import { useMachineSessions } from "../../lib/machineSessionContext.tsx";
import { paneLifetimes } from "../../lib/paneLifetime.ts";
import { useSettings } from "../../lib/settings.ts";
import { useVoiceInput } from "../../lib/voice.ts";
import { talkTo } from "../voice/speakReplies.tsx";
import { speechBusy, stopSpeech, unlockSpeech, useSpeaking } from "../voice/speech.ts";
import { useLoop } from "./loop.ts";

export interface TalkTarget { key: string; machineId: string; paneId: string }
export interface Talk {
  open: boolean;
  /** the desk listened to now */
  listening: string | null;
  /** the words last sent, under the pet they went to */
  heard: { key: string; text: string } | null;
  /** the hint, or why nothing is heard or sent */
  note: string | null;
  /** words not sent: a recording that finished by itself, or a pane that could not take them; sent or dropped by hand only */
  unsent: { to: TalkTarget; text: string } | null;
  setOpen(open: boolean): void;
  tap(to: TalkTarget): void;
  sendUnsent(): void;
  discardUnsent(): void;
}

export const TalkContext = createContext<Talk | null>(null);
/** a desk's tap while talk mode is open, else null: it then opens the pane as always */
export const useTalk = (): Talk | null => { const talk = useContext(TalkContext); return talk?.open === true ? talk : null; };

// a focused button takes the space bar itself: a focused desk talks through its own click
// input a disconnect left held at the pane (PaneTerminal.tsx's draft, as followFocus.ts reads it) goes before anything
// else: the composer refuses to send past it, and so does talk mode
const holdsInput = ({ machineId, paneId }: TalkTarget): boolean => {
  let raw: string | null = null;
  try { raw = paneLifetimes.paneStorage.getItem(`ovis:terminal-draft:${paneStorageId(machineId, paneId)}`); } catch { /* private mode */ }
  return !draftIsEmpty(restoreDraft(raw, Date.now()));
};

const typing = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName));

/**
 * Whether agent `key`, done, celebrates no more: in talk mode, or while every agent speaks its replies (the office's
 * Speak everyone), its reply is what it was done for, so once it has spoken it, it rests until it works again.
 * Otherwise it celebrates as ever.
 */
export function useSpokeDone(key: string, done: boolean): boolean {
  const { settings } = useSettings();
  const talking = useTalk() !== null || (settings.readAloud && settings.speakEveryone), speaking = useSpeaking(key);
  const [spoke, setSpoke] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !speaking && done) setSpoke(true);
    was.current = speaking;
  }, [speaking]);
  useEffect(() => { if (!done) setSpoke(false); }, [done]);
  return talking && done && spoke;
}

/** `selected` is the desk the space bar talks to; `shown` whether the office shows its talk button at all; tests hand in their microphone. */
export function useTalkMode(shown: boolean, selected: TalkTarget | null, useVoice: typeof useVoiceInput = useVoiceInput): Talk {
  const t = useT();
  const { settings } = useSettings();
  const sessions = useMachineSessions();
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState<Talk["heard"]>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<Talk["unsent"]>(null);
  const [aimed, setAimed] = useState<TalkTarget | null>(null);
  const aim = useRef<TalkTarget | null>(null);
  // only the second tap sends: a take the engine ends by itself (page hidden, time limit) is kept unsent
  const armed = useRef(false);
  const on = open && shown;

  const send = (to: TalkTarget, words: string): void => {
    const message = composerMessage(words.replace(/\s+/g, " ").trim());
    if (message === "") return;
    const keep = (why: string): void => { setUnsent({ to, text: message }); setHeard(null); setFailed(why); };
    if (holdsInput(to)) { keep(t("Not sent: send or discard the held input first.")); return; }
    const sent = sessions?.get(to.machineId).socket.submit(to.paneId, message, message) ?? null;
    if (sent === null) { keep(t("Not sent: this PC is not connected.")); return; }
    setUnsent(null);
    talkTo(to.key, settings);
    setHeard({ key: to.key, text: message });
    void sent.then((result) => { if (!result.ok) keep(submitNote(result.code, result.message)); });
  };
  const voice = useVoice({
    mode: "chat", enabled: on && settings.voiceInput !== "off", polish: false,
    onText: ({ text }) => {
      const to = aim.current, asked = armed.current;
      aim.current = null;
      armed.current = false;
      setAimed(null);
      if (to === null) return;
      if (asked) send(to, text);
      else if (text.trim() !== "") setUnsent({ to, text: text.trim() });
    },
  });

  const tap = (to: TalkTarget): void => {
    unlockSpeech();
    if (speechBusy()) { stopSpeech(); return; }
    if (!voice.available || voice.state === "transcribing") return;
    setFailed(null);
    const recording = voice.state === "starting" || voice.state === "recording";
    if (recording && aim.current?.key === to.key) { armed.current = true; voice.finish(); return; }
    if (recording) voice.cancel();
    armed.current = false;
    aim.current = to;
    setAimed(to);
    setHeard(null);
    voice.press();
  };
  const latest = useRef({ tap, selected });
  latest.current = { tap, selected };

  useEffect(() => {
    if (!on) return;
    const key = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
      else if (event.key === " " && !event.repeat && !typing(event.target) && latest.current.selected !== null) { event.preventDefault(); latest.current.tap(latest.current.selected); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [on]);
  // closed: the take is dropped, and the agents talked to speak no more unless their own switch is on
  const cancel = voice.cancel;
  useEffect(() => {
    if (on) return;
    cancel();
    aim.current = null;
    armed.current = false;
    setAimed(null);
    setHeard(null);
    setFailed(null);
    talkTo(null, settings);
  }, [on]);
  const settingsNow = useRef(settings);
  settingsNow.current = settings;
  useEffect(() => () => { cancel(); talkTo(null, settingsNow.current); }, []);

  const listening = aimed !== null && (voice.state === "starting" || voice.state === "recording") ? aimed.key : null;
  const off = settings.voiceInput === "off" ? t("Turn on Voice input in Settings") : voice.unavailableReason === null ? null : errorNote(t, voice.unavailableReason);
  const note = failed ?? (voice.error === null ? null : errorNote(t, voice.error)) ?? (voice.available ? null : off) ?? (listening === null && voice.state === "idle" ? t("Tap a desk to talk") : null);
  return { open: on, listening, heard, note, unsent, setOpen, tap,
    sendUnsent: () => { if (unsent !== null) { setFailed(null); send(unsent.to, unsent.text); } },
    discardUnsent: () => { setUnsent(null); setFailed(null); } };
}

/** the office's top right button: into talk mode and out of it */
export function TalkButton({ talk }: { talk: Talk }) {
  const t = useT();
  const label = talk.open ? t("Leave talk mode") : t("Talk mode");
  return <button type="button" className="icon-button fork-office-talk-toggle" aria-label={label} title={label} aria-pressed={talk.open} onClick={() => {
    // on a phone the office opens from the drawer: put it away first (App.tsx's own close control), or it stays over the office
    if (!talk.open) document.querySelector<HTMLButtonElement>("#workspace-drawer.is-open .drawer-close")?.click();
    talk.setOpen(!talk.open);
  }}>
    {talk.open ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
  </button>;
}

/** the words not sent, with Send and Discard: nothing goes to a pane without a tap */
export function TalkUnsent({ talk }: { talk: Talk }) {
  const t = useT();
  if (talk.unsent === null) return null;
  return <div className="fork-office-talk-unsent" role="group">
    <span>{talk.unsent.text}</span>
    <button type="button" onClick={talk.sendUnsent}>{t("Send now")}</button>
    <button type="button" onClick={talk.discardUnsent}>{t("Discard")}</button>
  </div>;
}

/** the pulse around the pet listened to, in steps (loop.ts), still under reduced motion */
export function TalkRing() {
  const ref = useLoop<HTMLElement>({ keyframes: [{ opacity: 0.9, transform: "scale(0.92)" }, { opacity: 0.25, transform: "scale(1.12)" }], duration: 1200, easing: "steps(4)", direction: "alternate" });
  return <i ref={ref} className="fork-office-talk-ring" aria-hidden="true" />;
}
