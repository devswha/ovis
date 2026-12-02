### Changed
- The message box shows a pasted, picked or dropped image as `[Image #N]` where it went in, instead of
  the uploaded file's path, as Claude Code's prompt does, numbered as the sent message numbers it.
  The agent still receives the path, and a saved draft keeps it across a reload. Editing a label so it
  no longer reads `[Image #N]` takes its image out of the message, and Remove on the image takes its
  label out of the text.
