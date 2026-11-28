import { afterEach, describe, expect, it } from "bun:test";
import { FakeAccountService } from "../../../shared/account-service-fake.ts";
import { PAIR_APPROVAL_MS } from "../../../shared/relay-pair-sas.ts";
import { generateKeyPair } from "../../../shared/relay-e2ee.ts";
import { deriveServerId } from "../../../shared/relay-server-proof.ts";
import { answerAccountRing, syncAccountDoorbell } from "./doorbell.ts";
import { AccountService } from "./service.ts";
import { memoryAccountStore, memoryLock, newKey } from "./store.ts";

const SERVICE = "https://account.example";
const ACCOUNT = "acct_doorbell";
const ENDPOINT = "https://push.ovis.sh/v1/push/phone";
const KEYS = { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) };
const PUSH_METHODS = ["checkPermissions", "requestPermissions", "subscribe", "getSubscription", "unsubscribe", "subscribeAccount", "unsubscribeAccount", "takeRing"];

/** The phone app around the page: its OvisPush plugin, with the permission the phone holds and one ring tapped or not. */
function phoneApp({ permission = "granted", methods = PUSH_METHODS }: { permission?: string; methods?: readonly string[] } = {}) {
  const calls: { method: string; options: Record<string, unknown> | undefined }[] = [];
  let ring = false;
  Object.defineProperty(globalThis, "Capacitor", {
    configurable: true,
    value: {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      PluginHeaders: [{ name: "OvisPush", methods: methods.map((name) => ({ name })) }],
      nativePromise: async (_plugin: string, method: string, options?: Record<string, unknown>) => {
        calls.push({ method, options });
        if (method === "checkPermissions" || method === "requestPermissions") return { notifications: permission };
        if (method === "subscribeAccount") return { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: KEYS } };
        if (method === "takeRing") { const taken = ring; ring = false; return { ring: taken }; }
        return {};
      },
    },
  });
  return { methods: () => calls.map(({ method }) => method), calls, tap: () => { ring = true; } };
}

afterEach(() => { Reflect.deleteProperty(globalThis, "Capacitor"); });

async function signedIn(fake: FakeAccountService, name: string): Promise<AccountService> {
  const store = memoryAccountStore();
  await store.set("session", { service: SERVICE, account: ACCOUNT, provider: "github", access_token: fake.issueToken(ACCOUNT), refresh_token: `r-${name}`, expires_at: Date.now() + 3_600_000 });
  return new AccountService({ store, fetch: fake.fetch, lock: memoryLock() });
}

async function listedPc(service: AccountService, label: string): Promise<string> {
  const key = generateKeyPair().publicKey;
  const serverId = deriveServerId(key);
  await service.putPc(serverId, { label, public_key: Array.from(key, (byte) => byte.toString(16).padStart(2, "0")).join(""), relay: "wss://relay.example" });
  return serverId;
}

describe("the account's doorbell on a phone", () => {
  it("rings a signed-in phone with alerts allowed when another device asks to join, until it signs out", async () => {
    const app = phoneApp();
    const fake = new FakeAccountService();
    const phone = await signedIn(fake, "phone");
    const laptop = await signedIn(fake, "laptop");
    const pc = await listedPc(laptop, "p620");

    await syncAccountDoorbell(phone);
    // subscribed for the account service's own key, never asking for the permission
    expect(app.calls.find(({ method }) => method === "subscribeAccount")?.options).toEqual({ applicationServerKey: "BFakeVapidPublicKeyForTests" });
    expect(app.methods()).not.toContain("requestPermissions");
    await laptop.postAdmission(pc, "Tablet", (await newKey()).public_spki);
    expect(fake.rings().map(({ endpoint }) => endpoint)).toEqual([ENDPOINT]);

    // the same subscription is not put again
    await syncAccountDoorbell(phone);
    expect(fake.requests.filter((request) => request === "PUT /v1/push")).toHaveLength(1);

    await phone.signOut();
    expect(fake.requests).toContain("DELETE /v1/push");
    await syncAccountDoorbell(phone);
    expect(app.methods()).toContain("unsubscribeAccount");
    await laptop.postAdmission(pc, "Other tablet", (await newKey()).public_spki);
    expect(fake.rings()).toHaveLength(1);
  });

  it("subscribes nothing while the phone has not allowed notifications, and asks for nothing", async () => {
    const app = phoneApp({ permission: "prompt" });
    const fake = new FakeAccountService();
    await syncAccountDoorbell(await signedIn(fake, "phone"));
    expect(app.methods()).not.toContain("subscribeAccount");
    expect(app.methods()).not.toContain("requestPermissions");
    expect(fake.requests).not.toContain("PUT /v1/push");
  });
});

describe("a tapped ring", () => {
  it("opens the PC this device can open where a join waits, and nothing for an old one or one already on screen", async () => {
    const app = phoneApp();
    let clock = Date.now();
    const fake = new FakeAccountService(() => clock);
    const phone = await signedIn(fake, "phone");
    const laptop = await signedIn(fake, "laptop");
    const paired = await listedPc(laptop, "p620");
    const elsewhere = await listedPc(laptop, "office");
    await laptop.postAdmission(paired, "Tablet", (await newKey()).public_spki);
    clock += 1_000;
    // a join at a PC this phone has no pairing with: it could not approve it there
    await laptop.postAdmission(elsewhere, "Tablet", (await newKey()).public_spki);
    const opened: string[] = [];
    const answer = (here: string | null) => answerAccountRing({ service: phone, devices: async () => [{ server_id: paired }], here: () => here, open: (serverId) => opened.push(serverId), now: () => clock });

    await answer(null);
    expect(opened).toEqual([]);
    app.tap();
    await answer(null);
    expect(opened).toEqual([paired]);

    app.tap();
    await answer(paired);
    expect(opened).toEqual([paired]);

    clock += PAIR_APPROVAL_MS;
    app.tap();
    await answer(null);
    expect(opened).toEqual([paired]);
  });
});
