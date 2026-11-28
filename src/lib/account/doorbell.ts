import { PAIR_APPROVAL_MS } from "../../../shared/relay-pair-sas.ts";
import { callNative, hasNativeMethod, PUSH_PLUGIN } from "../nativeApp.ts";
import { onNotificationsGranted, refreshNotificationState } from "../notifications.ts";
import type { AccountService } from "./service.ts";
import { ACCOUNT_SESSION_EVENT } from "./store.ts";

/**
 * The account's doorbell on a phone (docs/account.md, "Push (the doorbell)"): the account service rings every other
 * signed-in device of the account that put a subscription, with one generic line, when a device asks to join (an
 * ordinary admission) or a PC joins its directory. Only the phone apps can take a ring: the service accepts endpoints
 * of the Ovis push relay alone. So the app, signed in and with notifications already allowed (never asked for here),
 * subscribes at the relay for the service's own key, in a slot of its own apart from every PC's, and puts it with the
 * sign-in; its sign-out removes it (service.ts signOut). A tapped ring (OvisPush `takeRing`, or this event while a page
 * of the shell is up) opens the PC this device can open where a join waits, whose page shows its approval card.
 */
export const ACCOUNT_RING_EVENT = "ovis-account-ring";

interface Subscription {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}

/** An app built before the doorbell has no such method, and on iOS a call to a method the app lacks never settles. */
const doorbellInApp = (): boolean => hasNativeMethod(PUSH_PLUGIN, "subscribeAccount");

let syncing: Promise<void> = Promise.resolve();

/** Puts this phone's doorbell for the stored sign-in when it is not put yet, or drops the app's slot with no sign-in. One at a time. */
export function syncAccountDoorbell(service: AccountService): Promise<void> {
  const run = syncing.catch(() => undefined).then(() => syncOnce(service));
  syncing = run;
  return run;
}

async function syncOnce(service: AccountService): Promise<void> {
  if (!doorbellInApp()) return;
  const session = await service.session();
  if (session === undefined) {
    await callNative(PUSH_PLUGIN, "unsubscribeAccount");
    return;
  }
  if (await refreshNotificationState() !== "granted") return;
  const signIn = service.forSignIn(session);
  const applicationServerKey = await signIn.pushKey();
  const { subscription } = await callNative<{ subscription: Subscription }>(PUSH_PLUGIN, "subscribeAccount", { applicationServerKey });
  await signIn.putDoorbell(subscription);
}

export interface RingAnswer {
  readonly service: AccountService;
  /** the PCs this device is paired with, which it can open */
  readonly devices: () => Promise<readonly { readonly server_id: string }[]>;
  /** the PC whose page this is, or null on the front page */
  readonly here: () => string | null;
  readonly open: (serverId: string) => void;
  readonly now?: () => number;
}

/**
 * A ring tapped on this phone: the newest join of the account still waiting at a PC this device can open (asked for
 * within PAIR_APPROVAL_MS) has that PC open, unless its page is this one. Nothing waiting, nothing opens.
 */
export async function answerAccountRing({ service, devices, here, open, now = Date.now }: RingAnswer): Promise<void> {
  if (!hasNativeMethod(PUSH_PLUGIN, "takeRing")) return;
  const { ring } = await callNative<{ ring?: boolean }>(PUSH_PLUGIN, "takeRing");
  if (ring !== true) return;
  const session = await service.session();
  if (session === undefined) return;
  const [admissions, paired] = await Promise.all([service.forSignIn(session).recentAdmissions(), devices()]);
  const openable = new Set(paired.map((device) => device.server_id));
  const waiting = admissions
    .filter((admission) => openable.has(admission.server_id) && now() - Date.parse(admission.at) < PAIR_APPROVAL_MS)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (waiting !== undefined && waiting.server_id !== here()) open(waiting.server_id);
}

/** For the shell's page in the app: the doorbell kept with the sign-in and the permission, and every tapped ring answered. */
export function watchAccountDoorbell(answer: RingAnswer): () => void {
  if (!doorbellInApp()) return () => {};
  const sync = (): void => { void syncAccountDoorbell(answer.service).catch((error: unknown) => console.warn("Ovis: the account's doorbell was not set up", error instanceof Error ? error.name : error)); };
  const ring = (): void => { void answerAccountRing(answer).catch((error: unknown) => console.warn("Ovis: the tapped ring found no join", error instanceof Error ? error.name : error)); };
  const visible = (): void => { if (document.visibilityState === "visible") sync(); };
  sync();
  ring();
  const stopGranted = onNotificationsGranted(sync);
  window.addEventListener(ACCOUNT_SESSION_EVENT, sync);
  window.addEventListener(ACCOUNT_RING_EVENT, ring);
  document.addEventListener("visibilitychange", visible);
  return () => {
    stopGranted();
    window.removeEventListener(ACCOUNT_SESSION_EVENT, sync);
    window.removeEventListener(ACCOUNT_RING_EVENT, ring);
    document.removeEventListener("visibilitychange", visible);
  };
}
