### Changed
- An installed Ovis now runs as two processes instead of three: one small native launcher
  (`ovis-launcher`) replaces the two Bun helpers that kept the server running, saving about 66 MB of
  memory per PC. It starts the server, restarts it after a crash or a runtime switch, and puts in an
  update or rolls it back, as before; the server itself checks for and builds updates. Where the
  launcher is missing or does not start, Ovis starts the way it did before.

### Added
- Ovis starts its server again by itself when it crashes (waiting a little longer each time, and
  giving up after five crashes in ten minutes), instead of staying down until the next start.
