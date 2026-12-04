### Fixed
- A herdr-core terminal you alone are watching no longer ends with "output stalled" and a Reconnect
  button when the link freezes for a few seconds during a burst of output, or the phone is put away
  mid-burst: the PC waits for the device for up to a minute, and herdr-core paints the current
  screen again when it reads on. A device that holds back another device watching the same pane is
  still disconnected as before.
