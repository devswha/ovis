/**
 * Raises the flakes one merge queue run of CI recorded (scripts/queue-flakes.ts) into one tracking issue:
 *   bun scripts/queue-flakes-issue.ts --repo owner/name --run <id> [--attempt <n>] [--dry-run]
 * .github/workflows/queue-flakes.yml runs it once that run has ended, in a job of its own that holds the issues: write
 * token no test job gets. It reads the run's warnings titled FLAKE_TITLE, never its artifacts (a privileged job that took
 * one would make the run it is in hosted and cacheless as a whole: scripts/privileged-jobs-workflow.test.ts). The issue is
 * the open one titled ISSUE_TITLE that the workflow's token opened, created when there is none; each flake whose test has
 * no comment there yet gets one, which carries a hidden key per test, so a test is commented on once. --dry-run prints
 * what it would write and writes nothing.
 */
import { parseArgs } from "node:util";
import { ISSUE_AUTHOR, issueAction, type ListedIssue } from "./ci-flakes-issue.ts";
import { gh } from "./ci-flakes.ts";
import { FLAKE_TITLE, RECORD_PREFIX, type FlakeRecord } from "./queue-flakes.ts";

export const ISSUE_TITLE = "Flaky tests seen in the merge queue";
const SUITES: readonly string[] = ["unit", "integration", "browser"];
const MAX_CELL = 300;

export interface Annotation {
  readonly title: string | null;
  readonly message: string | null;
}

const text = (value: unknown): value is string => typeof value === "string";
const textOrNull = (value: unknown): value is string | null => value === null || text(value);

/** A warning's record, when its last line holds one in the shape a record has; anything else is null. */
export function recordOf(annotation: Annotation): FlakeRecord | null {
  if (annotation.title !== FLAKE_TITLE || annotation.message === null) return null;
  const line = annotation.message.split("\n").filter((candidate) => candidate.startsWith(RECORD_PREFIX)).at(-1);
  if (line === undefined) return null;
  let value: unknown;
  try { value = JSON.parse(line.slice(RECORD_PREFIX.length)); } catch { return null; }
  if (typeof value !== "object" || value === null) return null;
  const { suite, file, tests, run, runner, job } = value as Record<string, unknown>;
  if (!text(suite) || !SUITES.includes(suite) || !text(file) || file === "" || !Array.isArray(tests) || !tests.every(text)) return null;
  if (!textOrNull(run) || !textOrNull(runner) || !textOrNull(job)) return null;
  return { suite: suite as FlakeRecord["suite"], file, tests, run, runner, job };
}

/** What a flake is deduplicated by: each test it names, or the file itself when it names none (a browser script). */
export const keysOf = (record: FlakeRecord): string[] =>
  record.tests.length > 0 ? record.tests.map((test) => `${record.file} > ${test}`) : [record.file];

const MARK = /<!-- queue-flake: ([^\s>]+) -->/g;
const mark = (key: string): string => `<!-- queue-flake: ${encodeURIComponent(key)} -->`;

export function seenKeys(comments: readonly { readonly body: string | null }[]): Set<string> {
  const seen = new Set<string>();
  for (const { body } of comments) {
    for (const [, key] of (body ?? "").matchAll(MARK)) {
      try { seen.add(decodeURIComponent(key!)); } catch { /* not a key this script wrote */ }
    }
  }
  return seen;
}

/** Each record with the keys no comment carries yet (one earlier in `records` included); a record left with none is dropped. */
export function newFlakes(records: readonly FlakeRecord[], seen: ReadonlySet<string>): { record: FlakeRecord; keys: string[] }[] {
  const taken = new Set(seen);
  return records.flatMap((record) => {
    const keys = keysOf(record).filter((key) => !taken.has(key));
    for (const key of keys) taken.add(key);
    return keys.length > 0 ? [{ record, keys }] : [];
  });
}

/** Text as a code span: one line, no backtick, at most MAX_CELL characters. */
function code(value: string): string {
  const line = value.replace(/\s+/g, " ").replaceAll("`", "'").trim();
  return `\`${line.length > MAX_CELL ? `${line.slice(0, MAX_CELL - 3)}...` : line}\``;
}

