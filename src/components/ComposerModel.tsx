/**
 * The composer's model switch. The panel it opens (ModelMenu) is adapted from T3 Code's model picker:
 * apps/web/src/components/chat/ModelPickerContent.tsx, ModelListRow.tsx, ComposerModelEffort.tsx and
 * ProviderModelPicker.tsx (MIT, Copyright (c) 2026 T3 Tools Inc.; THIRD_PARTY_NOTICES.md).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Search, TriangleAlert } from "lucide-react";

import "./ComposerModel.css";

import type { ConversationMetadata } from "../../shared/protocol.ts";
import type { PaneModelEffort, PaneModelState } from "../../shared/pane-model.ts";
import { AgentMark } from "./AgentMark.tsx";
import { useRowMenuPosition } from "./useRowMenuPosition.ts";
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
 * reports something else or the pane runs another agent, then the conversation's, else the agent's own answer (an ACP
 * child's conversation names none).
 */
export function usePaneModel(paneId: string, agent: string | null, metadata: ConversationMetadata | null | undefined, enabled: boolean, status: unknown) {
  const { fetchPaneModel, changePaneModel } = useMachineApi();
  const [state, setState] = useState<PaneModelState | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [answered, setAnswered] = useState<{ state: PaneModelState; reported: string } | null>(null);
  const reported = `${agent ?? ""}\0${metadata?.model ?? ""}\0${metadata?.reasoning_effort ?? ""}`;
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
    // one change at a time: a second choice made while the agent has not answered the first is not sent
    if (phase.kind === "changing") return;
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
  return { agent, state, phase, shown, change, settle: () => setPhase((now) => now.kind === "failed" ? { kind: "idle" } : now) };
}

interface ModelSwitchProps {
  control: ReturnType<typeof usePaneModel>;
  children: ReactNode;
}

/**
 * The pill's model and level. Where the pane's agent lists what it can run (`control.state`), they are the button
 * below; in any other pane, and until the agent has answered, they are the words alone, with nothing to press.
 */
export function ModelSwitch({ control, children }: ModelSwitchProps) {
  const t = useT();
  const { state } = control;
  return state === null
    ? <span className="composer-model-info" aria-label={t("Model and reasoning")}>{children}</span>
    : <ModelButton control={control} state={state}>{children}</ModelButton>;
}

/** The model and the level as a button, which opens the panel below. */
function ModelButton({ control, state, children }: ModelSwitchProps & { state: PaneModelState }) {
  const t = useT();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { phase, change } = control;
  const close = useCallback(() => setOpen(false), []);

  const failed = phase.kind === "failed";
  const title = failed ? phase.reason || t("The agent did not take that choice") : t("Change the model");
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
      {open && anchor.current && <ModelMenu anchor={anchor.current} agent={control.agent} state={state} onChange={change} onClose={close} />}
    </>
  );
}

/** the models a long list shows before Show more; a list one longer shows whole, where the row would hide one model */
const SHOWN = 6;
const PARTS = ".composer-model-models, .composer-model-efforts";

interface ModelMenuProps {
  anchor: HTMLElement;
  /** the pane's agent, whose mark every model's row starts with */
  agent: string | null;
  state: PaneModelState;
  onChange: (wanted: Change) => void;
  onClose: () => void;
}

/**
 * What the pill opens, as one panel, drawn as T3 Code draws its model picker: the models under a field that filters
 * them, each row the agent's mark, the name and a check after the name of the one the agent runs; and, where the agent
 * reports any, the reasoning levels in a column beside them, under a head that names the model they are of, with a
 * check on the level in force and Default on the one the agent names as that model's own. The panel hangs from its
 * edge at the pill (useRowMenuPosition's pinned) and nothing typed or picked in it changes its size, so what was
 * pressed stays under the pointer.
 */
