/**
 * Images this page uploaded into a pane, kept as object URLs under the path the upload answered: the user turn that
 * mentions that path (lib/chatImages.ts) draws the image from here at once, where a fetch of the file (served
 * `no-store`) left its slot loading a moment after the transcript showed the turn. Only the last few are kept.
 */
const KEPT = 24;
const held = new Map<string, string>();

const keyOf = (machineId: string, paneId: string, path: string): string => JSON.stringify([machineId, paneId, path]);

/** A browser draws these itself; a HEIC or a file that is no image is left to the server's copy. */
const drawable = (file: Blob): boolean => file.type.startsWith("image/") && !/^image\/hei[cf]/u.test(file.type);

export function rememberUploadedImage(machineId: string, paneId: string, path: string, file: Blob): void {
  if (path === "" || !drawable(file)) return;
  const key = keyOf(machineId, paneId, path);
  const before = held.get(key);
  if (before !== undefined) URL.revokeObjectURL(before);
  held.delete(key);
  held.set(key, URL.createObjectURL(file));
  for (const [oldest, url] of held) {
    if (held.size <= KEPT) break;
    URL.revokeObjectURL(url);
    held.delete(oldest);
  }
}

/** The object URL of an image this page uploaded to `path` in that pane, or null. */
export function uploadedImageUrl(machineId: string, paneId: string, path: string): string | null {
  return held.get(keyOf(machineId, paneId, path)) ?? null;
}
