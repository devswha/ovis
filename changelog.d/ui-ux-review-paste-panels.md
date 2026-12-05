### Added
- Changes and diff viewers now offer a **Hide test files** toggle and per-file **Viewed**
  checkboxes (automatically resetting when a file's diff changes).
- Pasting long text (25+ lines or 1,500+ characters) into the chat composer now attaches it as a
  `.txt` file chip with a one-click **Paste as text** undo action.
- Recently closed file, diff, and web panels can now be restored with `Cmd/Ctrl+Shift+T`, from the
  command palette (**Reopen closed panel**), or from the Files header.
- Desktop app updates ready while agents are working now offer **Install when work finishes** to
  restart automatically once all agents settle idle.
- Composer image attachments can now be clicked to preview in the lightbox before sending, and
  multi-image lightbox views include a bottom thumbnail filmstrip and click-outside-to-close backdrop.

### Changed
- Chat work blocks now stay folded by default while running or waiting behind an approval card
  (with a scroll cap when expanded manually), tool-returned images surface cleanly below folded work
  lines, and multi-image turns arrange into a compact collage grid.
- Removed distracting horizontal divider rules inside the composer and under editorial `##` headings,
  softened Markdown tables and rules, and replaced the pulsing background-wait bar with a calm
  non-blocking **Ready for input** status indicator.
- Streaming chat replies now split settled Markdown paragraphs into cached blocks with subtle fade-in
  arrival, bounded progressive reveal for coarse block updates, and faster 250ms live refresh.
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