function ModelMenu({ anchor, agent, state, onChange, onClose }: ModelMenuProps) {
  const t = useT();
  const id = useId();
  const surface = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // a model in force past the fold opens the list whole: its check is what the list is opened to see
  const [whole, setWhole] = useState(() => state.models.findIndex((choice) => choice.id === state.current.model) >= SHOWN);
  const revealed = useRef(false);
  usePhoneSheetBack(onClose);
  const place = useRowMenuPosition({ anchor, surface, align: "end", sheet: false, pinned: true, onClose });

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

  useEffect(() => {
    window.requestAnimationFrame(() => {
      const panel = surface.current;
      // a finger gets no keyboard it did not ask for: the field waits for a tap there
      const field = window.matchMedia?.("(pointer: coarse)").matches === true ? null : panel?.querySelector<HTMLElement>("input");
      (field ?? panel?.querySelector<HTMLElement>('[role="menu"] [tabindex="0"]'))?.focus({ preventScroll: true });
    });
  }, []);
  useLayoutEffect(() => () => {
    if (!typeAheadFocused() && anchor.isConnected) anchor.focus({ preventScroll: true });
  }, [anchor]);
  // a list that opens with what is in force outside its box (whole, a phone's shorter box, a screen too short for it)
  // is scrolled to show it mid-way: read once the panel has its place, which is what cuts a list on a short screen
  const placed = place !== null;
  useLayoutEffect(() => {
    if (!placed) return;
    for (const list of surface.current?.querySelectorAll<HTMLElement>(".composer-model-rows") ?? []) {
      const row = list.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!row) continue;
      const [box, at] = [list.getBoundingClientRect(), row.getBoundingClientRect()];
      if (at.top < box.top || at.bottom > box.bottom) list.scrollTop += at.top - box.top - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [placed]);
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
      // the focus instead, and past the last part Tab leaves the panel
      const parts = [...(surface.current?.querySelectorAll<HTMLElement>(PARTS) ?? [])];
      const stop = parts[parts.indexOf(part) + (event.shiftKey ? -1 : 1)]?.querySelector<HTMLElement>('input, [tabindex="0"]');
      if (!stop) return;
      event.preventDefault();
      stop.focus();
      return;
    }
    const field = from.tagName === "INPUT";
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (field ? step !== 1 : step === 0 && event.key !== "Home" && event.key !== "End") return;
    const stops = [...part.querySelectorAll<HTMLElement>("button")];
    const at = stops.indexOf(from);
    const next = event.key === "Home" || field ? stops[0]
      : event.key === "End" ? stops.at(-1)
      : at + step < 0 ? part.querySelector<HTMLElement>("input") ?? stops.at(-1)
      : stops[(at + step) % stops.length];
    if (next === undefined) return;
    event.preventDefault();
    next.focus();
  };
  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const next = event.relatedTarget as Node | null;
    if (next && (surface.current?.contains(next) || anchor.contains(next))) return;
    onClose();
  };

  // a control that left with the focus on it would take the panel along (onBlur): what stays takes the focus first
  const showAll = (more: HTMLElement): void => {
    if (document.activeElement === more) {
      revealed.current = true;
      (more.previousElementSibling as HTMLElement | null)?.focus({ preventScroll: true });
    }
    setWhole(true);
  };

  // the model the levels are of: by its listed name, or by the id the agent gave where its list has no such model
  const running = state.models.find((choice) => choice.id === state.current.model)?.label ?? state.current.model;

  const rows = (which: "model" | "effort", choices: readonly PaneModelEffort[]): ReactNode => {
    const chosen = state.current[which];
    const home = Math.max(0, choices.findIndex((choice) => choice.id === chosen));
    return choices.map((choice, index) => {
      const checked = choice.id === chosen;
      return (
        <button key={choice.id} type="button" role="menuitemradio" aria-checked={checked} tabIndex={index === home ? 0 : -1} className="menu-item" title={choice.label}
          onClick={() => { onClose(); onChange(which === "model" ? { model: choice.id } : { effort: choice.id }); }}>
          {/* every row is the pane's own agent, which the pill names: its mark is drawn per row and read on none */}
          {which === "model" && agent !== null && <span className="composer-model-mark" aria-hidden="true"><AgentMark agent={agent} size={16} /></span>}
          <span className="menu-item-main">{choice.label}</span>
          {/* on the level in force the check stands where Default would, and Default is still read */}
          {choice.default && <span className={`composer-model-default${checked ? " visually-hidden" : ""}`}>{t("Default")}</span>}
          {checked && <Check className="composer-model-check" aria-hidden="true" />}
        </button>
      );
    });
  };

  return createPortal(
    <div ref={surface} className="menu composer-model-menu" role="dialog" aria-label={t("Model and reasoning")} style={place ?? { visibility: "hidden" }}
      onKeyDown={onKeyDown} onBlur={onBlur} onMouseDown={(event) => { if ((event.target as HTMLElement).tagName !== "INPUT") event.preventDefault(); }}>
      {state.models.length > 0 && (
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
      {state.efforts.length > 0 && (
        <div className="composer-model-efforts">
          <div className="composer-model-head">
            <span id={`${id}-effort`}>{t("Reasoning")}</span>
            {running !== null && <span className="composer-model-head-model" title={running}>{running}</span>}
          </div>
          <div className="composer-model-rows" role="menu" aria-labelledby={`${id}-effort`}>{rows("effort", state.efforts)}</div>
        </div>
      )}
    </div>,
    document.body,
  );
}
