import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "./ContinueInDialog.css";
import { filterContinueTargets } from "../../shared/continues.ts";
import type { AgentKind } from "../../shared/protocol.ts";
import { ApiError, routeMissing } from "../lib/api.ts";
import { useT } from "../lib/i18n.ts";
import { useMachineApi } from "../lib/machineContext.tsx";
import { useSheetSwipe } from "../lib/sheets.ts";
import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { AgentMark } from "./AgentMark.tsx";
import { AgentPicker } from "./AgentPicker.tsx";

export interface ContinueInTarget {
  machineId: string;
  workspaceId: string;
  paneId?: string | null;
  session: {
    agent: string;
    id?: string | null;
    title?: string | null;
    cwd?: string | null;
  };
}

interface Props {
  target: ContinueInTarget;
  availableAgents?: AgentKind[];
  onClose: () => void;
  onContinued: (paneId: string, targetKind: string) => void;
}

const said = (reason: unknown): string => reason instanceof ApiError ? reason.detail : reason instanceof Error ? reason.message : String(reason);

export function ContinueInDialog({ target, availableAgents, onClose, onContinued }: Props) {
  const t = useT();
  const id = useId();
  const { continueSession, fetchAgents } = useMachineApi();
  const [agents, setAgents] = useState<AgentKind[]>(() => availableAgents ?? []);
  const [agentsLoaded, setAgentsLoaded] = useState(() => availableAgents !== undefined);
  const [continuesSupported, setContinuesSupported] = useState<boolean>(availableAgents !== undefined);
  const [selected, setSelected] = useState("");
  const [pending, setPending] = useState(false);
  const [stillStartingPane, setStillStartingPane] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const surface = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useSheetSwipe(surface, pending ? null : onClose);
  usePhoneSheetBack(() => { if (pending) return false; onClose(); });

  const refusal = useCallback((reason: unknown): string => {
    if (routeMissing(reason)) return t("This PC's bridge does not offer this yet");
    if (reason instanceof ApiError) {
      if (reason.code === "continues_unavailable") return t("continues is not installed on this PC.");
      if (reason.code === "no_session_id") return t("This pane has no saved session to continue.");
      if (reason.code === "same_agent") return t("Choose a different agent to continue in.");
      if (reason.code === "continue_timed_out") return t("Continuing took too long, so it was stopped. A tab it started will be closed. Try again.");
      if (reason.code === "other_machine") return t("Continue in starts only on the PC that runs Ovis.");
      if (reason.code === "stale_source") return t("The source pane is gone.");
    }
    return said(reason);
  }, [t]);

  useLayoutEffect(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    picker.current?.focus({ preventScroll: true });
    return () => { if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    if (availableAgents !== undefined) {
      setAgents(availableAgents);
      setAgentsLoaded(true);
      setContinuesSupported(true);
      return;
    }
    let cancelled = false;
    setAgentsLoaded(false);
    fetchAgents().then(
      (answer) => {
        if (cancelled) return;
        setAgents(answer.agents);
        setContinuesSupported(answer.continues === true);
        setAgentsLoaded(true);
      },
      (reason: unknown) => {
        if (cancelled) return;
        setAgentsLoaded(true);
        setError(refusal(reason));
      },
    );
    return () => { cancelled = true; };
  }, [availableAgents, fetchAgents, refusal]);

  const targets = useMemo(
    () => (continuesSupported ? filterContinueTargets(agents, target.session.agent) : []),
    [agents, continuesSupported, target.session.agent],
  );

  useEffect(() => {
    if (targets.length === 0) {
      if (selected !== "") setSelected("");
      return;
    }
    if (!targets.some((candidate) => candidate.kind === selected)) {
      setSelected(targets[0]!.kind);
    }
  }, [selected, targets]);

  useEffect(() => {
    if (agentsLoaded && targets.length > 0 && document.activeElement !== picker.current && surface.current?.contains(document.activeElement)) {
      return;
    }
    if (agentsLoaded && targets.length > 0) picker.current?.focus({ preventScroll: true });
  }, [agentsLoaded, targets.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      const active = document.activeElement;
      if (active && active !== document.body && !surface.current?.contains(active)) return;
      if (picker.current?.getAttribute("aria-expanded") === "true") return;
      event.stopPropagation();
      event.preventDefault();
      if (!pending) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, pending]);

  const selectedLabel = targets.find((candidate) => candidate.kind === selected)?.label ?? selected;
  const sourceTitle = target.session.title || target.session.id || target.session.agent;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (pending || !selected) return;
    setPending(true);
    setStillStartingPane(null);
    setError(null);
    continueSession({
      workspace_id: target.workspaceId,
      target: selected,
      ...(target.paneId ? { pane_id: target.paneId } : {}),
      ...(target.session.id ? {
        session: {
          agent: target.session.agent,
          id: target.session.id,
          ...(target.session.cwd !== undefined ? { cwd: target.session.cwd } : {}),
        },
      } : {}),
    }).then(
      (result) => {
        setPending(false);
        if (!result.agent_started) {
          if (result.error?.code === "agent_still_starting") {
            setStillStartingPane(result.pane_id);
            setError(t("continues is still starting {agent} in the new tab.", { agent: selectedLabel }));
            return;
          }
          setError(result.error?.message ?? t("Could not start {agent}.", { agent: selectedLabel }));
          return;
        }
        onContinued(result.pane_id, selected);
      },
      (reason: unknown) => {
        setPending(false);
        setError(refusal(reason));
      },
    );
  };

  const closeFromScrim = (event: MouseEvent<HTMLDivElement>): void => {
    if (!pending && event.target === event.currentTarget) onClose();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLFormElement>): void => {
    if (event.key !== "Tab" || !surface.current) return;
    const stops = [...surface.current.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    if (stops.length === 0) return;
    const index = stops.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? (index <= 0 ? stops.length - 1 : index - 1) : (index < 0 || index === stops.length - 1 ? 0 : index + 1);
    event.preventDefault();
    stops[next]?.focus();
  };

  return createPortal(
    <div className="modal-scrim" onMouseDown={closeFromScrim}>
      <form ref={surface} className="modal continue-in-modal" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} onSubmit={submit} onKeyDown={onKeyDown}>
        <header className="modal-header">
          <h2 className="modal-title" id={`${id}-title`}>{t("Continue in…")}</h2>
          <button type="button" className="icon-button" aria-label={t("Close dialog")} title={t("Close dialog")} disabled={pending} onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </header>
        <div className="modal-body">
          {sourceTitle && (
            <div className="continue-in-source">
              <AgentMark agent={target.session.agent} size={16} />
              <span className="continue-in-source-title" title={sourceTitle}>{sourceTitle}</span>
            </div>
          )}
          {!agentsLoaded ? (
            <p className="field-hint" role="status">{t("Reading agents…")}</p>
          ) : !continuesSupported ? (
            <p className="field-hint">{t("continues is not installed on this PC.")}</p>
          ) : targets.length === 0 ? (
            <p className="field-hint">{t("No other supported agents are installed on this PC.")}</p>
          ) : (
            <div className="field">
              <span className="field-label" id={`${id}-target`}>{t("Target agent")}</span>
              <AgentPicker ref={picker} agents={targets} value={selected} shell={false} disabled={pending} labelledBy={`${id}-target`} onChange={setSelected} />
            </div>
          )}
          {pending && <p className="field-hint continue-in-status" role="status">{t("Continuing…")}</p>}
          {error && <p className="field-hint continue-in-error" role="alert">{error}</p>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={onClose}>{t("Cancel")}</button>
          {stillStartingPane !== null ? (
            <button type="button" className="btn btn-primary" onClick={() => onContinued(stillStartingPane, selected)}>{t("Open")}</button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={pending || !selected}>{t("Continue")}</button>
          )}
        </footer>
      </form>
    </div>,
    document.body,
  );
}
