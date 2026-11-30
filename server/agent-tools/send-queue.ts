import { answer, isRecord, refuse } from "../../shared/harness-tool.ts";
import type { ToolChild } from "./ledger.ts";

/**
 * A message sent to a child while its turn runs (FAP `delivery: auto | follow_up`): kept with the child, sent as its own
 * turn once the running one ends, oldest first. It is named by its own turn id (`<child id>.q<n>`) from the start; once
 * sent, `started` is the turn id the driver gave it, and that id and this one name the same turn.
 */
export interface QueuedSend { readonly id: string; readonly task: string; readonly key: string | null; readonly at: number; started: string | null }
/** the most messages one child holds unsent */
export const QUEUE_MAX = 8;
/** the sent messages kept so that their queued turn ids still name their turns */
const STARTED_KEPT = 16;

export const isQueuedSend = (v: unknown): v is QueuedSend => isRecord(v) && typeof v.id === "string" && typeof v.task === "string"
  && (v.key === null || typeof v.key === "string") && typeof v.at === "number" && (v.started === null || typeof v.started === "string");

/** the messages still waiting, oldest first */
export const pending = (row: ToolChild): QueuedSend[] => (row.queue ?? []).filter(entry => entry.started === null);
/** the turn id a queued turn id stands for: its sent turn, or null while it waits (or for any other id) */
export const sentAs = (row: ToolChild, turn: string): string | null => row.queue?.find(entry => entry.id === turn)?.started ?? null;
/** the queued turn id a sent turn was queued under, if it was */
export const queuedAs = (row: ToolChild, turn: string): string | null => row.queue?.find(entry => entry.started === turn)?.id ?? null;

const accepted = (row: ToolChild, entry: QueuedSend, duplicate: boolean) =>
  answer("accepted", { session: row.terminal, accepted: true, turn_id: entry.id, key: entry.key, duplicate, delivery: "follow_up", receipt: null });

/**
 * A send that waits its turn: a repeat of a queued key answers the first, and once anything waits every new message
 * waits behind it, so the order the caller sent in is the order the child gets. Null: nothing waits, send it now.
 */
export function queueAhead(row: ToolChild, task: string, key: string | null, now: number): object | null {
  const repeat = key === null ? undefined : row.queue?.find(entry => entry.key === key);
  if (repeat) return repeat.task === task ? accepted(row, repeat, true) : refuse("bad_request", "This key named another task.");
  return pending(row).length > 0 ? enqueue(row, task, key, now) : null;
}

/** Holds a message behind the running turn, or refuses when the child already holds QUEUE_MAX. */
export function enqueue(row: ToolChild, task: string, key: string | null, now: number): object {
  if (pending(row).length >= QUEUE_MAX) return refuse("queue_full", `This thread already holds ${QUEUE_MAX} queued messages.`);
  row.queue_seq = (row.queue_seq ?? 0) + 1;
  const entry: QueuedSend = { id: `${row.id}.q${row.queue_seq}`, task, key, at: now, started: null };
  row.queue = [...(row.queue ?? []), entry];
  return accepted(row, entry, false);
}

/** The queued message now runs as `turn`; the oldest sent ones beyond STARTED_KEPT are forgotten. */
export function markSent(row: ToolChild, entry: QueuedSend, turn: string): void {
  entry.started = turn;
  const sent = (row.queue ?? []).filter(e => e.started !== null);
  const forget = new Set(sent.slice(0, Math.max(0, sent.length - STARTED_KEPT)));
  row.queue = (row.queue ?? []).filter(e => !forget.has(e));
}

/** A queued message that can no longer be sent leaves the queue. */
export function dropQueued(row: ToolChild, entry: QueuedSend): void { row.queue = (row.queue ?? []).filter(e => e !== entry); }
