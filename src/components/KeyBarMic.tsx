import { useCallback, useEffect, useRef } from "react";

import { MicButton, VoiceRecordingPill, useDictation } from "./VoiceInput.tsx";
import { useSettings } from "../lib/settings.ts";

/**
 * The floating key bar's mic while typing goes straight to the terminal. A dictation may still
 * revise its words while the take runs, and a terminal cannot take typed text back, so what is said
 * is held here and typed in once the take ends. Text the pane cannot take then (a lost connection,
 * a held draft) waits in the input line's draft instead of being sent later.
 */
export function KeyBarMic({ active, connected, onInsert, onHold, onNote }: {
  active: boolean;
  connected: boolean;
  onInsert: (text: string) => false | Promise<true | string>;
  onHold: (text: string) => void;
  onNote: (note: string | null) => void;
}) {
  const { settings } = useSettings();
  const box = useRef<HTMLTextAreaElement>(null);
  const said = useRef("");
  const recording = useRef(false);
  const flush = useCallback((): void => {
    const text = said.current;
    said.current = "";
    if (text.trim() === "") return;
    const sent = onInsert(text);
    if (sent === false) onHold(text);
    else void sent.then((result) => { if (result !== true) { onHold(text); onNote(result); } });
  }, [onHold, onInsert, onNote]);
  const dictation = useDictation({
    mode: "terminal",
    active,
    connected,
    polish: settings.voicePolishTerminal,
    box,
    read: () => said.current,
    write: (value) => {
      said.current = value;
      if (!recording.current) flush();
    },
    onNote,
  });
  const state = dictation.voice.state;
  recording.current = state !== "idle";
  useEffect(() => {
    if (state === "idle") flush();
  }, [state, flush]);
  // the bar has no room for a mic that cannot record here (dictation off, an http page, no engine)
  if (!dictation.shown || !dictation.voice.available) return null;
  return (
    <span className="key-bar-mic">
      <MicButton dictation={dictation} disabled={!connected} />
      <VoiceRecordingPill dictation={dictation} align="end" />
    </span>
  );
}
