### Changed
- A terminal open on a herdr-core PC no longer makes the server read the whole session several times a
  second for a scroll position herdr-core does not keep: the scroll bar's poll is answered at once and
  slows to every 2 s while output scrolls, so Ovis and herdr-core use less CPU with terminals open.
