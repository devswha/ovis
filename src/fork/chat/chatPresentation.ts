import { useEffect, useRef, useState, type RefObject } from "react";

const POP_MS = 4000;

/** Optional send motion is separate from the upstream accepted-send bookkeeping. */
export function useSendMotion(sentKey: number, shownCount: RefObject<number>, follow: () => void, enabled: boolean): number | null {
  const seen = useRef(sentKey);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (seen.current === sentKey) return;
    seen.current = sentKey;
    if (!enabled) return;
    setFrom(shownCount.current);
    follow();
  }, [sentKey, shownCount, follow, enabled]);
  useEffect(() => {
    if (from === null) return;
    const timer = setTimeout(() => setFrom(null), POP_MS);
    return () => clearTimeout(timer);
  }, [from]);
  return enabled ? from : null;
}
