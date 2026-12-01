# e01s01: Control plain pi through the upstream picker

Type: feat
Risk: P0
Context: domain
Accepted limits: Plain pi needs a compatible installed bridge and one identifiable foreground pi. The list is limited to pi's scoped choices plus its current model. Nothing changes for Windows or headless pi where the socket does not run. No context-window data, new UI, or change to the public request shape.

## 1. Problem

Plain pi returns `no_model_control` because `terminalModelControl` only tries the OmO socket in a pi pane.

## 2. Actor

A person composing a message to pi in an Ovis pane, with the same permissions as for the existing picker.

## 3. Goal

Open the upstream pill, see pi's own choices and thinking levels, and have pi confirm a change.

## 4. Context

`integrations/pi-ask.ts` already owns the installed extension and local socket. `server/pi.ts` resolves one foreground pi and its process-specific agent directory. `server/pane-model.ts` connects the driver to `src/components/ComposerModel.tsx`. See `impact.md` for callers and coverage.

## 5. Preconditions

The pane is classified as pi, has no OmO socket, and has the upgraded Ovis integration loaded. The real host check is in e01s03.

## 6. Trigger

The existing composer makes `GET /api/pane/model?pane_id=…` or posts `{pane_id, model}` or `{pane_id, effort}` to that API.

## 7. Inputs

`ctx.scopedModels` yields rows with `scoped.model`. `ctx.model` is the active model. `pi.getThinkingLevel()` reports the effective level. Read `~/.pi/agent/extensions/ovis-model.ts` for the Pi calls only: `ctx.modelRegistry.find(provider, id)`, `await pi.setModel(model)` and `pi.setThinkingLevel(level)`.

## 8. Outputs

Return the existing `PaneModelState` with additive `via: "pi"`. Choices use `<provider>/<id>` and Pi's display names; the current model's levels supply the selectable efforts. A change answers from an actual reread, never an echo of the request.

## 9. Requirements

#### ADDED: Plain pi works through the composer model API

Show scoped models in Pi's order, deduplicate by provider and ID, include the current model if not already present, and read each model's supported thinking levels. An empty scope offers only the current model if present. For model changes, split a qualified ID at its first slash, resolve it from the registry, and call `pi.setModel`. For thinking changes, validate against the current model's supported levels and call `pi.setThinkingLevel`. Let pi decide its effective level after a model change.

#### MODIFIED: Terminal driver selection for pi

**Before:** A pi pane without an OmO socket has no terminal model control.

**After:** An OmO socket still takes priority. Only a pi pane without one can use the verified pi bridge. A missing or incompatible bridge still has no control. ACP and other terminal agents keep their paths.

#### MODIFIED: The installed bridge contract

**Before:** Version 1 has ask state, submit and commands.

**After:** Bump the bridge contract to version 2 for model read and change, with `GET /v2/model` and `POST /v2/model` on the same socket. Keep version-1 state, submit and commands URLs, envelopes and external `PI_ASK_EVENTS` unchanged. This protects both old installed extensions and old Ovis servers. Require the v2 contract and matching PID for model operations.

## 10. Steps

1. Add typed model state to `shared/pi-ask-bridge.ts` and a read route to `integrations/pi-ask.ts`. Map it through `pi-model.ts` in `server/agent-tools/drivers/` and the existing pane API. Add a composer test that supplies `via: "pi"` without touching UI code. Preserve OmO priority and v1 responses. → verify: `bun test integrations/pi-ask.test.ts server/pi.test.ts server/dialogs/pi-ask-user-route.test.ts server/agent-tools/drivers/terminal-model.test.ts server/pane-model.test.ts src/components/ComposerModel.test.tsx`
2. Implement the change route and `ModelControl.change`, with offered-choice checks, identity rechecks, explicit refusals and bridge readback. Include tests for malformed requests, multiple or replaced foreground processes, unsupported efforts, unknown models, no login, and both successful mutations. → verify: `bun test integrations/pi-ask.test.ts server/pi.test.ts server/agent-tools/drivers server/pane-model.test.ts src/components/ComposerModel.test.tsx`
3. Verify source and release installation paths produce one loadable `herdr-web-ui.js` without a second installed dependency. In `docs/guide.md` explain installation or upgrade, restarting pi, and the scoped choices. Add an upstream changelog fragment distinct from the fork's `changelog.d/pi-model-pill.md`. Keep all hunks fork-free and commit them separately from e01s02. → verify: `bun test scripts/install-pi-integration.test.ts scripts/server-artifact.test.ts scripts/conventions.test.ts server/conventions.test.ts src/conventions.test.ts`

