import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

type Point = { x: number; y: number };

export interface PressActions {
  /** the agent's menu, as its row's: at the pointer, or under the element for a key */
  onMenu(anchor: HTMLElement, point: Point): void;
  /** given, the press can move it: the pointer where the drag began, then where it goes */
  onDrag?: { start(from: Point): void; move(to: Point): void; drop(at: Point): void; cancel(): void };
}

/** how long a finger holds before the press picks the desk up, and how far a pointer goes before it moves it */
const HOLD_MS = 450;
const SLOP = { mouse: 4, touch: 8 };

/**
 * A desk's press, as the agent rows' and the home screen's: a click opens it, a right click or the menu key its menu, a mouse
 * drag moves it. A finger scrolls the office as ever; held still, it picks the desk up: let go there and the menu opens, move
 * and the desk follows. `lifted` is true while a finger holds it up.
 */
export function usePress({ onMenu, onDrag }: PressActions) {
  const press = useRef<{ id: number; from: Point; touch: boolean; timer: number; lifted: boolean; moving: boolean } | null>(null);
  const swallow = useRef(false);
  const [lifted, setLifted] = useState(false);
  const node = useRef<HTMLElement | null>(null);
  const end = useCallback(() => {
    if (press.current !== null) window.clearTimeout(press.current.timer);
    press.current = null;
    setLifted(false);
  }, []);
  useEffect(() => end, [end]);
  // a held finger moves the desk, not the office under it: only a listener that is not passive can keep it from scrolling
  const hold = useRef((event: TouchEvent): void => { if (press.current?.lifted) event.preventDefault(); });
  const ref = useCallback((element: HTMLElement | null) => {
    node.current?.removeEventListener("touchmove", hold.current);
    node.current = element;
    element?.addEventListener("touchmove", hold.current, { passive: false });
  }, []);
  const at = (event: { clientX: number; clientY: number }): Point => ({ x: event.clientX, y: event.clientY });
  return {
    ref,
    lifted,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        swallow.current = false;
        if (event.button !== 0 || event.ctrlKey) return;
        end();
        const touch = event.pointerType === "touch" || event.pointerType === "pen";
        const state = { id: event.pointerId, from: at(event), touch, timer: 0, lifted: false, moving: false };
        if (touch) state.timer = window.setTimeout(() => {
          state.lifted = true;
          setLifted(true);
          navigator.vibrate?.(10);
        }, HOLD_MS);
        press.current = state;
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const state = press.current;
        if (state === null || state.id !== event.pointerId) return;
        const far = Math.hypot(event.clientX - state.from.x, event.clientY - state.from.y) > (state.touch ? SLOP.touch : SLOP.mouse);
        if (state.touch && !state.lifted) { if (far) end(); return; }
        if (!state.moving) {
          if (!far || onDrag === undefined) return;
          state.moving = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          onDrag.start(state.from);
        }
        onDrag?.move(at(event));
      },
      onPointerUp(event: PointerEvent<HTMLElement>) {
        const state = press.current;
        if (state === null || state.id !== event.pointerId) return;
        if (state.moving) { onDrag?.drop(at(event)); swallow.current = true; }
        else if (state.lifted) { onMenu(event.currentTarget, at(event)); swallow.current = true; }
        end();
      },
      onPointerCancel(event: PointerEvent<HTMLElement>) {
        if (press.current?.id !== event.pointerId) return;
        if (press.current.moving) onDrag?.cancel();
        end();
      },
      onContextMenu(event: MouseEvent<HTMLElement>) {
        event.preventDefault();
        // a finger's long press is the hold above, which opens the menu when it lets go
        const pointer = (event.nativeEvent as globalThis.PointerEvent).pointerType;
        if (pointer === "touch" || press.current?.touch) return;
        const box = event.currentTarget.getBoundingClientRect();
        onMenu(event.currentTarget, event.clientX || event.clientY ? at(event) : { x: box.left, y: box.bottom });
      },
      // the click a drag or a held finger ends in opens nothing
      onClickCapture(event: MouseEvent<HTMLElement>) {
        if (!swallow.current) return;
        swallow.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    },
  };
}
