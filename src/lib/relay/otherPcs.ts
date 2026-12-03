/**
 * The hosted app's other PCs as trees in its sidebar (docs/account.md, "The hosted app and the phone apps"): the page
 * opens one relay session of its own to each PC this device is paired with whose row is unfolded, with the key it holds
 * for that PC, and lists that PC's own workspaces under its row as it lists its own PC's. Nothing goes through the PC
 * whose page this is: its requests, sockets and event stream go straight to that PC (routedTransport).
 *
 * What that costs is held down: only an unfolded PC (or the one whose pane is shown) is connected, at most
 * MAX_OPEN at once (unfolding one more folds the one unfolded longest ago), a folded PC's session ends FOLD_CLOSE_MS
 * after it was folded, and every one ends as soon as the page is hidden (the app in the background), to be opened again
 * when it shows.
 */
import { useState, useSyncExternalStore } from "react";

import type { HerdrIdentity, Machine, MachineEvent } from "../../../shared/machines.ts";
import { machineWithPaneStatus } from "../snapshot.ts";
import { CarrierDownError, type EventSourceLike, type Transport, type WebSocketLike } from "../transport.ts";

/** Other PCs connected at once, besides the page's own. */
export const MAX_OPEN = 3;
/** A folded PC's session ends this long after it was folded: unfolding it again meanwhile opens nothing. */
export const FOLD_CLOSE_MS = 120_000;

const ID_PREFIX = "shell-pc-";

/** The sidebar row of the paired PC `serverId`: an id no PC's own server gives a machine (theirs are its own words). */
export function otherPcId(serverId: string): string {
  return `${ID_PREFIX}${serverId}`;
}

/** The relay ID of the PC a row of this list stands for, or null for any other machine. */
export function otherPcServer(machineId: string): string | null {
  return machineId.startsWith(ID_PREFIX) && machineId.length > ID_PREFIX.length ? machineId.slice(ID_PREFIX.length) : null;
}

/** A PC this list may show: one of this device's pairings, with what the front page's check last found of it. */
export interface OtherPcCandidate {
  readonly server_id: string;
  readonly name: string | null;
  readonly relay: string;
  /** the last finished check's finding object: a failed open is tried again only after a newer one that answered */
  readonly check?: { readonly kind: string } | undefined;
}

/** A session to one PC: what routedTransport sends that PC's requests through. */
export type OtherPcTransport = Transport & { close(): void };

export interface OtherPcEvents {
  /** the PC's roster pushed, or read again (its own entry is this row's) */
  machines(machines: readonly Machine[]): void;
  /** one of its machines' messages; only its own (`local`) concerns this row */
  message(event: Extract<MachineEvent, { type: "machine-message" }>): void;
  /** the event stream is up (true) or lost (false) */
  live(up: boolean): void;
}

export interface OtherPcsDeps {
  /**
   * Opens a session with this device's saved key for the PC; rejects when it cannot (off, revoked, gone). `fatal`: the
   * PC turned this device away after it was in, so no later attempt can do better.
   */
  open(serverId: string, signal: AbortSignal, fatal: () => void): Promise<OtherPcTransport>;
  /** subscribes to the PC's machine events over its session, for the row `machineId` */
  events(machineId: string, transport: OtherPcTransport, events: OtherPcEvents): () => void;
  readonly hidden: () => boolean;
  onVisibility(listener: () => void): () => void;
  readonly setTimeout: (run: () => void, ms: number) => () => void;
  readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  /** where folds are kept: one key per PC row, under the page's own PC */
  foldKey(machineId: string): string;
}

interface Connection {
  readonly abort: AbortController;
  transport: OtherPcTransport | null;
  stopEvents: (() => void) | null;
  /** the PC's own entry of its roster, once its event stream sent one */
  self: Machine | null;
  live: boolean;
  /** pending close of a folded PC */
  cancelClose: (() => void) | null;
}

