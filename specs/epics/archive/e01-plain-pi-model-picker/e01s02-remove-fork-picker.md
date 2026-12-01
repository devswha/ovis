# e01s02: Retire the fork picker without changing context or live replies

Type: refactor
Risk: P0
Context: domain
Accepted limits: Plain pi with an older or missing Ovis integration no longer has the fork's fallback picker. The personal extension and its data are untouched, including the context ring's window source and `<session>.live`.

## 1. Problem

The fork has a second model menu, independent settings and optimistic state, and a path that types `/ovis-model`. The upstream picker replaces that path in e01s01.

## 2. Actor

Someone using the fork's composer or Settings, including someone with an old saved picker preference.

## 3. Goal

Have exactly one model picker, the upstream one, without losing unrelated fork behavior.

## 4. Context

`src/components/Composer.tsx` joins model state with the shared plan marker, ring and usage. `src/components/PaneTerminal.tsx` supplies the fork command callback. `server/conversation-metadata.ts` uses the personal extension's entries separately to resolve context windows. See `impact.md`.

## 5. Preconditions

e01s01 is complete and has its own fork-free commits.

## 6. Trigger

Open a pi composer or fork Settings, or load a pi transcript containing `ovis-model` entries.

## 7. Inputs

Existing saved settings may contain `piModelPicker` or its old `composerExtras` alias. Existing pi transcripts still have custom model entries with current and scoped windows. Live replies still arrive through `<session>.live`.

## 8. Outputs

The composer renders `ModelSwitch` and no fork switch. Settings and search no longer offer `Pi model picker`. The existing ring and live message output are unchanged.

## 9. Requirements

#### REMOVED: Fork Pi picker and its setting

**Before:** A fork toggle enables `useForkComposer`, the fork menu, and a typed `/ovis-model` fallback for a pi pane without native control.

**After:** The fallback, its callback, styling and setting are removed because the existing upstream picker controls plain pi. A stale saved toggle is ignored.

#### MODIFIED: Use of the personal extension's model list

**Before:** The model list is read both by the old picker and by the transcript fold that sizes the context ring.

**After:** Only the picker consumer goes. Keep `ovis-model` reads for the ring, including across incremental folds and model switches. Keep the existing `ConversationMetadata.models` field where it carries windows through the fold; this is not dead picker data. Do not change upstream context lookup, live reply detection, or the external extension.

## 10. Steps

1. Remove `useForkComposer`, its imports and model, effort and layout fallback in `src/components/Composer.tsx`. Restore upstream's `{modelShown && <ModelSwitch control={paneModel}>{modelInner}</ModelSwitch>}` line. Remove the unused `onCommand` and `runCommand` path in `src/components/PaneTerminal.tsx`, unused `modelMark.ts` and picker-only CSS in `src/fork/chat/composer.css`. Keep voice CSS and the shared composer UI. Remove picker-only copy from fork i18n and the obsolete file in `src/lib/i18n.test.ts`'s source registry. Remove `piModelPicker`, the old alias, profile defaults, the Settings row and the palette alias. Rehome the context-circle tests from `src/fork/chat/ComposerPill.test.tsx` and keep coverage for ignoring old picker settings. → verify: `bun test src/fork/chat src/fork/settings/settings.test.ts src/components/ComposerModel.test.tsx src/lib/i18n.test.ts src/fork/conventions.test.ts src/conventions.test.ts`
2. Trace reads of `metadata.models` and keep the `server/conversation.ts` scan and `server/conversation-metadata.ts` fold for windows. Keep the shared field where it supports the fold and update any picker-only comments. Assert ring window resolution for a provider absent from the catalog, including a model change and a later incremental usage record. Clean stale picker references from `docs/fork.md` and the fork-only pending fragment `changelog.d/pi-model-pill.md` if it still advertises the old switch. Keep the live-streaming fragment. Commit fork cleanup separately. → verify: `bun test server/conversation-metadata.test.ts server/conversation.test.ts server/conventions.test.ts src/fork/chat`

## 11. Failure behavior

A pane without native control stays on the upstream display-only behavior; it does not fall back to typing a command. Legacy settings must not disable the new picker or affect other settings.

## 12. Compatibility

Retain the context and live fields consumed by existing clients. The personal extension continues writing its entries and live output. Never remove its file or reconfigure pi during this story.

## 13. Dependencies

No external package or extension changes. e01s01 is the only code dependency.

## 14. Design depth

No new abstraction. Remove the hook and reinstate the shared picker instead of forwarding through another fork wrapper.

## 15. Out of scope

Ring design, context discovery changes in upstream, changes to pi voice, upstream contribution, PR publication.

## 16. Risks

`metadata.models` looks like picker-only data but the parser uses it to keep a provider-specific window across reads. `ComposerPill.test.tsx` covers both the removed picker and the retained ring. Removing either wholesale regresses the ring.

## 17. Acceptance criteria

- Given a bridge-enabled pi pane, when a user opens the composer, then it has only the upstream picker. With no compatible bridge, no fork callback types `/ovis-model`.
- Given saved `piModelPicker` or `composerExtras`, when settings load, then the switch and palette alias are absent and unrelated settings still load.
- Given a pi transcript with `ovis-model` context windows, when usage arrives or pi switches to a model missing from the catalog, then the ring keeps the reported window. Existing live reply behavior is unchanged.

## 18. Verification script

Run both scoped test commands. In the review diff, confirm that `src/components/ComposerModel.tsx` is unchanged and that the removed menu and retained `piLiveVoice` styles are distinct.

## 19. Rollback

Revert the separate fork cleanup if needed. e01s01 still works and the old fork hook still yields to the native picker where available.

## 20. Handoff

Record the fork-cleanup commit IDs. In the PR note that the personal extension's picker and switching code can go after this lands, but its context entries and live-reply streaming still have callers.
