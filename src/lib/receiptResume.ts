import { RECEIPT_RESUME_ID } from "../../shared/receipt-resume.ts";
import { markNewImageChipsDevice } from "../fork/settings/imageChips.ts";

/** Presentation-only correlation; never a credential, lease, or permission to send input. */
export const RECEIPT_RESUME_STORAGE_KEY = "ovis:pi-receipt-resume";
let memory: string | undefined;
/** Unlike randomUUID, getRandomValues is available on a plain-HTTP LAN origin. */
export function newReceiptId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte, index) => {
    const value = index === 6 ? (byte & 15) | 64 : index === 8 ? (byte & 63) | 128 : byte;
    return value.toString(16).padStart(2, "0");
  }).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function receiptResumeId(): string {
  if (memory) return memory;
  try {
    const saved = localStorage.getItem(RECEIPT_RESUME_STORAGE_KEY);
    if (saved && RECEIPT_RESUME_ID.test(saved)) return memory = saved;
  } catch {}
  memory = newReceiptId();
  try {
    markNewImageChipsDevice(localStorage);
    localStorage.setItem(RECEIPT_RESUME_STORAGE_KEY, memory);
  } catch {}
  return memory;
}
