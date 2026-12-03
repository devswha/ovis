import { RECEIPT_RESUME_ID } from "../../../shared/receipt-resume.ts";
import { RECEIPT_RESUME_STORAGE_KEY } from "../../lib/receiptResume.ts";
import { storedSelection } from "../../lib/useSplitView.ts";

const MIGRATION = "ovis:fork-image-chips-migration";

export function keepLegacyImageChips(storage: Pick<Storage, "getItem">): boolean {
  const migrated = storage.getItem(MIGRATION);
  if (migrated !== null) return migrated === "legacy";
  if (RECEIPT_RESUME_ID.test(storage.getItem(RECEIPT_RESUME_STORAGE_KEY) ?? "")) return true;
  const pane = storedSelection()?.pane_id;
  return typeof pane === "string" && pane.length > 0;
}

/** Capture prior use before this app saves a pane selection or opens a connection. */
export function rememberImageChipsDefault(): void {
  try {
    const storage = window.localStorage;
    if (storage.getItem(MIGRATION) === null) storage.setItem(MIGRATION, keepLegacyImageChips(storage) ? "legacy" : "new");
  } catch { /* this browser cannot keep the migration result */ }
}
