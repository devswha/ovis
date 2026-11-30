/**
 * The agent mark a sidebar row draws. With Friends or Pixel office chosen, a linked worktree row drops its
 * agent's friend or pet so the row falls back to upstream's branch icon and reads as a worktree, not an
 * agent row; plain workspace rows keep theirs. With Default, upstream's mark stays.
 */
export const forkWorktreeMark = (mark: string | null, faces: boolean, linked: boolean): string | null =>
  faces && linked ? null : mark;
