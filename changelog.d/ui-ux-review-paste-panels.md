### Added
- Changes and diff viewers now offer a **Hide test files** toggle and per-file **Viewed**
  checkboxes (automatically resetting when a file's diff changes).
- Pasting long text (25+ lines or 1,500+ characters) into the chat composer now attaches it as a
  `.txt` file chip with a one-click **Paste as text** undo action.
- Recently closed file, diff, and web panels can now be restored with `Cmd/Ctrl+Shift+T`, from the
  command palette (**Reopen closed panel**), or from the Files header.
- Desktop app updates ready while agents are working now offer **Install when work finishes** to
  restart automatically once all agents settle idle.

### Fixed
- Stale OS notifications and in-app blocked droplets now automatically dismiss when a waiting pane
  is answered on another device or opened locally.
- On Linux desktop sessions without a StatusNotifier system tray host, closing the Electron window
  now quits cleanly instead of hiding into an unreachable background state.
