// Remembers when each page's figures last changed, for the dates in the sitemap. A new build
// or a design change isn't new information, so it doesn't move a page's date.

import { createHash } from "node:crypto";

export type PageDates = Record<string, { hash: string; date: string }>;

/** The page's date: today if its content differs from the last build's, otherwise the date it had. */
export function datePage(before: PageDates, after: PageDates, path: string, content: unknown, today: string): string {
  const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 16);
  const known = before[path];
  const date = known?.hash === hash ? known.date : today;
  after[path] = { hash, date };
  return date;
}
