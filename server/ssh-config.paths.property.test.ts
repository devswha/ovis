import { expect, test } from "bun:test";
import { fc } from "../shared/property.test-helpers.ts";
import * as sshCandidates from "./ssh-candidates.ts";

const label = fc.string({ unit: fc.constantFrom("a", "b", "c", "d", "e", "f"), minLength: 1, maxLength: 8 });

async function aliases(config: string): Promise<readonly string[]> {
  // The parser moved out of the discovery module after the original fix.
  const include = async () => [];
  if ("sshConfigHosts" in sshCandidates && typeof sshCandidates.sshConfigHosts === "function") {
    const hosts: readonly { readonly alias: string }[] = await sshCandidates.sshConfigHosts(config, include);
    return hosts.map((host) => host.alias);
  }
  const { sshConfigHosts } = await import("./ssh-config.ts");
  return (await sshConfigHosts(config, include, "fixture")).map((host) => host.alias);
}

test("a negated SSH Host wildcard excludes matching aliases but keeps nonmatching ones (#3279)", async () => {
  await fc.assert(fc.asyncProperty(label, label, fc.constantFrom("*", "?*"), async (stem, tail, wildcard) => {
    const excluded = `Lab-${stem}-${tail}`;
    const included = `work-${stem}-${tail}`;
    expect(await aliases(`Host ${excluded} ${included} !lab-${stem}-${wildcard}\n`)).toEqual([included]);
  }));
});
