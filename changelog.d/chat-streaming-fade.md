### Added
- Streaming Markdown blocks now fade in smoothly with a zero-layout-shift CSS opacity transition (`data-streaming` + `@starting-style`), suppressing duplicate fade-ins when switching back to an already-seen stream via a bounded fixed-size fingerprint set.
- Freshly arrived settled answers, background task results, notices, and teammate deliveries on an already-loaded pane fade in softly with a one-shot opacity animation (`data-fresh`), disabled under `prefers-reduced-motion: reduce`.
