/**
 * Whether this PC's firewall keeps phones off the direct carrier's port (direct.ts), as a user who is not an
 * administrator can read it, and the one command that opens the port (docs/guide.md, "Which way the app connects").
 * Nothing here changes the firewall: the person runs the command themselves.
 *
 * - firewalld answers anyone (`firewall-cmd --state`, `--query-port`): a closed port is `blocked`.
 * - ufw keeps its rules readable by root only (/etc/ufw/user.rules is 0640), so an enabled ufw that drops what no
 *   rule lets in is `maybe`: the rule may be there already.
 * - macOS's application firewall answers anyone (socketfilterfw): blocking everything, or this program, is
 *   `blocked`; this program not listed yet is `maybe` (macOS asks, or lets a signed program in).
 * - Windows: a block rule for this program (the "Cancel" on Windows' own prompt) is `blocked`; an active profile
 *   that blocks inbound connections with no enabled rule allowing the port or this program is `maybe`.
 */
import { readFileSync } from "node:fs";
import type { DirectFirewall } from "../../shared/protocol.ts";
import { shellQuote } from "../machine-security.ts";
import { psQuote } from "../powershell.ts";

export interface FirewallProbe {
  readonly platform: NodeJS.Platform;
  /** this server's own program, which macOS and Windows list in their firewalls */
  readonly program: string;
  /** a command's exit code and output, or null when it could not run (not installed, timed out) */
  run(cmd: readonly string[]): Promise<{ readonly code: number | null; readonly stdout: string } | null>;
  /** a file's text, or null when it cannot be read */
  read(path: string): string | null;
}

const SOCKETFILTERFW = "/usr/libexec/ApplicationFirewall/socketfilterfw";

export async function readFirewall(port: number, probe: FirewallProbe): Promise<DirectFirewall | null> {
  switch (probe.platform) {
    case "linux": return linuxFirewall(port, probe);
    case "darwin": return macFirewall(port, probe);
    case "win32": return windowsFirewall(port, probe);
    default: return null;
  }
}

async function linuxFirewall(port: number, probe: FirewallProbe): Promise<DirectFirewall | null> {
  const firewalld = await probe.run(["firewall-cmd", "--state"]);
  if (firewalld?.code === 0 && firewalld.stdout.trim() === "running") {
    const query = (await probe.run(["firewall-cmd", `--query-port=${port}/tcp`]))?.stdout.trim();
    if (query === "yes") return null;
    return { state: query === "no" ? "blocked" : "maybe", port,
      command: `sudo firewall-cmd --permanent --add-port=${port}/tcp && sudo firewall-cmd --reload` };
  }
  const enabled = /^\s*ENABLED\s*=\s*"?yes"?\s*$/im.test(probe.read("/etc/ufw/ufw.conf") ?? "");
  const policy = /^\s*DEFAULT_INPUT_POLICY\s*=\s*"?(\w+)"?/m.exec(probe.read("/etc/default/ufw") ?? "")?.[1]?.toUpperCase();
  if (!enabled || policy === "ACCEPT") return null;
  return { state: "maybe", port, command: `sudo ufw allow ${port}/tcp` };
}

async function macFirewall(port: number, probe: FirewallProbe): Promise<DirectFirewall | null> {
  const global = (await probe.run([SOCKETFILTERFW, "--getglobalstate"]))?.stdout ?? "";
  // State = 1 is on; State = 2 lets in only what macOS itself needs
  const state = /State = (\d)/.exec(global)?.[1];
  if (state === undefined || state === "0") return null;
  const blockAll = state === "2" || /\benabled\b/i.test((await probe.run([SOCKETFILTERFW, "--getblockall"]))?.stdout ?? "");
  if (blockAll) return { state: "blocked", port, command: `sudo ${SOCKETFILTERFW} --setblockall off` };
  const app = (await probe.run([SOCKETFILTERFW, "--getappblocked", probe.program]))?.stdout ?? "";
  if (/is permitted/i.test(app)) return null;
  const program = shellQuote(probe.program);
  return { state: /is blocked/i.test(app) ? "blocked" : "maybe", port,
    command: `sudo ${SOCKETFILTERFW} --add ${program} && sudo ${SOCKETFILTERFW} --unblockapp ${program}` };
}

/** Prints `open`, `blocked` or `maybe` (see the top of this file). */
export function windowsFirewallScript(port: number, program: string): string {
  const allowed = "Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' }";
  return [
    "$ErrorActionPreference = 'Stop'",
    "$ProgressPreference = 'SilentlyContinue'",
    `$program = ${psQuote(program)}`,
    "$rules = @(Get-NetFirewallApplicationFilter -Program $program -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' })",
    "if ($rules | Where-Object { $_.Action -eq 'Block' }) { 'blocked'; exit }",
    "if (-not (Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { $_.Enabled -eq 'True' -and $_.DefaultInboundAction -ne 'Allow' })) { 'open'; exit }",
    `if ($rules | Where-Object { $_.Action -eq 'Allow' }) { 'open'; exit }`,
    `if (Get-NetFirewallPortFilter -Protocol TCP | Where-Object { @($_.LocalPort) -contains '${port}' } | Get-NetFirewallRule | ${allowed}) { 'open'; exit }`,
    "'maybe'",
  ].join("\n");
}

async function windowsFirewall(port: number, probe: FirewallProbe): Promise<DirectFirewall | null> {
  const script = windowsFirewallScript(port, probe.program);
  const answer = (await probe.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
    "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")]))?.stdout.trim();
  if (answer !== "blocked" && answer !== "maybe") return null;
  return { state: answer, port,
    command: `New-NetFirewallRule -DisplayName "Ovis direct connection" -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow` };
}

const RUN_MS = 10_000;
const OUTPUT_BYTES = 4096;

export const systemFirewallProbe: FirewallProbe = {
  platform: process.platform,
  program: process.execPath,
  async run(cmd) {
    try {
      const child = Bun.spawn([...cmd], { stdin: "ignore", stdout: "pipe", stderr: "ignore", windowsHide: true, timeout: RUN_MS });
      const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      return { code, stdout: stdout.slice(0, OUTPUT_BYTES) };
    } catch {
      return null;
    }
  },
  read(path) {
    try { return readFileSync(path, "utf8"); } catch { return null; }
  },
};
