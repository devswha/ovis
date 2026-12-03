import { describe, expect, it } from "bun:test";
import { RELOAD_GAP_MS, rendererGone } from "./rendererGone.ts";

function window() {
  const done: string[] = [];
  let clock = 0;
  const gone = rendererGone({ reload: () => done.push("reload"), showConnect: () => done.push("connect") }, () => clock);
  return { done, gone, later: (ms: number) => { clock += ms; } };
}

describe("rendererGone", () => {
  it("loads the page again when its renderer dies, and again for a death long after", () => {
    const { done, gone, later } = window();
    gone({ reason: "oom" });
    later(RELOAD_GAP_MS);
    gone({ reason: "crashed" });
    expect(done).toEqual(["reload", "reload"]);
  });

  it("shows the connect page for a page that dies again at once, then leaves it rather than loop", () => {
    const { done, gone, later } = window();
    gone({ reason: "crashed" });
    later(1000);
    gone({ reason: "crashed" });
    later(1000);
    gone({ reason: "crashed" });
    expect(done).toEqual(["reload", "connect"]);
    later(RELOAD_GAP_MS);
    gone({ reason: "killed" });
    expect(done).toEqual(["reload", "connect", "reload"]);
  });

  it("does nothing when the renderer ends cleanly", () => {
    const { done, gone } = window();
    gone({ reason: "clean-exit" });
    expect(done).toEqual([]);
  });
});
