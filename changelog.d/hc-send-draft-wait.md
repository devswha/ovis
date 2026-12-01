### Fixed
- A chat message to a pane on herdr-core 0.1.20 or newer no longer fails after 10 seconds while text
  typed in that terminal is still unsent, only to be typed there later. Ovis now waits while
  herdr-core holds the message (it goes once you send or clear that text there, or after
  herdr-core's own limit). If herdr-core holds it longer than 70 seconds, Ovis cancels it, so
  nothing is typed later, and says to send or clear the text in the terminal first.
