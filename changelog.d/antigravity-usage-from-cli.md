### Changed
- Plan limits read Antigravity's quota from its own CLI (`agy --print /usage`) only. Ovis no longer
  reads Antigravity's sign-in from the keyring or its token file, nor asks Google's quota service
  with it, as Antigravity's terms let only its own CLI use that sign-in. Its limits are no longer
  named by the account's email, and Linux no longer needs `secret-tool` for them.