export function commentBody(record: FlakeRecord, keys: readonly string[], repo: string): string {
  const runPage = `https://github.com/${repo}/actions/runs/`;
  const run = record.run === null ? "-" : record.run.startsWith(runPage) && /^[\w/:.-]+$/.test(record.run) ? record.run : code(record.run);
  const tests = record.tests.length > 0
    ? record.tests.filter((test) => keys.includes(`${record.file} > ${test}`)).map(code).join(", ")
    : "the script as a whole";
  return [
    `${code(record.file)} (${record.suite}) failed, then passed when run again, in a merge queue run. That did not fail the job; fix the race so it stops.`,
    "",
    `- Tests: ${tests}`,
    `- Run: ${run}`,
    `- Runner: ${record.runner === null ? "-" : code(record.runner)}, job ${record.job === null ? "-" : code(record.job)}`,
    "",
    keys.map(mark).join("\n"),
  ].join("\n");
}

export const ISSUE_BODY = [
  "<!-- Written by .github/workflows/queue-flakes.yml (scripts/queue-flakes-issue.ts). -->",
  "In a merge queue run (`merge_group`), a test file that fails and then passes when run again alone, or a browser script that passes on its second run, does not fail its job, so a flake no longer takes a pull request out of the queue (scripts/queue-flakes.ts). It is not quarantined: it still runs every time. Each such test gets one comment below, the first time it is seen, with the run it was seen in.",
  "",
  "Fix the race in the test or the app, in a pull request of its own that waits on the exact state the test needs, never a fixed sleep. A pull request's own run stays strict: there the same flake fails its job.",
].join("\n");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { repo: { type: "string" }, run: { type: "string" }, attempt: { type: "string", default: "1" }, "dry-run": { type: "boolean", default: false } },
  });
  const { repo, run, attempt } = values;
  if (!repo || !run || !/^\d+$/.test(run) || !/^\d+$/.test(attempt)) throw new Error("Usage: bun scripts/queue-flakes-issue.ts --repo owner/name --run <id> [--attempt <n>] [--dry-run]");
  const jobPages: { jobs: { id: number; name: string }[] }[] = JSON.parse(await gh(["api", `repos/${repo}/actions/runs/${run}/attempts/${attempt}/jobs?per_page=100`, "--paginate", "--slurp"]));
  const records: FlakeRecord[] = [];
  let unreadable = 0;
  for (const job of jobPages.flatMap((page) => page.jobs)) {
    const pages: Annotation[][] = JSON.parse(await gh(["api", `repos/${repo}/check-runs/${job.id}/annotations?per_page=100`, "--paginate", "--slurp"]));
    for (const annotation of pages.flat().filter((candidate) => candidate.title === FLAKE_TITLE)) {
      const record = recordOf(annotation);
      if (record === null) unreadable++;
      else records.push(record);
    }
  }
  if (unreadable > 0) console.log(`::warning title=Unreadable flake record::${unreadable} warnings titled "${FLAKE_TITLE}" in run ${run} held no record this script reads.`);
  if (records.length === 0) {
    console.log(`No flake recorded in run ${run}, attempt ${attempt}.`);
    return;
  }
  const open: ListedIssue[][] = JSON.parse(await gh(["api", `repos/${repo}/issues?state=open&per_page=100`, "--paginate", "--slurp"]));
  const action = issueAction(open.flat(), ISSUE_TITLE);
  let comments: { body: string | null }[] = [];
  if (action.kind === "update") comments = (JSON.parse(await gh(["api", `repos/${repo}/issues/${action.number}/comments?per_page=100`, "--paginate", "--slurp"])) as { body: string | null }[][]).flat();
  const fresh = newFlakes(records, seenKeys(comments));
  console.log(`Run ${run}: ${records.length} flakes recorded, ${fresh.length} with a test not commented on yet.`);
  if (fresh.length === 0) return;
  if (values["dry-run"]) {
    if (action.kind === "create") console.log(`Would create an issue titled "${ISSUE_TITLE}" (opened by ${ISSUE_AUTHOR}) with this body:\n${ISSUE_BODY}\n`);
    for (const { record, keys } of fresh) console.log(`Would comment:\n${commentBody(record, keys, repo)}\n`);
    return;
  }
  // a write is not repeated on a server error: it may have been done
  const number = action.kind === "update"
    ? action.number
    : (JSON.parse(await gh(["api", "-X", "POST", `repos/${repo}/issues`, "--input", "-"], { attempts: 1, input: JSON.stringify({ title: ISSUE_TITLE, body: ISSUE_BODY }) })) as { number: number }).number;
  for (const { record, keys } of fresh) {
    await gh(["api", "-X", "POST", `repos/${repo}/issues/${number}/comments`, "--input", "-", "--silent"], { attempts: 1, input: JSON.stringify({ body: commentBody(record, keys, repo) }) });
  }
  console.log(`Commented ${fresh.length} times on https://github.com/${repo}/issues/${number}`);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
