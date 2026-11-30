import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PaneContext } from "../../shared/protocol.ts";
import { contextLeftPercent, formatTokens } from "../lib/compose.ts";
import { modalOpen } from "../lib/focus.ts";
import { useT } from "../lib/i18n.ts";

/**
 * What is left of the pane's context, as a ring that draws no number: the number is its tooltip (Composer.css) and its
 * text for a screen reader. On a desktop a keyboard's focus shows the tooltip. A touch screen has no hover and no such
 * focus, so there (`pressable`) the ring is a button that a press opens (#5020).
 */
export function ContextRing({ context, pressable }: { readonly context: PaneContext; readonly pressable: boolean }) {
  const t = useT();
  const left = contextLeftPercent(context);
  if (left === null || context.window === null) return null;
  // a no-break space before the dot: where the number wraps (Composer.css), the dot ends a line and never starts one
  const number = `${t("Context {percent}% left", { percent: left })}\u00a0· ${t("{used} of {window} tokens", { used: formatTokens(context.used), window: formatTokens(context.window) })}`;
  const className = `composer-context${left <= 20 ? " is-low" : ""}`;
  const radius = 6;
  const circumference = 2 * Math.PI * radius;
  const drawn = <>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle className="composer-context-track" cx="8" cy="8" r={radius} />
      <circle className="composer-context-used" cx="8" cy="8" r={radius}
        strokeDasharray={`${circumference * (100 - left) / 100} ${circumference}`} transform="rotate(-90 8 8)" />
    </svg>
    <span className="visually-hidden">{number}</span>
  </>;
  return pressable
    ? <PressableRing className={className} number={number}>{drawn}</PressableRing>
    : <span className={className} tabIndex={0} data-tooltip={number} title={number}>{drawn}</span>;
}

function PressableRing({ className, number, children }: { readonly className: string; readonly number: string; readonly children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (): void => setOpen(false);
    const outside = (event: PointerEvent): void => { if (button.current === null || !event.composedPath().includes(button.current)) close(); };
    // Escape closes the number and goes no further: in the message box it would also stop the agent's turn. A dialog
    // that came up over the app keeps its own Escape
    const escape = (event: KeyboardEvent): void => { if (event.key !== "Escape") return; if (!modalOpen()) event.stopPropagation(); close(); };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape, true);
    // the number stands over the message box's last line, so typing there takes it away
    window.addEventListener("input", close);
    return () => { window.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape, true); window.removeEventListener("input", close); };
  }, [open]);
  return <button ref={button} type="button" className={className} data-tooltip={number} title={open ? undefined : number} aria-expanded={open}
    // focus stays in the text box, as for Send: a press that took it would close the soft keyboard
    onPointerDown={(event) => event.preventDefault()}
    onClick={() => setOpen(!open)}
    onBlur={() => setOpen(false)}>{children}</button>;
}
