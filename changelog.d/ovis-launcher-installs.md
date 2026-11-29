### Added
- Releases now ship the Ovis launcher (`ovis-launcher`, also for Windows) with its own signed
  companion manifest, and `install.sh`, `install.ps1` and the herdr plugin's server install put a
  verified copy beside the server. A launcher that is missing or fails any check is left out on its
  own; the server, Rust PTY host and ACP keeper install as before.
