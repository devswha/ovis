### Added
- Changes and diff viewers now offer a **Hide test files** toggle and per-file **Viewed**
  checkboxes (automatically resetting when a file's diff changes).
- Pasting long text (25+ lines or 1,500+ characters) into the chat composer now attaches it as a
  `.txt` file chip with a one-click **Paste as text** undo action.
- Recently closed file, diff, and web panels can now be restored with `Cmd/Ctrl+Shift+T`, from the
  command palette (**Reopen closed panel**), or from the Files header.
- Composer image attachments can now be clicked to preview in the lightbox before sending, and
  multi-image lightbox views include a bottom thumbnail filmstrip and click-outside-to-close backdrop.
- Added a per-device **Working indicator** preset setting under **Settings → Appearance → More →
  Chat** (`Wool`, `Spark`, `Minimal`, and `Dot`) with a live inline preview.

### Changed
- Chat work blocks now stay folded by default while running or waiting behind an approval card
  (with a scroll cap when expanded manually), tool-returned images surface inline at comfortable
  chat-media scale below folded work lines instead of cramped header thumbnails, and user/work
  multi-image turns arrange into clean readable grids.
- Removed distracting horizontal divider rules inside the composer and under editorial `##` headings,
  softened Markdown tables and rules, and moved background-task status cleanly into the composer
  pill (color-coded by working, blocked, and quiet background states) instead of displaying a
  blocking-looking bar above the input box.
- Replaced boxed in-chat background-task result cards and full-width notice dividers with quiet
  frameless work-log rows featuring kind-specific icons (command, subagent, notice, failure),
  cleaned 1-line outcome previews, non-zero exit code chips, preserved completion timestamps,
  monospace file-linked command output with copy buttons, smooth animated expansion, one-shot
  arrival fades, and multi-task pass/fail batch rollups.
- Upgraded live `Working…` and sidebar/task activity indicators with a default billowing cloud-like
  Ovis `Wool` puff (plus `Spark`, `Minimal`, and `Dot` presets), a calm GPU shimmer sweep, a shared
  zero-rerender 1s elapsed clock across work headers, activity lines, and the background tasks
  popover, smooth breathing/spinner curves with synchronized sidebar phase, and calm opacity-only
  aliveness under `prefers-reduced-motion: reduce`.
- Streaming chat replies now push coalesced real-time `conversation-delta` WebSocket frames from
  ACP sessions, Codex app-server threads, and OpenCode SSE streams into a zero-flicker live preview
  overlay, split settled Markdown blocks with subtle fade-in arrival, apply a zero-latency 180ms
  opacity fade-in to newly arrived one-shot JSONL answers (without artificial typing delay), and
  refresh live turns every 250ms.
- Improved UI rendering and typing responsiveness by removing ancestor `:has()` layout thrash above
  the chat timeline, adding height-bucketed list types, pausing off-screen CSS animations, batching
  resize observers and pane-status bursts, scoping draft-store updates, caching KaTeX formulas, and
  preloading lazy overlays.

### Fixed
- Aligned the left sidebar and Settings subscription usage meters, globally centered agent icons
  across menus and headers, removed stray left indentation on the Settings Markdown sample heading,
  and aligned folder counts beside Viewed checkboxes in Changes.
- Stale OS notifications and in-app blocked droplets now automatically dismiss when a waiting pane
  is answered on another device or opened locally.
- On Linux desktop sessions without a StatusNotifier system tray host, closing the Electron window
  now quits cleanly instead of hiding into an unreachable background state.
