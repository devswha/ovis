import { useSyncExternalStore } from "react";

export type Place = "workspaces" | "github" | "notes";

let place: Place = "workspaces";
const listeners = new Set<() => void>();
const left = new Set<(from: Place) => void>();
export function setPlace(next: Place): void {
  if (next === place) return;
  const from = place;
  place = next;
  if (next === "workspaces") for (const listener of left) listener(from);
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const usePlace = (): Place => useSyncExternalStore(subscribe, () => place, () => "workspaces" as Place);
export const closePlace = (): void => setPlace("workspaces");

export function onPlaceLeft(listener: (from: Place) => void): () => void {
  left.add(listener);
  return () => { left.delete(listener); };
}
