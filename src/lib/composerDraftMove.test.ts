import { expect, it } from "bun:test";
import { composerDraftKey, ComposerDraftStore } from "./composerDraft.ts";

it("does not revive a draft acknowledged while a source-locked move reads the destination", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const old = composerDraftKey("old"), dest = composerDraftKey("new");
  const sender = new ComposerDraftStore(() => storage, () => 0);
  const movingStorage = { ...storage };
  const mover = new ComposerDraftStore(() => movingStorage, () => 0);
  mover.set(old, "draft", "box");
  expect(sender.claim(old, "draft")).toBe(true);

  // Claim and move have separate turns under the same lock. The async ACK does not take it.
  movingStorage.getItem = key => {
    if (key === dest) {
      movingStorage.getItem = storage.getItem;
      sender.settle(old, "draft", sender.sendOf(old));
      sender.end(old);
    }
    return storage.getItem(key);
  };
  mover.move(old, dest);
  expect(mover.claim(dest, "draft")).toBe(false);
});
