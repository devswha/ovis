import { describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commentBody, newFlakes, recordOf, seenKeys } from "./queue-flakes-issue.ts";
import { FLAKE_TITLE, failedTests, flakeRecord, passed, type FlakeRecord } from "./queue-flakes.ts";

const CI_TESTS = join(import.meta.dir, "ci-tests.ts");

/** What GitHub keeps of a `::warning title=T::data` line: the title and the message with its escapes undone. */
function annotationsIn(output: string): { title: string; message: string }[] {
  return [...output.matchAll(/^::warning title=([^:]+)::(.*)$/gm)].map(([, title, data]) => ({
    title: title!,
    message: data!.replaceAll("%0A", "\n").replaceAll("%0D", "\r").replaceAll("%25", "%"),
  }));
}

/**
 * scripts/ci-tests.ts's unit run, for real, over test files of a scratch checkout: `flaky` fails its first run and passes
 * after, `broken` always fails, `fine` always passes. The PTY host it checks for first is a stand-in that answers that
 * check; none of these files starts a terminal.
 */
async function unitRun(event: string, names: readonly ("flaky" | "broken" | "fine")[]) {
  const dir = mkdtempSync(join(tmpdir(), "queue-flakes-test-"));
  const mark = join(dir, "flaky-ran");
  const bodies = {
    flaky: `import { describe, expect, test } from "bun:test";\nimport { existsSync, writeFileSync } from "node:fs";\ndescribe("grp", () => {\n  test("races", () => {\n    const first = !existsSync(${JSON.stringify(mark)});\n    if (first) writeFileSync(${JSON.stringify(mark)}, "");\n    expect(first).toBe(false);\n  });\n});\n`,
    broken: `import { expect, test } from "bun:test";\ntest("always fails", () => { expect(1).toBe(2); });\n`,
    fine: `import { expect, test } from "bun:test";\ntest("passes", () => { expect(1).toBe(1); });\n`,
  };
  mkdirSync(join(dir, "scripts"));
  for (const name of names) writeFileSync(join(dir, "scripts", `${name}.test.ts`), bodies[name]);
  const host = join(dir, "pty-host");
  writeFileSync(host, '#!/bin/sh\nif [ "$#" -eq 0 ]; then echo "pty-sidecar: usage: stand-in" >&2; exit 2; fi\nexit 0\n', { mode: 0o755 });
  const summary = join(dir, "summary.md");
  try {
    const child = Bun.spawn([process.execPath, CI_TESTS, "unit"], {
      cwd: dir,
      env: {
        PATH: process.env["PATH"], HOME: process.env["HOME"], TMPDIR: dir,
        OVIS_PTY_SIDECAR_BIN: host, UNIT_TEST_WORKERS: "2", CHECK_DIR: join(dir, ".ci"),
        GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: event, GITHUB_STEP_SUMMARY: summary,
        GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "owner/repo", GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1", RUNNER_NAME: "runner-1", GITHUB_JOB: "fast",
      },
      stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 60_000,
    });
    const [text, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    const record = join(dir, ".ci", "queue-flakes", "unit.json");
    return {
      code, text: text + err,
      records: existsSync(record) ? (JSON.parse(readFileSync(record, "utf8")) as { records: FlakeRecord[] }).records : null,
      summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const FLAKY_RECORD: FlakeRecord = {
  suite: "unit", file: "scripts/flaky.test.ts", tests: ["grp > races"],
  run: "https://github.com/owner/repo/actions/runs/7/attempts/1", runner: "runner-1", job: "fast",
};

describe("a unit test file that passes only when run again", () => {
  it("does not fail a merge queue run, and is recorded in a file, a warning and the job summary", async () => {
    const run = await unitRun("merge_group", ["flaky", "fine"]);
    expect(run.code).toBe(0);
    expect(run.text).toContain("--- scripts/flaky.test.ts (run again alone,");
    expect(run.text).toContain("FLAKY scripts/flaky.test.ts: failed, then passed when run again alone (failed first: grp > races)");
    expect(run.records).toEqual([FLAKY_RECORD]);
    expect(annotationsIn(run.text).filter((annotation) => annotation.title === FLAKE_TITLE).map(recordOf)).toEqual([FLAKY_RECORD]);
    expect(run.summary).toContain(`### ${FLAKE_TITLE}`);
    expect(run.summary).toContain("`scripts/flaky.test.ts`: `grp > races`");
  }, 70_000);

  it("still fails a merge queue run when another file fails again when run alone, and records only the flake", async () => {
    const run = await unitRun("merge_group", ["flaky", "broken"]);
    expect(run.code).toBe(1);
    expect(run.text).toContain("FAILED AGAIN scripts/broken.test.ts");
    expect(run.text).toMatch(/^FAILED scripts\/broken\.test\.ts$/m);
    expect(run.text).not.toMatch(/^FAILED scripts\/flaky\.test\.ts$/m);
    expect(run.records).toEqual([FLAKY_RECORD]);
  }, 70_000);

  it("fails a pull request's run as before: nothing is run again or recorded", async () => {
    const run = await unitRun("pull_request", ["flaky", "fine"]);
    expect(run.code).toBe(1);
    expect(run.text).toMatch(/^FAILED scripts\/flaky\.test\.ts$/m);
    expect(run.text).not.toContain("run again alone");
    expect(run.records).toBeNull();
    expect(annotationsIn(run.text).filter((annotation) => annotation.title === FLAKE_TITLE)).toEqual([]);
  }, 70_000);
});

describe("reading a file's run", () => {
  it("names each test bun reported as failed once, without its time", () => {
    expect(failedTests("(pass) a [1.00ms]\n\x1b[31m(fail)\x1b[0m grp > b [2.50ms]\n(fail) c\n(fail) grp > b [3.00ms]\n")).toEqual(["grp > b", "c"]);
  });

  it("counts a run as passed only with exit 0 and bun's counts saying no test failed", () => {
    expect(passed({ code: 0, output: " 3 pass\n 0 fail\n" })).toBe(true);
    expect(passed({ code: 0, output: "the process ended before bun printed anything" })).toBe(false);
    expect(passed({ code: 1, output: " 3 pass\n 0 fail\n" })).toBe(false);
  });
});

describe("the tracking issue", () => {
  const record = flakeRecord("integration", "server/a.contract.test.ts", ["one", "two"], { GITHUB_SERVER_URL: "https://github.com", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "9" });

  it("comments on a test once: a test a comment already names is left out, a new one is not", () => {
    const first = newFlakes([record], seenKeys([]));
    expect(first.map(({ keys }) => keys)).toEqual([["server/a.contract.test.ts > one", "server/a.contract.test.ts > two"]]);
    const comment = commentBody(first[0]!.record, first[0]!.keys, "o/r");
    expect(newFlakes([record], seenKeys([{ body: comment }]))).toEqual([]);
    const third = flakeRecord("integration", "server/a.contract.test.ts", ["two", "three"], {});
    expect(newFlakes([third], seenKeys([{ body: comment }])).map(({ keys }) => keys)).toEqual([["server/a.contract.test.ts > three"]]);
  });

  it("comments once on a test that two jobs of one run both recorded, and keys a browser script by its file", () => {
    const browser = flakeRecord("browser", "scripts/x-regression.ts", [], {});
    expect(newFlakes([record, record, browser, browser], new Set()).map(({ keys }) => keys)).toEqual([
      ["server/a.contract.test.ts > one", "server/a.contract.test.ts > two"],
      ["scripts/x-regression.ts"],
    ]);
  });

  it("reads only a well-formed record from a warning of its title", () => {
    const message = (json: string) => `sentence\novis-flake: ${json}`;
    expect(recordOf({ title: FLAKE_TITLE, message: message(JSON.stringify(record)) })).toEqual(record);
    expect(recordOf({ title: "Flaky browser script", message: message(JSON.stringify(record)) })).toBeNull();
    for (const bad of ["{", "null", JSON.stringify({ ...record, suite: "other" }), JSON.stringify({ ...record, tests: [1] }), JSON.stringify({ ...record, file: "" })]) {
      expect(recordOf({ title: FLAKE_TITLE, message: message(bad) })).toBeNull();
    }
  });

  it("links only a run page of the repository, and keeps a test name to one code span", () => {
    const forged = { ...record, run: "javascript:alert(1)", tests: ["a`b\nc"] };
    const body = commentBody(forged, ["server/a.contract.test.ts > a`b\nc"], "o/r");
    expect(body).toContain("- Run: `javascript:alert(1)`");
    expect(body).toContain("- Tests: `a'b c`");
    expect(commentBody(record, ["server/a.contract.test.ts > one"], "o/r")).toContain("- Run: https://github.com/o/r/actions/runs/9\n");
  });
});
