import type { Machine } from "../../shared/machines.ts";

export type PcWay = "relay" | "tailscale" | "lan" | "ssh" | "address";

/**
 * A relay PC's way is the route it is on now (straight on Tailscale or its own network, or through the relay);
 * another PC's is how it was added. None for this PC and a herdr-core machine, which herdr-core reaches.
 */
export function pcWay(machine: Pick<Machine, "kind" | "route" | "direct_via">): PcWay | null {
  switch (machine.kind) {
    case "relay": return machine.route === "direct" ? machine.direct_via ?? "lan" : "relay";
    case "ssh": return "ssh";
    case "address": return "address";
    case "local":
    case "hc": return null;
  }
}