export type MachineMessageListener = (event: Extract<MachineEvent, { type: "machine-message" }>) => void;

export class OtherPcs {
  private candidates: readonly OtherPcCandidate[] = [];
  private readonly folds = new Map<string, boolean>();
  /** unfolded PCs, the one unfolded longest ago first */
  private readonly unfolded: string[] = [];
  private readonly connections = new Map<string, Connection>();
  /** what each PC last showed, kept while its session is closed: a folded row draws nothing of it, an unfolded one greys it */
  private readonly lastSelf = new Map<string, Machine>();
  /** each PC's herdr as its own /api/health named it (its roster's own row does not): what the app's layout and header read */
  private readonly herdrOf = new Map<string, HerdrIdentity>();
  /** PCs whose open failed, with the check that was current then: offered again after a newer one that answered */
  private readonly failed = new Map<string, OtherPcCandidate["check"]>();
  private inUse: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly messageListeners = new Set<MachineMessageListener>();
  private shown: readonly Machine[] = [];
  private readonly stopVisibility: () => void;

  constructor(private readonly deps: OtherPcsDeps) {
    this.stopVisibility = deps.onVisibility(() => this.reconcile());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** The rows to list, after the page's own PC's: one per PC this device may show, connected or not. */
  rows = (): readonly Machine[] => this.shown;

  onMachineMessage(listener: MachineMessageListener): () => void {
    this.messageListeners.add(listener);
    return () => { this.messageListeners.delete(listener); };
  }

  /** The session requests for the row `machineId` go through, while it has one. */
  transportOf = (machineId: string): OtherPcTransport | undefined => this.connections.get(machineId)?.transport ?? undefined;

  /** Whether `machineId` is a row this list shows, with a session or not. */
  lists = (machineId: string): boolean => this.listed(machineId);

  /** Whether a row is folded: a PC's row is folded until it is unfolded here (and stays as it was left). */
  folded = (machineId: string): boolean => {
    const known = this.folds.get(machineId);
    if (known !== undefined) return known;
    let stored: string | null = null;
    try { stored = this.deps.storage?.getItem(this.deps.foldKey(machineId)) ?? null; } catch { /* no storage: folded */ }
    const folded = stored !== "0";
    this.folds.set(machineId, folded);
    if (!folded) this.unfolded.push(machineId);
    return folded;
  };

  setFolded(machineId: string, folded: boolean): void {
    if (this.folded(machineId) === folded && (folded || this.unfolded.at(-1) === machineId)) return;
    this.keepFold(machineId, folded);
    // past the limit, the PCs unfolded longest ago fold: an unfolded row always has its PC connected or connecting
    if (!folded) {
      const kept = this.wanted(true);
      for (const id of [...this.unfolded]) if (!kept.has(id) && this.listed(id)) { this.keepFold(id, true); this.close(id); }
    }
    this.reconcile();
    // a fold that changes no row (a PC still connected, folded again) is told to the headers all the same
    for (const listener of this.listeners) listener();
  }

  /** The PC whose pane the page shows: kept connected while it is, folded or not. */
  setInUse(machineId: string | null): void {
    const next = machineId !== null && otherPcServer(machineId) !== null ? machineId : null;
    if (next === this.inUse) return;
    this.inUse = next;
    this.reconcile();
  }

  /** The PCs this device may list as trees: the front page's off ones stay its links, as do ones that failed to open. */
  setCandidates(candidates: readonly OtherPcCandidate[]): void {
    for (const [serverId, check] of this.failed) {
      const now = candidates.find((candidate) => candidate.server_id === serverId)?.check;
      if (now !== undefined && now !== check && now.kind === "answered") this.failed.delete(serverId);
    }
    this.candidates = candidates;
    this.reconcile();
  }

  dispose(): void {
    this.stopVisibility();
    for (const id of [...this.connections.keys()]) this.close(id);
    this.listeners.clear();
    this.messageListeners.clear();
  }

  private keepFold(machineId: string, folded: boolean): void {
    this.folds.set(machineId, folded);
    const at = this.unfolded.indexOf(machineId);
    if (at >= 0) this.unfolded.splice(at, 1);
    if (!folded) this.unfolded.push(machineId);
    try { this.deps.storage?.setItem(this.deps.foldKey(machineId), folded ? "1" : "0"); } catch { /* not kept past this page */ }
  }

  private listed(machineId: string): boolean {
    const serverId = otherPcServer(machineId);
    return serverId !== null && !this.failed.has(serverId) && this.candidates.some((candidate) => candidate.server_id === serverId);
  }

  /** The rows to connect: the one in use first, then the unfolded ones from the latest, MAX_OPEN in all. */
  private wanted(evenHidden = false): Set<string> {
    if (!evenHidden && this.deps.hidden()) return new Set();
    const order = [...(this.inUse !== null ? [this.inUse] : []), ...[...this.unfolded].reverse()];
    const wanted = new Set<string>();
    for (const id of order) {
      if (wanted.size >= MAX_OPEN) break;
      if (this.listed(id) && (!this.folded(id) || id === this.inUse)) wanted.add(id);
    }
    return wanted;
  }

  private reconcile(): void {
    const wanted = this.wanted();
    const hidden = this.deps.hidden();
    for (const [id, connection] of this.connections) {
      if (wanted.has(id)) { connection.cancelClose?.(); connection.cancelClose = null; continue; }
      // hidden, gone from the list, or past the limit: now. Folded: after a while, in case it is unfolded again
      if (hidden || !this.listed(id) || !this.folded(id)) { this.close(id); continue; }
      connection.cancelClose ??= this.deps.setTimeout(() => this.close(id), FOLD_CLOSE_MS);
    }
    for (const id of wanted) if (!this.connections.has(id)) this.connect(id);
    this.publish();
  }

  private connect(machineId: string): void {
    const serverId = otherPcServer(machineId)!;
    const connection: Connection = { abort: new AbortController(), transport: null, stopEvents: null, self: null, live: false, cancelClose: null };
    this.connections.set(machineId, connection);
    const check = this.candidates.find((candidate) => candidate.server_id === serverId)?.check;
    const failed = (error: unknown): void => {
      if (this.connections.get(machineId) !== connection) return;
      this.close(machineId);
      console.warn("Ovis: another PC could not be opened in the sidebar", error instanceof Error ? error.name : error);
      // its link row comes back, which opens its own page; a newer check that answers offers the tree again
      this.failed.set(serverId, check);
      this.reconcile();
    };
    this.deps.open(serverId, connection.abort.signal, () => failed(new Error("turned away"))).then((transport) => {
      if (this.connections.get(machineId) !== connection) { transport.close(); return; }
      connection.transport = transport;
      void transport.fetch("/api/health").then(async (response) => {
        const herdr = response.ok ? ((await response.json()) as { herdr?: HerdrIdentity }).herdr : undefined;
        if (typeof herdr?.version !== "string" || !Number.isInteger(herdr.protocol) || this.connections.get(machineId) !== connection) return;
        this.herdrOf.set(machineId, herdr);
        this.publish();
      }).catch(() => undefined);
      connection.stopEvents = this.deps.events(machineId, transport, {
        machines: (machines) => {
          const self = machines.find((machine) => machine.id === "local");
          if (self === undefined || this.connections.get(machineId) !== connection) return;
          connection.self = self;
          this.lastSelf.set(machineId, self);
          this.publish();
        },
        message: (event) => {
          if (event.machine_id !== "local" || this.connections.get(machineId) !== connection) return;
          const message = event.message;
          if (message.type === "pane-status" && connection.self !== null) {
            const shown = machineWithPaneStatus(connection.self, message);
            if (shown !== connection.self) { connection.self = shown; this.lastSelf.set(machineId, shown); }
          }
          // told as this row's: the app's alerts, its focus following and its reads handle it as any PC's
          for (const listener of this.messageListeners) listener({ ...event, machine_id: machineId });
          this.publish();
        },
        live: (up) => {
          if (this.connections.get(machineId) !== connection || connection.live === up) return;
          connection.live = up;
          this.publish();
        },
      });
      this.publish();
    }, failed);
  }

  private close(machineId: string): void {
    const connection = this.connections.get(machineId);
    if (connection === undefined) return;
    this.connections.delete(machineId);
    connection.cancelClose?.();
    connection.abort.abort();
    connection.stopEvents?.();
    connection.transport?.close();
    this.publish();
  }

  private publish(): void {
    const rows = this.candidates.filter((candidate) => this.listed(otherPcId(candidate.server_id))).map((candidate): Machine => {
      const id = otherPcId(candidate.server_id);
      const connection = this.connections.get(id);
      const self = connection?.self ?? this.lastSelf.get(id) ?? null;
      const up = connection !== undefined && connection.self !== null && connection.live && connection.transport?.route !== undefined;
      return {
        id, name: candidate.name ?? self?.name ?? candidate.server_id.slice(0, 8), kind: "relay",
        relay: { server_id: candidate.server_id, relay: candidate.relay }, server_id: candidate.server_id,
        enabled: true, error: null,
        state: up ? "connected" : connection === undefined ? "disconnected" : connection.self !== null ? "reconnecting" : "connecting",
        snapshot: self?.snapshot ?? null,
        ...(this.herdrOf.has(id) ? { herdr: this.herdrOf.get(id)! } : self?.herdr === undefined ? {} : { herdr: self.herdr }),
        ...(self?.runtime === undefined ? {} : { runtime: self.runtime }),
        ...(up && connection.transport?.route !== undefined ? { route: connection.transport.route } : {}),
      };
    });
    const before = this.shown;
    if (rows.length === before.length && rows.every((row, index) => sameRow(row, before[index]!))) return;
    this.shown = rows;
    for (const listener of this.listeners) listener();
  }
}

let installed: OtherPcs | null = null;
const NO_ROWS: readonly Machine[] = [];
const noSubscription = (): (() => void) => () => {};

/** The hosted app's list for the PC whose page this is, set before its app renders; null anywhere else. */
export function installOtherPcs(pcs: OtherPcs | null): void {
  if (installed !== pcs) installed?.dispose();
  installed = pcs;
}

export function currentOtherPcs(): OtherPcs | null {
  return installed;
}

/** The other PCs' rows of the list installed when the app mounted (none outside the hosted app). */
export function useOtherPcRows(): readonly Machine[] {
  const [pcs] = useState(currentOtherPcs);
  return useSyncExternalStore(pcs?.subscribe ?? noSubscription, pcs?.rows ?? (() => NO_ROWS));
}

/** A PC of the list with no session: what a relay transport answers while its carrier is down. */
class UnreachablePc implements Transport {
  readonly kind = "relay";
  fetch(): Promise<Response> { return Promise.reject(new CarrierDownError()); }
  openSocket(): WebSocketLike { return new LostSocket(3) as unknown as WebSocketLike; }
  openEventSource(): EventSourceLike { return new LostSocket(2) as unknown as EventSourceLike; }
  resourceUrl(): Promise<string> { return Promise.reject(new CarrierDownError()); }
}

/** A socket or event stream that fails as a lost network does, once its listeners are set. `closed`: its CLOSED (3 for a socket, 2 for a stream). */
class LostSocket extends EventTarget {
  readonly CONNECTING = 0; readonly OPEN = 1; readonly CLOSING = 2; readonly CLOSED = 3;
  readyState = 0;
  readonly bufferedAmount = 0;
  binaryType: BinaryType = "arraybuffer";
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  constructor(private readonly closed: number) {
    super();
    queueMicrotask(() => {
      this.readyState = closed;
      const error = new Event("error");
      this.onerror?.(error);
      this.dispatchEvent(error);
      const ended = Object.assign(new Event("close"), { code: 1006, reason: "", wasClean: false }) as CloseEvent;
      this.onclose?.(ended);
      this.dispatchEvent(ended);
    });
  }
  send(): void { throw new DOMException("The socket is not open", "InvalidStateError"); }
  close(): void { this.readyState = this.closed; }
}

function sameRow(a: Machine, b: Machine): boolean {
  return a.id === b.id && a.name === b.name && a.state === b.state && a.snapshot === b.snapshot && a.route === b.route && a.herdr === b.herdr && a.runtime === b.runtime;
}

/** `/api/machines/<id>/<rest>` of a row of this list: that PC's own `/api/<rest>`. */
function routedPath(path: string): { machineId: string; path: string } | null {
  const match = /^\/api\/machines\/([^/?#]+)\/([^?#]*)(.*)$/.exec(path);
  if (match === null) return null;
  const machineId = decodeURIComponent(match[1]!);
  return otherPcServer(machineId) === null ? null : { machineId, path: `/api/${match[2]!}${match[3]!}` };
}

/** `…/ws?machine_id=<id>` (or an event stream with one) of a row of this list: that PC's own, for its `local`. */
function routedQuery(url: URL): string | null {
  const machineId = url.searchParams.get("machine_id");
  if (machineId === null || otherPcServer(machineId) === null) return null;
  url.searchParams.set("machine_id", "local");
  return machineId;
}

/**
 * The page's transport with the rows of `pcs` reached on their own sessions: their requests, sockets, event streams and
 * resources go to that PC, as `local` there. A row of the list with no session now (folded and closed, or the page was
 * hidden) is a carrier that is down, never the page's own PC, so its sockets try again as over a lost relay.
 */
export function routedTransport(base: Transport, pcs: Pick<OtherPcs, "transportOf" | "lists">): Transport {
  const down = new UnreachablePc();
  const pick = (machineId: string): Transport => pcs.transportOf(machineId) ?? (pcs.lists(machineId) ? down : base);
  const resolve = (input: string): { transport: Transport; target: string } => {
    const url = new URL(input, "https://ovis.invalid");
    const byPath = routedPath(url.pathname + url.search + url.hash);
    if (byPath !== null) return { transport: pick(byPath.machineId), target: byPath.path };
    const queried = new URL(url);
    const machineId = routedQuery(queried);
    if (machineId !== null) return { transport: pick(machineId), target: input.startsWith("/") ? queried.pathname + queried.search + queried.hash : queried.href };
    return { transport: base, target: input };
  };
  const socketTarget = (input: string): { transport: Transport; target: string } => {
    const url = new URL(input, "https://ovis.invalid");
    const machineId = routedQuery(url);
    return machineId === null ? { transport: base, target: input } : { transport: pick(machineId), target: url.href };
  };
  return {
    kind: base.kind,
    get route() { return base.route; },
    get unreached() { return base.unreached; },
    ...(base.onRouteChange ? { onRouteChange: (listener: () => void) => base.onRouteChange!(listener) } : {}),
    fetch(input, init) {
      const href = input instanceof Request ? input.url : String(input);
      const { transport, target } = resolve(href);
      if (transport === base) return base.fetch(input, init);
      return transport.fetch(input instanceof Request ? new Request(target, input) : target, init);
    },
    openSocket(url): WebSocketLike {
      const { transport, target } = socketTarget(url);
      return transport.openSocket(target);
    },
    openEventSource(url): EventSourceLike {
      const { transport, target } = resolve(url);
      return transport.openEventSource(target);
    },
    resourceUrl(path, signal) {
      const { transport, target } = resolve(path);
      return transport.resourceUrl(target, signal);
    },
  };
}
