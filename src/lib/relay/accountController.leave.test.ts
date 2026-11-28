import { afterEach, beforeEach, expect, it } from "bun:test";
import { memoryAccountStore, type AccountSession, type AccountStore } from "../account/store.ts";
import { createAccountController } from "./accountController.ts";
import type { ShellDeviceStore } from "./device.ts";
import { createShellTestPage } from "./shell.test.tsx";

const SERVICE = "https://account.ovis.sh";
const empty: ShellDeviceStore = {
  get: async () => undefined, list: async () => [], remove: async () => {}, removeRow: async () => false,
  update: async () => { throw new Error("No pairing is made here"); },
};
const savedFetch = globalThis.fetch;
let browser: ReturnType<typeof createShellTestPage>;
let accountStore: AccountStore;
beforeEach(() => { browser = createShellTestPage(); accountStore = memoryAccountStore(); });
afterEach(() => { globalThis.fetch = savedFetch; Reflect.deleteProperty(globalThis, "Capacitor"); browser.dispose(); });

const until = async (holds: () => boolean | Promise<boolean>, what: string): Promise<void> => {
  for (let turn = 0; turn < 200 && !await holds(); turn += 1) await new Promise<void>((resolve) => setImmediate(resolve));
  if (!await holds()) throw new Error(`gave up waiting for ${what}`);
};

it("draws a sign-in the phone app made while a leave ran, once that leave ends", async () => {
  const signedIn: AccountSession = { service: SERVICE, account: "acct-test", provider: "github", access_token: "access-a", refresh_token: "refresh-a", expires_at: Date.now() + 3_600_000, sign_in_id: "sign-in-a" };
  await accountStore.set("session", signedIn);
  const held = Promise.withResolvers<void>();
  let reads = 0;
  const account = createAccountController({
    container: Object.create(null), entryUrl: "https://app.ovis.sh/", store: empty, accountStore, accountService: SERVICE, accountList: null,
    accountFetch: async (input) => {
      const { pathname } = new URL(new Request(input).url);
      if (pathname !== "/v1/pcs") return Response.json({}, { status: 404 });
      // the leave's read of the account's PCs is held until the phone app's sign-in is stored
      if (++reads === 2) await held.promise;
      return Response.json({ pcs: [] });
    },
    renderApp: () => ({ render() {}, unmount() {} }),
  }, { active: () => true, changed: async () => {}, outdated: () => new Set() });
  try {
    await account.refresh(true);
    const left = account.leave();
    await until(() => reads === 2, "the leave's read of the account's PCs");
    Object.defineProperty(globalThis, "Capacitor", { configurable: true, value: { isNativePlatform: () => true, getPlatform: () => "ios", PluginHeaders: [{ name: "OvisAuth" }], nativePromise: async () => ({ idToken: "apple-id-token" }) } });
    globalThis.fetch = Object.assign(async () => Response.json({ access_token: "access-b", refresh_token: "refresh-b", expires_in: 3600, account: "acct-test", provider: "apple" }), { preconnect: savedFetch.preconnect });
    account.signIn("apple");
    await until(async () => (await accountStore.get("session"))?.refresh_token === "refresh-b", "the phone app's sign-in stored");
    held.resolve();
    await left;
    await until(() => account.state?.kind !== "signing-in", "the stored sign-in drawn");
    expect(account.state).toMatchObject({ kind: "signed-in", provider: "apple" });
  } finally { account.dispose(); }
});
