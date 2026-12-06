# Fork boundaries

This fork is `ricardofelixb/ovis`. Its upstream moved from `devswha/ovis` to `ovis-sh/ovis` and is now merged through `21eb170d6c57e904a22fa9a92aeb0bcf807147d7`. The starting-file inventory and older verification entries below describe earlier syncs.

## Upstream sync to 21eb170d6

`server/core/status.ts` keeps the Android inbox widget scheduler shutdown next to upstream's card follow-up cleanup from `1f083b5c0`. No fork feature was replaced. Upstream did not change its lockfile.

## Upstream sync to e773296ae

| Conflicts | Resolution |
| --- | --- |
| `DESIGN.md` | Take upstream's header layout description and retain the phone tab placement instructions. |
| `scripts/plugin.ts`, `scripts/plugin.test.ts` | Use the fork's default-session routing for named hooks in both launch and upstream's bound-socket checks. Keep configured sockets authoritative. Test that a repeat start from a named hook recognizes the default server. |
| `server/core/status.ts` | Stop inbox updates alongside upstream's timer cleanup. |
| `server/dispatch.ts` | Keep Omarchy themes alongside upstream's serialized input settlement. |
| `server/machine-api.ts` | Keep Omarchy events and the hidden-page heartbeat interval. Send upstream's named heartbeat event instead of the previous SSE comment. |
| `src/App.tsx` | Keep the desktop title contract, Computer guard and optional View in More setting. Mount the lens in upstream's foldable header and use upstream's badge ownership guard. |
| `src/components/ChatView.tsx` | Keep the friend avatar and show upstream's last-seen OpenCode notice. |
| `src/components/PaneTerminal.tsx`, `src/lib/useTerminalMount.ts` | Pass upstream's native scroll synchronizer alongside the fork's drag pass-through. |
| `src/components/SettingsAppearancePage.tsx`, `src/components/SettingsDialog.tsx` | Keep Follow Omarchy and the fork page inside upstream's settings search groups. |
| `src/components/Sidebar.tsx` | Keep helper folds and fork faces with upstream's shell rows and labels. |
| `src/lib/settings.ts`, `src/lib/settings.test.ts`, `src/lib/settings.legacy-fixture.ts` | Keep fork storage, Enter behavior and telemetry exclusions with upstream's cross-tab key bar revisions. |
| `src/main.tsx` | Keep assistant boot and fork styles with upstream's foldable layout setup. |

No fork feature was replaced. The heartbeat wire format now follows upstream, while the fork still slows it for hidden pages. Upstream did not change its lockfile. A frozen offline install validated the retained lockfile with the fork's Notes dependencies.

## Upstream sync to ea317fd6c

| Conflicts | Resolution |
| --- | --- |
| `DESIGN.md` | Keep upstream's shorter design guide and retain the phone tab setting, transparent header, New workspace drawer action and optional square corners. |
| `docs/remote-pcs.md`, `scripts/release-guards.ts`, `server/remote-bundle.ts`, `server/remote-bundle.test.ts` | Keep fork release URLs and source bundle identity. Adopt upstream's bounded HTTP reads and tests. |
| `scripts/background-agent-detail-demo-run.ts`, `scripts/sidebar-agent-tree-demo-regression.ts`, `scripts/sidebar-split-access-demo-regression.ts`, `scripts/workspace-touch-reorder-demo-regression.ts`, `scripts/ci-browser-timings.json` | Follow upstream's script retirement and timing table. The fork's edits to those scripts were fixture updates; the fork's separate regressions stay registered. |
| `server/account/account-dispatch.contract.test.ts`, `server/account/pc-binding.ts` | Retain the Pi voice argument check. Use upstream's stale-lock identity check and its race regression. |
| `server/core/status.ts`, `server/machine-events.ts` | Keep inbox attribution and the moved pane's workspace alongside upstream's question and move handling. Refresh the fork roster when its visible panes change. |
| `server/push.ts`, `src/lib/notifications.ts` | Adopt localized alert text. Keep friend identity, native delivery and the widget topic. |
| `server/static.ts` | Keep the Computer view's outbound `frame-src` separate from upstream's opt-in inbound `frame-ancestors`. |
| `src/App.tsx`, `src/lib/useSelection.ts` | Keep Computer and fork navigation resets, the New workspace drawer button and held selection. Use upstream's pane timings, waiting count and icon badge. `src/fork/useForkApp.tsx` adds the waiting count without changing the Screen prefix or host and pane suffix desktop scripts read. |
| `src/components/AgentSidebar.tsx` | Reconcile reorder state against upstream's shown groups and keep fork folder folds. |
| `src/components/ChatTurn.tsx`, `src/components/ChatView.tsx`, `src/components/ChatWork.tsx`, `src/components/Markdown.tsx` | Adopt upstream's chat cards and Markdown controls. Keep friend avatars, streaming fades and Pi edit pairs in the upstream diff cards. |
| `src/components/KeyBar.tsx`, `src/components/PaneTerminal.tsx`, `src/lib/useTerminalMount.ts` | Adopt upstream's direct paste and input composition. Keep Super and the OpenCode and zoe drag pass-through. |
| `vite.config.ts` | Bundle upstream's PDF viewer assets alongside fork friend pictures. |

`a7e592eef` replaces the fork's `995912732` stale binding lock fix. Upstream's lock identity includes the recorded holder, inode and ctime. Its regression covers reuse of the same inode and ctime by a different holder. `af5ad518e` retires the four browser scripts above. `1cbeb35b1` retires account join timing state; the fork's WebSocket guard remains. Bun regenerated the upstream lockfile with the fork's Notes dependencies.

## Upstream sync to 7d1db2995

| Conflicts | Resolution |
| --- | --- |
| `DESIGN.md` | Describe the shared state mark and retain the closable-only tab button and optional phone tab-sheet arrow. |
| `src/components/Droplet.tsx` | Draw the shared state mark beside the fork's friend or office face. |
| `src/components/Sidebar.tsx` | Use the shared state mark and keep fork avatar, pane-status and pull request hooks. |

`7d1db2995` replaces the old upstream tab spinner and desktop toast dots. It does not replace any fork feature. The tab strip keeps its `TabFriends` and grouped-tab hooks; agent state and agent identity are separate marks.

## Upstream sync to d3924b310

| Conflicts | Resolution |
| --- | --- |
| `docs/native-app.md` | Use the short overview from `fd4fca8f2` and keep Android's independent windows, PC selection and foreground microphone details. |
| `server/account/pc-binding.ts` | Keep the file descriptor pinned during stale-lock recovery while taking upstream's simplified account binding code. |
| `server/core/status.ts` | Use upstream's shared broadcast helper alongside the fork's inbox widget status hooks. |
| `server/dispatch.ts`, `server/index.ts` | Use upstream's account admission. Keep local-only Omarchy themes and fork service registration. |
| `server/static.ts` | Keep same-tailnet screen framing inside upstream's bounded CSP cache. |
| `src/App.tsx` | Keep office connection errors, friend avatars and the unfiltered assistant roster alongside upstream's lazy screens. Remove retired device approvals. |
| `src/components/Markdown.tsx` | Keep streamed word fade and PR link routing; read link choices from upstream's stable settings ref. |
| `src/components/SettingsDialog.tsx` | Register the fork page in the shared `src/lib/settingsPages.ts` list and keep the fork page's search, deep links and assistant settings. |
| `src/lib/settings.ts` | Keep Follow Omarchy in the context alongside upstream's settings ref, cached custom theme key and grapheme-safe quick replies. |
| `server/dispatch.test.ts`, `server/machine-herdr-switch-retry.test.ts`, `src/components/ChatTimeline.test.tsx`, `src/components/MachineSidebar.loading.test.tsx`, `src/components/ShellPcs.test.tsx` | Follow `d3924b310` in dropping these suites; fork changes were fixture or import updates only. |
| `server/hc-machines.test.ts`, `server/project-favicon.test.ts`, `src/lib/filePanelWidth.test.ts`, `src/pwa-notification.test.ts` | Follow upstream's pruning and keep fork assertions in `server/fork-hc-machines.test.ts`, `server/fork-project-favicon.test.ts`, `src/lib/fork-filePanelWidth.test.ts`, and `src/fork-pwa-notification.test.ts`. |

No fork feature was replaced. `3bbb02696`, `e1c621e9d` and `385cb3fa3` replace the old upstream account controls and admission flow, not the fork's separate integrations. Bun regenerated the root lockfile from upstream's copy with the fork's Notes dependencies.

Upstream's mailbox tried to use an invalid URL when the account service was off. The follow-up returns its configuration error before fetching. The sign-in contract still checks both refusals and now checks that turning the service off sends no requests.

## Upstream sync to 869f4a97c

In `server/machine-api.test.ts`, keep the fork's hidden-page event stream and per-device Omarchy theme tests. Take upstream's removal of the signed-block acceptance test: account blocks and freezes no longer keep devices out. The tests for forwarding account records and refusing them when the account release is off still run. The removed TypeScript inbox and key helpers have no callers in the fork.

`src/fork/github/GithubInbox.css` keeps the `--fs-row-sub` token for the GitHub and Notes lists. Outside the wide sidebar, subtitles use 15px at comfortable density and 14px at compact density, both scaled by `--ui-scale`. The wide sidebar still uses `--fs-sm`.

## Upstream sync to b10128055

| Conflicts | Resolution |
| --- | --- |
| `DESIGN.md` | Describe upstream's browser-style tab controls alongside the phone tab preference, transparent header and the controls mounted by `src/fork/HeaderLens.tsx`. |
| `docs/native-app.md` | Keep the microphone foreground service and document which manifests supply the other Android permissions. |
| `bun.lock` | Regenerate from upstream's lockfile with Bun, retaining the TipTap dependencies for Notes. |
| `src/components/PaneTerminal.tsx`, `src/lib/useTerminalMount.ts` | Pass upstream's `secretNowRef` for masked prompts and keep the fork's `readsDragsRef` hook for agents that handle terminal drags themselves. |

No fork feature was replaced in this sync. The desktop-only account sign-in card does not change the fork's native alerts or live voice.

## Upstream sync to f470079d1

| Conflicts | Resolution |
| --- | --- |
| `scripts/inbox-mode-demo-regression.ts`, `src/components/InboxList.test.tsx`, `src/components/InboxList.tsx`, `src/components/InboxRail.tsx`, `src/lib/agentInbox.ts` | Follow `f470079d1`: remove Agent Inbox and its tests, including the fork's inbox-only back, row menus, avatars and settings. The Android widget is separate and stays. |
| `scripts/drawer-modal-regression.ts`, `src/App.tsx`, `src/components/MachineSidebar.tsx` | Keep the phone drawer's New workspace button, touch folder folds, Computer, office and fork footer. Mount the fork's remaining places in the workspace sidebar. |
| `src/components/CommandPalette.tsx` | Keep fork faces in pane results and remove Agent Inbox commands. |
| `src/components/PaneTerminal.tsx`, `src/lib/useTerminalMount.ts` | Mount and refit directly as upstream does without the inbox overlay. Keep terminal drag handling and fork preferences. |
| `src/lib/settings.ts`, `src/lib/settings.test.ts`, `src/lib/settings.legacy-fixture.ts` | Drop the retired phone inbox choice. Keep the fork's terminal choices, legacy fixture and navigation migration. |

`src/fork/navigation/` owns the optional wide rail and the Pull requests and Notes entries. Default navigation and phones put those entries beside Settings via `MachineSidebar`'s `footerAfterSettings` slot. Each feature keeps its setting, wide detail pane and phone Back behavior. The rail is still off by default. `src/fork/hidden/HiddenAgents.tsx` adds a collapsed `+N hidden` row with open and Unhide controls via `MachineSidebar`'s `agentsEnd` and `AgentSidebar`'s `listEnd` slots. The ordinary roster and tabs stay filtered. `src/fork/sidebar/` owns the retained helper fold code. The fork-only browser checks exercise these paths with demo data.

The older inbox entries below are history. Agent Inbox and its hooks, phone setting, avatar variant, row menu and filter are no longer shipped.

## Upstream sync to 2be89a024

| Conflicts | Resolution |
| --- | --- |
| `changelog.d/chat-image-labels.md`, `src/components/ChatTurn.test.ts`, `src/components/ChatTurn.tsx`, `src/components/ChatWork.tsx`, `src/components/Composer.tsx`, `src/components/Markdown.tsx`, `src/components/SentWaiting.tsx`, `src/lib/uploadedImages.test.ts`, `src/lib/uploadedImages.ts` | Use upstream's image labels, preview cache and tests. Keep reply speech, streaming word fade and send motion, including the pending row's height. |
| `scripts/ci-browser-timings.json`, `scripts/ci-browser.test.ts` | Take the new timing order and drop upstream's retired checks. Keep the fork's manual tab mark check out of the timed lane. |
| `server/collector.ts`, `server/core/status.ts` | Keep friend attribution and the workspace of a moved pane, alongside terminal keeper loss events. |
| `server/dispatch.ts`, `server/index.ts`, `server/machine-api.ts`, `server/machine-events.ts`, `server/machines.ts` | Keep device-scoped theme and open events, Pi voice, pane views, PR routes and source bundle identity. Keep window-scoped PC admission and redaction separate from the fork's background event filter, which also passes terminal loss. |
| `shared/preferences.ts`, `src/components/SettingsDialog.tsx`, `src/lib/settings.legacy-fixture.ts`, `src/lib/settings.ts` | Keep fork settings and their migrations beside the browser and terminal restore settings. Use upstream's Hide the Agents list setting as it is. |
| `site/demo/transport.ts` | Keep fork demo routes with upstream's route table and fictional PC data. |
| `src/App.tsx`, `src/lib/useMachineRoster.ts` | Keep the fork's hidden pane roster, Computer view, office and assistant, alongside upstream PC rows and browser controls. |
| `src/components/AgentSidebar.tsx`, `src/components/MachineSidebar.tsx`, `src/components/Sidebar.tsx` | Keep Computer, footer, helper folds, office and friend faces with upstream's list switch, PC reorder and workspace agent menus. The shared agent menu now hooks up Hide and Speak replies for both lists. |
| `src/lib/notifications.ts`, `src/lib/useAlertSignals.ts` | Keep friend icons, native notices and helper mutes. Use upstream window names and the PC-wide terminal loss alert, with the app icon for pane-less alerts. |

