### Fixed
- Saving a reply comment now clears its draft across open browser windows and closes another
  still-open form for the same quote that holds a copy of it, preventing stale drafts and duplicate
  comments; a form with other words typed in it stays open.
- High-contrast mode (`prefers-contrast: more`) now strengthens borders across all built-in themes
  and palettes instead of only Amber.
- Hovering or pressing an inactive Chat/Terminal switch option on narrow viewports (768px and
  below) now stays inside the switch track while keeping its 44px touch target.
- A split pane title's keyboard focus ring is no longer clipped by its container while long titles
  still truncate on a single line with an ellipsis.
