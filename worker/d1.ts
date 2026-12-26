// Cloudflare D1 as the app's database (see server/database.ts).

import { AsyncLocalStorage } from "node:async_hooks";
import type { SqlBackend, SqlValue } from "../server/database";

export interface D1Result<T> {
  results: T[];
  meta?: { rows_read?: number; duration?: number };
}

export interface D1Database {
  prepare(sql: string): { bind(...values: SqlValue[]): { all<T>(): Promise<D1Result<T>> } };
}

/**
 * Each request's own count. One copy of the Worker answers several requests at once,
 * so a single shared number would mix them up.
 */
const counts = new AsyncLocalStorage<{ rowsRead: number }>();

/** Runs some work, and says how many database rows it read. */
export async function countRows<T>(work: () => Promise<T>): Promise<{ result: T; rowsRead: number }> {
  const count = { rowsRead: 0 };
  const result = await counts.run(count, work);
  return { result, rowsRead: count.rowsRead };
}

export function d1Backend(db: D1Database): SqlBackend {
  return {
    async all<T>(sql: string, params: SqlValue[]): Promise<T[]> {
      const count = counts.getStore();
      const result = await db.prepare(sql).bind(...params).all<T>();
      if (count) count.rowsRead += result.meta?.rows_read ?? 0;
      return result.results;
    },
  };
}