`f4da96f94` (devswha/ovis#5216) replaces the fork's image labels and immediate sent previews from `30fd31e57`, `31df3e19e` and `916698ed4`, and the fork's changelog fragment `changelog.d/composer-image-labels.md`. Upstream wins where it behaves differently too: only an uploaded image becomes an `[Image #N]` chip, and a path typed by hand stays as typed, on every device. The fork carries no image label setting, migration or hook. `src/fork/chat/fork-imageLabels.test.tsx` checks that a device with saved fork settings, a saved receipt or a remembered pane gets upstream's labels. `src/components/SentWaiting.tsx` keeps `origin/main`'s three-line hook for the pending row's height, covered by `src/fork/chat/fork-sentWaiting.test.tsx`. `239b661fb` (devswha/ovis#5237) replaces the fork's automatic hiding of the Agents list while Fold helpers and Agents under workspaces are both on. Upstream wins: Hide the Agents list is off until chosen, on every device, and the fork carries no fallback, live update or Reset for it. `src/fork/sidebar/fork-MachineSidebar.test.tsx` checks that a device with both fork settings on keeps the list until the setting is chosen. The root lockfile came from upstream and passes a frozen Bun install.

The machine profile's route walk scans all server files, including the fork, and the fork's shared route declarations. It checks every response for leaks, asserts exact responses for routes that answer locally, and keeps the upstream herdr assertion for all other routes. `server/fork/fork-machine-profile-api.test.ts` also runs the local cases without a herdr listener.

## Upstream sync to 92bc6cd5a

| Conflicts | Resolution |
| --- | --- |
| `THIRD_PARTY_NOTICES.md` | Keep the fork's voice orb attribution. Upstream removed the Orca-derived file and its notice in `92bc6cd5a`. |
| `integrations/pi-ask.test.ts`, `server/agent-tools/drivers/pi-model.test.ts`, `server/agent-tools/drivers/pi-model.ts`, `server/agent-tools/drivers/terminal-model.ts` | Upstream's `79a31edc4` replaces the fork's plain Pi picker, including Pi's terminal redraw. It also checks for process replacement across requests and confirms changes that answer late or leave no choices. Keep upstream's Claude model error from `dcf89da16`. |
| `server/core/status.ts` | Keep friend lookups and the moved pane's workspace for alerts. Move the built-in browser token with the pane and use upstream's shared task resolver. |
| `server/dispatch.ts`, `server/machine-api.ts` | Register upstream's GJC tasks and side questions alongside Follow Omarchy and the fork's Pi voice and pull request proxy routes. |
| `server/herdr-core/adapter.ts`, `server/herdr-core/machine-bridge.ts`, `server/herdr-core/snapshot.ts`, `shared/protocol.ts` | Keep hidden-workspace filtering, PC target and host, and fork pane labels alongside the core's status timestamps, PC logout warnings, browser launch environment and draft handling. |
| `site/demo/transport.ts` | Keep the fork's pull request responses alongside the side question demo. |
| `src/App.tsx`, `src/components/AgentSidebar.tsx`, `src/components/InboxList.tsx` | Keep hidden panes out of the normal lists and carry fork tree and fold metadata alongside logout warnings and core status times. |
| `src/components/KeyBar.tsx`, `src/components/KeyBarEditor.tsx`, `src/lib/settings.ts` | Use upstream's movable Input line, Paste and Attach controls from `73c1c51eb`. Keep Super, saved chords and fork device migrations. New devices start on Lean. Legacy fork devices with no saved bar keep the old keys and gain the controls where their custom bar previously drew them. |
| `src/lib/i18n.test.ts` | Check dictionary ownership for both the fork's inbox row menu and upstream's side questions. |

Upstream's root lockfile is unchanged from the merge base. Bun validated the retained Notes resolutions offline against the merged manifest. An offline regeneration starting from upstream's lockfile could not resolve the uncached TipTap manifests.

## Quick checks

- `bun run generate:types --check`
- `bun run generate:themes --check`
- `bun run typecheck`
- `bun run build`

## Upstream sync to 857ecf526

| Conflicts | Resolution |
| --- | --- |
| `DESIGN.md` | Kept the phone-tab preference and documented upstream's route, waiting count and menu locations. |
| `app/android/app/src/main/java/sh/ovis/app/MainActivity.java` | Open account rings while retaining the window's PC, its scoped links, and the fork's call and assistant hooks. |
| `public/sw.js`, `src/lib/notifications.ts` | Keep friend pictures and native permission support. Use the monochrome icon as the fallback and notify upstream listeners when native permission is granted. |
| `scripts/ci-browser-timings.json`, `server/account/review-ssh-p8.test.ts` | Retire the signed-list timings and fixture. Omit the timing for the tab-mark script the fork already keeps off the browser lane. Keep the source bundle identity in the surviving `server/machine-account-add.test.ts` fixture. |
| `server/core/status.ts` | Move sidebar turn hints and friend workspace metadata together. Stop both the turn hints and the widget scheduler. |
| `server/dispatch.ts`, `server/index.ts` | Register upstream task agents and retained fork services, including Follow Omarchy. Use the upstream Pi approval setting. |
| `server/machine-api.ts`, `server/machines.ts` | Keep Pi voice and worktree PR proxy routes beside upstream's agent routes. Keep source-bundle identity and upstream PC identifiers. |
| `server/transcript-records.ts` | Clear completed tools' running flag and keep upstream background-task titles and run IDs. |
| `shared/preferences.ts`, `shared/protocol.ts` | Keep both sets of shared setting fields and pane metadata, including fork roles and upstream sidebar work hints. |
| `src/App.tsx` | Keep the fork drawer, inbox places, hidden selection and Computer view alongside the PC switch and carrier status. |
| `src/components/AgentSidebar.tsx`, `src/components/MachineSidebar.tsx` | Keep the office, helper folds and Computer button with upstream's resting-row focus and PC menus. |
| `src/components/Sidebar.tsx`, `src/components/TabStrip.tsx` | Keep checkout actions, job tabs and hidden-pane actions alongside upstream fold controls and rename cleanup. Deduplicate actions only for the selected pane's own single-pane tab. |
| `src/components/ChatTurn.tsx`, `src/components/ChatView.tsx`, `src/components/ChatWork.tsx` | Keep live replies, sent motion, friend marks and Pi edit diffs alongside touch metadata, background wait and Antigravity details. |
| `src/components/Composer.tsx`, `src/components/PaneTerminal.tsx` | Use upstream's model pill and context ring. Keep Pi voice and custom terminal drags with upstream interrupt support. |
| `src/components/KeyBar.tsx`, `src/components/KeyBarSettings.tsx`, `src/lib/keyBar.ts` | Preserve Super and saved modifier chords. The settings wrapper follows upstream, with the Computer view option carried into `KeyBarNewKey.tsx` and `KeyBarPalette.tsx`. `KeyBarEditor.tsx` recognizes Super for reordering. |
| `src/components/SettingsDialog.tsx`, `src/lib/paletteSettings.ts` | Keep the Fork page, search aliases and assistant settings in upstream's grouped Settings. |
| `src/lib/settings.ts`, `src/lib/settings.test.ts`, `src/lib/settings.legacy-fixture.ts` | Preserve existing fork migrations, including Return, alongside upstream's dedicated key bar records and old-client fixtures. |
| `src/lib/i18n.test.ts` | Keep dictionary ownership checks for both sets of components. Restore Closed for fork PRs and share the empty agent label with the office. |
| `vite.config.ts` | Keep bundled friend icons and use upstream's tagged build version. |

Upstream replacements:

- `2984ca8a2` makes Pi shell approvals configurable. The hardcoded bypass is gone. Upstream defaults to asking.
- `10f6e58fa` supplies the context ring and its tap behavior. A plain Pi pane switches its model through upstream's switch and the web UI's pi extension, so the fork's Pi model picker is gone. The personal ovis-model extension still records the windows the ring reads and streams live replies.
- `074c692c4` replaces the expanded key row with layouts and panels. `5a93dbaf7` and `8e367fa8b` replace the old key bar editor.
- `532fbcae4` and `2de31c871` retire signed-list pairing and its fixtures. `67a0ccd68` moves the new-PC notice into Settings.
- `8b933593f` moves text folding and find behavior into a shared helper. The fork's tool detail still uses it.
- `6c70790bc` removes the composer path strip. `420680e32` shows the waiting count once, and `4e4fc6639` places PC routes and controls on the sidebar row.
- `a3dbaed3d` replaces the stock icon used as the notification fallback. The fork's friend icons still take precedence.

Upstream did not change the lockfile from the previous merge base. The fork's existing Notes lock entries remain.

The second review compared all 34 conflict paths against both parents. The retired SSH fixture and the key bar wrapper are the two paths that match upstream. The active SSH fixture and the new key bar editor carry their remaining fork behavior. The review also restored Context circle, which fork commit `6477a3218` had retired before this merge. The setting now lives on this device under Settings → Fork → Chat. It defaults to visible and reads saved values from both fork storage and older settings records. Composer hides the ring when the setting is off and measures the status row again when it changes.

Local verification passed generated type and theme freshness checks, TypeScript, the production build, 695 client tests and 1,295 server and shared tests. Chromium covered both fresh and migrated preferences, the fork feature flows, grouped tabs, tab alignment, the rail, Pixel Office and the new key bar editor. The phone speech test had to reveal the action row by tapping the reply first, as upstream's touch UI now requires. The offline install could only populate part of the package tree, so local verification used a complete installed copy. Whitespace checks against upstream passed. The eight whitespace diagnostics in the comparison with the fork's original head also appeared on upstream alone.

### Second review verification

The offline Bun cache was incomplete. The merged checkout now has dependencies from an installed copy with the same lockfile, with the merged Legend List patch applied. Cargo built the Rust PTY host offline. Workflow syntax, generated files, TypeScript and the build passed. Eight browser scripts passed, including Pixel Office, the header ring, the key bar and the fork preference and feature flows. The new Context circle regression failed before the restoration and passed after it. The Super regression passed after its fixture supplied the test window's resize observer.

| Failed check | Result |
| --- | --- |
| `scripts/conventions.test.ts` | Speech tests now wait for a request or a playback state. The rerun passed with the unit runner's timeout. TypeScript needed the resolver type inferred from Bun's API. |
| `scripts/ci-browser-parallel.test.ts` | Removed the stray tab-mark timing. The rerun passed. |
| `scripts/ci-browser.test.ts` | Registered Pixel Office in the browser lane. The rerun passed. |
| `src/pwa-notification.test.ts` | Expected the monochrome fallback from `a3dbaed3d`. Friend icon coverage stayed in place. The rerun passed. |
| `src/components/RowMenu.test.tsx` | The keyboard handler now checks whether the event came from an actual footer. All menu tests passed on rerun. |
| `server/account/pc-binding.test.ts` | The stale-lock race passed on rerun and on plain upstream. |
| `server/shell-agent.test.ts`, `server/lan-https.test.ts` | Both failures repeated on the merge and on plain upstream `857ecf526`. The bash login lost the fixture PATH and LAN HTTPS returned 403 where the test expected 401. The branch stays local under the stop rule. |

The first full fast run finished all 1,452 unit files while the review fixes were in progress, so its report recorded a source change. The failed files were rerun against the resulting checkout. The upstream failures still block a push and remote checks.

The follow-up fast run reproduced the PC binding lock race when a deleted lock's inode and timestamp were reused. `server/account/pc-binding.ts` holds the observed lock open while checking its owner and reclaiming it. The existing regression still requires the replacement lock to survive. This fix is an upstream candidate.

## Pixel office

Upstream candidate (A), behind Settings → Fork → Agents → **Agents section**, a Default | Friends |
Pixel office choice (`agentsView`, device scope, `"default"` on a new device). It replaces the Agent
friends switch: `withAgentsView` in `src/fork/settings/settings.ts` reads a stored `agentFriends`
off as Default and on as Friends, and a stored office stays Pixel office; `friendFaces()` is the one
reader of "show friends" (friends.ts and the alerts follow it; the server never read the switch).
Default is upstream's harness marks, Friends the friend faces (Harness badge and Repository friends
under it), Pixel office the office. Full height (`officeFullHeight`, device scope, off by default)
replaces the workspace tree, divider and Agents heading with the office. The header controls sit
on the wall. In both office sizes, the footer and folded hidden-agent count sit over the floor,
with clearance under the last desks. The opened hidden list has a panel background and scrolls
without moving the office. Full height keeps the Navigation choice: under Rail the
rail stays beside the office with its places, as beside the workspace tree. Full height hides and suspends Only this workspace
(`officeThisWorkspace`) until the normal layout returns. When the office is free to show every
workspace, the sign offers All workspaces and a workspace filter that leaves the open pane alone.
With Only this workspace on, the sign still opens a workspace and the office follows it. Settings
search finds either tab's rows, and the choice by "agent friends" or a tab's name.
`src/fork/office/Office.tsx` (`ForkAgentsOffice`) replaces the Agents section's list with Pixel HQ's
room (`scene.ts`, `Room.tsx`: its windows, skyline and sky by the local clock, wall clock, plant, water
cooler, server rack, tech corner, tiled floor, the dot-matrix board saying who needs you or who
shipped how long ago) and a desk per agent (`Desk.tsx`, `layout.ts`: main.js's chair, cubicle,
MacBook, pet at full size, nameplate and branch line, its grid and shrink to fit; a dragged desk snaps to spots
half a cell apart, across and down, never over another desk). Sub-agents (panes
whose `parent_pane_id` is the agent's) sit at the front of its desk as small pets, three then +N,
each its own button. Rectangles and colours are the original's, pulled toward the theme's
`--bg-elevated`; motions step with the Web Animations API and stay still under reduced motion. Under Pixel office every
agent face (inbox, sidebar, droplet) is its desk's harness pet with its laptop or mug, in its desk's mood and moving as
there, resting too (each loop off screen or on a hidden page holds still), as Pixel HQ's rows draw `duckMood`, with no Harness badge (`PetFace.tsx`, `AgentFace`); tabs and the inbox's chat header keep upstream's
harness marks, and push alerts keep their harness icons (pets there would need server work). Helper bots
are left out: Ovis does not know a pane's shell jobs. Credit: THIRD_PARTY_NOTICES.md "Pixel HQ office".
While Speak replies reads an agent's reply, its pet shows a pixel speech bubble over its head and
its desk label says Speaking. A speaking desk, and a speaking sub-agent's seat, paint above their
neighbors so they don't hide the bubble. `useSpeaking` in `src/fork/voice/speech.ts` checks for active
playback, so loading or paused replies show no bubble. Its three dots pop in one after another on a
1.2 s opacity loop (`pop` in `loop.ts`) and all show, still, under reduced motion; the bubble is drawn
in whole screen pixels (one or two a cell by the pet's size) in `BUBBLE`'s theme colors. Tapped replies do not light up a pet because their IDs
name a pane but not its PC.
Talk mode (`src/fork/office/talk.tsx`, experimental): with Read aloud on, the office's top right button lays it
over the whole screen (an in-app overlay portalled to `<body>`, under the desks' menus, a modal dialog so the phone
drawer's swipe and the app's shortcuts leave it alone, holding the keyboard with `useFocusTrap`; on a phone the button first closes the drawer it sits in, with
the drawer's own close control); the same button, or Escape,
brings it back. There a tap on a desk listens to that agent through the composer's dictation engine
(`useVoiceInput` in `src/lib/voice.ts`, the Voice input setting's engine; a pulsing accent ring marks the pet,
labelled Listening), a second tap sends the words to its pane with the composer's `socket.submit`, shown as one line
under the pet, and a tap on another desk drops the take and listens there. The space bar does it for the selected
desk on a desktop. An agent talked to speaks its replies through Speak replies while the mode is open (`talkTo` in
`speakReplies.tsx`), its stored switch untouched; a tap while a reply plays stops it; a long press still opens the
menu. With Voice input off or unavailable the mode shows `errorNote`'s text (exported from
`src/components/VoiceInput.tsx`, a one-word hook) or "Turn on Voice input in Settings".
Only the second tap sends: words from a take the engine ends by itself (page hidden, the time limit, a browser
recognition ending) wait unsent with Send now and Discard, as do words a pane cannot take yet (input a disconnect held
there, read from its `ovis:terminal-draft:` entry as the composer refuses it, or the PC not connected).
Upstream hooks: `src/components/AgentSidebar.tsx` the list body wrapped in `<ForkAgentsOffice>` and
`AgentFace` for a row without a friend; `src/components/Droplet.tsx` `AgentFace` for the mark;
`src/components/Sidebar.tsx` `forkWorktreeMark` given `agentsView !== "default"`;
`src/lib/paletteSettings.ts` the rows' names in the Fork page's search entry.
Regression coverage: `src/fork/office/Office.test.tsx`, `src/fork/settings/settings.test.ts`,
`src/fork/tabs/fork-TabStrip.test.tsx`, `scripts/pixel-office-demo-regression.ts` (demo only).

## Grouped sub-agent tabs

Upstream candidate (A), behind **Fold sub-agents** (off by default), which also folds the sidebar's and inbox's helper rows.
`src/fork/tabs/groupAgentTabs.ts` hides a job agent's tab (an hc pane whose `parent_pane_id` is in
another tab of the same workspace, descendants included) from the strip and counts it on its visible
parent, without changing real tabs or order; missing parents and cycles remain ordinary tabs. The
parent tab shows a small "+N" after its name, the sidebar's `ForkFoldCount`
(`src/fork/inbox/HelpersFace.tsx`, the same `workspace-fold-count` styling), N being its hidden job
agents, running or not. Right click or touch hold on that tab opens its usual menu (rename, close,
move and the rest stay) with one more section, built by `forkJobItems` in `src/fork/tabs/jobMenu.tsx`:
one item per pane of the hidden tabs (groupAgentTabs' `folded`), each selecting its own pane: a job
agent with a Bot icon in its state colour (`RoleIcon`), its pane name and its hc role, and any other
pane sharing its tab as a plain terminal, so none is out of reach. While a hidden child is open, its
parent's touch menu keeps that pane's own actions, as the open tab's menu has them. The desktop row, the phone header row, the desktop More
overflow and the phone tabs sheet all list them under their parent. While a hidden child is the
selected pane, its parent tab shows selected and the sheet offers to move that parent. The
header/pane title keeps naming the child.
This replaced the Bot chips on the parent tab (`TabChips.tsx`, `tabGroupLayout.ts`, `tab-chips.css`,
RowMenu's `trailing` slot and useTabReorder's `dropBoundary`, all removed): one marker and the menu
the tab already has, as the sidebar folds helpers. Fork-only role metadata lives
in `shared/fork/pane.ts` and `shared/fork/core-terminals.ts`: only hc labels `role=implement`,
`review` or `explore` become optional `agent_role`; herdr and old bridges omit it.
Upstream hooks: `server/herdr-core/snapshot.ts` adds `forkPaneFields` to the existing fork import
and one spread in `paneOf`; `shared/protocol.ts` adds one type import and one intersection.

Hook footprint (insertions/deletions measured with `git diff --shortstat <merge-base> <ref> -- <file>`).
Before is `dbb59cd8` vs `70c68e28`; after is this branch vs `211b76579`:

| Upstream file | Before | After | Hooks added here |
| --- | --- | --- | --- |
| `src/components/TabStrip.tsx` | +55/-26 | +59/-27 | 3 imports; grouping call, open-parent mapping (including sheet moves), "+N" mount, no pane position for an open hidden child, job items in the tab menu, More and sheet |
| `src/components/RowMenu.tsx` | +19/-8 | +10/-3 | none left from this feature (the `trailing` slot is gone) |
| `src/lib/useTabReorder.ts` | +12/-6 | +8/-6 | optional adjacent-boundary callback, so a parent moves past its hidden children in one step |
| `shared/protocol.ts` | +15/-1 | +17/-2 | type import + intersection |
| `server/herdr-core/snapshot.ts` | +3/-1 | +14/-3 | existing fork import extended + pane spread; totals include hidden-workspace projection |
| `scripts/ci-browser.sh` | +5/-2 | +7/-2 | fork regression registrations shared by serial/parallel browser lanes |

Regression coverage: `src/fork/tabs/groupAgentTabs.test.ts`, `src/fork/tabs/jobMenu.test.tsx`,
`server/fork/fork-pane-role.test.ts` and the opt-in cases in `src/fork/tabs/fork-TabStrip.test.tsx`
(hidden child, "+N", job items in the tab menu and sheet, selection through them, and moves
for the visible parent, including from the sheet while its child is selected).
`scripts/fork-grouped-tabs-demo-regression.ts` uses synthetic demo-only parents and hc roles to check
desktop/phone "+N", the right-click and touch-hold menus, the phone sheet, the More overflow, a
child's selection and title, and the setting disabled. No real session or user state is used.

## Project friends and inbox clarity

Reusable upstream candidate, behind **Agents section → Friends** (formerly the Agent friends opt-in; Default on new devices).
`server/fork/friends.ts` now assigns one friend per machine + workspace ID, not per pane. A workspace
ID survives bridge/runtime restarts and renames without following a pane's changing cwd; separate
workspaces intentionally remain separate projects. Descendants resolve their conductor's workspace,
even across workspaces. The browser/alert response stays `{ friends: { [machine:pane]: friend } }`;
avatars and notification callers keep that shape and add no child tint. `src/fork/friends/friends.ts` refreshes
when workspace or parent metadata changes, including non-agent ancestors, even if pane IDs stay the
same. Only its local refresh key carries metadata; the request remains `{ live, machines }`. Sorted
keys avoid requests on unchanged snapshots or mere pane/machine reordering. A monotonic request
generation fences publication after JSON decoding: a late response/body cannot replace a newer
project's picks, and stale errors cannot clear its deduplication key. Deterministic out-of-order fetch
and body regressions cover this. No new upstream hook or change to the hook counts below.

`project-friends.json`, owned by FriendStore, is a new flat workspace-to-friend document beside the
unchanged pane cache `friends.json`. A project's first observed pane/conductor inherits its old pick;
other panes converge on it. Reads alone do not write. Old releases ignore the new file and can rewrite
the pane cache without erasing project picks; a downgrade still reads the original pane-cache shape.
Malformed, unreadable or future-shaped project documents are never overwritten. Project picks remain
when the last agent exits so a new pane after a restart keeps the same friend. Missing snapshot
metadata retains the legacy fallback until the next roster observation. No API request/response shape
or auth/observe guard changes.

`src/fork/inbox/inboxRows.ts` applies the sidebar's existing family ordering after inbox filters/search,
before held ordering: a waiting helper brings its conductor with it, siblings keep their input order, and a
filtered-out conductor leaves a normal row. `forkInboxNesting` then decorates only families contiguous
in the drawn order: held helpers cannot connect to a parent below them or across an unrelated row.
IDs are machine-scoped. Fork CSS draws an indent and connector; pictures keep their normal full color. This follows the existing Ovis sidebar rather than
introducing a competing agent-group interaction.

`src/fork/inbox/InboxBack.tsx` replaces inbox branding with an accessible, fork-translated Back arrow on
wide windows only. Both App's header slot and the inbox's actual desktop rail use the existing exit
action. The classic shell never mounts an arrow; a phone's inbox home mounts neither arrow nor brand.
When Hide logo is off both slots keep their upstream contents. Fork CSS alone hides the classic
sidebar brand (no App hook), removing its flex gap while keeping New workspace and Collapse sidebar.
The footer's Open agent inbox entry and the menu remain reachable.

Hooks added/changed by this task (upstream files only):
- `server/index.ts`: one existing `friendOf` option binds the fork store. Alerts never consult the
  machine manager's possibly absent/stale roster. Fork diff vs `upstream/main` before/after:
  **+12/-5 → +12/-5** (unchanged hook footprint).
- `server/push.ts`: existing friend import/type/lookup hooks plus one fork initializer and one seed
  call. `forkAlertFriends` keeps the collector's pane/workspace/parent metadata, independently per
  machine, before its roster is published. Alerts and the first browser listing agree even with
  the machine manager off. Fork diff **+17/-6 → +19/-6** in the review fix.
- `server/core/status.ts`: existing friend type import and option use the fork lookup type so the
  collector can pass metadata; no new runtime hook. Fork diff **+4/-0 → +4/-0** in the review fix.
- `src/components/InboxList.tsx`: one import, one `forkInboxRows(..., settings.agentFriends)`
  wrapper before the hold, one `forkInboxNesting` call after it, one carried nesting flag and one
  row-class suffix. Fork diff **+2/-1 → +8/-6** (first review **+7/-5**).
- `src/App.tsx`: one import plus one `ForkInboxBack` mount in the existing inbox-only branch. The sidebar's foot is upstream's own, extracted from `MachineSidebar.tsx` into `src/components/SidebarFooter.tsx` (a move, a candidate upstream PR; its row sizes move from `.sidebar-shell` to a shared rule in `Sidebar.css`). The Footer navigation that reused it in the inbox's column was removed: a stored Footer, or the older Inbox footer switch on, reads as Rail (`withNavigation` in `src/fork/settings/settings.ts`).
  Fork diff **+43/-62 → +45/-63**.
- Settings → Fork (`src/fork/settings/SettingsRows.tsx` `ForkPage`, `src/fork/settings/page.ts`): every fork switch on one page, grouped Places, Chat, Agents and Look, before About. Upstream hooks: `FORK_PAGE` in `SETTINGS_PAGES` in `src/lib/settingsPages.ts`, `case "fork"` in `pageNote` and the page switch, the label in `SettingsDialog.tsx`, and the page id plus palette entry in `src/lib/paletteSettings.ts`. Follow Omarchy stays in Appearance.
- Navigation (Settings → Fork → Places): Default (upstream: rail in the inbox with Pull requests and Notes under its inbox button, the sidebar's inbox row replaced by an inbox icon alone at the end of the gear's row) or Rail (also what a stored Footer and the old Inbox footer switch became). Rail (`src/fork/inbox/Rail.tsx`, `Rail.css`): `ForkWorkspaceRail` draws upstream's `InboxRail` before the workspaces sidebar too (one line in `App.tsx`, which builds the rail once as `inboxRail` for both columns), `ForkRailPlaces` wraps the rail's inbox button (`InboxRail.tsx`) to add Pull requests and Notes, and `ForkInboxBack rail` puts a Workspaces place where the Ovis mark was. A phone has no rail, its inbox, Pull requests and Notes being full-screen pages: there `useNavigation` draws Rail as Default (upstream's Inbox entry in the drawer's foot, the round Notes and Pull requests buttons in the inbox's top row). Only under Rail, the current place has a heavier glyph but no idle or hover fill; Default keeps upstream’s selection fill, and both show a press. `scripts/fork-rail-demo-regression.ts` checks the Rail treatment, the landscape inset and the phone fallback.
- When Notes or Pull requests replaces the workspace list, `src/fork/github/GithubInbox.css` hides the workspace header controls and tabs. It gives that space to the place unless the row carries window controls or the sidebar's reopen button. Back and the place's own controls remain.
- Mute sub-agents (Settings → Fork, on by default): `shared/fork/alerts.ts` `helperAlertsMuted` mutes a
  pane with a `parent_pane_id` on every channel. Hooks: `server/core/status.ts` (the push `muted` option),
  `server/push.ts` (passes the pane to `muted`), `src/lib/useAlertSignals.ts` (one `paneMuted` for its three checks)
  and `shared/preferences.ts` (`FORK_SHARED_SETTING_KEYS`, so the server reads the setting; unset counts as on).
- `src/components/Markdown.tsx`: one `openPullLink` call in the link click handler (`src/fork/github/pullLinks.ts`): a
  plain click on a github.com pull request link opens its page in the Pull requests view (`GithubInbox.tsx`).
- `src/components/InboxRail.tsx`: one import plus a one-line `ForkInboxBack` mount at the top
  of the rail. Upstream's rail has no exit there now (its monitor button sits in the lower group), so with Hide logo on the
  fork's Back arrow is drawn there, and Navigation → Rail draws its Workspaces place there. Upstream hides App's header in
  inbox mode, so this additional mount is needed for the requested desktop exit to actually appear.
- `src/lib/agentRoster.ts`: export the already-generic `nestRows` helper (one changed line, no
  behavior change), avoiding a duplicate algorithm in the fork. Fork diff **0 → +1/-1**.
- `server/fork/routes.ts` (fork-owned): supplies cached snapshots, or a local snapshot when the
  machine manager is disabled. No extra upstream route hook.

Scoped nesting checks: `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity" bun test
src/fork/inbox/inboxRows.test.ts src/lib/agentRoster.test.ts src/components/InboxList.test.tsx` exited 0
(71 tests), after the test-only commit exited 1 with the fork function still absent.

Scoped red/green evidence: `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity" bun test
server/fork/fork-friends.test.ts` exited 1 (three meaningful project/migration failures) before
implementation. Server conventions (`bun test server/conventions.test.ts`, same TMPDIR) exited 0
(16 tests). `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity" bun test
server/fork/fork-friends.test.ts server/friends.test.ts` exited 0 (6 tests). No Bigpowers timing or
RED-isolation scripts exist in this checkout; the failing test-only commit records RED directly.

Final scoped verification: `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity" bun test
src/fork server/fork/fork-friends.test.ts server/friends.test.ts
src/components/InboxList.test.tsx src/components/InboxMode.test.tsx src/components/InboxRail.test.tsx
src/lib/agentRoster.test.ts src/conventions.test.ts server/conventions.test.ts` exited 0 (166 tests,
18 files). Back-button RED exited 1 before implementation; its first GREEN attempt exposed an
incomplete browser stub in the new test. Adding the SettingsProvider's DOM/event boundary fixed it
(33 tests passed, including InboxMode and InboxRail). Scoped TypeScript over the changed TS/TSX roots
exited 0, after generating the vendor declarations as `scripts/typecheck.ts` does. An initial scoped
config without that vendor reference checked upstream vendor sources under app strictness; the same
16 vendor errors reproduced on base `ae7bb1e2`. That diagnostic setup was corrected, not vendor code.

The three inbox browser regressions (`inbox-mode-demo-regression.ts`, `inbox-mode-panes-demo-regression.ts`,
`inbox-mode-rail-demo-regression.ts`) each exited 0 in `herdr-ci-runner:local` as user `runner`, with no
host network or credentials. A separate demo-only capture exited 0 at 1440px and 390px with Agent
friends on: the desktop arrow leaves the inbox, classic has no arrow/logo or empty brand gap, the
footer entry is visible, and phone home has no arrow/logo. Evidence remains under
`$HOME/.cache/ovis-tmp/inbox-agent-clarity/screenshots/fork/` (the demo's per-pane friend fixtures are
not evidence of server project assignment). All browser TMPDIRs were under the runner's home cache.
Whole-project typecheck, `bun run check fast` and `bun run build` were skipped per implementer scope;
the browser regressions built their own disposable demo bundles. No push, PR, deployment or merge.

Self-audit: no auth/API shape changes, secrets, dependencies, generated-source edits or tint; retained
old cache format and protect unknown project documents. Ordering reuses upstream's cycle-safe helper.
Minimal upstream hooks and disabled-state fallback verified. No Bigpowers state/plan files created.

Review finding 1 reproduced with decrypted alerts before any browser request: both disabled-manager
and stale-manager cases picked three different friends for one project. Collector metadata now feeds
FriendStore directly, with no extra RPC, async delay or change to the alert payload. The new fork alert
regression exited 1 before implementation, then `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity-review"
bun test server/fork/fork-alert-friends.test.ts server/fork/fork-friends.test.ts server/friends.test.ts
server/push.test.ts server/conventions.test.ts` exited 0 (109 tests). All tests use disposable state
and a fake loopback push service, not a real herdr session or device.

Review finding 2 reproduced in a focused InboxList: an orphan helper and another row moved when
their conductor appeared. Nesting now precedes `heldOrder`, so the new conductor appends while the
reader holds a place, and the family nests once focus leaves. The fork component regression exited
1 before implementation; `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity-review" bun test
src/fork/inbox/fork-InboxList.test.tsx src/fork/inbox/inboxRows.test.ts src/lib/agentRoster.test.ts
src/components/InboxList.test.tsx src/conventions.test.ts` exited 0 (86 tests).

Finding 3 describes intentional opt-in behavior, not an implementation regression: before code was
written, the user explicitly chose **With Agent friends** when offered that or a **Separate inbox
setting**. The selected option said "project friends, nesting and cleaner header turn on together;
no new setting." Nesting, CSS and Back therefore stay behind that off-by-default setting. Existing
fork tests cover disabled branding, ordering and styling. Separating these controls would revise
that approved choice and is not part of the review fixes.

Review verification: the combined touched/fork, push and conventions suites passed (254 tests,
21 files); scoped TypeScript passed after correcting the new alert test's optional-value assertion
typing. All three inbox browser regressions passed again in the CI image as `runner`, with no network
or host credentials. Logs, exact commands/exits and screenshots are under
`$HOME/.cache/ovis-tmp/inbox-agent-clarity-review/`. Self-audit passed correctness, security, performance,
types, coverage and hook scope: no new dependency, generated source, wire contract, polling or RPC.
Whole-project checks/build remain skipped; browser runs built only disposable demo bundles. No push,
PR, deployment or merge. The Bigpowers churn/RED-isolation scripts are absent and were not recreated.

Second review, friend refresh: the unchanged-ID workspace-move regression exited 1 (one request
instead of two), then `TMPDIR="$HOME/.cache/ovis-tmp/inbox-agent-clarity-review2" bun test
src/fork/friends/AgentAvatar.test.tsx src/fork/friends/notifications.test.ts src/fork/conventions.test.ts
src/conventions.test.ts` exited 0 (22 tests). It also covers reparenting, a non-agent ancestor moving,
unchanged-snapshot deduplication and the unchanged API payload. All changes are fork-owned; upstream
hook counts are unchanged. No settings/default changes or deployment.

Second review, held decoration: both focused-list orders reproduced the incorrect connector
(exit 1). The fixture initially assumed snapshot order controlled activity ties; the existing inbox
actually uses workspace order, so the regression now sets explicit activity ranks. The new pure
`forkInboxNesting` test also went RED before its implementation. It walks the drawn ancestor path
without sorting, breaking it at unrelated rows; `forkInboxRows` reuses it for unheld families. The
only new upstream hook is the one-line decoration call before rendering. Agent friends remains the
explicitly approved opt-in (the reviewer withdrew that finding).

Final second-review verification: 257 tests across 21 touched/fork/conventions files, scoped strict
TypeScript, the three inbox browser regressions in the CI image and whitespace checks all exited 0.
Exact commands/exits and audit checklist are under
`$HOME/.cache/ovis-tmp/inbox-agent-clarity-review2/verification.md`; browser logs/screenshots are beside
it. The combined run included the earlier server friend/push regressions. Full-suite typecheck,
`bun run check fast` and production `bun run build` remain skipped per scoped-check instructions;
browser regressions build only disposable demo bundles. Self-audit covered correctness, security,
performance, types, coverage and fork hook scope: no new dependency, payload, setting or poller.
No push, PR, deployment, merge, generated-source edit or Bigpowers state/spec artifact.

## Helper folds in the workspace tree

Kind: user preference over upstream behaviour (pile B), triggered by Fold helpers under their agent
(`foldHelpers`) together with Agents under workspaces (`sidebarAgentTree`). Both stay off by default.
The fork used to hide the Agents list while both were on. Upstream's Hide the Agents list (`239b661fb`,
off by default) replaced that: the list stays until that setting is chosen. When hidden, the list and
divider make room for the PCs section; the filter, footer and inbox entry stay.

With both on:
- Each workspace's agents list a helper right under its agent (a helper's helper under that helper), by
  `parent_pane_id`; a helper whose agent is in another workspace stays a normal row. The agent's picture is
  the fold caret (`ForkHelpersFace`) and its title gets the hidden helpers' "+N" (`ForkFoldCount`). A blocked
  helper and the selected pane stay in sight while folded; a sidebar filter folds nothing. Which agents are
  open is shared with the Agents list and the agent inbox (`HELPERS_OPEN_KEY`, `useForkOpenHelpers`, a store read
  from storage on each draw, so turning the tree on shows what the Agents list opened meanwhile).
- An agent row drops its tab name after the title (the row's hover title keeps it); the agent's live name stays.

With Fold helpers under their agent on alone (the Agents list still drawn), the Agents list's rows drop their tab
too: a one-line row's title no longer puts a named tab first, and the second line and hover title leave the tab
name out; the agent's live name stays.

Code: `src/fork/sidebar/treeRows.ts` (`forkTreeOn`, `forkTreeRows`, `forkTreeTab`, `forkAgentsRoster`, pure),
`src/fork/sidebar/useForkTree.tsx` (the hook the tree calls), `forkFamiliesFolded` in
`src/fork/inbox/inboxRows.ts` (the inbox's own nesting and folds, reused, no third copy), CSS in
`src/fork/component-overrides.css` (Sidebar.css section). Tests: `src/fork/sidebar/fork-treeRows.test.ts`,
`fork-Sidebar.test.tsx`, `fork-MachineSidebar.test.tsx`.

Hooks in upstream files:
- `src/components/Sidebar.tsx`: one import, one `useForkTree(...)` call, `renderAgentRow` takes `ForkTreeAgent`,
  `forkTree.tab(tabName)` in `place`, `{...entry.forkTree}` on the row's `<li>`, `forkTree.face(...)` and
  `forkTree.count(...)` in the row, and `forkTree.rows(workers)` before the map.
- `src/components/AgentSidebar.tsx`: one import, and `forkAgentsRoster(settings, ...)` around `agentRoster(...)` in
  the `roster` memo (with `settings.foldHelpers` in its deps).

Upstream candidate: folding the workspace tree's helpers like the Agents list could suit upstream as part of
Fold helpers under their agent; dropping the tab name is Ricardo's own layout.

## Phone drawer icons

Kind: Ricardo's own presentation (pile B), no setting: both apply on every touch device.

- A workspace with linked worktrees under it keeps its own face (its project icon, or the open or closed folder
  that already says whether it is folded) on touch, and tapping it still folds them. Upstream shows the fold's
  folder there instead whenever the screen has no hover. With a pointer the folder still replaces the face on
  hover, and under a keyboard's focus everywhere. CSS only: `src/fork/component-overrides.css` (Sidebar.css section).
- The open phone drawer's header toggle is a `+` that opens New workspace, where upstream draws the Ovis mark
  (upstream left the `+` out of that row in #3820). Like the desktop header's `+`, it starts the workspace on the
  selected PC and is off on a view-only device or a PC that is not connected. The drawer closes by a tap outside,
  a swipe, Back, Escape or its named close for screen readers. The `secondTapOfOpening` guard moved onto the `+`,
  so the opening double tap's second half does not start a workspace.

Hooks in upstream files:
- `src/App.tsx`: `newWorkspaceOff` and `newWorkspaceTitle`, shared with the desktop header's `+`; the drawer toggle
  takes the `+`'s label, title, disabled state and click while `drawerHead`, and drops the unused `is-mark` class.

Checks: `scripts/drawer-modal-regression.ts` (the `+`, its double-tap guard, the face on touch and its fold);
`scripts/inbox-mode-demo-regression.ts` reads the `+`'s label instead of `.is-mark`.

## Three piles

- **A: reusable changes.** Upstream PR candidates, not submitted. Optional presentation features should arrive upstream disabled; protocol correctness fixes should retain their focused tests rather than acquire a switch.
- **B: preferences.** Ricardo's choice of layout, density and interaction, not a new upstream default. Each extracted preference has an existing or new Settings control.
- **C: installation-specific integration.** Omarchy's theme hook and the fork's distribution/deployment wiring. Keep these outside the default experience. Xiaomi's adb address and the VPS service belong only in `scripts/deploy-vps.ts`, not browser defaults.

A file can contain more than one pile. The inventory below lists every upstream-owned file modified or deleted at the starting commit, including scripts, native code and documentation outside `src/`, `server/` and `shared/`.

### Upstream PR candidates (pile A)

| Candidate | Fork implementation | Existing contract / opt-in |
| --- | --- | --- |
| Pi live voice and floating call orb | `src/fork/voice/piVoiceSession.ts`, `src/fork/voice/PiVoiceView.tsx`, `src/fork/voice/VoiceOrb.tsx`, `server/fork/pi-voice.ts` | Settings: Pi live voice. Existing Pi wire validation stays in `shared/pi-voice.ts`. Never bypass observe, origin or device-revocation checks. |
| Computer view | `src/fork/computer/ComputerView.tsx`, `src/fork/computer/computerSettings.ts`, `server/fork/screen.ts` | Settings: Computer view. The PC's screen-relay viewer is framed as it is, edge to edge (its own toolbar has full screen and keyboard); Ovis adds no controls and no settings of its own. Bridge configuration remains `OVIS_SCREEN_*`; a browser toggle is not an authorization boundary. |
| GitHub | `src/fork/github/GithubInbox.tsx`, `src/fork/github/GithubPull.tsx`, `src/fork/github/GithubConversation.tsx`, `src/fork/github/GithubFiles.tsx`, `src/fork/github/GithubActions.tsx`, `src/fork/github/GithubClone.tsx`, `src/fork/github/github.ts`, `src/fork/github/githubDemo.ts`, `src/fork/github/PullRequestsDialog.tsx`, `server/fork/github.ts`, `server/fork/github-clone.ts`, `server/fork/pull-requests.ts`, `shared/github.ts` | Upstream candidate. Settings: GitHub (stored `pullRequests` key, off by default; existing choices preserved). Keeps the workspace PR dialog; adds a GitHub section to the agent inbox (desktop rail, phone round button left of New workspace) with Review requested and Yours across every `gh` account signed in on the PC, and a repository filter (`ovis:fork-github-repo`). A pull request opens as a page drawn from GitHub's API in Ovis's design: beside the list on wide screens (a placeholder until one is picked), full screen on a phone with Back. Tabs (upstream `Segmented`): Overview, Conversation, Checks, Files; fork CSS reserves space for the control's touch targets and focus rings while scrolling horizontally, without vertical scrolling or clipped borders. The Files tab opens a file's diff under it in upstream `RepoDiff`, with review threads under their lines. Actions, as the account that listed the PR and hidden on read-only devices: comment, approve, request changes, and merge (confirm press, method remembered, pinned to the shown head commit). Checkout opens or creates a local worktree; a repository on no workspace gets Clone and checkout, into a folder the user confirms (suggested beside the owner's other checkouts, else the last parent, else `~/Projects`), never over something else. Fork PRs offer only Open on GitHub: branch names alone cannot verify fork provenance. Upstream hook: an optional `notes` prop in `src/components/RepoDiff.tsx` (content under a diff line, through the diff package's line annotations); outdated threads stay after the file's diff. |
| Notes | `src/fork/notes/NotesInbox.tsx`, `src/fork/notes/NoteEditor.tsx`, `src/fork/notes/notes.ts`, `src/fork/notes/notesDemo.ts`, `src/fork/notes/Notes.css`, `src/fork/inbox/Places.tsx`, `src/fork/inbox/place.ts`, `server/fork/notes.ts`, `shared/fork/notes.ts` | Personal. Settings: Notes (stored `notes` key, off by default; on where fork settings were already stored). A place in the agent inbox beside Pull requests (a rail place on wide screens, round button on a phone): Markdown files in the server's `~/Notes` (`OVIS_NOTES_DIR`), newest first, searched by title, folder and text; a subfolder shows as a prefix. A note opens beside the list on wide screens and full screen on a phone with Back, in a TipTap editor that formats as it is typed and saves Markdown 0.8s after the last key and when the note is left; rename in its title, delete behind a confirm, all hidden on read-only devices. Dependencies: `@tiptap/*` 3.34, loaded only when a note opens. `src/fork/inbox/Places.tsx` replaced the GitHub-only hooks in `src/App.tsx` and `src/components/InboxList.tsx` with one per slot. |
| Hidden agents | `src/fork/hidden/hiddenAgents.ts`, `shared/fork/pane.ts`, `shared/fork/core-terminals.ts` | Personal. No setting. Two `ovis.view` labels on hc terminals: `work` (the personal assistants and runner job agents) is background and unchanged: dropped from the snapshot and its events, in no list, count or alert, not even the Hidden filter. `hidden` reaches the browser in every snapshot marked `ovis_hidden`, in a workspace of its own (`ovis-hidden`), and alerts like any agent (push, sounds, exits). The browser reads the roster through one lens (`useHiddenLens`, hooked in `useRosterState`), so the sidebar, counts, badges and tab strip never list it; only the agent inbox's filter menu has a last item after a hairline, Hidden (`INBOX_FILTERS`), which lists hidden agents alone and opens one like any agent. Alerts read the full roster (`machinesRef` in `src/App.tsx`), and the selected pane, however it was picked (the filter, a push notification, a link, a saved selection on a fresh page), stays in the roster the thread view reads while it is selected (`holdSelected` in `selectTarget`, `useHiddenSelection` in `src/App.tsx`); the tab strip is not drawn for a hidden pane (`classicStripInHeader` and the pane slot in `src/App.tsx`), whose split half keeps its bar with the chat/terminal and close controls. A stored `hidden` filter falls back to All in a build without it and shows `No hidden agents` when none are left. The demo (`site/demo/transport.ts`) adds one hidden agent only with `demo_hidden=1`; `scripts/fork-hidden-demo-regression.ts` checks that it opens from the Hidden filter but is absent from the ordinary roster and lists. Upstream hooks: `useRosterState` in `src/lib/useMachineRoster.ts`, `selectTarget` in `src/lib/useSelection.ts`, `allMachines` in `src/App.tsx` and `src/components/InboxList.tsx`, one more `INBOX_FILTERS` entry, the snapshot's hidden group in `server/herdr-core/snapshot.ts` and its workspace skips in `server/herdr-core/adapter.ts` and event filter in `server/herdr-core/core-model.ts`. |
| Hide from menus, inbox row menu | `src/fork/hidden/hideItem.ts`, `src/fork/inbox/RowHold.tsx`, `server/fork/pane-view.ts`, `FORK_PANE_VIEW_PATH` in `shared/fork/pane.ts` | Personal (follows Hidden agents). No setting. `POST /api/fork/pane/view` sets `ovis.view=hidden` on one pane's hc terminal or takes it off (`machine_id` + `pane_id`, handed to another PC with its bridge token as the pane routes are); refused to read-only callers and on a runtime without terminal labels (herdr: `capabilities().seen`), and never touches another `ovis.view` such as `work`. `forkHideItem` is one Hide agent / Unhide agent item, offered only for an agent on a herdr-core PC and disabled on a watching device, in the shared agent row menu (`src/components/agentOwnMenu.ts`) for the Agents list and the workspace sidebar's agent and helper rows, the pane menu (`src/components/PaneCanvas.tsx`, also listed under the header's More), and the tab menu (`src/components/TabStrip.tsx`; a tab of one pane only, its tap menu too, which drops the selected pane's own item from a split tab's (`isForkHideItem`): an agent in a split tab is hidden from its own pane menu, the Agents list or the inbox, where the pane is plain). Hiding the selected pane lets go of it (`releaseHeld`), and the selection's absence check reads the PC's session through the same lens (`shownSession` in `src/lib/useSelection.ts`), so it moves on as from a closed pane with the next snapshot. Agent inbox rows get a menu: a touch hold (450ms, 8px slop, as TabStrip's) or a right click opens Hide or Unhide (Unhide in the Hidden filter) and Close pane behind the pane close confirm, honoring view-only, offline PCs and locked panes. A held row opens nothing and reads nothing ahead: a finger's `PanePressContext` read waits for its lift. Upstream hooks: `useForkRowHold` spread on the row button and its `menu` in `src/components/InboxList.tsx`, one `forkHideItem` call each in `src/components/agentOwnMenu.ts`, `src/components/PaneCanvas.tsx` and `src/components/TabStrip.tsx`, plus one `isForkHideItem` condition in TabStrip's `pickerItems`, one `shownSession` call in `src/lib/useSelection.ts`, the route in `server/fork/routes.ts`, and `fork/inbox/RowHold.tsx` in the terminal part of `src/lib/i18n.test.ts` (it reuses the pane close confirm's words). |
| Android inbox widget | `app/android/ovis-widget/`, `server/fork/inbox-widget.ts`, `shared/fork/inbox-widget.ts`, `src/fork/inboxWidget.ts` | Optional: add the widget from the Android launcher, then open Ovis with push set up. It shows agent status and recent snippets, waiting agents first; tapping a row opens its conversation. While a widget is placed, Ovis checks only the working rows within the digest’s row budget for new snippets every 30 seconds; unchanged digests are skipped except for the 10-minute keepalive. Hooks: `server/core/status.ts` wraps the existing push service and stops the widget scheduler, `server/push.ts` sends encrypted digests through it, and `src/fork/useForkApp.tsx` reports widget placement. `app/android/settings.gradle` links the module; `OvisMessagingService` hands digests to it instead of displaying an alert. For fork APKs set `OVIS_PUSH_RELAY=https://ovis-push-relay.ricardofelixb.workers.dev` at build time; the code default is unchanged. |
| Reply read-aloud | `src/fork/voice/SpeakButton.tsx`, `src/fork/voice/speech.ts`, `src/fork/voice/speakReplies.tsx`, `server/fork/speech.ts` | Settings: Read aloud, with the existing voice selector. With it on, an agent row's menu (Agents list, workspace sidebar and Pixel office desks) offers Speak replies: that agent reads each reply it ends while this page watches aloud by itself, one voice at a time in a queue, on this device only; a reply read aloud, by the agent or the speaker button under a turn, is the turn's final message, the prose after its last work, not its progress notes, and never a failed request (`speakingAgents`, keyed like `lockedAgents`, gone panes dropped; every agent starts silent, sub-agents inherit nothing). A tap on a speaker button or Stop clears the queue; the agent working again stops its reply. The menu tap unlocks audio for later replies; a browser that still refuses shows the reply as failed. In the Pixel office the speaking agent's pet shows a speech bubble (see Pixel office). The office's talk mode makes an agent talked to by voice speak while it is open (see Pixel office). Speak everyone, a speaker button next to the office's talk mode toggle (`speakEveryone`, per device, off at first), makes every agent speak; the row's switch then reads Mute replies and mutes one (`mutedAgents`, a list of its own, so either choice survives the other mode). Job runners (`ovis.view=work`) are in no snapshot, so none speaks. A reply starts with "Hey, it's {harness} from {workspace}." when neither its agent's chat (not its terminal or a peek) nor its own pet in the office (its desk, or a sub-agent's pet not behind +N) shows on top on screen, or the page is hidden or unfocused, unless the reply before it was the same agent's or talk mode reads it. Hooks: `forkSpeakRepliesItem` in `src/components/agentOwnMenu.ts` supplies the item for both lists, `ForkSpeaksMark` in `src/components/AgentSidebar.tsx` shows the Agents list mark, and `src/fork/useForkApp.tsx` runs the watcher. Kyutai's Pocket TTS (English, pinned release binary checked by sha256, 21 voices), downloaded into `<stateDir>/pocket-tts` with its model weights on the first tap and stopped after 10 idle minutes; nothing before. A server that used Kokoro removes its old `<stateDir>/speech` install by itself. |
| Word fade and send motion | `src/fork/chat/wordFade.ts`, `src/fork/chat/chatPresentation.ts`; the `MarkdownTextContext` hook in `src/components/Markdown.tsx` | Settings: Animated replies. The last reply's new words fade in as they arrive, Streamdown's way (a span and CSS fade per word, 250ms, staggered 60ms, an update's words started within 600ms; slower than Streamdown's 150/40/320); bullets, code, quotes, rules, tables and images fade too, each in its turn among the words, so none shows before the words ahead of it. Upstream accepted-send follow remains the default. `MarkdownTextContext` is a small extension point worth offering upstream. |
| Agent friends | `src/fork/friends/AgentFriend.tsx`, `src/fork/friends/AgentAvatar.tsx`, `src/fork/friends/TabFriends.tsx`, `src/fork/friends/friends.ts`, `src/fork/friends/worktreeMark.ts`, `server/fork/friends.ts` | Settings: Agents section → Friends, Harness badge. With Friends chosen, every place that shows a running agent (inbox, sidebar, tabs, palette, header, chat) shows its friend through `AgentAvatar`, filling the largest box its slot has (`AgentFriend.css` names each slot's box); with Harness badge on (off by default, on in fork installs) the friend wears its agent's harness mark on its bottom-right corner, about 40% of its size and never under 11px; each agent wears its repository's friend (by repository name, so every worktree and PC shares it; a workspace outside git keeps its own), chosen in Settings → Fork → Repository friends (`RepoFriends.tsx`, `/api/friends/repos`); a sidebar row's friend is 24px on every device (a two-line Agents row's its whole column), while the agent inbox list draws friends larger than its marks (44px wide, 55px on a phone); the header's friend is a sidebar row's size (24px) in its mark's 22px column, so the title stays in place (`AgentFriend.css`); the harness `AgentMark` stays where it names a harness (picker, settings, usage, setup) and where a pane has no friend. A linked worktree row in the sidebar shows upstream's branch icon instead of its agent's friend, so it reads as a worktree (`forkWorktreeMark`, hooked once in `rowMark` in `src/components/Sidebar.tsx`); with Agent friends off it keeps upstream's agent mark. Fork-only. |
| Fold sub-agents | `src/fork/tabs/groupAgentTabs.ts`, `src/fork/inbox/inboxRows.ts`, `src/fork/friends/AgentRole.tsx`, `src/fork/inbox/HelpersFace.tsx` | Settings: Fold sub-agents. Job agents fold under their parent in the tab strip, sidebar and inbox, and show only their title (no picture; hovering the parent's picture changes nothing, a click folds). Works with or without Agent friends, and folds the sidebar and inbox helpers by itself: upstream's Fold helpers setting is not needed (it still folds the Agents list alone and drives the workspace tree). Fork-only. |
| Hide logo | `src/fork/inbox/InboxBack.tsx`, `src/fork/component-overrides.css` | Settings: Hide logo. The Ovis logo leaves the sidebar and the inbox header (a back arrow takes its place in the inbox). Fork-only. |
| Generic runtime fixes | Conversation deltas, receipt whitespace, hidden-page throttling, independent machine reconnect, source bridges, favicon discovery, terminal/IME fixes | These fix transport or data interpretation, not personal layout. Their coupled upstream integrations and tests are retained; see limits below. |
| Copilot partial-log truncation within one timestamp tick | `server/copilot-store.ts`; existing regression in `server/copilot.test.ts` | Compare truncations against both complete-line and observed sizes. Coarse file timestamps can stay unchanged when a partial line is appended and removed. Generic upstream bug fix, no setting or test exclusion. |
| This PC's runtime in the machines list | `server/machines.ts` `list()`; regression in `server/machines.test.ts` | Generic upstream bug fix, no setting. `GET /api/machines` named the runtime of every connected remote PC but none for this PC, whose entry never went through that loop, so a check on `Machine.runtime` (here `forkHideItem`'s herdr-core test) never passed for this PC's agents. `list()` now names the runtime this server serves (`capabilities().runtime`) on this PC's entry while it is connected, absent otherwise, as for a remote PC; the PC menu's Runtime note now shows for this PC too. Hook: one import and one line in `server/machines.ts`, the field's comment in `shared/machines.ts`. |
| Portable native improvements | Android call lifecycle, notification permissions, friend pictures and multi-window handling | Native-app contribution candidates. They are not Xiaomi-only changes. Native files were not rewritten by this refactor. |

### Preferences (pile B)

New devices use upstream behavior. Migrated devices retain the previous fork behavior.

| Preference | New device | Migrated fork device | Control |
| --- | --- | --- | --- |
| Angular boxes | Rounded | Square | Square corners |
| Lens control | Header buttons | Toggle in More | View toggle in More |
| Sidebar pictures | Agent marks | Friend pictures | Agents section (Default, Friends, Pixel office) |
| Chat previews and send-follow | Upstream transcript/follow rules | Live preview, word fade, pop animation and immediate follow | Animated replies |
| Extra views/actions | Absent | Pi voice, Computer, PRs and read-aloud available | Their individual feature switches |
| Terminal key bar | Upstream layout without Super | Existing saved layout, or the old fork layout including Super | The editor offers Super with Computer view. `src/fork/computer/fork-key-bar.test.tsx` checks custom chord creation and storage. |

### Installation-specific code (pile C)

- `src/fork/settings/omarchyTheme.ts`, the Omarchy row in `src/fork/settings/SettingsRows.tsx`, and `server/fork/omarchy-themes.ts` implement Follow Omarchy. It is off by default and offered when this device has sent a theme. The hook stays in `scripts/omarchy-theme-hook.sh`. No theme colors were edited.
- `scripts/deploy-vps.ts` and `scripts/deploy-helpers.ts` retain the VPS/Xiaomi deployment workflow. The VPS installs dependencies from the frozen lockfile before building or restarting, even with `--no-build`.
- Fork source-bundle/release wiring and deployment documentation stay outside the UI extraction. They must not be proposed upstream with Ricardo's endpoints or service names.
- The fork's source bundle identity (`sourceBundleVersion` in `server/bundle-version.ts`, the `47+<hash>` that servers compare as `REMOTE_BUNDLE_VERSION`) hashes the files under `BUNDLE_PATHSPECS` on disk, so `bundleInput` skips generated output (`dist` directories, `*.tsbuildinfo`, as `tsc -b` writes under `shared/vendor/*`): the same commit once hashed differently on the VPS than on the PCs, and Ovis refused them. `scripts/deploy-vps.ts` compares each PC's identity with the VPS checkout's after its build. Fork-only, not an upstream PR candidate.
- `scripts/deploy-vps.ts` updates every PC's own Ovis before it restarts the VPS's `ovis.service`, then waits up to 60s for each updated PC (tracked by machine id, each request bounded) to show `connected` in `/api/machines`: a server started while a PC still ran the old code parked it in `error` and never retried (the reconnect API is owner-only). The PC list is read from the still-running server. Fork-only, not an upstream PR candidate.

### Android side-button assistant

- **Settings → Fork → Side-button assistant** is per phone, off by default and offered on Android 13 or later. Choose a Pi agent (including agents under Hidden), allow the microphone, and select Ovis as Android's digital assistant app. HyperOS must have the side-button hold assigned to its digital assistant. Choosing Off stops the side button from opening a call; it does not change Android's selected assistant app.
- `app/android/fork/assistant/` owns the ported Compose window, animations, digital assistant services, and audio-window bridge. `src/fork/assistant/` owns the picker and the two UI surfaces' call bridge. The phone keeps only a pointer to an existing Ovis PC and pane. The overlay uses the PC's Ovis web bundle, existing paired-device or direct sign-in, and `/ws/pi-voice`. Update that bundle along with the APK; relay connections likewise need the fork's hosted shell (`OVIS_APP_URL` in the Android build). There is no assistant gateway, second pairing, or separate WebRTC or Telecom implementation.
- Both surfaces use `src/fork/voice/piVoiceSession.ts`, Ovis's browser media engine and Android's one `LiveCallService`/`TelecomCall`. The side button shows the current call instead of taking the microphone a second time. Shrinking the overlay leaves the notification and call running. For side-button calls, mute takes effect locally before Pi replies. Pi’s `muted` phase leaves the previous call status in place, so five quiet minutes end a listening call but not one still marked working. Pi may not report a task finishing while muted, just as with the old Fold app. Compose and the assistant components are gated from older Android releases; the app still installs on API 26.
- Upstream hooks: `app/android/build.gradle` puts the Kotlin and Compose plugins on the build classpath; `app/android/app/build.gradle` applies the fork script. The app manifest declares the Android voice services and the permission-protected optional control glow. `MainActivity.java` registers the fork plugin and shares the SSH subresource cookie guard with the assistant WebView. `LiveCallService.java` lets the voice session start the existing foreground service immediately, with a private mute-only notification until the overlay closes. `src/App.tsx` and `src/components/SettingsDialog.tsx` pass the unfiltered roster into the existing fork settings page; `src/main.tsx` hands assistant windows to the call-only entry point after transport setup. `src/lib/nativeApp.ts` shares its native-event listener helper; `src/lib/piVoiceMedia.ts` accepts a call-audio hint for the assistant WebView without the main page's native bridge and lets the assistant mute its microphone before Pi answers. `server/dispatch.ts` and `server/relay/session.ts` route the Pi voice upgrade to the same hub used by the direct server, using `server/relay/virtual-socket.ts` for the relay stream.
- Optional shell control glow: the orchestrator's `phone/fold-adb` moves to `sh.ovis.app/.fork.assistant.control.ControlReceiver` in a separate change. The turn-end sender (`pi/gateway/control-glow.ts`) goes away with the old gateway; Ovis fades the glow on its own after the last signal. The glow needs Android's Draw over other apps permission and an enabled side-button target. The system assistant window does not need Draw over other apps.

### Dropped fork features

Branch in the header, Collapse offline PCs, Taller prompt cards, Compact tab menus, Sidebar pane actions, Context circle and Open work while the agent runs were deleted, with no setting left behind: those screens behave as upstream's do (upstream's Collapse work alone folds running work). The tailnet presence pipeline (`server/tailnet.ts`, `tailnet_offline`) went with Collapse offline PCs: the fork no longer polls Tailscale presence. Upstream's own `server/tailscale.ts` (the `/api/access` reads) is untouched. A migrated device's stored values for those keys are ignored and dropped on the next save. The validation appendix below is a record of the earlier refactor and still names them.

## Settings and migration

`src/fork/settings/settings.ts` owns fork settings, sanitization, migration, scopes, storage and root data attributes. `src/fork/settings/SettingsRows.tsx` owns the translated controls, rendered through a small Settings-panel insertion. Upstream settings extend `ForkSettings` and spread the defaults/scope/sanitizer rather than duplicating each field.

The migration follows the existing legacy-settings approach. Only a main record containing a historical fork-only field (`contextCircle`, `speechVoice`, `liveVoice`, `followOmarchy` or `enterKey`) receives the old fork defaults. An upstream-only record, an absent record and an empty record do not. Explicit values always win, including `false` and a customized key bar. Phone tabs get upstream's default there too; a stored choice stays. Existing dedicated storage keys take precedence over old values in the main record.

Fork choices also live in `ovis:fork-settings`. This protects them when an older upstream tab saves a main settings record that does not know these fields. Reads do not write storage. Reset and subsequent explicit changes persist in the fork key, so reloading cannot reapply an old default over a new choice. No server env default was added: device-local migration preserves each phone/desktop's choices without changing another install's behavior. A device with no surviving settings record cannot be identified as an old fork device; it correctly receives upstream defaults.

Translations added by fork features are collected in `src/fork/i18n/featureI18n.ts` and `src/fork/i18n/i18n*.ts`. Three locale entry points call `withForkI18n`; the upstream per-feature dictionaries and ownership tests remain unchanged. Shared labels move into the base dictionary at composition time, not by editing upstream translation files.

## Extraction boundaries

- `src/main.tsx` loads `src/fork/styles.css` after upstream styles. This imports fork chat/composer/component overrides. Presentation overrides use `data-fork-*="true"`; disabling a switch removes its styling immediately. Only two semantic radius variables are defined unconditionally, for fork-owned circular controls.
- Upstream component stylesheets were restored instead of keeping radius, speech and view-toggle rules inside them. The obsolete fork files-panel overrides were removed: upstream already owns the docked panel and resizer. Those overrides overrode `[hidden]` and double-counted the panel's width when loaded as a later stylesheet. The upstream implementation supplies the panel behavior instead.
- Fork-only public paths retain small compatibility re-exports where other fork code/tests already import them. Their implementations now live under `src/fork/` or `server/fork/`. Compatibility facades are intentionally not duplicated implementations.
- `server/fork/services.ts` constructs optional services and composes their socket handlers. `server/fork/routes.ts` dispatches screens, Pi voice, friends and speech. An unmatched route returns `null`; a successful WebSocket upgrade can resolve to `undefined`. Confusing these would continue dispatch after an upgrade.
- The screen hook remains after upstream authentication and observe checks, with its own origin check. The other hook remains after the API drive/origin/observe guards. No authorization, takeover, focus or queued-input rule was loosened. Device-local UI settings do not grant or revoke server API capabilities.
- PR handling stays behind the existing workspace route matching and remote-PC proxy guard. Omarchy event streaming stays in the authenticated PC-event handler. Moving either to a global pre-guard router would change its security/remote-routing semantics.

### Deliberately retained upstream integration

A small import-and-call is possible for a self-contained component, not for every addition to an existing state machine. These remaining diffs are recorded rather than hidden behind new abstractions:

1. `src/fork/useForkApp.tsx` now owns retained Computer state/rendering, phone voice, friend loading, native alert initialization, link routing and the desktop-script title contract. `src/App.tsx` calls it once and retains mount points, explicit `screenMachineId === null` guards and selection/menu callbacks. Existing `src/fork/HeaderLens.tsx` owns the header lens controls; upstream owns phone/header tab placement through `useTabSheet`. Sidebar, pane and terminal selection/focus integrations remain with their upstream owners. No Coding/Work browser split existed at this checkpoint; only the server-side runner filter remains.
2. `src/components/Composer.tsx` draws upstream's model pill and switch for every agent, plain Pi included; its fork hooks are the context circle switch and Pi voice. The ring, plan marker and usage meter use upstream markup. Pi voice still receives the pane's working directory for the call label. A shared App view extension point could reduce the remaining hooks.
3. `src/components/ChatView.tsx` and `src/components/ChatTimeline.tsx` retain live-row identity, read reconciliation, footer/scroll anchoring and transcript-layout fixes. Compact runs, speech, motion and reveal helpers are extracted. Moving the remaining timeline changes would require replacing the upstream reader/virtualizer, not a behavior-preserving module move. The upstream stopped-send effect and selection are restored verbatim, including their source-level test.
4. Machine connection/retry/update code, source-bundle handling, herdr-core adapters, Pi transcript/receipt parsing, native notifications and terminal lifecycle fixes retain their existing upstream integration and tests. These are portable correctness changes, not fork visual defaults. They need separate upstream correctness PRs; no new transport, cache, session ownership or RPC mechanism was invented here.
5. `shared/fork/core-terminals.ts` owns `ovis.view=work` (background: `backgroundTerminal`) and `ovis.view=hidden` (`hiddenTerminal`, marked `ovis_hidden`). `server/herdr-core/snapshot.ts` imports and calls `backgroundTerminal` in the live projection; `server/herdr-core/core-model.ts` imports and calls it in event filtering. There is no separate Coding/Work browser grouping. Pi session naming is dropped: snapshots use upstream terminal names/titles and never read Pi session metadata for tab names. The shared metadata reader remains for session history.
6. The native Android call/notification changes and packaging files are outside this browser/server move. Their device permissions and lifecycle require native checks. This work does not claim to have run Android, Windows or macOS validation.
7. Existing convention-test adaptations, cross-module settings migrations, shared preference/wire fields and fixture helpers remain where their upstream owners enforce them. Generated files, tracked `.rej` files and `src/lib/fixtures-input-rows/**` recordings are unchanged.

## Regression ownership

Upstream `scripts/*-regression.ts` and `scripts/*-qa.ts` previously adapted to fork-only controls were restored to the merge-base versions. Fork preference/migration coverage lives in `scripts/fork-preferences-regression.ts`. `scripts/fork-features-regression.ts` exercises read-aloud playback controls, the Computer viewer frame (full screen allowed, no Ovis controls), pull-request checkout/reopening and Pi voice start/mute/end, plus the fresh-install disabled paths. Both are registered with the browser runner. Pure migration, model-mark, compact-run, branch-storage and chat-presentation regressions live under `src/fork/`.

The browser runner uses the CI image and a `git ls-files` tar, isolated test sessions and temporary state. Standalone upstream QA scripts absent from the serial lane are registered only inside the disposable verification snapshot, not added to normal CI. The SSH-profile QA needs its external SSH fixture and is explicitly excluded from the local parallel batch. See the validation appendix for exact scope and results.

## One-line hook extraction (PR #84 follow-up)

Historical counts from the PR #84 extraction; `+/-` means insertions/deletions. Before is commit `30d046a4`. See the upstream sync below for the current counts on changed hooks. Deleted upstream display lines still count: moving the Composer pill removes inline fork logic, but cannot make those upstream deletions disappear.

| Upstream file | Before +/− | After +/− | Fork hook |
| --- | --- | --- | --- |
| `server/herdr-core/adapter.ts` | +30/−6 | +8/−3 | Import and predicate call for event hiding; existing subscription bookkeeping remains |
| `server/herdr-core/snapshot.ts` | +51/−12 | +3/−1 | Import and predicate call in live-terminal projection |
| `src/App.tsx` | +65/−57 | +43/−62 | One `useForkApp` import/call; Computer/voice mounts and selection/header guards; existing HeaderLens and AgentAvatar mounts remain |
| `src/components/Composer.tsx` | +101/−39 | +31/−63 | One `useForkComposer` import/call plus `renderPill` mount; model/effort fit dependencies; existing voice/send integration remains |
| `src/components/InboxList.tsx` | +5/−5 | +2/−1 | One import plus `<ForkInboxAvatar row={row} />`; original InboxAvatar restored |
| `src/lib/api.ts` | +30/−7 | +7/−17 | Fork API compatibility re-export, delta-reader import/call, exported shared JSON helpers and delta-size cache guard |
| `src/lib/notifications.ts` | +27/−12 | +9/−3 | Fork import, native permission hooks, one `forkAlert` call and friend-icon lookup; upstream signatures restored |
| `src/lib/useNotifications.ts` | +12/−3 | +3/−2 | Native permission-source predicate only; upstream signature restored, auto-request owned by useForkApp |
| `src/lib/useAlertSignals.ts` | +4/−2 | +2/−0 | No friend arguments on upstream notification calls; existing friend lookup for chimes/drop-ins stays |
| `src/lib/notifications.test.ts` | +11/−3 | +3/−3 | Friend characterization moved under src/fork; existing return-Promise assertions retained |
| `server/pi.ts` | +82/−2 | +53/−1 | Removed Pi-name-only function/imports; other existing Pi integrations unchanged |
| `server/herdr-core/adapter.test.ts` | +19/−1 | +0/−0 | Removed fork-only naming test; upstream file restored |
| `server/herdr-core/snapshot.test.ts` | +44/−1 | +21/−0 | Removed naming tests and their unused import; runner-hiding tests remain |
| `server/pi.test.ts` | +17/−1 | +0/−0 | Removed fork-only name lookup test; upstream file restored |
| `src/components/AgentSidebar.test.tsx` | +32/−7 | +7/−7 | Removed the fork-only Pi session name test and its snapshot import |
| `src/lib/i18n.test.ts` | +0/−0 | +1/−1 | Register the extracted pill as a composer dictionary owner; translations unchanged |

`src/fork/api.ts` owns incremental turn fetching/merging, PR checkout and Pi live voice requests. It reuses upstream's authenticated JSON/error helpers: remote-machine routing, cancellation, conditional reads and cache accounting remain unchanged. `src/fork/friends/notifications.ts` owns Android shell alerts/permission state and friend-picture lookup; callers no longer thread a friend through upstream APIs. Browser and native alerts still honor permission, visibility and the existing Agent friends setting. The App hook also supplies the live agent-pane set: a cached assignment must not decorate a shell after its agent exits, matching the old callers' `pane.agent` guard.

Follow-up validation (local, no browser, push, deployment or merge):

```sh
TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" bun test src/fork server/fork/core-terminals.test.ts server/herdr-core/adapter.test.ts server/herdr-core/snapshot.test.ts server/pi.test.ts src/conventions.test.ts server/conventions.test.ts src/lib/notifications.test.ts src/lib/useNotifications.hook.test.ts src/lib/api.test.ts src/lib/api-request-id.test.ts src/lib/api-signin.test.ts src/lib/conversationFetch.test.ts src/lib/sentWaiting.test.ts src/lib/compose.test.ts src/components/Composer*.test.tsx src/components/InboxList.test.tsx src/components/InboxMode.test.tsx src/components/TabStrip.appLayout.test.tsx src/components/PaneCanvas.appLayout.test.tsx scripts/changelog-fold.test.ts
```

Exit 0: 675 tests across 32 files, including both upstream conventions suites and fork conventions. Core naming followed a red/green regression; browser extraction reused existing tests and added pill/default/observe and Android alert characterization tests. A first test fixture lacked a browser language; setting its language explicitly fixed the fixture, not production code. An earlier notification run exposed stale friend arguments and a SettingsProvider dependency in the upstream notification hook; moving initialization into useForkApp and restoring the signatures fixed both. No known-flaky allowance was used. Final self-audit also found and migrated InboxMode's two shared-avatar callers. The new stale-friend regression failed first (`TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" bun test src/fork/friends/AgentAvatar.test.tsx`, exit 1: an agentless pane still showed `/friends/neko.png`), then passed with the fork-local eligibility check (`TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" bun test src/fork/friends/AgentAvatar.test.tsx src/components/InboxMode.test.tsx`, exit 0, 18 tests).

Self-audit: correctness (naming fallback, exact runner label, upstream disabled/observe pill, stale friends), security (unchanged JSON/origin/auth/remote-routing helpers; no new endpoints/dependencies/secrets), performance (incremental merge/cache bounds and retained viewer preserved), clarity/conventions and diff whitespace reviewed. New tests exercise public notification/pill/avatar behavior. The generic Bigpowers audit output/state-file instructions were not used: this task forbids new planning/state artifacts. At this implementation checkpoint, no independent review had run; the subsequent review is recorded below.

At the implementation checkpoint, `bun run check fast`, `bun run build` and project-wide type checking were deliberately skipped under the implementer's scoped-check restriction. Browser/native/device checks were not run. Required browser regressions remain for the review gate; the maintainer deploys and tests before merging.

### Approved pre-push follow-up

Independent review by `openai-codex/gpt-6.1-terra`, one round: no concrete problems found; the reviewer reproduced all 675 scoped tests and `git diff --check`. No review-requested fixes remained.

The repository's mandatory pre-push `check fast` then caught an overly strict fork-hook `agentStatus` type, an unused naming-test import, a stale AgentSidebar Pi-name test and the extracted pill's missing i18n ownership entry. These were fixed without runtime behavior changes. They were found after the independent review, not in a second review round.

```sh
TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" bun test src/fork/chat/ComposerPill.test.tsx server/herdr-core/snapshot.test.ts src/components/AgentSidebar.test.tsx src/lib/i18n.test.ts
```

Exit 0: 135 tests across four files after those fixes. `git diff --check` also exited 0.

```sh
TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" CHECK_DIR="$HOME/.cache/ovis-tmp/fh-push" bun run check fast
```

Final exit 1: workflow syntax, generated types/themes, type checking and build all passed; unit tests reported **17,746 pass, 14 fail, 57 skip in 1,005 files**. All 14 failures were in untouched `server/omp.test.ts`, including `ConversationUnavailable: no_session_path`. The first run stopped at the two type errors; the next exposed the stale test and dictionary ownership entry as well as these baseline failures. No full-fast pass is claimed.

Base evidence: in a disposable detached checkout at parent commit `30d046a4`, with the same locked dependencies:

```sh
TMPDIR="$HOME/.cache/ovis-tmp/fork-hooks" bun test server/omp.test.ts src/components/AgentSidebar.test.tsx src/lib/i18n.test.ts
```

Exit 1: 145 pass, the **same 14 omp failures**, across three files. The sidebar and i18n tests passed on the base. No omp files were changed. Browser/native/device checks and deployment remain outstanding; the pre-push type/test fixes have not had a second independent review.

## Size measurement

The command requested in the task counts **all changed paths**, including added files. Use name-status to distinguish collision-bearing upstream files from fork-owned additions:

```sh
base=$(git merge-base HEAD upstream/main)
git diff --name-only "$base" HEAD -- src server shared | wc -l
git diff --name-status "$base" HEAD -- src server shared
```

At the starting commit: **176 modified upstream files, 82 added fork files and 2 deleted upstream files** (260 paths). After extraction: **123 modified upstream files, 131 added fork files, no deletions** (254 paths). After the review follow-up: **124 modified upstream files, 132 added fork files, no deletions** (256 paths). The extra upstream file is the sidebar integration test, which now asserts default and opt-in menus; the addition is the provider-independent fork cache test. The generic Copilot fix makes the final totals **125 modified upstream files and 132 added fork files**, with no deletions, or 257 paths. This removes 51 modified-file collision surfaces and restores both deleted upstream modules. The merge check is recorded with validation below. Restoring an upstream file removes a collision surface; adding a fork module does not create one.

## Complete starting-file inventory

The following inventory is a static record of this refactor, not a release manifest. `Restored` means byte-identical to the upstream merge-base file; `Retained` includes both small hooks and the coupled changes explained above. Test/script classifications follow the feature they exercise; restoring them is not removal of that feature.

| Pile | State | Starting upstream files |
| --- | --- | --- |
| A | Restored | `scripts/agent-entry-points-demo-regression.ts`<br>`scripts/agent-skill-menu-demo-regression.ts`<br>`scripts/agy-chat-browser-qa.ts`<br>`scripts/chat-fallback-browser-qa.ts`<br>`scripts/chat-gjc-streaming-browser-qa.ts` |
| A | Restored | `scripts/chat-greeting-demo-regression.ts`<br>`scripts/chat-history-browser-qa.ts`<br>`scripts/chat-local-send-follow-demo-regression.ts`<br>`scripts/chat-size-regression.ts`<br>`scripts/chat-tool-paths-demo-regression.ts` |
| A | Restored | `scripts/chat-virtual-browser-qa.ts`<br>`scripts/chat-working-line-demo-regression.ts`<br>`scripts/claude-image-browser-qa.ts`<br>`scripts/command-outcome-demo-regression.ts`<br>`scripts/composer-draft-demo-regression.ts` |
| A | Restored | `scripts/composer-fit-demo-regression.ts`<br>`scripts/copilot-chat-browser-qa.ts`<br>`scripts/copilot-image-browser-qa.ts`<br>`scripts/deep-link-demo-regression.ts`<br>`scripts/default-view-regression.ts` |
| A | Restored | `scripts/devin-chat-browser-regression.ts`<br>`scripts/droplet-demo-regression.ts`<br>`scripts/file-viewer-regression.ts`<br>`scripts/files-documents-demo-regression.ts`<br>`scripts/files-panel-demo-regression.ts` |
| A | Restored | `scripts/font-swap-demo-regression.ts`<br>`scripts/grok-chat-browser-qa.ts`<br>`scripts/grok-image-browser-qa.ts`<br>`scripts/health-flap-demo-regression.ts`<br>`scripts/herdr-profiles-ssh-qa.ts` |
| A | Restored | `scripts/hide-pc-demo-regression.ts`<br>`scripts/machines-browser-qa.ts`<br>`scripts/mobile-viewport-regression.ts`<br>`scripts/new-session-skills-browser-qa.ts`<br>`scripts/notification-view-regression.ts` |
| A | Restored | `scripts/omo-question-wheel-regression.ts`<br>`scripts/omp-codex-image-browser-qa.ts`<br>`scripts/pane-find-regression.ts`<br>`scripts/pane-lifetime-regression.ts`<br>`scripts/pane-paging-demo-regression.ts` |
| A | Restored | `scripts/pending-pane-switch-regression.ts`<br>`scripts/phone-back-demo-regression.ts`<br>`scripts/pi-image-browser-qa.ts`<br>`scripts/prompt-card-timing-demo-regression.ts`<br>`scripts/secret-input-regression.ts` |
| A | Restored | `scripts/sidebar-activity-demo-regression.ts`<br>`scripts/split-view-regression.ts`<br>`scripts/sticky-modifiers-regression.ts`<br>`scripts/tap-targets-demo-regression.ts`<br>`scripts/terminal-arrows-clicks-regression.ts` |
| A | Restored | `scripts/terminal-autoswitch-demo-regression.ts`<br>`scripts/terminal-ghostty-demo-regression.ts`<br>`scripts/terminal-input-regression.ts`<br>`scripts/terminal-ipad-ime-regression.ts`<br>`scripts/terminal-keyboard-suggestions-regression.ts` |
| A | Restored | `scripts/update-browser-qa.ts`<br>`scripts/workspace-rows-regression.ts`<br>`scripts/workspace-touch-reorder-demo-regression.ts`<br>`src/components/AgentMark.test.tsx`<br>`src/components/AgentMark.tsx` |
| A | Restored | `src/conventions.test.ts`<br>`src/lib/composerStrip.test.ts`<br>`src/lib/composerStrip.ts`<br>`src/lib/i18n.test.ts`<br>`src/lib/i18n/chat.ja.ts` |
| A | Restored | `src/lib/i18n/chat.ko.ts`<br>`src/lib/i18n/chat.zh.ts`<br>`src/lib/i18n/composer.ja.ts`<br>`src/lib/i18n/composer.ko.ts`<br>`src/lib/i18n/composer.zh.ts` |
| A | Restored | `src/lib/i18n/files.ja.ts`<br>`src/lib/i18n/files.ko.ts`<br>`src/lib/i18n/files.zh.ts`<br>`src/lib/i18n/machines.ja.ts`<br>`src/lib/i18n/machines.ko.ts` |
| A | Restored | `src/lib/i18n/machines.zh.ts`<br>`src/lib/i18n/settings.ja.ts`<br>`src/lib/i18n/settings.ko.ts`<br>`src/lib/i18n/settings.zh.ts`<br>`src/lib/i18n/sidebar.ja.ts` |
| A | Restored | `src/lib/i18n/sidebar.ko.ts`<br>`src/lib/i18n/sidebar.zh.ts`<br>`src/lib/i18n/terminal.ja.ts`<br>`src/lib/i18n/terminal.ko.ts`<br>`src/lib/i18n/terminal.zh.ts` |
| A | Restored | `src/lib/i18n/workspace.ja.ts`<br>`src/lib/i18n/workspace.ko.ts`<br>`src/lib/i18n/workspace.zh.ts`<br>`src/lib/keyBar.test.ts`<br>`src/lib/workBlocks.test.ts` |
| A | Restored | `src/lib/workBlocks.ts`<br>`src/components/ChatTurn.test.ts`<br>`scripts/composer-fit-harness.ts`<br>`scripts/skill-menu-cases/claude-terminal.ts` |
| A | Retained | `app/android/app/src/main/AndroidManifest.xml`<br>`app/android/app/src/main/java/sh/ovis/app/HerdrShellPlugin.java`<br>`app/android/app/src/main/java/sh/ovis/app/MainActivity.java`<br>`app/android/ovis-push/build.gradle`<br>`app/android/ovis-push/src/main/java/sh/ovis/push/OvisMessagingService.java` |
| A | Retained | `app/android/ovis-push/src/main/res/values/strings.xml`<br>`app/web/error.html`<br>`app/web/index.html`<br>`index.html`<br>`public/sw.js` |
| A | Retained | `scripts/background-agent-detail-demo-run.ts`<br>`scripts/ci-browser-timings.json`<br>`scripts/ci-browser.sh`<br>`scripts/ci-browser.test.ts` |
| A | Retained | `scripts/film/capture.ts`<br>`scripts/omp-question-compat.ts`<br>`scripts/pane-mute-demo-run.ts`<br>`scripts/plugin.test.ts`<br>`scripts/plugin.ts` |
| A | Retained | `scripts/release-guards.ts`<br>`scripts/server-artifact.ts`<br>`scripts/source-scan.ts`<br>`server/auth.ts` |
| A | Retained | `server/bridge.ts`<br>`server/compiled-server.contract.test.ts`<br>`server/conventions.test.ts`<br>`server/conversation-metadata.test.ts`<br>`server/conversation-metadata.ts` |
| A | Retained | `server/conversation-monitor.ts`<br>`server/conversation.ts`<br>`server/core/connections.test.ts`<br>`server/core/status.ts`<br>`server/core/terminals.ts` |
| A | Retained | `server/dispatch.ts`<br>`server/hc-machines.test.ts`<br>`server/herdr-core/adapter.test.ts`<br>`server/herdr-core/adapter.ts`<br>`server/herdr-core/machine-bridge.ts` |
| A | Retained | `server/herdr-core/snapshot.test.ts`<br>`server/herdr-core/snapshot.ts`<br>`server/index.ts`<br>`server/install-lock.test.ts`<br>`server/machine-api.test.ts` |
| A | Retained | `server/machine-account-add.test.ts`<br>`server/machine-api.ts`<br>`server/machine-core-choice.test.ts`<br>`server/machine-events.contract.test.ts`<br>`server/machine-events.ts`<br>`server/machine-herdr-choice.test.ts` |
| A | Retained | `server/machine-herdr-switch-retry.test.ts`<br>`server/machine-independent-reconnect.test.ts`<br>`server/machine-own-update.test.ts`<br>`server/machine-update.test.ts`<br>`server/machines.test.ts` |
| A | Retained | `server/machines.ts`<br>`server/pane-routes.ts`<br>`server/pc-install.test.ts`<br>`server/pi-delivery.test.ts`<br>`server/pi-delivery.ts` |
| A | Retained | `server/pi.test.ts`<br>`server/pi.ts`<br>`server/project-favicon.test.ts`<br>`server/project-favicon.ts`<br>`server/push.test.ts` |
| A | Retained | `server/push.ts`<br>`server/remote-host.ts`<br>`server/request-log.test.ts`<br>`server/static.test.ts`<br>`server/static.ts` |
| A | Retained | `server/statusline-context.test.ts`<br>`server/transcript-records.ts`<br>`server/windows-native.test.ts`<br>`server/workspace-routes.ts`<br>`shared/machines.ts` |
| A | Retained | `shared/preferences.ts`<br>`shared/protocol.ts`<br>`shared/push.ts`<br>`shared/workspace-lifecycle.ts`<br>`site/demo/index.html` |
| A | Retained | `site/demo/transport.ts`<br>`src/components/Droplet.tsx`<br>`src/components/FilePanelResizer.tsx`<br>`src/components/KeyBar.tsx` |
| A | Retained | `src/components/KeyBarSettings.tsx`<br>`src/components/RowMenu.tsx`<br>`src/components/SentWaiting.tsx`<br>`src/components/SettingsDialog.tsx`<br>`src/components/Sidebar.appLayout.test.tsx` |
| A | Retained | `src/lib/api.ts`<br>`src/lib/compose.test.ts`<br>`src/lib/compose.ts`<br>`src/lib/droplet.ts`<br>`src/lib/filePanelWidth.test.ts` |
| A | Retained | `src/lib/filePanelWidth.ts`<br>`src/lib/keyBar.ts`<br>`src/lib/keys.ts`<br>`src/lib/machineContext.tsx`<br>`src/lib/nativeApp.ts` |
| A | Retained | `src/lib/notificationTarget.ts`<br>`src/lib/notifications.test.ts`<br>`src/lib/notifications.ts`<br>`src/lib/paneBranch.ts`<br>`src/lib/settings.legacy-fixture.ts` |
| A | Retained | `src/lib/themeBoot.test.ts`<br>`src/lib/themeBoot.ts`<br>`src/lib/themes.ts`<br>`src/lib/useAlertSignals.ts`<br>`src/lib/useMachineRoster.ts` |
| A | Retained | `src/lib/useNotifications.ts`<br>`src/lib/usePaneAttach.hook.test.ts`<br>`src/lib/useSelection.ts`<br>`src/lib/useSidebarLayout.ts`<br>`src/lib/useTabReorder.ts` |
| A | Retained | `src/lib/useTerminalMount.ts`<br>`src/lib/useTerminalRefits.hook.test.ts`<br>`src/lib/useTerminalRefits.ts`<br>`src/lib/useWorktreeBranches.ts`<br>`src/lib/webPanel.test.ts` |
| A | Retained | `src/lib/webPanel.ts`<br>`src/lib/worktreeBranches.test.ts`<br>`src/lib/worktreeBranches.ts`<br>`src/pwa-notification.test.ts`<br>`vite.config.ts` |
| A+B | Restored | `scripts/header-context-demo-regression.ts`<br>`scripts/header-lens-switch-regression.ts`<br>`scripts/inbox-mode-demo-regression.ts`<br>`scripts/key-bar-customization-demo-regression.ts`<br>`scripts/mobile-tabs-regression.ts` |
| A+B | Restored | `scripts/phone-glass-header-demo-regression.ts`<br>`scripts/settings-pages-demo-regression.ts`<br>`scripts/sidebar-declutter-demo-regression.ts`<br>`scripts/sidebar-filter-demo-regression.ts`<br>`scripts/sidebar-peek-demo-regression.ts` |
| A+B | Restored | `scripts/ui-regression.ts`<br>`src/components/AgentSidebar.css`<br>`src/components/AgentSidebar.test.ts`<br>`src/components/ChatView.css`<br>`src/components/ChatView.stoppedTurn.test.ts` |
| A+B | Restored | `src/components/Composer.css`<br>`src/components/PaneCanvas.css`<br>`src/components/TabStrip.css` |
| A+B | Retained | `src/components/AgentSidebar.test.tsx`<br>`src/components/AgentSidebar.tsx`<br>`src/components/ChatTimeline.test.tsx`<br>`src/components/ChatTimeline.tsx`<br>`src/components/ChatView.tsx` |
| A+B | Retained | `src/components/Composer.tsx`<br>`src/components/MachineSidebar.loading.test.tsx`<br>`src/components/MachineSidebar.test.ts`<br>`src/components/MachineSidebar.tsx`<br>`src/components/PaneCanvas.appLayout.test.tsx` |
| A+B | Retained | `src/components/PaneCanvas.tsx`<br>`src/components/PaneTerminal.tsx`<br>`src/components/TabStrip.appLayout.test.tsx`<br>`src/components/TabStrip.tsx`<br>`src/lib/sidebarAgents.test.ts` |
| A+B | Retained | `src/lib/sidebarAgents.ts` |
| A+B+C | Restored | `src/lib/settings.hook.test.ts`<br>`src/styles.css` |
| A+B+C | Retained | `src/App.tsx`<br>`src/components/Sidebar.tsx`<br>`src/lib/settings.test.ts`<br>`src/lib/settings.ts`<br>`src/lib/i18n.ja.ts`<br>`src/lib/i18n.ko.ts`<br>`src/lib/i18n.zh.ts` |
| A+C | Retained | `DESIGN.md`<br>`THIRD_PARTY_NOTICES.md`<br>`app/android/ovis-push/README.md`<br>`docs/guide.md`<br>`docs/herdr-core-layout.md` |
| A+C | Retained | `docs/native-app.md`<br>`docs/remote-pcs.md` |
| B | Restored | `src/components/AccountApprovalPrompt.css`<br>`src/components/AgentSetupCard.css`<br>`src/components/AgentsSettings.css`<br>`src/components/Droplet.css`<br>`src/components/FilesDialog.css` |
| B | Restored | `src/components/Machines.css`<br>`src/components/PromptCard.css`<br>`src/components/RowMenu.css`<br>`src/components/SettingsControls.css`<br>`src/components/SetupGuide.css` |
| B | Restored | `src/components/Sidebar.css`<br>`src/components/UsageSettings.css`<br>`src/components/VoiceInput.css` |
| C | Retained | `.github/workflows/remote-bundles.yml`<br>`AGENTS.md`<br>`scripts/build-remote-bundle.ts`<br>`server/remote-bundle.test.ts`<br>`server/remote-bundle.ts` |

Total inventoried: **284 upstream-owned paths** (282 modified and 2 deleted at the starting commit). The 148 originally added paths are fork-owned and do not collide with an upstream path; their feature families are described above.

## CI

`fork-ci.yml` runs on PRs, pushes to main and manual dispatch, on `ubuntu-24.04`. New runs cancel older runs for the ref. Independent jobs check types/generated types/themes/build, run four deterministic unit-file shards, and build/run fork browser regressions plus changed regression/QA scripts whose bytes differ from upstream. Changes are measured against the PR base or push's previous commit. Each job has a 10-minute timeout; **`Fork CI`** is the final, always-run gate and fails unless every job succeeds. Dependencies, Node and hosted Chromium follow upstream's pinned setup/cache paths. There are no integration/native/release jobs.

Expected warm-cache wall times (not GitHub measurements): typecheck/build **1-2 minutes**, each unit shard **1-3 minutes**, normal fork-only browser **1-3 minutes**, final gate **under 15 seconds**. The target is **2-3 minutes total**, not a guarantee for large diffs or cold Chromium installs. After filtering restored upstream copies, this migration PR selects **4 scripts**: `file-viewer-regression.ts`, `fork-features-regression.ts`, `fork-preferences-regression.ts` and `inbox-mode-demo-regression.ts`. None needs the external Docker SSH fixture. Inbox previously took 294 seconds, so this PR's browser job is more likely **5-7 minutes**, still subject to the 10-minute cap. No Copilot exclusion is present.

The fork unit jobs opt into upstream's `setup-ci` Rust PTY host. The private sign-in tests need it even though the unit jobs do not start a herdr session. `fork-unit-shard.ts` mirrors upstream's unit file boundary and keeps each file in an isolated process/group. `--shard k/4 --list` prints a dry-run JSON list. If upstream changes its test roots or integration exceptions, update this fork-owned adapter. `fork-browser.ts --list` previews selection. The job shallow-fetches upstream main by URL and compares changed scripts byte-for-byte with that fetched commit; scripts absent upstream and all `fork-*-regression.ts` scripts run. If fetching fails, it logs a warning and runs all changed scripts. Selected scripts missing from the serial list are registered only in the disposable CI checkout and the file is restored on success or failure. No upstream workflow was edited.

**Repository settings completed by the maintainer:** all upstream workflows are disabled, and main's sole required check is **`Fork CI`**, from the GitHub Actions app. `fork-full.yml` is manual-only and calls `./.github/workflows/ci.yml` via `workflow_call`; disabled workflows still run when called. Full checks are optional, not part of the gate. This implementation did not change repository settings.

To undo the settings change, deliberately re-enable upstream workflows (including release/deploy workflows), then replace the fork gate with the project's three upstream required checks. These commands are documentation only; they were not run:

```sh
for file in .github/workflows/*.yml; do
  case "$file" in .github/workflows/fork-*) continue ;; esac
  gh workflow enable "${file##*/}" --repo ricardofelixb/ovis
done
gh api --method PATCH repos/ricardofelixb/ovis/branches/main/protection/required_status_checks --input - <<'JSON'
{"checks":[{"context":"Fast checks","app_id":15368},{"context":"Integration and browser","app_id":15368},{"context":"Native Windows install","app_id":15368}]}
JSON
```

## Upstream sync (`211b76579`)

The merge brings in 161 upstream commits since `70c68e28`. Upstream [#4865](https://github.com/devswha/ovis/pull/4865) now verifies a renamed agent process with its launch token, so the fork's launch-proof helper and duplicate regression are gone. The Notes dependencies are retained on top of upstream's lockfile.

- Settings use upstream's typed readers and split settings pages. `SettingsDialog.tsx` keeps the Fork page, `paletteSettings.ts` its palette entry, and `SettingsAppearancePage.tsx` now mounts Follow Omarchy. The preferences, local migration and translations remain fork-owned.
- `ChatView.tsx` passes the fork's word fade and send motion into upstream's split `ChatTurn.tsx` and `ChatWork.tsx`; read-aloud and compact work still render there.
- `InboxList.tsx` keeps the fold, places and row-menu hooks; `PaneCanvas.tsx`, `PaneTerminal.tsx` and the Agents list retain the pane menu and friend marks. The new bring-pane menu uses the same agent friend. `App.tsx` keeps the workspace rail and the sidebar's Inbox entry follows resolved navigation; `Rail.css` covers the wide top safe-area strip. Phones still use Default even if Rail is stored.
- Browser fixtures now use upstream's shared demo build. The demo transport keeps its synthetic Hidden workspace last even after creation, like the herdr-core projection, so it does not shift workspace reorder indices. React fixture tests use the upstream DOM fixture instead of `react-test-renderer`; the fork's tab behavior stays in its own test.

Net upstream-file footprint vs `211b76579`, including deletions and existing hooks in each file:

| File | Lines added/removed | Fork integration |
| --- | --- | --- |
| `src/App.tsx` | +84/-81 | Fork app, hidden selection, inbox and rail mounts, sidebar and drawer hooks; the full-height office's header slot (`ForkOfficeHeaderSlot`) in the logo's place |
| `src/components/InboxList.tsx` | +36/-16 | Fork inbox rows, places, pictures, hold/menu hooks |
| `src/components/InboxRail.tsx` | +5/-2 | Back and place mounts |
| `src/components/Sidebar.tsx` | +39/-22 | Workspace tree helper rows and friend marks |
| `src/components/AgentSidebar.tsx` | +36/-27 | Roster and helper folding, friend and pane-menu hooks, Speak replies item and mark |
| `src/components/MachineSidebar.tsx` | +18/-19 | Workspace tree replaces redundant agent list; shared footer |
| `src/components/SettingsDialog.tsx` | +8/-2 | Fork page id, label, help text and page render |
| `src/components/SettingsAppearancePage.tsx` | +2/-0 | Omarchy row import and mount |
| `src/lib/settings.ts` | +63/-29 | Fork defaults/scope, reads, migration and Omarchy theme |
| `src/components/ChatView.tsx` | +54/-16 | Live turns, compact work and send presentation |
| `src/components/ChatTurn.tsx` | +14/-3 | Live words and read-aloud slots |
| `src/components/ChatWork.tsx` | +4/-8 | Compact work slot |
| `src/components/VoiceInput.tsx` | +1/-1 | `errorNote` exported for the office's talk mode |
| `src/components/Composer.tsx` | +31/-61 | Fork pill, model picker and voice integration |
| `src/components/PaneCanvas.tsx` | +6/-3 | Hide and friend hooks |
| `src/components/PaneTerminal.tsx` | +29/-8 | Voice, links, friend and input hooks |
| `server/core/terminals.ts` | +8/-0 | Conversation-live delivery to interested attached clients |
| `server/index.ts` | +13/-6 | Fork services and friend lookup |
| `server/push.ts` | +32/-10 | Friend icon, muted helper and widget digest hooks |
| `server/core/status.ts` | +13/-6 | Friend/mute options and widget lifecycle |

## Local validation

No push, PR, merge, deployment or native-device check was performed. All browser builds ran in `herdr-ci-runner:local`, as its normal user, with only a disposable snapshot and verification-artifact mount. The live checkout and services were not used.

### Scoped commands

The host client command (exit 0, 424 tests across 22 files):

```sh
TMPDIR=$HOME/.cache/ovis-tmp/fork-sep bun test src/fork src/lib/settings.test.ts src/lib/settings.hook.test.ts src/lib/i18n.test.ts src/lib/workBlocks.test.ts src/lib/composerStrip.test.ts src/lib/keyBar.test.ts src/lib/sidebarAgents.test.ts src/conventions.test.ts src/components/AgentSidebar.test.ts src/components/AgentSidebar.test.tsx src/components/ChatTurn.test.ts src/components/ChatView.stoppedTurn.test.ts src/components/TabStrip.appLayout.test.tsx src/components/PaneCanvas.appLayout.test.tsx src/components/AgentMark.test.tsx
```

The isolated CI-image server command (exit 0, 84 tests across 9 files):

```sh
bun run check run bun test --timeout 15000 server/pi-voice.test.ts server/pi-voice.contract.test.ts server/start-screen.test.ts server/start-screen.contract.test.ts server/speech.test.ts server/friends.test.ts server/route-envelope.contract.test.ts server/pull-requests.test.ts server/conventions.test.ts
```

The initial host attempt at the server command was refused by preflight (exit 1: `this needs herdr on PATH (or OVIS_HERDR_BIN)`); it ran no server tests. The same check wrapper was then used successfully in the image. No real herdr or hc session was substituted on the host.

At the initial separation checkpoint, `bun run check fast` and whole-project type checks were skipped under the implementer instructions. The explicitly authorized follow-up below records their later results. Native and full-suite checks were not run. The required browser preparation (`bun install --frozen-lockfile`, `bun run build`) ran successfully inside the image, not on the host.

### Fixture typecheck follow-up

The follow-up reproduced nine type errors with `TMPDIR=$HOME/.cache/ovis-tmp/fork-sep-type-fix bun run typecheck` (exit 1). Chat-presentation fixtures now include `ts: null`, menu fixtures include a Lucide `icon`, and the pinned legacy-settings type excludes newer fork fields without adding them to its runtime record. `speechVoice` remains because that field existed in the pinned version. No app behavior or setting default changed.

After these fixes:

- `TMPDIR=$HOME/.cache/ovis-tmp/fork-sep-type-fix bun run typecheck` exited 0.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-sep-type-fix bun test src/fork/chat/chatPresentation.test.ts src/fork/tabMenus.test.tsx src/lib/settings.test.ts src/lib/settings.hook.test.ts` exited 0, with 147 passing tests. `src/lib/settings.test.ts` is the only importer of the legacy fixture.
- One `bun run check fast` ran in `herdr-ci-runner:local`, using a `git ls-files` tar, `bun install --frozen-lockfile` and a committed disposable git snapshot, without using the live checkout. It exited 1 after passing workflow syntax, generated-file freshness, typecheck and build. Unit results were 17,434 pass, 11 fail, 57 skip across 985 files.
- The failures were three menu expectations in `src/components/Sidebar.appLayout.test.tsx`, which still expect the now-opt-in `pull-requests` item, and eight tests in `src/lib/useWorktreeBranches.hook.test.ts`, which throw `useSettings needs a SettingsProvider above it`. Each file was rerun alone in the image on both the corrected snapshot and the pre-fix commit `dbb90bb7`; all four commands exited 1 with the same 3/8 failure split. These pre-existing branch failures were reported, not changed in this fixture-only fix. No second full fast run was made.

Logs, the JSON report and the runnable `fast.sh` / `compare.sh` recipes are retained at `$HOME/.cache/ovis-verification/fork-sep-type-fix-e3cd58/`. The fast container used CPUs 0-3 because this Docker daemon exposes only CPUs 0-7; the initial request for CPUs 64-95 was rejected before a container or check started. Browser regressions were not rerun for these fixture-only edits.

### Review follow-up

All three subsequent findings were reproduced and addressed:

1. All eight original `src/lib/useWorktreeBranches.hook.test.ts` cases threw `useSettings needs a SettingsProvider above it`. The polling hook now takes an optional `persistBranches` argument instead of reading settings. Sidebar and CommandPalette pass the cache opt-in explicitly. The upstream polling tests remain unchanged, and `src/fork/worktreeBranches.hook.test.ts` verifies both cache settings without a provider.
2. Three sidebar menu tests still expected the opt-in action under default settings. Those cases now run with `pullRequests` both false and true, including locked agents, so close/delete assertions complete in both modes.
3. The preferences browser script checked only control presence. The new fork-features script actually plays/pauses/resumes/stops fixture speech, loads the desktop iframe and sends quality/keyboard updates, checks out and reopens a demo pull request without duplicating its worktree, and starts/mutes/unmutes/ends Pi voice. Fresh defaults expose none of these actions and make no feature service requests. Pi uses Chromium's fake microphone and a local protocol peer; this does not test OpenAI audio or contact a real PC.

Scoped checks:

- `TMPDIR=$HOME/.cache/ovis-tmp/fork-review-e3cd58 bun test src/lib/useWorktreeBranches.hook.test.ts src/fork/worktreeBranches.hook.test.ts src/components/Sidebar.appLayout.test.tsx src/components/CommandPalette.appLayout.test.tsx src/fork/branchStorage.test.ts src/conventions.test.ts` exited 0: **55 passed**.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-review-e3cd58 bun test scripts/ci-browser-parallel.test.ts` exited 0: **12 passed**.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-review-e3cd58 bun node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict --noUncheckedIndexedAccess --noUnusedLocals --skipLibCheck --module ESNext --moduleResolution Bundler --target ES2022 --resolveJsonModule --allowImportingTsExtensions --types bun scripts/fork-features-regression.ts` exited 0. The first invocation needed TypeScript's `--ignoreConfig` flag; the second exposed Bun's extra fetch type member, resolved with the same browser-fetch cast as the existing demo transport.
- `bash -n scripts/ci-browser.sh` and `git diff --check` exited 0.
- A `git ls-files` tar ran as the image's `runner` user in `herdr-ci-runner:local`, with `--entrypoint bash`, CPUs 0-3, a locked install, a disposable git snapshot and `bun run build`. `BROWSER_SCRIPTS=scripts/fork-features-regression.ts,scripts/fork-preferences-regression.ts,scripts/sidebar-branch-line-demo-regression.ts,scripts/sidebar-machine-layout-demo-regression.ts,scripts/palette-machines-demo-regression.ts BROWSER_WORKERS=4 BROWSER_RETRY=0 bun scripts/ci-browser-parallel.ts` exited 0: **5/5 passed**, with no retries. Preparation and all scripts exited 0. Only browser-only type annotations and this record changed after the snapshot.

Recipes, unit logs, browser summary and per-script logs are retained in `$HOME/.cache/ovis-verification/fork-review-e3cd58/`. The temporary root and container were removed after verification. Full fast, whole-project typecheck, integration/native checks and another merge dry run were not repeated for this scoped review follow-up. No live build, service, real session, push or deployment was used.

### Fork CI follow-up

- `TMPDIR=$HOME/.cache/ovis-tmp/fork-ci-e3cd58 bun test scripts/fork-unit-shard.test.ts scripts/fork-browser.test.ts scripts/ci-setup.test.ts scripts/light-runner-workflow.test.ts scripts/workflow-needs.test.ts scripts/ci-browser.test.ts scripts/ci-browser-parallel.test.ts` exited 0: **72 passed** after the upstream-copy filter was added. Initial test-only commits failed with missing-module/export errors; the unit runner also reproduced an incorrectly accepted empty test file before its output check was added.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-ci-e3cd58 bun node_modules/typescript/bin/tsc --ignoreConfig --noEmit --strict --noUncheckedIndexedAccess --noUnusedLocals --skipLibCheck --module ESNext --moduleResolution Bundler --target ES2022 --resolveJsonModule --allowImportingTsExtensions --types bun scripts/fork-unit-shard.ts scripts/fork-unit-shard.test.ts scripts/fork-browser.ts scripts/fork-browser.test.ts` exited 0.
- Actionlint 1.7.12, downloaded and SHA-256 verified, validated `.github/workflows/fork-ci.yml` and `.github/workflows/fork-full.yml`, exit 0. The release archive's SHA-256 was `8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8`.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-ci-e3cd58 bun scripts/fork-unit-shard.ts --shard k/4 --list` exited 0 for each `k` in 1, 2, 3, 4. Comparing the concatenated lists with `selectUnitFiles()` proved **988 files, 247 per shard, 988 unique**, with Copilot included. The actual four full shards were not run locally.
- The isolated CI image installed/built successfully, then `bun run check run -- bun scripts/fork-browser.ts` exited 0 with manual-dispatch selection: **2/2 passed in 22.7 seconds**, including cleanup. The separate earlier review batch passed 5/5. The initial PR selector returned 71 scripts. After the requested upstream-copy filter, the final dry run returned the four scripts listed in the CI section; that whole list was not rerun. The job uses `git fetch --depth=1 https://github.com/devswha/ovis.git main`. Host validation used a full `git fetch --no-tags https://github.com/devswha/ovis.git main` to avoid changing the worktrees' shared shallow boundary, then `FORK_BROWSER_EVENT=pull_request FORK_BROWSER_BASE=$(git rev-parse origin/main) FORK_BROWSER_UPSTREAM=$(git rev-parse FETCH_HEAD) bun scripts/fork-browser.ts --list`, exit 0. The fetched upstream commit was `b969ea870244eb83526c5c0644b69aa11c7959db`.
- The initial `HERDR_TEST_MODE=unit bun test server/copilot.test.ts` in the image exited 1, **132 pass / 1 fail**: `keeps a logged binding when only the log's timestamps change` at line 740. The same command on a fresh snapshot of pre-CI commit `081b5562` exited 1 with the same assertion and counts. Copilot was not excluded. The observed-size truncation fix below resolves this blocker.
- `git diff --exit-code 081b5562 -- .github/workflows ':(exclude).github/workflows/fork-*.yml'` and `git diff --check` exited 0: upstream workflow files are unchanged by this follow-up.

The container recipe's aggregate exit was 1 solely because of the explicitly checked Copilot failure; the browser/check-wrapper exit was 0. Logs, scripts and exact validation commands are retained in `$HOME/.cache/ovis-verification/fork-ci-e3cd58/`. No full fast/typecheck, integration/native suite, upstream workflow, repository setting or deployment was run/changed in this CI follow-up.

### Copilot truncation follow-up

The existing timestamp-refresh regression failed before the fix, **132 pass / 1 fail**. A partial append raises `observedSize` without advancing the complete-line checkpoint. Truncating back to that checkpoint inside one filesystem timestamp tick leaves mtime/ctime unchanged. The change detector now compares the file size against both checkpoint sizes, so the next scan creates a fresh generation. The test is unchanged and Copilot remains in Fork CI.

- `TMPDIR=$HOME/.cache/ovis-tmp/fork-copilot-fix bun test server/copilot.test.ts` exited 1 before the fix and 0 on each of three runs afterwards: **133 passed each**.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-copilot-fix bun scripts/fork-unit-shard.ts --shard k/4 --list` exited 0 for each `k` in 1, 2, 3, 4. The concatenated lists exactly match the unit file list: **988 unique files, 247 per shard, Copilot included exactly once in shard 4**.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-copilot-fix bun test scripts/fork-unit-shard.test.ts server/conventions.test.ts` exited 0: **25 passed**.
- `TMPDIR=$HOME/.cache/ovis-tmp/fork-copilot-fix bun test src/lib/useWorktreeBranches.hook.test.ts src/components/Sidebar.appLayout.test.tsx` exited 0: **23 passed**, reconfirming the two earlier review fixes. The browser coverage results above remain unchanged.
- `git diff --check` exited 0. Self-audit checked the new invalidation path, security, performance and clarity. No new test, setting, dependency or generated file was needed.

Exact commands and logs are retained in `$HOME/.cache/ovis-verification/fork-copilot-fix/`. Full fast, full unit shards, browser builds, whole-project typecheck, integration/native suites and another merge dry run were not repeated for this two-file fix. The full Fork CI will run on the PR after review.

### Browser commands and results

All batches used the same container recipe:

```sh
mkdir -p "$HOME/.cache/ovis-tmp/fork-sep"
git ls-files -z | tar --null -T - -cf "$HOME/.cache/ovis-tmp/fork-sep/snapshot.tar"
docker run --entrypoint bash -v "$HOME/.cache/ovis-tmp/fork-sep:/input" herdr-ci-runner:local /input/<batch>.sh
```

Inside the container each batch unpacks the tar, installs from the lockfile, initializes a disposable git snapshot, builds, then runs:

```sh
BROWSER_SCRIPTS=<comma-separated scripts> BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/<batch>-results bun scripts/ci-browser-parallel.ts
```

The standalone QA scripts not present in upstream's serial list were registered only in the disposable snapshot. The initial keyboard batch hit that selector guard (exit 1: `Not in scripts/ci-browser.sh: scripts/keyboard-viewport-demo-regression.ts`), then was rerun with the same temporary registration. The SSH-profile QA was not run: it requires its external SSH fixture.

| Batch | Exact inner selector / command | Exit and result |
| --- | --- | --- |
| Restored upstream scripts and feature regressions | `BROWSER_SCRIPTS="$(grep -v herdr-profiles-ssh-qa /input/restored-scripts.txt \| paste -sd, -),scripts/fork-preferences-regression.ts,scripts/chat-size-regression.ts,scripts/composer-fit-demo-regression.ts,scripts/header-context-demo-regression.ts,scripts/chat-tool-paths-demo-regression.ts,scripts/chat-working-line-demo-regression.ts" BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/restored-results bun scripts/ci-browser-parallel.ts` | 1: 59/68 passed; failures were either fixed and rerun below or reproduced on the starting commit. |
| Default ordering, send-follow and key bar | `BROWSER_SCRIPTS=scripts/sidebar-filter-demo-regression.ts,scripts/chat-local-send-follow-demo-regression.ts,scripts/fork-preferences-regression.ts,scripts/key-bar-customization-demo-regression.ts BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/defaults-final-results bun scripts/ci-browser-parallel.ts` | 0: 4/4 passed. |
| Baseline comparison, current result | `BROWSER_SCRIPTS=scripts/agent-skill-menu-demo-regression.ts,scripts/inbox-mode-demo-regression.ts,scripts/machines-browser-qa.ts,scripts/pane-lifetime-regression.ts,scripts/sidebar-activity-demo-regression.ts,scripts/sidebar-peek-demo-regression.ts,scripts/ui-regression.ts,scripts/update-browser-qa.ts BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/current-final-results bun scripts/ci-browser-parallel.ts` | 1: sidebar activity passed; pane/menu, skill helper and keyboard-hook regressions were fixed afterwards. |
| Baseline comparison, `da5afc54` | Same eight-script selector with `CHECK_DIR=/input/base-final-results`, unpacking a tar of `da5afc54`, not the worktree | 1: 4/8 passed; the same four unrelated failures below. |
| Final pane/menu and restored helpers | `BROWSER_SCRIPTS=scripts/pane-lifetime-regression.ts,scripts/agent-skill-menu-demo-regression.ts,scripts/composer-fit-demo-regression.ts,scripts/fork-preferences-regression.ts BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/last-results bun scripts/ci-browser-parallel.ts` | 0: 4/4 passed. |
| Final keyboard/defaults | `BROWSER_SCRIPTS=scripts/inbox-mode-demo-regression.ts,scripts/phone-glass-header-demo-regression.ts,scripts/keyboard-viewport-demo-regression.ts,scripts/fork-preferences-regression.ts BROWSER_WORKERS=4 BROWSER_RETRY=0 CHECK_DIR=/input/keyboard-results bun scripts/ci-browser-parallel.ts` | 0: 4/4 passed (inbox 294.3s, phone header 18.6s, viewport 9.0s, fork preferences 15.8s). |

Red/green checks caught and fixed the default key bar, context strip, accepted-send following, sidebar tab-name ordering and live refresh, compact tab menus, a remaining fork-only skill-menu helper, and keyboard-aware cramped sizing. For the latter, a filtered copy of the original inbox test reproduced `{"short":52,"controls":[]}`; changing only the cramped hook to upstream's media-query hook passed. Replacing ChatView or ChatTimeline alone did not. The normal default now uses the upstream hook; migrated devices retain the old keyboard-aware hook. The fork regression checks both sides of a focused 900px-to-650px keyboard resize, not just the settings flag.

Four browser checks remain blocked independently of this refactor. The same eight-script command was run against `da5afc54`; no unrelated fixes or weakened assertions were added:

| Check | Starting commit and current failure |
| --- | --- |
| `scripts/machines-browser-qa.ts` | `TypeError: path must be a string or a file descriptor`, `ERR_INVALID_ARG_TYPE`, at the standalone fixture-path setup. |
| `scripts/update-browser-qa.ts` | `Updated process never became active`. |
| `scripts/ui-regression.ts` | `Start uses the folder Browse is showing`: `~/ci-tmp/.../made-here` versus `/home/runner/ci-tmp/.../made-here`. |
| `scripts/sidebar-peek-demo-regression.ts` | `hover: Timeout 30000ms exceeded` on `.agent-list .agent-item[data-pane="w1C:p1"] .agent-select`, which is not visible. |

Validation artifacts, the runnable container scripts, and `check-command-history.md` (the exact check/preparation commands and their tool exit codes, including red checks) are retained outside the temporary test root at `$HOME/.cache/ovis-verification/fork-sep-e3cd58/`. The temporary test root is removed after verification. The report is evidence of scoped checks, not a claim that the full suite is green.

### Merge dry run

`git merge --no-commit --no-ff upstream/main` exited **0**, with no conflicts, against upstream `0a91d1438b1979ac6bb9c5bd7705e60542ad47a1`. `git merge --abort` exited **0** and restored the job branch; nothing was merged or pushed. `git diff --check` exited **0**. Generated files, tracked `.rej` files and fixture recordings have no diff from `da5afc54`.

### Self-audit

- Correctness: checked upstream defaults, migration precedence, explicit false/reset values, hook ordering, route fallthrough and WebSocket upgrades. Restored-file inventory was checked byte-for-byte.
- Security: no new dependencies or credentials. Authentication, origin and observe guards retain their route order; device revocation still closes screen/voice sockets. UI preferences are not access controls. No automatic input, focus or takeover was introduced.
- Performance: fork listeners/polling are disabled with their features. No new transcript rebuild, PTY ownership or cache was added.
- Clarity/scope: small compatibility facades are intentional; moved large modules were not gratuitously rewritten. Pure helpers and optional controls have focused unit or browser coverage. No Bigpowers plan/state files were created. The skill's spec-output and project-wide-check requirements are superseded by this task's explicit instructions.
- CI follow-up: read-only token permissions, pinned actions, no persisted checkout credentials or new dependencies. Shards preserve per-file process isolation and failure exits. Browser selection tests cover PR/push bases, upstream byte comparisons, missing scripts, fetch fallback and restoration of temporary registration. Copilot remains visible; it was not removed to make the gate green.
- The tempting shortcut was to treat all failed browsers as baseline failures. The baseline comparison instead identified the new menu/helper/keyboard failures, which were fixed; only the four reproduced failures above remain blocked.
