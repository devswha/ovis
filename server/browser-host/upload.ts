/**
 * Files a person's device gives a file chooser a page opened while they held its tab (host.ts): the page never opens a
 * dialog on the PC, the holder is told of it with a ticket, and their device sends the files it picked under that
 * ticket, in chunks a request may carry (the server takes no larger body), at most MAX_UPLOAD_BYTES in all. They are
 * kept on the PC until the tab closes, for the page reads a file only when it uses it.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
/** a chunk the device sends, small enough for the relay and the server's own body limit */
export const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 32;

/** a file's name as the page sees it: no folder, no control character, never empty */
export function uploadName(name: string): string {
  const base = name.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()!.trim().slice(0, 200);
  return base === "" || base === "." || base === ".." ? "file" : base;
}

export type ChunkRefusal = "out_of_order" | "too_large" | "too_many";

export class Chooser {
  readonly ticket = randomBytes(24).toString("base64url");
  private readonly files: { name: string; size: number }[] = [];
  private readonly dir: string;
  private total = 0;
  /** its files were given to the page, which keeps them until the tab closes */
  delivered = false;

  /** `folder`: its tab's, which goes with the tab */
  constructor(readonly backendNodeId: number, readonly multiple: boolean, folder: string) {
    this.dir = join(folder, this.ticket);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  /** the `index`-th file's next chunk, which must start where what came of it ends */
  write(index: number, name: string, offset: number, bytes: Uint8Array): ChunkRefusal | null {
    if (index >= MAX_FILES || index > this.files.length || (!this.multiple && index > 0)) return "too_many";
    if (this.total + bytes.length > MAX_UPLOAD_BYTES) return "too_large";
    if (index === this.files.length) {
      if (offset !== 0) return "out_of_order";
      mkdirSync(join(this.dir, String(index)), { mode: 0o700 });
      this.files.push({ name: uploadName(name), size: 0 });
    }
    const file = this.files[index]!;
    if (offset !== file.size) return "out_of_order";
    appendFileSync(this.path(index), bytes, { mode: 0o600 });
    file.size += bytes.length;
    this.total += bytes.length;
    return null;
  }

  /** the files' paths once each came whole, at the size the device names; null while one is missing or short */
  paths(sizes: readonly number[]): string[] | null {
    if (sizes.length === 0 || sizes.length !== this.files.length || sizes.some((size, index) => this.files[index]!.size !== size)) return null;
    return this.files.map((_, index) => this.path(index));
  }

  remove(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }

  private path(index: number): string {
    return join(this.dir, String(index), this.files[index]!.name);
  }
}
