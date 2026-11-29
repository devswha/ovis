import type { ComponentProps } from "react";
import { Box, SquareTerminal } from "lucide-react";

import { useT } from "../lib/i18n.ts";
import { RuntimeFacts } from "./SettingsAboutPage.tsx";
import { SettingsBare, SettingsGroup, SettingsRow } from "./SettingsControls.tsx";

/**
 * Settings → Runtime, as T3 Code's "This app": this PC's terminal runtime (herdr TUI or herdr-core) with its switch, and
 * a line on each. How this PC is reached and the other PCs are Environments' (DevicesPage).
 */
export function ThisPcRuntime(facts: ComponentProps<typeof RuntimeFacts>) {
  const t = useT();
  return <>
    <SettingsBare.Provider value="rows"><RuntimeFacts {...facts} title={t("This PC")} /></SettingsBare.Provider>
    <SettingsGroup section="runtime-kinds">
      <SettingsRow icon={SquareTerminal} label="herdr TUI" description={t("herdr's own terminal app: Ovis shows the terminals it runs.")}>{null}</SettingsRow>
      <SettingsRow icon={Box} label="herdr-core" description={t("The Herdr app's core: terminals run with no herdr window open.")}><span className="settings-fact">{t("Default")}</span></SettingsRow>
    </SettingsGroup>
  </>;
}
