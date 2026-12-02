import { useEffect, useEffectEvent, type ReactNode } from "react";

import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { useSheetSwipe } from "../lib/sheets.ts";
import { focusInOtherModal, nativeModalOver, useFocusTrap } from "../lib/useFocusTrap.ts";

/**
 * A narrow window's way to the browser a PC's server runs for its agents, which a wide one shows beside the pane:
 * its panel (BrowserSidePanel.tsx) as a sheet, or one of its tabs (ServerBrowserLive.tsx) over the whole screen, as
 * Browse files and a web page are presented there (FilesDialog.tsx, WebPanel.tsx). Back, Escape, a swipe down and a
 * press outside close it.
 */
export function BrowserPopup({ label, whole = false, className = "", onClose, children }: { label: string; whole?: boolean; className?: string; onClose: () => void; children: ReactNode }) {
  // the surface, not the tab's address: a phone's keyboard stays down
  const surface = useFocusTrap<HTMLElement>(true, { startOnSurface: true });
  useSheetSwipe(surface, onClose);
  usePhoneSheetBack(onClose);
  const onKey = useEffectEvent((event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented || focusInOtherModal(surface.current) || nativeModalOver(surface.current)) return;
    event.preventDefault();
    onClose();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className={whole ? "modal-scrim file-viewer-scrim" : "modal-scrim"} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={surface} className={`modal ${whole ? "file-viewer " : ""}${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </section>
    </div>
  );
}
