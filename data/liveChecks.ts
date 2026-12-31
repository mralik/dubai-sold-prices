// Compares a live site with the build it was deployed from. Used by data/checkLive.ts.
//
// Two things can go wrong that no test before a deploy can see: Cloudflare may
// still be handing out the last version, or part of the new one may be missing.
// The JVC price check is also worked out again from the live list of sales.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { percentile } from "../server/aggregate";
import type { AskResult } from "../server/ask";
import { SALE_ROOMS, SALE_TYPES, type SalesFile } from "../server/saleRows";

/** Pages of every kind, in both languages. */
export const PAGES = ["", "areas", "areas/map", "areas/jvc", "buildings", "market", "market/price-changes", "reports", "sales", "commercial", "commercial/offices", "commercial/shops", "commercial/offices/business-bay", "commercial/sales", "compare", "find", "rent-or-buy", "about-data", "privacy", "terms", "saved"].flatMap((page) => [`/${page}`, page ? `/ar/${page}` : "/ar"]);
const RECORDS = "/records/jvc.json";
const EXAMPLE = "/answers/en-0.json";

export interface Reply { status: number; body: Buffer }
export type Get = (path: string) => Promise<Reply>;

const fileOf = (page: string) => (page === "/" ? "index.html" : `${page.slice(1)}.html`);
/** The script and style files a page asks for. Cloudflare adds a script of its own, so whole pages can't be compared. */
const filesIn = (html: string) => [...new Set(html.match(/\/static\/[\w.-]+/g) ?? [])].sort().join(" ");

/** What the price check should say, counted from the list of sales. */
export function countFrom(file: SalesFile, price: number): { count: number; lowerPct: number; median: number } {
  const prices = file.sales
    .filter(([, , , , type, rooms, offPlan, , , , unusual]) => SALE_TYPES[type] === "apartment" && SALE_ROOMS[rooms] === "1" && !offPlan && !unusual)
    .map((sale) => sale[8]).sort((a, b) => a - b);
  return { count: prices.length, lowerPct: Math.round((prices.filter((value) => value < price).length / prices.length) * 100), median: percentile(prices, 0.5)! };
}

export function answerProblems(result: AskResult, file: SalesFile): string[] {
  const check = result.priceCheck;
  if (!check) return ["The JVC example has no price check."];
  const counted = countFrom(file, check.price);
  return (["count", "lowerPct", "median"] as const).flatMap((key) => (counted[key] === check.main[key] ? [] : [`The JVC example says ${key} ${check.main[key]}, but the live sales give ${counted[key]}.`]));
}

/** Everything that differs from the build in `dist`. Empty when the site is right. */
export async function liveProblems(dist: string, get: Get): Promise<string[]> {
  const local = (path: string) => readFileSync(join(dist, path));
  const exact = [...readdirSync(join(dist, "static")).map((file) => `/static/${file}`), ...readdirSync(join(dist, "answers")).map((file) => `/answers/${file}`), RECORDS];
  const problems: string[] = [];
  const bodies = new Map<string, Buffer>();
  const read = async (path: string, check: (body: Buffer) => string | null) => {
    try {
      const { status, body } = await get(path);
      const problem = status === 200 ? check(body) : `answered ${status}`;
      if (problem) problems.push(`${path} ${problem}.`);
      else bodies.set(path, body);
    } catch (error) {
      problems.push(`${path} couldn't be read: ${error instanceof Error ? error.message : String(error)}.`);
    }
  };
  const jobs = [
    ...exact.map((path) => () => read(path, (body) => (body.equals(local(path)) ? null : "isn't the file that was deployed"))),
    ...PAGES.filter((page) => existsSync(join(dist, fileOf(page)))).map((page) => () => read(page, (body) => (filesIn(body.toString()) === filesIn(local(fileOf(page)).toString()) ? null : "is from another version"))),
    // Written by the Worker: the home page with a link preview of its own.
    ...["/answer", "/ar/answer"].map((page) => () => read(`${page}?q=${encodeURIComponent("Is AED 1.2M fair for a 1-bed apartment in JVC?")}`, (body) => {
      const html = body.toString();
      if (filesIn(html) !== filesIn(local(fileOf(page.replace("/answer", "") || "/")).toString())) return "is from another version";
      return /og:image" content="[^"]*\/areas\/jvc\.jpg/.test(html) ? null : "has no link preview of its own";
    })),
    () => read("/api/meta", (body) => {
      const { dataTo } = JSON.parse(body.toString()) as { dataTo?: string };
      const { dataAsOf } = JSON.parse(local(EXAMPLE).toString()) as AskResult;
      return dataAsOf.startsWith(dataTo ?? "nothing") ? null : `has data to ${dataTo}, not ${dataAsOf.slice(0, 7)}`;
    }),
  ];
  // A few at a time, like a browser.
  await Promise.all(Array.from({ length: 8 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); }));
  const [answer, sales] = [bodies.get(EXAMPLE), bodies.get(RECORDS)];
  if (answer && sales) problems.push(...answerProblems(JSON.parse(answer.toString()) as AskResult, JSON.parse(sales.toString()) as SalesFile));
  return problems.sort();
}
