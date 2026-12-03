import { useEffect, useState } from "react";

import "./CommandToCopy.css";

import { copyText } from "../lib/clipboard.ts";
import { useT } from "../lib/i18n.ts";

/** A command to run, with Copy. `oneLine`: cut to one line with an ellipsis (the whole command is what is copied). */
export function CommandToCopy({ command, oneLine = false }: { command: string; oneLine?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <span className={oneLine ? "command-to-copy command-to-copy-line" : "command-to-copy"}>
      <code title={oneLine ? command : undefined}>{command}</code>
      <button type="button" className="btn btn-ghost" onClick={() => void copyText(command).then((ok) => { if (ok) setCopied(true); })}>{t(copied ? "Copied" : "Copy")}</button>
    </span>
  );
}
