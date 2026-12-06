import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { paneNotificationTag, pcNotificationTag } from "../../shared/notify-policy.ts";
import { nativeAlerts, nativeAlertsState, requestNativeAlerts, showNativeAlert } from "../lib/nativeApp.ts";
import type { NotificationState } from "../lib/notifications.ts";
import { useSettings } from "../lib/settings.ts";

let nativeState: NotificationState = "default";
export const forkNotificationState = (): NotificationState => nativeState;
export async function refreshForkNotificationState(): Promise<void> {
  if (nativeAlerts()) nativeState = await nativeAlertsState();
}
export async function requestForkNotificationPermission(): Promise<NotificationState> {
  return nativeState = await requestNativeAlerts();
}

/** Native taps return through notificationTarget, just like service-worker taps. */
export async function forkAlert(paneId: string | null, title: string, body: string, machineId: string, workspaceId?: string): Promise<boolean> {
  if (!nativeAlerts()) return false;
  const tag = paneId === null ? pcNotificationTag(machineId) : paneNotificationTag(paneId, machineId);
  if (nativeState === "granted" && document.hidden) await showNativeAlert({ title, body, tag, pane_id: paneId, machine_id: machineId, ...(workspaceId ? { workspace_id: workspaceId } : {}) }).catch(() => {});
  return true;
}

/** A shell without push asks once on load when the saved Alerts switch is on. */
export function useForkNotificationState(notifications: NotificationState, setNotifications: Dispatch<SetStateAction<NotificationState>>): void {
  const { settings: { alertsOn } } = useSettings();
  const asked = useRef(false);
  useEffect(() => {
    if (!alertsOn || notifications !== "default" || !nativeAlerts() || asked.current) return;
    asked.current = true;
    void requestForkNotificationPermission().then(setNotifications);
  }, [alertsOn, notifications, setNotifications]);
}
