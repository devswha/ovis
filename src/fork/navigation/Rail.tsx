import { FolderTree, GitPullRequest, Notebook, Settings, type LucideIcon } from "lucide-react";

import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { setPlace, usePlace } from "./place.ts";
import "./Rail.css";

function PlaceButton({ label, icon: Icon, current, footer, onClick }: { label: string; icon: LucideIcon; current?: boolean; footer?: boolean; onClick(): void }) {
  return <button type="button" className={footer ? "btn btn-ghost sidebar-footer-action fork-place-button" : "icon-button fork-place-button"} aria-label={label} title={label}
    aria-current={current ? "page" : undefined} onClick={onClick}><Icon aria-hidden="true" /></button>;
}

export function ForkPlaceButtons({ footer = false, wide = false }: { footer?: boolean; wide?: boolean }) {
  const { settings } = useSettings();
  const place = usePlace();
  const t = useT();
  if (footer && wide && settings.navigation === "rail") return null;
  return <>
    {settings.pullRequests && <PlaceButton footer={footer} label={t("Pull requests")} icon={GitPullRequest} current={place === "github"} onClick={() => setPlace("github")} />}
    {settings.notes && <PlaceButton footer={footer} label={t("Notes")} icon={Notebook} current={place === "notes"} onClick={() => setPlace("notes")} />}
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
