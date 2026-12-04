import { FolderTree, GitPullRequest, Notebook, Settings, type LucideIcon } from "lucide-react";

import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { setPlace, usePlace } from "./place.ts";
import "./Rail.css";

function PlaceButton({ label, icon: Icon, current, onClick }: { label: string; icon: LucideIcon; current?: boolean; onClick(): void }) {
  return <button type="button" className="icon-button fork-place-button" aria-label={label} title={label}
    aria-current={current ? "page" : undefined} onClick={onClick}><Icon aria-hidden="true" /></button>;
}

export function ForkPlaceButtons() {
  const { settings } = useSettings();
  const place = usePlace();
  const t = useT();
  return <>
    {settings.pullRequests && <PlaceButton label={t("Pull requests")} icon={GitPullRequest} current={place === "github"} onClick={() => setPlace("github")} />}
    {settings.notes && <PlaceButton label={t("Notes")} icon={Notebook} current={place === "notes"} onClick={() => setPlace("notes")} />}
  </>;
}

export function ForkWorkspaceRail({ onSettings }: { onSettings(): void }) {
  const { settings } = useSettings();
  const place = usePlace();
  const t = useT();
  if (settings.navigation !== "rail") return null;
  return <nav className="fork-rail" aria-label={t("Navigation|fork")}>
    <PlaceButton label={t("Workspace list")} icon={FolderTree} current={place === "workspaces"} onClick={() => setPlace("workspaces")} />
    <ForkPlaceButtons />
    <div className="fork-rail-foot"><PlaceButton label={t("Settings")} icon={Settings} onClick={onSettings} /></div>
  </nav>;
}
