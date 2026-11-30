import type { SessionSnapshot } from "../../../shared/protocol.ts";
import { useAppLayout, useMachineApi, useMachineId } from "../../lib/machineContext.tsx";
import { useRepositoryWorkspaces } from "../../lib/repositoryWorkspaces.ts";
import { useWorktreeBranches } from "../../lib/useWorktreeBranches.ts";

/**
 * A folded PC's branches, read as its workspace tree reads them (Sidebar.tsx), so the Agents section, the Pixel office
 * and the tabs still name its agents' branches while the tree is put away. It stands in for the tree: never both.
 */
export function FoldedBranches({ snapshot, online, watching }: { snapshot: SessionSnapshot | null; online: boolean; watching: boolean }) {
  const machineId = useMachineId();
  const { worktrees: offered } = useAppLayout();
  const { listWorktrees } = useMachineApi();
  const { repositoryWorkspaces, notCheckout } = useRepositoryWorkspaces({ machineId, snapshot, online, watching, offered, listWorktrees });
  useWorktreeBranches(snapshot, online, true, repositoryWorkspaces, watching, notCheckout);
  return null;
}
