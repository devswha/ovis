import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FriendStore } from "./friends.ts";

const dirs: string[] = [];
const directory = () => { const dir = mkdtempSync(join(tmpdir(), "project-friends-")); dirs.push(dir); return dir; };
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const machines = [{ id: "local", snapshot: { panes: [
  { pane_id: "p1", workspace_id: "w1" }, { pane_id: "p2", workspace_id: "w1" },
  { pane_id: "child", workspace_id: "w2", parent_pane_id: "p1" },
  { pane_id: "other", workspace_id: "w2" },
] } }];

test("a project's panes and descendants wear one friend, including alerts before a browser lists them", () => {
  const store = new FriendStore(directory(), () => 0);
  const first = store.friendOf("local", "p1", machines);
  expect(store.friendOf("local", "p2", machines)).toBe(first);
  expect(store.friendOf("local", "child", machines)).toBe(first);
  expect(store.friendOf("local", "other", machines)).not.toBe(first);
  const answer = store.see(["local:p1", "local:p2", "local:child", "local:other"], ["local"], machines).friends;
  expect(answer["local:child"]).toBe(first);
});

test("project identity survives no live panes, a restart and new pane IDs; PCs stay separate", () => {
  const dir = directory();
  const first = new FriendStore(dir, () => 0.5).see(["local:p1"], ["local"], machines).friends["local:p1"]!;
  const store = new FriendStore(dir, () => 0);
  store.see([], ["local"], machines);
  const restarted = new FriendStore(dir, () => 0);
  expect(restarted.friendOf("local", "p2", machines)).toBe(first);
  const remote = [{ ...machines[0]!, id: "remote" }];
  expect(restarted.friendOf("remote", "p1", remote)).not.toBe(first);
});

test("migrates the first pane's old pick without rewriting legacy files on construction", () => {
  const dir = directory();
  const old = JSON.stringify({ "local:p1": "kuma", "local:p2": "neko" });
  writeFileSync(join(dir, "friends.json"), old);
  const store = new FriendStore(dir, () => 0);
  expect(readFileSync(join(dir, "friends.json"), "utf8")).toBe(old);
  expect(store.see(["local:p1", "local:p2"], ["local"], machines).friends).toEqual({ "local:p1": "kuma", "local:p2": "kuma" });
  // An older server rewriting its pane cache cannot erase the separate project choices.
  writeFileSync(join(dir, "friends.json"), JSON.stringify({ "local:p2": "neko" }));
  expect(new FriendStore(dir).friendOf("local", "p2", machines)).toBe("kuma");
});

test("a repository's workspaces, worktrees and PCs wear one friend, and the user's pick wins", () => {
  const repo = (name: string) => ({ repo_name: name, repo_key: `/src/${name}/.git`, repo_root: `/src/${name}`, checkout_path: `/src/${name}`, is_linked_worktree: false });
  const pc = (id: string) => ({ id, snapshot: {
    panes: [{ pane_id: "a", workspace_id: "w1" }, { pane_id: "b", workspace_id: "w2" }, { pane_id: "c", workspace_id: "w3" }, { pane_id: "d", workspace_id: "w4" }],
    workspaces: [{ workspace_id: "w1", worktree: repo("ovis") }, { workspace_id: "w2", worktree: { ...repo("ovis"), is_linked_worktree: true } }, { workspace_id: "w3", worktree: repo("banx") }, { workspace_id: "w4", worktree: null }],
  } });
  const dir = directory();
  const store = new FriendStore(dir, () => 0);
  const sources = [pc("local"), pc("remote")];
  const seen = store.see(["local:a", "local:b", "local:c", "local:d", "remote:a"], ["local", "remote"], sources).friends;
  expect(seen["local:b"]).toBe(seen["local:a"]);
  expect(seen["remote:a"]).toBe(seen["local:a"]);
  expect(seen["local:c"]).not.toBe(seen["local:a"]);
  expect(store.repoFriends().repos).toEqual({ ovis: seen["local:a"]!, banx: seen["local:c"]! });
  const chosen = seen["local:a"] === "usagi" ? "neko" : "usagi";
  store.chooseRepoFriend("ovis", chosen);
  const again = new FriendStore(dir, () => 0).see(["local:a", "local:b"], ["local"], sources).friends;
  expect(again["local:a"]).toBe(chosen);
  expect(again["local:b"]).toBe(chosen);
});