## 11. Failure behavior

Ovis rejects unoffered choices through the current public API. The bridge also refuses a malformed, no-longer-offered, registry-unknown or no-login model with a safe reason, without trying terminal input. `pi.setModel` returning false means no login. An unsupported effort does not call `pi.setThinkingLevel`. Use `ModelChangeFailed` for refusals rather than reporting success. Keep the read-only role restriction and distinguish a refusal from a missing control.

## 12. Identity and transport

Reuse the private socket checks and foreground-pi rules in `server/pi.ts`, not the transcript or a browse of all known agent dirs. Bound socket reads and writes and validate response/version/PID. Reject a moved pane or a pane with multiple foreground pi candidates, recheck the discovered foreground target immediately before writing, include the expected PID in the write guard, and discard stale read results. Use the existing bounded JSON handling in the extension. Do not leak auth or provider configuration.

## 13. Dependency check

`@earendil-works/pi-ai` [OK] is Pi's existing host-provided package, not a new runtime dependency. Pi 1.7.0's extension documentation and loader map the host package; an in-memory check of its jiti alias resolved `getSupportedThinkingLevels` from a lazy import with a scratch filename. Keep the host-only import lazy and external to the installer/server bundles, or inject it at the Pi adapter boundary. Unit tests can inject the host function; installation and the real Pi check must exercise the delivered artifact. Use Pi's function rather than copying its capability rules.

## 14. Design depth

`pi-model.ts` is the boundary between local Pi replies and the shared `ModelControl`; keeping this translation there avoids agent-specific HTTP or composer branches. Reuse a small foreground-socket helper only where it removes duplicated identity policy from the existing command discovery and the new driver.

## 15. Out of scope

Fork cleanup, UI design, OmO fallback on a failed OmO request, context sizing and publishing anything upstream.

## 16. Risks

A host-only import at module load could break installing from source or from a packaged release. Dropping legacy v1 responses could break ask dialogs or the command list. A cached process target could switch a different pi. Cover all three with regression tests before using the live smoke gate.

## 17. Acceptance criteria

- Given one foreground plain pi on the v2 bridge, when the API lists models, then the IDs and per-model levels reflect the scope, current model and effective thinking level. The unchanged pill can render its model and thinking controls.
- Given a valid offered choice, when the API posts a model or effort change, then pi applies it and the response confirms the new effective state. A refused, unoffered or unauthorized change does not report success.
- Given a missing or v1-only bridge, when the same pane lists models, then it still has no model control. Given both sockets in a pi pane, the OmO path still wins for reads and writes.
- Given a v1 ask or command caller, when it talks to the upgraded extension, then its request and reply shapes are unchanged. Existing v1 installations still work for those features on the new server.

## 18. Verification script

Run all three step commands. Use injected process info and disposable sockets; include a case with no transcript. The installer test must import the built artifact outside pi, and e01s03 must load it inside a real pi.

## 19. Rollback

Revert only the upstream-ready patch set. Older v1 consumers and extensions still use the v1 routes unchanged.

## 20. Handoff

Record the ordered upstream-ready commit IDs for e01s03. Do not include fork cleanup, capsule files or remote publication in these commits.
