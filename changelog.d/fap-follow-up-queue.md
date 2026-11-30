### Added
- An agent's message to its child while the child's turn runs no longer fails as busy: as the FAP
  spec says for `delivery: auto` and `follow_up`, it waits behind that turn and goes when the turn
  ends, oldest first, up to eight per child. Its receipt and watch name the queued turn from the
  start.
