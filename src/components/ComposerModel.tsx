import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Plus, Search, Square, SquareCheck, TriangleAlert } from "lucide-react";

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
import { SHEET_QUERY } from "../lib/sheets.ts";
import { typeAheadFocused } from "../lib/typeAhead.ts";
import { useMediaQuery } from "../lib/useMediaQuery.ts";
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

/** The pill's model and level as a button, which opens the panel below. */
export function ModelSwitch({ paneId, agent, control, onSwitchAgent, children }: ModelSwitchProps) {
  const t = useT();
  const { fetchAgentKinds, fetchPaneConversation } = useMachineApi();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // null until the PC has listed them once: the panel then keeps the rail's place, so it does not widen under the pointer
  const [agents, setAgents] = useState<AgentKind[] | null>(null);
  const [recap, setRecap] = useState(true);
  const { state, phase, change } = control;
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open || onSwitchAgent === undefined) return;
    let current = true;
    fetchAgentKinds().then(
      (kinds) => { if (current) setAgents(kinds.filter((kind) => kind.kind !== "")); },
      () => { if (current) setAgents((known) => known ?? []); },
    );
    return () => { current = false; };
  }, [open, onSwitchAgent, fetchAgentKinds]);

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
        <ModelMenu anchor={anchor.current} state={state} agent={agent} agents={onSwitchAgent === undefined ? [] : agents} recap={recap} onRecap={setRecap}
          onChange={change} onSwitch={(kind) => void switchTo(kind)} onClose={close} />
      )}
    </>
  );
}

/** the models a long list shows before Show more; a list one longer shows whole, where the row would hide one model */
const SHOWN = 6;
const PARTS = ".composer-model-rail, .composer-model-models, .composer-model-efforts, .composer-model-other";

interface ModelMenuProps {
  anchor: HTMLElement;
  state: PaneModelState;
  agent: string | null;
  /** the agents this PC starts: null while the first read of them is out, none where no new tab opens */
  agents: readonly AgentKind[] | null;
  recap: boolean;
  onRecap: (pass: boolean) => void;
  onChange: (wanted: Change) => void;
  onSwitch: (kind: string) => void;
  onClose: () => void;
}

/**
 * What the pill opens, as one panel: a rail of agents (the pane's own on top), the models under a field that filters
 * them, and the reasoning levels, each list with a check on what the agent runs. Another agent picked in the rail
 * covers the two lists with its own rows: whether a summary goes along, and the new tab. The panel hangs from its edge
 * at the pill (useRowMenuPosition's pinned) and nothing typed or picked in it changes its size, so what was pressed
 * stays under the pointer.
 */
