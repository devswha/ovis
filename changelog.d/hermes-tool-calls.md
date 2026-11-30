### Fixed
- A Hermes conversation shows each call of a batched `tool_call` (Hermes' bridge to the tools it
  loads when called, such as `todo_list`) as its own tool row with its name, summary and result, where
  it showed a stack of rows named `tool_call`.
