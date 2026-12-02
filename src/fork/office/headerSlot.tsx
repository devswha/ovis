/**
 * The full-height office's place in the header's sidebar row (App.tsx), at its left end where the logo stands
 * otherwise: the office (Office.tsx) puts its Speak everyone and talk mode buttons there, beside the row's own.
 */
import { useSyncExternalStore } from "react";

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

const keep = (element: HTMLElement | null): void => {
  if (element === slot) return;
  slot = element;
  for (const listener of listeners) listener();
};

/** The row's place, null while the header draws none (another layout, a collapsed sidebar). */
export function useOfficeHeaderSlot(): HTMLElement | null {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => slot, () => null);
}

export function ForkOfficeHeaderSlot() {
  return <span ref={keep} className="fork-office-header-controls" />;
}
