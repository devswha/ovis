import { useEffect, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { usePhoneSheetBack } from "../../lib/sheetHistory.ts";
import { ForkGithubPane, GithubInbox, type ViewProps } from "../github/GithubInbox.tsx";
import { NotesInbox, NotesPane } from "../notes/NotesInbox.tsx";
import { ForkPlaceButtons } from "./Rail.tsx";
import { closePlace, usePlace } from "./place.ts";

/** Notes and Pull requests share the workspace drawer's list slot. */
export function ForkPlaceSection({ children, drawerOpen, ...props }: ViewProps & { drawerOpen: boolean; children: ReactNode }) {
  const { settings } = useSettings();
  const place = usePlace();
  const t = useT();
  const current = (place === "github" && settings.pullRequests) || (place === "notes" && settings.notes);
  const shown = current && (props.wide || drawerOpen);
  usePhoneSheetBack(closePlace, shown && !props.wide, true);
  useEffect(() => { if (!props.wide && !drawerOpen) closePlace(); }, [props.wide, drawerOpen]);
  if (shown) return <div className="fork-github-slot">
    {props.wide && settings.navigation !== "rail" && <button type="button" className="icon-button fork-place-button" aria-label={t("Workspace list")} title={t("Workspace list")} onClick={closePlace}><ArrowLeft aria-hidden="true" /></button>}
    {place === "github" ? <GithubInbox {...props} /> : <NotesInbox wide={props.wide} watching={props.watching} />}
  </div>;
  return <>
    {(!props.wide || settings.navigation !== "rail") && (settings.pullRequests || settings.notes) && <div className="fork-place-buttons"><ForkPlaceButtons /></div>}
    {children}
  </>;
}

/** The page beside the wide list, or a linked pull request over the phone's chat. */
export function ForkPlacePane(props: ViewProps & { onOpenList(): void }) {
  const { settings } = useSettings();
  const current = usePlace();
  return <>
    <ForkGithubPane {...props} />
    {settings.notes && props.wide && current === "notes" && <NotesPane watching={props.watching} />}
  </>;
}
