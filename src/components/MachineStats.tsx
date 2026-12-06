import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import type { Machine } from "../../shared/machines.ts";
import type { SystemDisk, SystemReport } from "../../shared/system.ts";
import { useT, type Translate } from "../lib/i18n.ts";
import { pcLoadOn, useSettings } from "../lib/settings.ts";
import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { SettingsRow, Toggle } from "./SettingsControls.tsx";
import { useSystemStats } from "../lib/system.ts";
import { formatBytes, formatPercentValue, formatUptime, fullestDisk, SYSTEM_HIGH_PERCENT } from "../lib/systemReport.ts";
import "./MachineStats.css";

const high = (percent: number | null): string => percent !== null && Math.round(percent) >= SYSTEM_HIGH_PERCENT ? " is-high" : "";

function Meter({ label, percent }: { label: string; percent: number | null }) {
  const value = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return <span className={`stats-meter${high(percent)}`}>
    <span className="stats-meter-label">{label}</span>
    <span className="stats-meter-value">{formatPercentValue(percent)}</span>
    <span className="stats-bar" aria-hidden="true">
      <span style={{ width: value > 0 ? `max(3px, ${value}%)` : 0 }} />
    </span>
  </span>;
}

function DiskRow({ disk }: { disk: SystemDisk }) {
  return <li className="stats-disk">
    <span className="stats-disk-path" title={disk.path}>{disk.path}</span>
    <span className="stats-disk-size">{formatBytes(disk.used)} / {formatBytes(disk.total)}</span>
    <span className={`stats-meter${high(disk.percent)}`}>
      <span className="stats-bar" role="meter" aria-label={disk.path} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(disk.percent)}><span style={{ width: `max(3px, ${disk.percent}%)` }} /></span>
    </span>
  </li>;
}

export function MachineStats({ report }: { report: SystemReport }) {
  const t = useT();
  const disk = fullestDisk(report.disks);
  return <div className="machine-stats">
    <div className="machine-stats-meters">
      <Meter label={t("CPU")} percent={report.cpu_percent} />
      {report.memory && <Meter label={t("Memory")} percent={report.memory.percent} />}
      {disk && <Meter label={t("Disk")} percent={disk.percent} />}
    </div>
    <div className="stats-detail">
      <dl className="stats-facts">
        {report.memory && <><dt>{t("Memory")}</dt><dd>{formatBytes(report.memory.used)} / {formatBytes(report.memory.total)}</dd></>}
        {report.load && <><dt title={t("Load average over 1, 5 and 15 minutes")}>{t("Load")}</dt><dd>{report.load.map((n) => n.toFixed(2)).join(" · ")}<span className="stats-cores"> · {t("{count} cores", { count: report.cpu_count })}</span></dd></>}
        <dt>{t("Uptime")}</dt><dd>{formatUptime(report.uptime_s, t)}</dd>
      </dl>
      {report.disks.length > 0 && <ul className="stats-disks" aria-label={t("Disks")}>{report.disks.map((entry) => <DiskRow key={entry.path} disk={entry} />)}</ul>}
    </div>
  </div>;
}

function spoken(t: Translate, report: SystemReport): string {
  const disk = fullestDisk(report.disks);
  return [
    t("CPU {value}", { value: report.cpu_percent === null ? t("Not measured") : formatPercentValue(report.cpu_percent) }),
    ...(report.memory ? [t("Memory {value}", { value: formatPercentValue(report.memory.percent) })] : []),
    ...(disk ? [t("Disk {value}", { value: formatPercentValue(disk.percent) })] : []),
  ].join(", ");
}

export function formatPcLoad(t: Translate, report: SystemReport): string | null {
  const disk = fullestDisk(report.disks);
  const parts = [
    ...(report.cpu_percent !== null ? [t("CPU {value}", { value: formatPercentValue(report.cpu_percent) })] : []),
    ...(report.memory ? [t("Memory {value}", { value: formatPercentValue(report.memory.percent) })] : []),
    ...(disk ? [t("Disk {value}", { value: formatPercentValue(disk.percent) })] : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Asks only while `active` (lib/system.ts), and draws nothing for a herdr-core PC (whose server runs
 * on this PC and cannot read that machine's load: server/system-stats.ts) or a PC that cannot say.
 */
export function PcLoadStatus({ machine, active = true, placement = "status-bar" }: { machine: Machine | null; active?: boolean; placement?: "status-bar" | "footer" }) {
  const t = useT();
  const popoverId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties | undefined>(undefined);
  const enabled = active && machine !== null && machine.state === "connected" && machine.kind !== "hc";
  const retryKey = machine ? `${machine.state}:${machine.source_boot_id ?? ""}:${machine.herdr?.version ?? ""}` : "";
  const { report, unavailable } = useSystemStats(machine?.id ?? "local", enabled, retryKey);
  const line = enabled && !unavailable && report !== null ? formatPcLoad(t, report) : null;
  const shown = line !== null && machine !== null && report !== null;

  usePhoneSheetBack(() => setOpen(false), open && shown);
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || placement !== "status-bar") { setPopoverStyle(undefined); return; }
    const place = (): void => {
      const box = triggerRef.current?.getBoundingClientRect();
      if (!box || (box.width === 0 && box.height === 0)) { setPopoverStyle(undefined); return; }
      const margin = 8;
      const width = Math.min(320, Math.max(200, window.innerWidth - margin * 2));
      const left = Math.max(margin, Math.min(box.left, window.innerWidth - width - margin));
      const bottom = Math.max(margin, window.innerHeight - box.top + 6);
      setPopoverStyle({ left: `${Math.round(left)}px`, bottom: `${Math.round(bottom)}px`, width: `${Math.round(width)}px` });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, placement]);

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  };

  if (!shown) return null;
  const label = t(open ? "Hide system details for {name}" : "Show system details for {name}", { name: machine.name });
  const triggerClass = placement === "footer" ? "pc-load-footer-trigger" : "status-bar-item status-bar-load";
  return <div className={`pc-load ${placement === "footer" ? "pc-load-footer" : "pc-load-status"}`} ref={rootRef} onBlur={onBlur}>
    <button
      ref={triggerRef}
      type="button"
      className={triggerClass}
      aria-expanded={open}
      aria-controls={open ? popoverId : undefined}
      aria-haspopup="dialog"
      aria-label={`${label}. ${spoken(t, report)}`}
      title={label}
      onClick={() => setOpen((was) => !was)}
    >
      <span className="status-bar-text">{line}</span>
    </button>
    {open && <div id={popoverId} className="pc-load-popover" role="dialog" aria-label={machine.name} style={popoverStyle}>
      <header className="pc-load-popover-head">
        <span className="pc-load-popover-name">{machine.name}</span>
      </header>
      <MachineStats report={report} />
    </div>}
  </div>;
}

export function PcLoadSetting({ machines }: { machines: readonly Machine[] }) {
  const t = useT();
  const { settings, update } = useSettings();
  return <SettingsRow label={t("PC load in the status bar")} description={t("The selected PC's CPU, memory and fullest disk in the status bar, or in the drawer on a phone, on this device only.")}>
    <Toggle label={t("PC load in the status bar")} checked={pcLoadOn(settings, machines)} onChange={(pcLoad) => update({ pcLoad })} />
  </SettingsRow>;
}
