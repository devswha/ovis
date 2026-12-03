import type { AgentSessionInfo } from "../shared/herdr-api.generated.ts";

export const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/;
const FILE_ID = /(?:^|[_-])([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i;

/** Some readers report the transcript path instead of the CLI's native id. */
export function resumeSessionId(harness: string, info: AgentSessionInfo | null | undefined): string | null {
  if (info?.agent !== harness) return null;
  if (info.kind === "id") return SESSION_ID.test(info.value) ? info.value : null;
  return info.kind === "path" ? FILE_ID.exec(info.value.split(/[/\\]/).at(-1) ?? "")?.[1] ?? null : null;
}

const launching = new Set<string>();

/** Held from before the live-pane check until launch (and any cleanup) finishes. */
export function lockSessionResume(harness: string, session: string): Disposable | null {
  const key = `${harness}\0${session}`;
  if (launching.has(key)) return null;
  launching.add(key);
  return { [Symbol.dispose]() { launching.delete(key); } };
}
