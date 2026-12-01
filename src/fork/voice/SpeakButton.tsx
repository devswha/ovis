import { useEffect } from "react";
import { LoaderCircle, Pause, Play, Square, Volume2, VolumeX } from "lucide-react";
import type { ConversationTurn } from "../../../shared/protocol.ts";
import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { replyToSpeak } from "./speakReplies.tsx";
import { speak, stopSpeech, toggleSpeechPause, useSpeechStatus } from "./speech.ts";

/**
 * Optional, device-local playback of a finished agent turn's reply, the words and id an agent that speaks its replies
 * uses (replyToSpeak), so the button shows that reading too. Disabling the setting also stops any current reply.
 */
export function SpeakButton({ paneId, turn }: { paneId: string; turn: ConversationTurn }) {
  const t = useT();
  const { settings } = useSettings();
  const reply = replyToSpeak(paneId, turn);
  const status = useSpeechStatus(reply?.id ?? "");
  useEffect(() => { if (!settings.readAloud) stopSpeech(); }, [settings.readAloud]);
  const started = status === "playing" || status === "paused";
  const busy = started || status === "loading";
  const label = status === "loading" ? t("Preparing the voice…") : status === "playing" ? t("Pause reading") : status === "paused" ? t("Resume reading") : status === "failed" ? t("Couldn't read this aloud. Tap to try again.") : t("Read aloud");
  const tap = () => (started ? toggleSpeechPause() : status === "loading" ? stopSpeech() : reply !== null && speak(reply.id, reply.text, settings.speechVoice));
  if (!settings.readAloud || reply === null) return null;
  return <>
    <button type="button" className={busy ? "chat-meta-btn chat-speak is-active" : "chat-meta-btn chat-speak"} aria-label={label} title={label} aria-pressed={busy} onClick={tap}>
      {status === "loading" ? <LoaderCircle className="chat-speak-progress" aria-hidden="true" /> : status === "playing" ? <Pause aria-hidden="true" /> : status === "paused" ? <Play aria-hidden="true" /> : status === "failed" ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
    </button>
    {started && <button type="button" className="chat-meta-btn chat-speak" aria-label={t("Stop reading")} title={t("Stop reading")} onClick={stopSpeech}><Square aria-hidden="true" /></button>}
  </>;
}
