/**
 * A pane's `agent_session.source` when the session is only the one last seen on its screen (herdr-core, an OpenCode
 * session without a title, at rest): Chat reads it and says so, and nothing is sent to it, as the terminal may show
 * another session by now (#5423). Kept apart from protocol.ts so the browser can import the value (that module reads
 * the environment at load).
 */
export const OPENCODE_LAST_SEEN_SOURCE = "ovis:opencode-last-seen";
