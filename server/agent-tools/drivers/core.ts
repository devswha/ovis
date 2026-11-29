import { coreConnection } from "../../herdr-core/runtime.ts";
import type { HcMethods, SendResult, Terminal, TerminalRunParams } from "../../herdr-core/hc-api.generated.ts";

/**
 * Every herdr-core call FAP makes, and no other (FAP design 2.2). Upstream hc as installed answers all of them; a core
 * of Ovis's own could implement this interface itself without any caller changing.
 */
export interface FapCore {
  run(spec: TerminalRunParams): Promise<Terminal>;
  get(terminal: string): Promise<Terminal | null>;
  send(terminal: string, text: string): Promise<SendResult>;
  interrupt(terminal: string, seconds: number): Promise<HcMethods["terminal.interrupt"]["result"]>;
  kill(terminal: string): Promise<void>;
}

/** The server's hc connection as a FapCore. No call passes `force` or `caller`: hc refuses a blocked program and tags nothing. */
export const hcFapCore: FapCore = {
  run: spec => coreConnection().call("terminal.run", spec),
  get: terminal => coreConnection().call("terminal.get", { terminal }).catch(() => null),
  send: (terminal, text) => coreConnection().call("terminal.send", { terminal, text }),
  interrupt: (terminal, seconds) => coreConnection().call("terminal.interrupt", { terminal, timeout: seconds }),
  kill: async terminal => { await coreConnection().call("terminal.kill", { terminal }); },
};
