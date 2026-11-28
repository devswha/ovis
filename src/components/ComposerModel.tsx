import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Square, SquareCheck, TriangleAlert } from "lucide-react";

import "./ComposerModel.css";

import type { AgentKind } from "../../shared/agents.ts";
import type { ConversationMetadata } from "../../shared/protocol.ts";
import type { PaneModelChoice, PaneModelState } from "../../shared/pane-model.ts";
import { AgentMark } from "./AgentMark.tsx";
import { useRowMenuPosition } from "./useRowMenuPosition.ts";
import { agentDisplayLabel } from "../lib/compose.ts";
import { conversationRecap } from "../lib/conversationRecap.ts";
import { useT } from "../lib/i18n.ts";
import { useMachineApi } from "../lib/machineContext.tsx";
import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { typeAheadFocused } from "../lib/typeAhead.ts";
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

/** The pill's model and level as a button, which opens the menu below. */
export function ModelSwitch({ paneId, agent, control, onSwitchAgent, children }: ModelSwitchProps) {
  const t = useT();
  const { fetchAgentKinds, fetchPaneConversation } = useMachineApi();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // null until the PC has listed them once: the menu then keeps their row's place, so it does not grow under the pointer
  const [agents, setAgents] = useState<AgentKind[] | null>(null);
  const [recap, setRecap] = useState(true);
  const { state, phase, change } = control;
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open || onSwitchAgent === undefined) return;
    let current = true;
    fetchAgentKinds().then(
      (kinds) => { if (current) setAgents(kinds.filter((kind) => kind.kind !== "" && kind.kind !== agent)); },
      () => { if (current) setAgents((known) => known ?? []); },
    );
    return () => { current = false; };
  }, [open, onSwitchAgent, fetchAgentKinds, agent]);

  const switchTo = async (kind: string): Promise<void> => {
    if (onSwitchAgent === undefined) return;
    if (!recap) return onSwitchAgent(kind, null);
    const turns = await fetchPaneConversation(paneId).then((answer) => answer.turns, () => []);
    onSwitchAgent(kind, conversationRecap(turns, agentDisplayLabel(agent)));
  };

  const failed = phase.kind === "failed";
  const title = failed ? phase.reason || t("The agent did not take that choice") : t("Change the model or agent");
  return (
    <>
      <button ref={anchor} type="button" className={`composer-model-info composer-model-switch${failed ? " is-failed" : ""}`}
        aria-haspopup="dialog" aria-expanded={open} aria-busy={phase.kind === "changing" || undefined} title={title}
        onClick={() => { control.settle(); setOpen((now) => !now); }}>
        {children}
        <span className="composer-model-switch-glyph" aria-hidden="true">
          {phase.kind === "changing" ? <LoaderCircle className="composer-model-switch-spinner" /> : failed ? <TriangleAlert /> : <ChevronDown />}
        </span>
        {failed && <span className="visually-hidden">{title}</span>}
      </button>
      {open && anchor.current && state !== null && (
        <ModelMenu anchor={anchor.current} state={state} agents={onSwitchAgent === undefined ? [] : agents} recap={recap} onRecap={setRecap}
          onChange={change} onSwitch={(kind) => void switchTo(kind)} onClose={close} />
      )}
    </>
  );
}

type List = "model" | "effort" | "agent";

interface ModelMenuProps {
  anchor: HTMLElement;
  state: PaneModelState;
  /** the agents a new tab can go on with: null while the first read of them is out, none where no such tab opens */
  agents: readonly AgentKind[] | null;
  recap: boolean;
  onRecap: (pass: boolean) => void;
  onChange: (wanted: Change) => void;
  onSwitch: (kind: string) => void;
  onClose: () => void;
}

const named = (choices: readonly PaneModelChoice[], id: string | null): string => choices.find((choice) => choice.id === id)?.label ?? id ?? "—";

/**
 * What the pill opens: one row that names the model and the effort the agent runs, and one for another agent. Each
 * of the three opens a short list of its own, one at a time, on the menu's side away from the pill: the menu grows
 * from its edge at the pill (useRowMenuPosition's pinned), so the row that was pressed stays under the pointer.
 */
