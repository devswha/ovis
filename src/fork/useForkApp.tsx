import { useEffect } from "react";
import type { Machine } from "../../shared/machines.ts";
import { pageTitle } from "../lib/headerSessions.ts";
import { usePaneLinkOpener } from "./usePaneLinkOpener.ts";
import { useNotificationState } from "../lib/useNotifications.ts";
import { useForkNotificationState } from "./friends/notifications.ts";
import { ComputerView } from "./computer/ComputerView.tsx";
import { forgetComputerLogins, useComputerView } from "./computer/computerSettings.ts";
import { useAgentFriends } from "./friends/friends.ts";
import { PiVoiceView } from "./voice/PiVoiceView.tsx";
import { useSpeakReplies } from "./voice/speakReplies.tsx";
import { useInboxWidget } from "./inboxWidget.ts";

/** The fork's desktop, phone voice and friends hooks. */
export function useForkApp({ machines, allMachines, openWebPage }: {
  machines: Machine[];
  /** The roster with the hidden agents, for the friends and alerts that must not lose them. */
  allMachines: Machine[];
  openWebPage: Parameters<typeof usePaneLinkOpener>[1];
}) {
  const notificationState = useNotificationState();
  useForkNotificationState(notificationState.notifications, notificationState.setNotifications, allMachines);
  const [screenMachineId, setScreenMachineId, keptScreenId] = useComputerView();
  const machineName = (id: string) => machines.find((item) => item.id === id)?.name ?? id;
  const openPaneLink = usePaneLinkOpener(machines, openWebPage);
  useAgentFriends(allMachines);
  useSpeakReplies(allMachines);
  useInboxWidget();
  const desktopId = screenMachineId ?? keptScreenId;
  return {
    ...notificationState,
    screenMachineId, setScreenMachineId, machineName, openPaneLink, forgetComputerLogins,
    computerView: desktopId !== null ? <ComputerView key={desktopId} machineId={desktopId} machineName={machineName(desktopId)} hidden={screenMachineId === null} /> : null,
    phoneVoice: <PiVoiceView />,
  };
}

export function useForkWindowTitle(tabTitle: string | null, waiting: number, screenName: string | null, machine: Machine | undefined, machineId: string, paneId: string | null): void {
  useEffect(() => {
    // Desktop scripts use [host pane]; Screen's prefix enables remote keyboard pass-through.
    const host = machine?.kind === "local" ? machine.name : machine?.target?.destination;
    const suffix = host && paneId ? ` [${host} ${paneId}]` : "";
    const paneTitle = tabTitle ? `${tabTitle} · ${machine?.name ?? machineId}` : null;
    document.title = screenName === null
      ? pageTitle(paneTitle, paneTitle ? `Ovis${suffix}` : "Ovis", waiting)
      : `Screen · ${pageTitle(screenName, `Ovis${suffix}`, waiting)}`;
  }, [tabTitle, waiting, screenName, machine, machineId, paneId]);
}
