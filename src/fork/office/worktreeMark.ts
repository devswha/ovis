/**
 * The agent mark a sidebar row draws. With Pixel office chosen, a linked worktree row drops its agent's pet
 * so the row falls back to upstream's branch icon and reads as a worktree, not an agent row; plain workspace
 * rows keep theirs. With Default, upstream's mark stays.
 */
export const forkWorktreeMark = (mark: string | null, office: boolean, linked: boolean): string | null =>
  office && linked ? null : mark;
