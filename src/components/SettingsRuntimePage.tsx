import type { ComponentProps } from "react";
import { Box, Monitor, SquareTerminal } from "lucide-react";

import { useT } from "../lib/i18n.ts";
import type { Machine } from "../../shared/machines.ts";
import { RuntimeFacts } from "./SettingsAboutPage.tsx";
import { STATE_WORD } from "./MachineSidebar.tsx";
import { SettingsBare, SettingsGroup, SettingsRow } from "./SettingsControls.tsx";

/**
 * Settings → Runtime: which terminal runtime this PC's Ovis serves (herdr TUI or herdr-core) and the switch between
 * them, a line on what each one is, then the runtime each other PC reported, read only
 */
export function RuntimePage({ machines, ...facts }: ComponentProps<typeof RuntimeFacts> & { machines: readonly Machine[] }) {
  const t = useT();
  const others = machines.filter((machine) => machine.kind !== "local");
  return <>
    <SettingsBare.Provider value="rows"><RuntimeFacts {...facts} /></SettingsBare.Provider>
    <SettingsGroup section="runtime-kinds">
      <SettingsRow icon={SquareTerminal} label="herdr TUI" description={t("herdr's own terminal app: Ovis shows the terminals it runs.")}>{null}</SettingsRow>
      <SettingsRow icon={Box} label="herdr-core" description={t("The Herdr app's core: terminals run with no herdr window open.")}>{null}</SettingsRow>
    </SettingsGroup>
    {others.length > 0 && <SettingsBare.Provider value="rows"><SettingsGroup title={t("Other PCs")} section="runtime-pcs">
      {others.map((machine) => (
        <SettingsRow key={machine.id} icon={Monitor} label={machine.name}>
          <span className="settings-fact">{machine.state === "connected"
            ? [machine.runtime === "herdr-core" ? "herdr-core" : "herdr TUI", machine.herdr?.version].filter(Boolean).join(" ")
            : t(STATE_WORD[machine.state])}</span>
        </SettingsRow>
      ))}
    </SettingsGroup></SettingsBare.Provider>}
  </>;
}