function ModelMenu({ anchor, state, agents, recap, onRecap, onChange, onSwitch, onClose }: ModelMenuProps) {
  const t = useT();
  const id = useId();
  const surface = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<List | null>(null);
  usePhoneSheetBack(onClose);
  const place = useRowMenuPosition({ anchor, surface, align: "end", sheet: false, pinned: true, onClose });
  const offered = { model: state.models.length > 0, effort: state.efforts.length > 0, agent: agents !== null && agents.length > 0 };
  const list = asked !== null && offered[asked] ? asked : null;
  const empty = !offered.model && !offered.effort && agents !== null && !offered.agent;

  useEffect(() => { if (empty) onClose(); }, [empty, onClose]);
  useEffect(() => {
    window.requestAnimationFrame(() => surface.current?.querySelector<HTMLElement>("button")?.focus());
  }, []);
  useLayoutEffect(() => () => {
    if (!typeAheadFocused() && anchor.isConnected) anchor.focus({ preventScroll: true });
  }, [anchor]);
  // the list that opens takes the focus at the choice in force, which also scrolls that row into its view
  useLayoutEffect(() => {
    if (list === null) return;
    const rows = document.getElementById(`${id}-list`);
    (rows?.querySelector<HTMLElement>('[aria-checked="true"]') ?? rows?.querySelector<HTMLElement>("button"))?.focus();
  }, [id, list]);

  // the button takes the focus before its list goes: a row that left with the focus on it would take the menu along (onBlur)
  const show = (next: List | null, trigger: HTMLElement | null | undefined): void => {
    trigger?.focus({ preventScroll: true });
    setAsked(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      if (list === null) onClose();
      else show(null, surface.current?.querySelector<HTMLElement>('[aria-expanded="true"]'));
    };
    const onPointer = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (!surface.current?.contains(target) && !anchor.contains(target)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [anchor, onClose, list]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0 && event.key !== "Home" && event.key !== "End") return;
    const stops = [...(surface.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const from = stops.indexOf(document.activeElement as HTMLElement);
    const last = stops.length - 1;
    event.preventDefault();
    stops[event.key === "Home" ? 0 : event.key === "End" ? last : from < 0 ? (step > 0 ? 0 : last) : (from + step + stops.length) % stops.length]?.focus();
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget as Node | null;
    if (next && (surface.current?.contains(next) || anchor.contains(next))) return;
    onClose();
  };

  const choices = list === "model" ? state.models : list === "effort" ? state.efforts : [];
  const chosen = list === "model" ? state.current.model : state.current.effort;
  const home = Math.max(0, choices.findIndex((choice) => choice.id === chosen));
  const part = (which: "model" | "effort", name: string, value: string): ReactNode => (
    <button type="button" id={`${id}-${which}`} className="menu-item composer-model-part" aria-expanded={list === which} aria-controls={list === which ? `${id}-list` : undefined}
      onClick={(event) => show(list === which ? null : which, event.currentTarget)}>
      <span className="composer-model-part-name">{name}</span>{" "}
      <span className="composer-model-part-value" title={value}>{value}</span>
      <ChevronDown aria-hidden="true" />
    </button>
  );
  const rows = list !== null && (
    <div id={`${id}-list`} className="composer-model-list">
      {/* the summary choice stays above the agents it applies to, however far they are scrolled */}
      {list === "agent" && (
        <button type="button" role="checkbox" aria-checked={recap} className="menu-item composer-model-recap" onClick={() => onRecap(!recap)}>
          {recap ? <SquareCheck aria-hidden="true" /> : <Square aria-hidden="true" />}
          <span className="menu-item-main">{t("Pass a summary")}</span>
        </button>
      )}
      <div className="composer-model-rows" role="menu" aria-labelledby={`${id}-${list}`}>
        {list === "agent" ? agents?.map((kind, index) => (
          <button key={kind.kind} type="button" role="menuitem" tabIndex={index === 0 ? 0 : -1} className="menu-item" onClick={() => { onClose(); onSwitch(kind.kind); }}>
            <AgentMark agent={kind.kind} size={16} />
            <span className="menu-item-main">{kind.label}</span>
          </button>
        )) : choices.map((choice, index) => (
          <button key={choice.id} type="button" role="menuitemradio" aria-checked={choice.id === chosen} tabIndex={index === home ? 0 : -1} className="menu-item"
            onClick={() => { onClose(); onChange(list === "model" ? { model: choice.id } : { effort: choice.id }); }}>
            <span className="menu-item-main">{choice.label}</span>
            {choice.id === chosen && <Check aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
  const rule = rows && <span className="composer-model-rule" role="separator" />;
  const up = place !== null && "bottom" in place;

  if (empty) return null;
  return createPortal(
    <div ref={surface} className="menu composer-model-menu" role="dialog" aria-label={t("Model and reasoning")} style={place ?? { visibility: "hidden" }}
      onKeyDown={onKeyDown} onBlur={onBlur} onMouseDown={(event) => event.preventDefault()}>
      {up && rows}
      {up && rule}
      {(offered.model || offered.effort) && (
        <div className="composer-model-picks">
          {offered.model && part("model", t("Model"), named(state.models, state.current.model))}
          {offered.model && offered.effort && <span className="composer-model-dot" aria-hidden="true">·</span>}
          {offered.effort && part("effort", t("Effort"), named(state.efforts, state.current.effort))}
        </div>
      )}
      {(agents === null || offered.agent) && (
        <button type="button" id={`${id}-agent`} className="menu-item" aria-expanded={list === "agent"} aria-controls={list === "agent" ? `${id}-list` : undefined}
          aria-disabled={agents === null || undefined} onClick={(event) => { if (agents !== null) show(list === "agent" ? null : "agent", event.currentTarget); }}>
          <span className="menu-item-main">{t("Other agent…")}</span>
        </button>
      )}
      {!up && rule}
      {!up && rows}
    </div>,
    document.body,
  );
}
