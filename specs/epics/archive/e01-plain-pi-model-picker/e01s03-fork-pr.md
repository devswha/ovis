# e01s03: Verify both builds and open the fork PR

Type: verification
Risk: P0
Context: domain
Accepted limits: Linux scratch pi/hc verification covers model and thinking changes without making an inference request. No live deployment, upstream publication, or merge is part of this story.

## 1. Problem

A passing fork test suite cannot prove that the proposed upstream commits stand on their own or that a real pi loads the installed bundle and accepts changes.

## 2. Actor

The fork maintainer reviewing a ready PR and deciding later whether to send the upstream portion.

## 3. Goal

Show that the upstream commits apply and pass on upstream/main, and that plain pi actually applies the model and thinking level on an isolated fork server. Open one ready PR with this evidence.

## 4. Context

`upstream` is `devswha/ovis`; the PR target is `ricardofelixb/ovis:main`. Use an isolated hc server on this PC. `server/herdr-core/live.test.ts` supplies the scratch hc pattern, and `server/api.contract.test.ts` shows the model route's machine POST header.

## 5. Preconditions

Both code stories are complete, with their commit sets separate. Work on a fork topic branch in the project's existing checkout, not directly on `main`. Have a local pi, hc, Bun, Tailscale, and GitHub CLI. Check the commands and access before opening the PR.

## 6. Trigger

The implementer has the upstream-ready commit IDs and the fork-cleanup commit IDs, in order.

## 7. Inputs

Use only the e01s01 commits for the upstream replay. Use the fork topic HEAD for the real smoke, type checks and PR. Keep the ordered upstream IDs in a local manifest alongside `verify-release.sh` so the commands below require no interactive inputs or shell placeholders.

## 8. Outputs

A capsule-local `verify-release.sh`, reproducible check results including the upstream base and replayed IDs, and one open non-draft fork PR whose head is the checked fork commit. Keep capsule files, any test credentials, and smoke logs out of the product commits.

## 9. Requirements

#### ADDED: Verify upstream portability and a real pi switch before publishing the fork PR

The scratch upstream tree must contain only upstream/main plus the upstream-ready commits. The real check must use a fresh pi profile and real hc and Ovis processes. Finish both checks and the fork tests before publishing the PR. Do not send a branch, issue, or PR to upstream.

## 10. Steps

1. Implement `verify-release.sh upstream` and record the ordered e01s01 commit IDs. Fetch the current upstream main without pushing to it. Make a private scratch Git clone with access to the local commit objects, then create a detached worktree of upstream/main within that scratch repo. Cherry-pick the recorded commits in order. Use `bun install --frozen-lockfile` and run the e01s01 touched tests and conventions from that worktree, not the fork. Capture the upstream base and outcome. Remove the private worktree and clone even on failure. → verify: `bash specs/epics/e01-plain-pi-model-picker/verify-release.sh upstream`
2. Implement `verify-release.sh smoke` with the setup and assertions below. Rerun the scoped suite on the fork and run both type checks. Do not proceed with a failed test or a simulated replacement for real pi. → verify: `bash specs/epics/e01-plain-pi-model-picker/verify-release.sh smoke && bunx tsc --noEmit -p . && bun run typecheck`
3. Check for an existing PR on the topic branch. Open one ready PR on `ricardofelixb/ovis` against `main` or use that existing PR. Identify the upstream-ready and fork-cleanup commits by ID and say what passed, what the maintainer should verify, and that only the redundant model switching in the personal extension can go; context entries and live streaming still have consumers. Stop with the PR open and unmerged. → verify: `test "$(gh pr view "$(git branch --show-current)" --repo ricardofelixb/ovis --json state,isDraft,baseRefName,headRefOid --jq '[.state,.isDraft,.baseRefName,.headRefOid] | @tsv')" = "$(printf 'OPEN\tfalse\tmain\t%s' "$(git rev-parse HEAD)")"`

## 11. Failure behavior

Fail on any checkout, cherry-pick, install, test, HTTP, state assertion, or process startup error. Do not publish if checks fail. Kill only the started processes and remove their private directories on success, failure and interruption. Report the failing step rather than suppressing its status.

## 12. Smoke setup

Use a short private root under `$HOME/.cache/ovis-tmp` for scratch work and check the pi socket pathname against the integration's length limit. Set a fresh `PI_CODING_AGENT_DIR` and install with `bun scripts/install-pi-integration.ts`; load its `herdr-web-ui.js` in interactive pi from an empty scratch project. Configure two locally named reasoning models in that profile's `models.json` and scope pi to both with `--models`. Use a dummy key and a loopback provider address, and send no prompts. Do not copy the user's pi settings, auth, extensions or sessions.

Start a scratch hc with private `HC_SOCKET`, config and state, and run that pi inside it. Use its terminal address for the Ovis `pane_id`. Start only the test Ovis server with `OVIS_RUNTIME=herdr-core`, an absolute `OVIS_HC_BIN`, the scratch `HC_SOCKET`, private `OVIS_STATE_DIR`, and an ephemeral `OVIS_TOKEN`. Bind `HOST=$(tailscale ip -4)` to a free `PORT` other than `7317`. Use bearer auth and `x-herdr-machine: 1` for POST. Poll readiness and state with deadlines. Never reuse a user socket or stop a running user service.

## 13. Dependencies

Bun, pi, hc, Git, GitHub CLI and Tailscale are the existing tools for this verification. An empty profile with a test model registry and dummy key avoids personal credentials and does not require a reachable inference provider.

## 14. Design depth

One replayable verifier with two modes keeps the upstream test and fork runtime evidence separate. Scratch Git worktrees are registered only in the private clone. No broad workspace cleanup, new CI, or new production machinery.

## 15. Out of scope

Live-user tests, production deployment, pushing upstream, merging the fork PR, and waiting for the full fork CI matrix.

## 16. Risks

A smoke check could accidentally use the user's hc socket or pi profile. A cherry-pick could appear to work because the fork checkout has uncommitted fixes. The scratch paths and detached replay prevent both. Treat any failed cleanup or unverified effective state as a failed gate.

## 17. Acceptance criteria

- Given the recorded upstream-ready commits, when the verifier replays them onto current upstream/main in a fresh worktree, then only that set is picked and all e01s01 tests pass there.
- Given real scratch pi in hc, when Ovis calls `GET /api/pane/model`, then it reports both scoped model IDs, the expected supported levels and the initial current model and level.
- Given the scratch API's offered model and thinking choices, when Ovis posts a model change and separately an effort change, then each returns `applied` with the effective value. A later GET and pi's own footer or session events confirm both changes independently of the POST response.
- Given passing upstream and fork checks, when the fork PR is opened, then it is ready, targets `main`, names both commit sets, and points to the verified head. No upstream content is posted and the fork PR remains unmerged.

## 18. Verification script

Run the e01s01 and e01s02 scoped test commands on the final fork head, plus the three step commands above. For the real API check assert the HTTP statuses, model IDs, supported efforts for the current model, and the actual values reported after each mutation. Switch to the second model before selecting a level different from its current level. Do not count a request echo as Pi confirmation. Record results without credentials or private paths.

## 19. Rollback

The scratch resources are disposable; clean them using the verifier's trap. If a post-publication error is discovered, update the PR and keep it unmerged. Do not roll back user services because the verifier never changes them.

## 20. Handoff

Return the fork PR URL, the verified head and both commit sets, the checks and any limitations. The maintainer decides after testing whether to open anything on upstream.
