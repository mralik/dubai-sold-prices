import { describe, expect, it } from "vitest";
import { countRows, d1Backend, type D1Database } from "../worker/d1";
import { withinLimit } from "../worker/rateLimit";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("rows read by a request", () => {
  it("aren't mixed with another request's", async () => {
    const db: D1Database = { prepare: (sql) => ({ bind: () => ({ all: async () => { await wait(sql.includes("slow") ? 20 : 1); return { results: [], meta: { rows_read: sql.includes("slow") ? 100 : 7 } }; } }) }) };
    const run = (sql: string, times: number) => countRows(async () => { for (let i = 0; i < times; i++) await d1Backend(db).all(sql, []); return sql; });
    const [slow, fast] = await Promise.all([run("SELECT slow", 2), run("SELECT fast", 3)]);
    expect([slow, fast]).toEqual([{ result: "SELECT slow", rowsRead: 200 }, { result: "SELECT fast", rowsRead: 21 }]);
  });
});

describe("the shared question limit", () => {
  const request = (headers: Record<string, string>) => new Request("https://dubai.thealik.com/api/ask", { method: "POST", headers });
  it("counts each human-check pass apart, and falls back to the address", async () => {
    const keys: string[] = [];
    const limiter = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: keys.length < 3 }; } };
    const office = { "cf-connecting-ip": "203.0.113.9" };
    expect(await withinLimit(request({ ...office, cookie: "a=1; dsp_human=123.abc" }), limiter)).toBe(true);
    expect(await withinLimit(request(office), limiter)).toBe(true);
    expect(await withinLimit(request(office), limiter)).toBe(false);
    expect(keys).toEqual(["pass:123.abc", "ip:203.0.113.9", "ip:203.0.113.9"]);
  });
  it("never blocks a question because of its own fault", async () => {
    expect(await withinLimit(request({}), undefined)).toBe(true);
    expect(await withinLimit(request({}), { limit: async () => { throw new Error("down"); } })).toBe(true);
  });
});
