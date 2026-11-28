import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Cpu, Gauge, LoaderCircle, MessageSquareText, TriangleAlert } from "lucide-react";

import "./ComposerModel.css";

import type { AgentKind } from "../../shared/agents.ts";
import type { ConversationMetadata } from "../../shared/protocol.ts";
import type { PaneModelState } from "../../shared/pane-model.ts";
import { AgentMark } from "./AgentMark.tsx";
import { RowMenu, type RowMenuItem } from "./RowMenu.tsx";
import { agentDisplayLabel } from "../lib/compose.ts";
import { conversationRecap } from "../lib/conversationRecap.ts";
import { useT } from "../lib/i18n.ts";
import { useMachineApi } from "../lib/machineContext.tsx";
import { userErrorMessage } from "../lib/userError.ts";

type Change = { model: string } | { effort: string };
type Phase = { kind: "idle" } | { kind: "changing" } | { kind: "failed"; reason: string };

/**
 * The model controls of the pane's agent (GET /api/pane/model), read again whenever what the pane reports of it may
 * have moved, and the model and effort the pill shows: what the agent answered a change with, until the conversation
 * reports something else, then the conversation's, else the agent's own answer (an ACP child's conversation names none).
 */
export function usePaneModel(paneId: string, agent: string | null, metadata: ConversationMetadata | null | undefined, enabled: boolean, status: unknown) {
  const { fetchPaneModel, changePaneModel } = useMachineApi();
  const [state, setState] = useState<PaneModelState | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [answered, setAnswered] = useState<{ state: PaneModelState; reported: string } | null>(null);
  const reported = `${metadata?.model ?? ""}\0${metadata?.reasoning_effort ?? ""}`;
  const [read, setRead] = useState(0);

  useEffect(() => {
    if (!enabled) { setState(null); return; }
    const controller = new AbortController();
    fetchPaneModel(paneId, controller.signal).then(
      (next) => { if (!controller.signal.aborted) setState(next); },
      () => { if (!controller.signal.aborted) setState(null); },
    );
    return () => controller.abort();
  }, [fetchPaneModel, paneId, agent, enabled, reported, status, read]);

  const change = (wanted: Change): void => {
    setPhase({ kind: "changing" });
    changePaneModel({ pane_id: paneId, ...wanted }).then((after) => {
      setState(after);
      setAnswered({ state: after, reported });
      setPhase(after.applied ? { kind: "idle" } : { kind: "failed", reason: "" });
    }, (error: unknown) => {
      const { message, detail } = userErrorMessage(error);
      setPhase({ kind: "failed", reason: detail ?? message });
      setRead((count) => count + 1);
    });
  };

  const shown = answered !== null && answered.reported === reported ? answered.state.current
    : { model: metadata?.model ?? state?.current.model ?? null, effort: metadata?.reasoning_effort ?? state?.current.effort ?? null };
  return { state, phase, shown, change, settle: () => setPhase((now) => now.kind === "failed" ? { kind: "idle" } : now) };
}

interface ModelSwitchProps {
  paneId: string;
  agent: string | null;
  control: ReturnType<typeof usePaneModel>;
  /** opens a new tab in this pane's folder with `agent`, its first message `firstMessage` */
  onSwitchAgent?: (agent: string, firstMessage: string | null) => void;
  children: ReactNode;
}

/** The pill's model and level as a button: the agent's models and efforts, and a new tab with another agent. */
export function ModelSwitch({ paneId, agent, control, onSwitchAgent, children }: ModelSwitchProps) {
  const t = useT();
  const { fetchAgentKinds, fetchPaneConversation } = useMachineApi();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [agents, setAgents] = useState<AgentKind[]>([]);
  const [recap, setRecap] = useState(true);
  const { state, phase, change } = control;

  useEffect(() => {
    if (!open || onSwitchAgent === undefined) return;
    let current = true;
    fetchAgentKinds().then((kinds) => { if (current) setAgents(kinds.filter((kind) => kind.kind !== "" && kind.kind !== agent)); }, () => {});
    return () => { current = false; };
  }, [open, onSwitchAgent, fetchAgentKinds, agent]);

  const switchTo = async (kind: string): Promise<void> => {
    if (onSwitchAgent === undefined) return;
    if (!recap) return onSwitchAgent(kind, null);
    const turns = await fetchPaneConversation(paneId).then((answer) => answer.turns, () => []);
    onSwitchAgent(kind, conversationRecap(turns, agentDisplayLabel(agent)));
  };

  const items: RowMenuItem[] = [];
  if (state !== null) {
    // the check marks the current one: an icon repeated on every row would say nothing
    state.models.forEach((model, at) => items.push({ id: `model:${model.id}`, label: model.label, icon: Cpu, glyph: false, ...(at === 0 ? { heading: t("Model") } : {}),
      checked: model.id === state.current.model, run: () => change({ model: model.id }) }));
    state.efforts.forEach((effort, at) => items.push({ id: `effort:${effort.id}`, label: effort.label, icon: Gauge, glyph: false,
      ...(at === 0 ? { heading: t("Reasoning effort"), divider: items.length > 0 } : {}),
      checked: effort.id === state.current.effort, run: () => change({ effort: effort.id }) }));
  }
  if (onSwitchAgent !== undefined && agents.length > 0) {
    // the summary choice before the agents it applies to, where a long list cannot push it out of sight
    items.push({ id: "recap", label: t("Pass a summary of this conversation"), icon: MessageSquareText, checked: recap, keepOpen: true,
      heading: t("Continue in a new tab with"), divider: items.length > 0, run: () => setRecap((on) => !on) });
    for (const kind of agents) items.push({ id: `agent:${kind.kind}`, label: kind.label, icon: Cpu, glyph: <AgentMark agent={kind.kind} size={16} />, run: () => void switchTo(kind.kind) });
  }

  const failed = phase.kind === "failed";
  const title = failed ? phase.reason || t("The agent did not take that choice") : t("Change the model or agent");
  return (
    <>
      <button ref={anchor} type="button" className={`composer-model-info composer-model-switch${failed ? " is-failed" : ""}`}
        aria-haspopup="menu" aria-expanded={open} aria-busy={phase.kind === "changing" || undefined} title={title}
        onClick={() => { control.settle(); setOpen((now) => !now); }}>
        {children}
        <span className="composer-model-switch-glyph" aria-hidden="true">
          {phase.kind === "changing" ? <LoaderCircle className="composer-model-switch-spinner" /> : failed ? <TriangleAlert /> : <ChevronDown />}
        </span>
        {failed && <span className="visually-hidden">{title}</span>}
      </button>
      {open && anchor.current && items.length > 0 && (
        <RowMenu anchor={anchor.current} title={t("Model and reasoning")} items={items} align="start" onClose={() => setOpen(false)} />
      )}
    </>
  );
}
