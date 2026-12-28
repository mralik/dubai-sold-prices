import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { countFrom, liveProblems, type Get } from "../data/liveChecks";
import type { SaleRow, SalesFile } from "../server/saleRows";

// 1-bed ready apartments at 1M, 1.1M, 1.2M and 1.3M, and three sales that don't count.
const row = (price: number, over: { rooms?: number; offPlan?: 0 | 1; unusual?: 0 | 1 } = {}): SaleRow => ["1", 0, 0, -1, 0, over.rooms ?? 1, over.offPlan ?? 0, 800, price, price / 800, over.unusual ?? 0];
const sales: SalesFile = { slug: "jvc", from: "2025-12-01", areas: [], projects: [], sales: [row(1_300_000), row(1_000_000), row(1_200_000), row(1_100_000), row(1, { rooms: 2 }), row(1, { offPlan: 1 }), row(1, { unusual: 1 })] };
const answer = { dataAsOf: "2026-11-30", priceCheck: { price: 1_200_000, main: { count: 4, lowerPct: 50, median: 1_150_000 } } };
const page = (script: string) => `<html><script src="/static/${script}"></script></html>`;

const dist = mkdtempSync(join(tmpdir(), "dist-"));
const files: Record<string, string> = {
  "static/app-1.js": "app", "answers/en-0.json": JSON.stringify(answer), "records/jvc.json": JSON.stringify(sales),
  "index.html": page("app-1.js"), "ar.html": page("app-1.js"), "areas/jvc.html": page("app-1.js"),
};
for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(join(dist, file)), { recursive: true }); writeFileSync(join(dist, file), text); }
afterAll(() => rmSync(dist, { recursive: true }));

const PREVIEW = '<meta property="og:image" content="https://soldindubai.com/cards/en/areas/jvc.jpg?v=1" />';
/** A site that serves the build, apart from `changed`. Null is a missing file. */
const site = (changed: Record<string, string | null> = {}): Get => async (path) => {
  const served: Record<string, string | null> = {
    ...Object.fromEntries(Object.entries(files).map(([file, text]) => [`/${file.replace(/^index\.html$/, "").replace(/\.html$/, "")}`, text])),
    "/api/meta": JSON.stringify({ dataTo: "2026-11" }),
    "/answer": `${PREVIEW}${files["index.html"]}`, "/ar/answer": `${PREVIEW}${files["ar.html"]}`, ...changed,
  };
  const text = served[path.split("?")[0]!];
  return { status: text == null ? 404 : 200, body: Buffer.from(text ?? "") };
};

describe("the check after a deploy", () => {
  it("passes when the site is the build, whatever Cloudflare adds to a page", async () => {
    expect(await liveProblems(dist, site())).toEqual([]);
    expect(await liveProblems(dist, site({ "/": `${files["index.html"]}<script src="/cdn-cgi/x.js"></script>` }))).toEqual([]);
  });

  it("finds a missing file, an old page, a changed file and old data", async () => {
    expect(await liveProblems(dist, site({ "/static/app-1.js": null }))).toEqual(["/static/app-1.js answered 404."]);
    expect(await liveProblems(dist, site({ "/areas/jvc": page("app-0.js") }))).toEqual(["/areas/jvc is from another version."]);
    expect(await liveProblems(dist, site({ "/static/app-1.js": "old" }))).toEqual(["/static/app-1.js isn't the file that was deployed."]);
    expect(await liveProblems(dist, site({ "/api/meta": JSON.stringify({ dataTo: "2026-10" }) }))).toEqual(["/api/meta has data to 2026-10, not 2026-11."]);
    const plain = await liveProblems(dist, site({ "/answer": files["index.html"]! }));
    expect(plain).toHaveLength(1);
    expect(plain[0]).toMatch(/^\/answer\?q=.* has no link preview of its own\.$/);
    expect(await liveProblems(dist, async () => { throw new Error("offline"); })).toContain("/ couldn't be read: offline.");
  });

  it("counts the example again from the sales", async () => {
    expect(countFrom(sales, 1_200_000)).toEqual({ count: 4, lowerPct: 50, median: 1_150_000 });
    const wrong = JSON.stringify({ ...answer, priceCheck: { ...answer.priceCheck, main: { count: 4, lowerPct: 63, median: 1_150_000 } } });
    writeFileSync(join(dist, "answers/en-0.json"), wrong);
    expect(await liveProblems(dist, site({ "/answers/en-0.json": wrong }))).toEqual(["The JVC example says lowerPct 63, but the live sales give 50."]);
  });
});
