import { useEffect, useState } from "react";
import { FolderGit2 } from "lucide-react";
import { FRIENDS, type Friend, type FriendRepos } from "../../../shared/friends.ts";
import { SettingsRow } from "../../components/SettingsControls.tsx";
import { useT } from "../../lib/i18n.ts";
import { AgentFriend } from "./AgentFriend.tsx";
import { refreshFriends } from "./friends.ts";
import "./repo-friends.css";

/**
 * Settings → Fork → Agents: each repository's friend (server/fork/friends.ts), which every workspace,
 * worktree and agent of it wears on every PC. Choosing one keeps it; a new repository still gets one.
 */
export function RepoFriendsRows() {
  const t = useT();
  const [repos, setRepos] = useState<Record<string, Friend> | null>(null);
  useEffect(() => {
    let live = true;
    void fetch("/api/friends/repos").then(async (response) => {
      if (live && response.ok) setRepos(((await response.json()) as FriendRepos).repos);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (repos === null) return null;
  const choose = (repo: string, friend: Friend) => {
    setRepos({ ...repos, [repo]: friend });
    void fetch("/api/friends/repos", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo, friend }) })
      .then(async (response) => {
        if (!response.ok) return;
        setRepos(((await response.json()) as FriendRepos).repos);
        refreshFriends();
      }).catch(() => {});
  };
  const names = Object.keys(repos).sort((a, b) => a.localeCompare(b));
  return <SettingsRow icon={FolderGit2} label={t("Repository friends")} description={names.length === 0 ? t("A repository gets its friend when one of its agents first shows.") : t("Each repository's agents wear its friend on every PC.")} wide>
    <div className="repo-friends-list">
      {names.map((repo) => <div key={repo} className="repo-friends-line">
        <span className="repo-friends-name" title={repo}>{repo}</span>
        <div className="repo-friends" role="radiogroup" aria-label={t("Friend of {repo}", { repo })}>
          {FRIENDS.map((friend) => <button key={friend} type="button" role="radio" className="repo-friend" aria-checked={repos[repo] === friend} aria-label={friend} title={friend} onClick={() => choose(repo, friend)}>
            <AgentFriend friend={friend} />
          </button>)}
        </div>
      </div>)}
    </div>
  </SettingsRow>;
}
