import { spawnSync } from "node:child_process";

export interface HideableWindow {
  isFullScreen(): boolean;
  setFullScreen(flag: boolean): void;
  once(event: "leave-full-screen", listener: () => void): unknown;
  removeListener(event: "leave-full-screen", listener: () => void): unknown;
  hide(): void;
}

const LINUX_TRAY_WATCHERS = [
  "org.kde.StatusNotifierWatcher",
  "org.freedesktop.StatusNotifierWatcher",
] as const;

export type LinuxTrayProbe = (busName: string) => boolean | null;

/**
 * Queries the D-Bus session bus for a StatusNotifierWatcher owner on Linux.
 * Returns `true` if a tray host owns the name, `false` if D-Bus explicitly reports no owner,
 * or `null` if neither `dbus-send` nor `gdbus` is available (fail-safe to preserve existing behavior).
 */
export function defaultLinuxTrayProbe(busName: string): boolean | null {
  const dbus = spawnSync(
    "dbus-send",
    [
      "--session",
      "--print-reply",
      "--dest=org.freedesktop.DBus",
      "/org/freedesktop/DBus",
      "org.freedesktop.DBus.NameHasOwner",
      `string:${busName}`,
    ],
    { encoding: "utf8", timeout: 800 },
  );
  if (!dbus.error && dbus.status === 0) {
    if (dbus.stdout.includes("boolean true")) return true;
    if (dbus.stdout.includes("boolean false")) return false;
  }
  const gdbus = spawnSync(
    "gdbus",
    [
      "call",
      "--session",
      "--dest",
      "org.freedesktop.DBus",
      "--object-path",
      "/org/freedesktop/DBus",
      "--method",
      "org.freedesktop.DBus.NameHasOwner",
      busName,
    ],
    { encoding: "utf8", timeout: 800 },
  );
  if (!gdbus.error && gdbus.status === 0) {
    if (gdbus.stdout.includes("(true,)")) return true;
    if (gdbus.stdout.includes("(false,)")) return false;
  }
  return null;
}

/**
 * Checks whether the current Linux desktop session hosts a StatusNotifier tray icon.
 * On environments without a system tray (such as stock GNOME without an AppIndicator extension),
 * hiding the window on close would make the app unreachable; returning `false` lets close quit cleanly.
 */
export function hasLinuxTrayHost(probe: LinuxTrayProbe = defaultLinuxTrayProbe): boolean {
  let answeredFalse = false;
  for (const watcher of LINUX_TRAY_WATCHERS) {
    const result = probe(watcher);
    if (result === true) return true;
    if (result === false) answeredFalse = true;
  }
  return !answeredFalse;
}

/** Whether closing the main window hides into the tray or quits cleanly. */
export function closeWindowAction(platform: NodeJS.Platform, hasTrayHost: boolean): "hide" | "quit" {
  return platform === "linux" && !hasTrayHost ? "quit" : "hide";
}

/**
 * Hides the window a close keeps in the tray. On macOS a full-screen window leaves full screen first and
 * hides once it has: hidden in full screen, its Space stays behind as a black screen (electron/electron#20263).
 * Returns what cancels a hide still waiting for that (the window opened again meanwhile), or null when it hid at once.
 */
export function hideWindow(window: HideableWindow, platform: NodeJS.Platform): (() => void) | null {
  if (platform !== "darwin" || !window.isFullScreen()) {
    window.hide();
    return null;
  }
  const hide = () => window.hide();
  window.once("leave-full-screen", hide);
  window.setFullScreen(false);
  return () => window.removeListener("leave-full-screen", hide);
}
