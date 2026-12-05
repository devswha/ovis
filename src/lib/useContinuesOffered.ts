import { useEffect, useState } from "react";
import type { AgentsResponse } from "../../shared/protocol.ts";
import { fetchAgents } from "./api.ts";
import { useMachineApi, useMachineId } from "./machineContext.tsx";

const probes = new Map<string, Promise<AgentsResponse>>();

export function sharedContinuesProbe(machineId: string, ask: () => Promise<AgentsResponse>): Promise<AgentsResponse> {
  const known = probes.get(machineId);
  if (known) return known;
  const probe = ask();
  probes.set(machineId, probe);
  probe.catch(() => { if (probes.get(machineId) === probe) probes.delete(machineId); });
  return probe;
}

export function forgetContinuesProbe(machineId: string): void {
  probes.delete(machineId);
}

export function forgetContinuesProbesOfPcsAway(machines: readonly { id: string; state: string }[]): void {
  for (const machineId of [...probes.keys()]) {
    if (!machines.some((machine) => machine.id === machineId && machine.state === "connected")) probes.delete(machineId);
  }
}

export function useContinuesOffered(online = true): AgentsResponse | null {
  const machineId = useMachineId();
  const { fetchAgents: fetchMachineAgents } = useMachineApi();
  const [answer, setAnswer] = useState<AgentsResponse | null>(null);
  useEffect(() => {
    setAnswer(null);
    if (!online) return;
    let live = true;
    sharedContinuesProbe(machineId, fetchMachineAgents).then((next) => { if (live) setAnswer(next); }, () => { });
    return () => { live = false; };
  }, [machineId, online, fetchMachineAgents]);
  return answer;
}

export function useContinuesByMachine(
  machines: readonly { id: string; state: string }[],
  watching: (machineId: string) => boolean,
): ReadonlyMap<string, AgentsResponse> {
  const [offers, setOffers] = useState<ReadonlyMap<string, AgentsResponse>>(() => new Map());
  const key = machines.map((m) => `${m.id}:${m.state}:${watching(m.id) ? 1 : 0}`).join(",");
  useEffect(() => {
    let live = true;
    for (const machine of machines) {
      if (machine.state !== "connected" || watching(machine.id)) continue;
      sharedContinuesProbe(machine.id, () => fetchAgents(machine.id)).then(
        (next) => {
          if (!live) return;
          setOffers((prev) => {
            if (prev.get(machine.id) === next) return prev;
            const copy = new Map(prev);
            copy.set(machine.id, next);
            return copy;
          });
        },
        () => { },
      );
    }
    return () => { live = false; };
  }, [key]);
  return offers;
}
