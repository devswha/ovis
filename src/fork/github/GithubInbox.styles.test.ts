import { expect, test } from "bun:test";
import { Window } from "happy-dom";

const css = await Promise.all([
  Bun.file(new URL("../../styles.css", import.meta.url)).text(),
  Bun.file(new URL("./GithubInbox.css", import.meta.url)).text(),
]);

test.each([
  ["comfortable", "full", 15],
  ["compact", "full", 14],
  ["comfortable", "wide", 13],
  ["compact", "wide", 12],
] as const)("keeps the %s subtitle size in the %s inbox", async (density, layout, pixels) => {
  const window = new Window();
  try {
    const { document } = window;
    document.documentElement.dataset.density = density;
    const style = document.createElement("style");
    style.textContent = css.join("\n");
    document.head.append(style);
    document.body.innerHTML = `<section class="fork-github${layout === "wide" ? " is-wide" : ""}"><span class="fork-github-row-sub">Updated today</span></section>`;
    expect(window.getComputedStyle(document.querySelector("span")!).fontSize).toBe(`calc(${pixels}px * 1)`);
  } finally {
    await window.happyDOM.close();
  }
});
