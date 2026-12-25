// A copy of the data that is on the live site now (data/live/), and the note that says a month is ready.
// The copy is what a new month is compared with, and what comes back if the new month is broken.

import { createHash } from "node:crypto";
import { constants, cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

export const LIVE = resolve("data/live");
export const PROCESSED = resolve("data/processed");
export const D1 = resolve("data/d1");
export const READY = join(D1, "ready.json");
export const SQL_FILES = ["update.sql", "2-history.sql", "3-buildings.sql", "4-rents.sql"];

export interface Totals { sales: number; first: string; last: string; value: number }
export interface Ready { from: string; to: string; live: Totals; next: Totals; rowsWritten: number; tables: Record<string, number>; hash: string }

/** Copies through a temporary folder, so a stop halfway never leaves a mixed one. */
export function replaceFolder(from: string, to: string): void {
  rmSync(`${to}.tmp`, { recursive: true, force: true });
  cpSync(from, `${to}.tmp`, { recursive: true, preserveTimestamps: true, mode: constants.COPYFILE_FICLONE });
  rmSync(to, { recursive: true, force: true });
  renameSync(`${to}.tmp`, to);
}

/** One fingerprint of every built file, so only what was checked can be published. */
export function fingerprint(processed = PROCESSED, d1 = D1): string {
  const hash = createHash("sha256");
  const files = [...readdirSync(processed).filter((name) => !name.startsWith("sales.previous")).sort().map((name) => join(processed, name)), ...SQL_FILES.map((name) => join(d1, name)).filter((path) => existsSync(path))];
  for (const file of files) hash.update(file.split("/").at(-1)!).update(readFileSync(file));
  return hash.digest("hex");
}
