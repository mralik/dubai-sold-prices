import initSqlJs, { type Database } from "sql.js";
import { beforeEach, describe, expect, it } from "vitest";
import "../server/db";
import app from "../server/app";
import type { D1Database } from "../worker/d1";
import { addOne, ANSWERED_HEADER, countedAs, COUNTS_SCHEMA, DAILY_LIMIT, dubaiDay } from "../worker/searchCounts";

const SQL = await initSqlJs();
let db: Database;
const d1: D1Database = { prepare: (sql) => ({ bind: (...values) => ({ all: async () => { db.run(sql, values); return { results: [] }; } }) }) };
const rows = () => db.exec("SELECT day, kind, count FROM search_counts ORDER BY day, kind")[0]?.values ?? [];
const NOON = Date.parse("2026-12-30T08:00:00Z");

beforeEach(() => {
  db = new SQL.Database();
  db.run(COUNTS_SCHEMA);
});

describe("the daily totals", () => {
  it("add up by day and kind", async () => {
    for (const kind of ["answered", "answered", "unanswered", "report"] as const) await addOne(d1, kind, NOON);
    await addOne(d1, "answered", NOON + 86_400_000);
    expect(rows()).toEqual([["2026-12-30", "answered", 2], ["2026-12-30", "report", 1], ["2026-12-30", "unanswered", 1], ["2026-12-31", "answered", 1]]);
  });

  it("use the day in Dubai", () => {
    expect(dubaiDay(Date.parse("2026-12-30T19:59:59Z"))).toBe("2026-12-30");
    expect(dubaiDay(Date.parse("2026-12-30T20:00:00Z"))).toBe("2026-12-31");
  });

  it("stop at the daily limit without writing", async () => {
    db.run("INSERT INTO search_counts VALUES ('2026-12-30', 'answered', ?)", [DAILY_LIMIT]);
    await addOne(d1, "answered", NOON);
    expect(db.getRowsModified()).toBe(0);
    expect(rows()).toEqual([["2026-12-30", "answered", DAILY_LIMIT]]);
  });

  it("have no room for words", () => {
    expect(() => db.run("INSERT INTO search_counts VALUES ('2026-12-30', '2-bed in Princess Tower', 1)")).toThrow();
    expect(db.exec("PRAGMA table_info(search_counts)")[0]!.values.map((column) => column[1])).toEqual(["day", "kind", "count"]);
  });

  it("never get in the way of an answer", async () => {
    db.run("DROP TABLE search_counts");
    await expect(addOne(d1, "answered")).resolves.toBeUndefined();
  });
});

describe("what a search counts as", () => {
  const asked = (question: string, language = "en") => app.request("/api/ask", { method: "POST", body: JSON.stringify({ question, language }) });
  it.each([
    ["1-bed apartments in Dubai Marina", "en", "answered"],
    ["Where can I buy a 1-bed under 3M?", "en", "answered"],
    ["شقق غرفة نوم واحدة في دبي مارينا", "ar", "answered"],
    ["Will prices in JLT go up next year?", "en", "unanswered"],
    ["flibber jabber", "en", "unanswered"],
  ])("%s", async (question, language, kind) => {
    const response = await asked(question, language);
    expect(countedAs(response, false)).toBe(kind);
    // Changing a filter asks again, but isn't a new search.
    expect(countedAs(response, true)).toBeNull();
    expect(response.headers.get(ANSWERED_HEADER)).toMatch(/^(?:yes|no)$/);
  });

  it("isn't an error or an empty question", async () => {
    expect(countedAs(await asked(""), false)).toBeNull();
    expect(countedAs(new Response(null, { status: 500 }), false)).toBeNull();
  });
});
