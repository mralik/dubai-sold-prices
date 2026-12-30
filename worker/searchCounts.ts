// Counts, per day, how many questions got an answer, how many didn't, and how many reports
// were opened. The table has a day, one of three fixed words and a number, so there's
// nowhere for a question, a place or anything about a visitor to go.
//
// Read them with: npm run counts

import type { D1Database } from "./d1";

export type Counted = "answered" | "unanswered" | "report";
/** Set by the app on each answer (server/app.ts), and kept with the cached copy. */
export const ANSWERED_HEADER = "x-answered";

export const COUNTS_SCHEMA = `CREATE TABLE IF NOT EXISTS search_counts (
  day   TEXT NOT NULL,
  kind  TEXT NOT NULL CHECK (kind IN ('answered', 'unanswered', 'report')),
  count INTEGER NOT NULL,
  PRIMARY KEY (day, kind)
) WITHOUT ROWID;
`;

/** Counting stops here each day, so a flood of requests can't use up the database's free daily writes. */
export const DAILY_LIMIT = 5000;
export const ADD_ONE = `INSERT INTO search_counts (day, kind, count) VALUES (?, ?, 1) ON CONFLICT (day, kind) DO UPDATE SET count = count + 1 WHERE count < ${DAILY_LIMIT}`;

/** The day in Dubai, four hours ahead of UTC all year. */
export const dubaiDay = (now = Date.now()): string => new Date(now + 4 * 3_600_000).toISOString().slice(0, 10);

/** Adds one. A failure is ignored: a count must never get in the way of an answer. */
export async function addOne(db: D1Database, kind: Counted, now?: number): Promise<void> {
  try {
    await db.prepare(ADD_ONE).bind(dubaiDay(now), kind).all();
  } catch {
    console.warn("A search wasn't counted.");
  }
}

/** What an answer counts as. Errors, and a change to the filters under an answer, aren't new searches. */
export function countedAs(response: Response, filtered: boolean): Counted | null {
  const answered = response.headers.get(ANSWERED_HEADER);
  return response.status !== 200 || filtered || !answered ? null : answered === "yes" ? "answered" : "unanswered";
}