function ModelMenu({ anchor, state, agent, agents, recap, onRecap, onChange, onSwitch, onClose }: ModelMenuProps) {
  const t = useT();
  const id = useId();
  const surface = useRef<HTMLDivElement>(null);
  const stacked = useMediaQuery(SHEET_QUERY);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  // a model in force past the fold opens the list whole: its check is what the list is opened to see
  const [whole, setWhole] = useState(() => state.models.findIndex((choice) => choice.id === state.current.model) >= SHOWN);
  const revealed = useRef(false);
  usePhoneSheetBack(onClose);
  const place = useRowMenuPosition({ anchor, surface, align: "end", sheet: false, pinned: true, onClose });

  const others = agents?.filter((kind) => kind.kind !== agent) ?? null;
  const other = others?.find((kind) => kind.kind === picked) ?? null;
  const rail = others === null || others.length > 0;
  const offered = { model: state.models.length > 0, effort: state.efforts.length > 0 };
  const empty = !offered.model && !offered.effort && !rail;

  const terms = query.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const matches = terms.length === 0 ? state.models : state.models.filter((choice) => {
    const words = `${choice.label}\n${choice.id}`.toLocaleLowerCase();
    return terms.every((term) => words.includes(term));
  });
  const long = state.models.length > SHOWN + 1;
  const folded = long && !whole && terms.length === 0;
  const models = folded ? matches.slice(0, SHOWN) : matches;
  // the rows' box: the list's own rows, or six and Show more with half a row to spare, which a list that scrolls there ends on
  const room = { "--model-count": long ? SHOWN + 1.5 : state.models.length } as CSSProperties;

  useEffect(() => { if (empty) onClose(); }, [empty, onClose]);
  useEffect(() => {
    window.requestAnimationFrame(() => {
      const panel = surface.current;
      // a finger gets no keyboard it did not ask for: the field waits for a tap there
      const field = window.matchMedia?.("(pointer: coarse)").matches === true ? null : panel?.querySelector<HTMLElement>("input");
      (field ?? panel?.querySelector<HTMLElement>('[role="menu"] [tabindex="0"]') ?? panel?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    });
  }, []);
  useLayoutEffect(() => () => {
    if (!typeAheadFocused() && anchor.isConnected) anchor.focus({ preventScroll: true });
  }, [anchor]);
  // a list that scrolls as it opens (whole, or on a screen too short for it) shows the model in force, mid-way
  useLayoutEffect(() => {
    const list = surface.current?.querySelector<HTMLElement>(".composer-model-models > .composer-model-rows");
    const row = list?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (list && row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - row.offsetHeight) / 2;
  }, []);
  // the model that takes Show more's place takes the focus it had
  useLayoutEffect(() => {
    if (!whole || !revealed.current) return;
    revealed.current = false;
    surface.current?.querySelectorAll<HTMLElement>('.composer-model-models [role="menuitemradio"]')[SHOWN]?.focus();
  }, [whole]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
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
  }, [anchor, onClose]);

  // Tab goes from part to part; the arrows, Home and End move within one. The field is the models' first stop: Down
  // leaves it for the first row and Up from that row comes back, and its other keys stay the text's own
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const from = event.target as HTMLElement;
    const part = from.closest<HTMLElement>(PARTS);
    if (part === null || event.nativeEvent.isComposing) return;
    if (event.key === "Tab") {
      // the browser's own Tab would stop at a list's checked row on the way out of that list: the next part's stop takes
      // the focus instead. Another agent's rows are two plain stops, and past the last part Tab leaves the panel
      const parts = [...(surface.current?.querySelectorAll<HTMLElement>(PARTS) ?? [])].filter((each) => each.closest("[inert]") === null && !each.matches(".composer-model-other"));
      const at = parts.indexOf(part);
      const stop = at < 0 ? null : parts[at + (event.shiftKey ? -1 : 1)]?.querySelector<HTMLElement>('input, [tabindex="0"]');
      if (!stop) return;
      event.preventDefault();
      stop.focus();
      return;
    }
    const tabs = part.getAttribute("role") === "tablist";
    const field = from.tagName === "INPUT";
    const step = event.key === "ArrowDown" || (tabs && event.key === "ArrowRight") ? 1 : event.key === "ArrowUp" || (tabs && event.key === "ArrowLeft") ? -1 : 0;
    if (field ? step !== 1 : step === 0 && event.key !== "Home" && event.key !== "End") return;
    const stops = [...part.querySelectorAll<HTMLElement>("button")];
    const at = stops.indexOf(from);
    const next = event.key === "Home" || field ? stops[0]
      : event.key === "End" ? stops.at(-1)
      : at + step < 0 ? part.querySelector<HTMLElement>("input") ?? stops.at(-1)
      : stops[(at + step) % stops.length];
    if (next === undefined) return;
    event.preventDefault();
    // a tab the arrows reach is picked as it takes the focus: its rows are there at once
    if (tabs) next.click();
    else next.focus();
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget as Node | null;
    if (next && (surface.current?.contains(next) || anchor.contains(next))) return;
    onClose();
  };

  // a control that left with the focus on it would take the panel along (onBlur): what stays takes the focus first.
  // A key leaves it on the tab; a press leaves it on the panel, where the browser would otherwise ring the tab
  const pick = (kind: string | null, tab: HTMLElement, pressed: boolean): void => {
    if (pressed && kind === (other?.kind ?? null)) return;
    (pressed ? surface.current : tab)?.focus({ preventScroll: true });
    setPicked(kind);
  };
  const showAll = (more: HTMLElement): void => {
    if (document.activeElement === more) {
      revealed.current = true;
      (more.previousElementSibling as HTMLElement | null)?.focus({ preventScroll: true });
    }
    setWhole(true);
  };

  const tab = (kind: string | null, label: string, index: number): ReactNode => {
    const selected = kind === (other?.kind ?? null);
    const mark = kind ?? agent;
    return (
      <button key={kind ?? ""} type="button" role="tab" id={`${id}-tab-${index}`} className="composer-model-agent" aria-selected={selected} aria-controls={selected ? `${id}-stage` : undefined}
        aria-label={label} title={label} tabIndex={selected ? 0 : -1} onClick={(event) => pick(kind, event.currentTarget, event.detail > 0)}>
        {mark !== null && <AgentMark agent={mark} size={18} />}
      </button>
    );
  };
  const rows = (which: "model" | "effort", choices: readonly PaneModelChoice[]): ReactNode => {
    const chosen = state.current[which];
    const home = Math.max(0, choices.findIndex((choice) => choice.id === chosen));
    return choices.map((choice, index) => (
      <button key={choice.id} type="button" role="menuitemradio" aria-checked={choice.id === chosen} tabIndex={index === home ? 0 : -1} className="menu-item" title={choice.label}
        onClick={() => { onClose(); onChange(which === "model" ? { model: choice.id } : { effort: choice.id }); }}>
        <span className="menu-item-main">{choice.label}</span>
        {choice.id === chosen && <Check aria-hidden="true" />}
      </button>
    ));
  };
  const shown = other === null ? 0 : (others?.indexOf(other) ?? 0) + 1;

  if (empty) return null;
  return createPortal(
    <div ref={surface} className="menu composer-model-menu" role="dialog" aria-label={t("Model and reasoning")} tabIndex={-1} style={place ?? { visibility: "hidden" }}
      onKeyDown={onKeyDown} onBlur={onBlur} onMouseDown={(event) => { if ((event.target as HTMLElement).tagName !== "INPUT") event.preventDefault(); }}>
      {rail && (
        <div className="composer-model-rail" role="tablist" aria-label={t("Agents")} aria-orientation={stacked ? "horizontal" : "vertical"}>
          {tab(null, agents?.find((kind) => kind.kind === agent)?.label ?? agentDisplayLabel(agent), 0)}
          {others?.map((kind, index) => tab(kind.kind, kind.label, index + 1))}
        </div>
      )}
      <div className="composer-model-stage" id={`${id}-stage`} role={rail ? "tabpanel" : undefined} aria-labelledby={rail ? `${id}-tab-${shown}` : undefined}>
        {/* covered, the pane's own lists keep their room: the panel is as large with another agent's rows as without */}
        <div className="composer-model-own" inert={other !== null}>
          {offered.model && (
            <div className="composer-model-models" style={room}>
              <label className="composer-model-search">
                <Search aria-hidden="true" />
                <input type="search" className="input" value={query} placeholder={t("Search models…")} aria-label={t("Search models…")} aria-controls={`${id}-models`}
                  autoComplete="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    const first = terms.length > 0 && event.key === "Enter" && !event.nativeEvent.isComposing ? models[0] : undefined;
                    if (first === undefined) return;
                    event.preventDefault();
                    onClose();
                    onChange({ model: first.id });
                  }} />
              </label>
              <span className="composer-model-rule" role="separator" />
              {models.length === 0
                ? <p id={`${id}-models`} className="composer-model-rows composer-model-none" role="status">{t("No matches")}</p>
                : (
                  <div id={`${id}-models`} className="composer-model-rows" role="menu" aria-label={t("Model")}>
                    {rows("model", models)}
                    {folded && (
                      <button type="button" role="menuitem" tabIndex={-1} className="menu-item composer-model-more" onClick={(event) => showAll(event.currentTarget)}>
                        <span className="menu-item-main">{t("Show more")}</span>
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
          {offered.effort && (
            <div className="composer-model-efforts">
              <div className="menu-heading composer-model-head" id={`${id}-effort`}>{t("Reasoning")}</div>
              <span className="composer-model-rule" role="separator" />
              <div className="composer-model-rows" role="menu" aria-labelledby={`${id}-effort`}>{rows("effort", state.efforts)}</div>
            </div>
          )}
        </div>
        {other !== null && (
          <div className="composer-model-other">
            <div className="composer-model-head"><span className="menu-item-main">{other.label}</span></div>
            <span className="composer-model-rule" role="separator" />
            <button type="button" role="checkbox" aria-checked={recap} className="menu-item composer-model-recap" onClick={() => onRecap(!recap)}>
              {recap ? <SquareCheck aria-hidden="true" /> : <Square aria-hidden="true" />}
              <span className="menu-item-main">{t("Pass a summary")}</span>
            </button>
            <button type="button" className="menu-item" onClick={() => { onClose(); onSwitch(other.kind); }}>
              <Plus aria-hidden="true" />
              <span className="menu-item-main">{t("Open in new tab…")}</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
