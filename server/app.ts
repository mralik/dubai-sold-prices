// HTTP API, built with Hono. Runs on Cloudflare (worker/index.ts) and locally (dev.ts).

import { Hono } from "hono";
import { areaDirectory, getAreaPages } from "./areaPages";
import { AREAS } from "./areas";
import { arabicSentence, arabicSnapshot } from "./arabic/write";
import { ask, plannerMode } from "./ask";
import { readFilters } from "./filters";
import { getSnapshot } from "./snapshot";
import { CLAUDE_MODEL } from "./claudePlanner";
import { buildingKey, canonicalBuilding } from "./buildings";
import { query } from "./database";
import { DATA_INFO } from "./dataMode";

const SAMPLE_EXAMPLE_QUESTIONS = [
  "Where can I buy a 1-bed apartment under AED 1M?",
  "What did 2-bed apartments in JVC sell for in the last 6 months?",
  "Price per sq ft in Dubai Marina month by month this year",
  "Compare Downtown and Business Bay 1-bed prices in 2025",
  "How many off-plan sales in Dubai Creek Harbour last year?",
  "Villa prices in Dubai Hills over time since 2024",
  "Will prices in JLT go up next year?",
];

function friendlyAreaName(officialName: string): string {
  if (officialName === "Business Bay") return officialName;
  const alias = AREAS.find((area) => area.name === officialName)?.aliases[0];
  if (!alias) return officialName;
  if (/^[a-z]{2,4}$/.test(alias)) return alias.toUpperCase();
  return alias.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dldExamples(topAreas: string[]): string[] {
  const labels = topAreas.map(friendlyAreaName);
  const [first = "Dubai", second = first] = labels;
  const third = labels.slice(2).find((label) => !/^(?:Al |Wadi |Madinat |Jabal |Me')/.test(label)) ?? second;
  return [
    "Is AED 1.2M fair for a 1-bed apartment in JVC?",
    ...(DATA_INFO.rents ? ["Is AED 85K a fair rent for a 1-bed apartment in JVC?"] : []),
    "Where can I buy a 1-bed apartment under AED 1M?",
    "How have JVC 1-bed prices changed since 2020?",
    DATA_INFO.rents ? "Rental yield for 1-bed apartments in Dubai Marina" : `Compare ${first} and ${second} 1-bed apartment prices`,
    canonicalBuilding(buildingKey("Princess Tower", "Marsa Dubai")) ? "2-bed apartments in Princess Tower" : `How many off-plan sales were recorded in ${third}?`,
  ];
}

const app = new Hono();

// Simple per-visitor limit: 30 questions a minute, counted in memory. On Cloudflare each copy of the
// Worker has its own count, so worker/rateLimit.ts adds a limit they share.
const hits = new Map<string, { windowStart: number; count: number }>();
function allowRequest(key: string): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || now - entry.windowStart > 60_000) {
    hits.set(key, { windowStart: now, count: 1 });
    return true;
  }
  entry.count++;
  return entry.count <= 30;
}

app.get("/api/meta", async (c) => {
  const [[row], topAreaRows] = await Promise.all([
    query<{ total: number }>("SELECT COUNT(*) AS total FROM sales"),
    DATA_INFO.mode === "dld"
      ? query<{ area: string; total: number }>("SELECT area_name_en AS area, COUNT(*) AS total FROM sales GROUP BY area_name_en ORDER BY total DESC LIMIT 20")
      : Promise.resolve([]),
  ]);
  const examples = DATA_INFO.mode === "dld" ? dldExamples(topAreaRows.map((area) => area.area)) : SAMPLE_EXAMPLE_QUESTIONS;
  return c.json({
    areas: AREAS.map((a) => a.name),
    dataFrom: DATA_INFO.from,
    dataTo: DATA_INFO.to,
    historyFrom: DATA_INFO.historyFrom,
    rents: DATA_INFO.rents && { from: DATA_INFO.rents.from, windowFrom: DATA_INFO.rents.windowFrom, windowTo: DATA_INFO.rents.windowTo },
    latestTransactionDate: DATA_INFO.latestTransactionDate,
    dataSourceLabel: DATA_INFO.sourceLabel,
    dataAttribution: DATA_INFO.attribution,
    totalSales: row?.total ?? 0,
    planner: plannerMode(),
    model: plannerMode() === "claude" ? CLAUDE_MODEL : null,
    examples,
    arabicExamples: examples.map((question) => arabicSentence(question) ?? question),
    sampleData: DATA_INFO.sampleData,
    areaPages: areaDirectory(await getAreaPages()),
  });
});

app.get("/api/snapshot", async (c) => {
  try {
    const snapshot = await getSnapshot();
    return c.json(c.req.query("lang") === "ar" ? arabicSnapshot(snapshot) : snapshot);
  } catch (err) {
    console.error("snapshot failed:", err);
    return c.json({ error: "The monthly snapshot could not be prepared." }, 500);
  }
});

app.post("/api/ask", async (c) => {
  const visitor = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "local";
  if (!allowRequest(visitor)) return c.json({ error: "Too many questions. Please wait a minute and try again." }, 429);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Send JSON like {\"question\": \"...\"}." }, 400);
  }
  const question = typeof body === "object" && body !== null && "question" in body ? String((body as { question: unknown }).question ?? "").trim() : "";
  if (question.length < 3) return c.json({ error: "Type a question first." }, 400);
  if (question.length > 300) return c.json({ error: "Please keep questions under 300 characters." }, 400);

  const language = (body as { language?: unknown }).language === "ar" ? "ar" : "en";
  try {
    const result = await ask(question, language, readFilters((body as { filters?: unknown }).filters));
    // Without the AI backup's reply the answer may be better next time, so it isn't cached.
    if (result.planner.retry) c.header("cache-control", "no-store");
    // Only whether it had figures to show, or checked a price or rent, for the daily counts (worker/searchCounts.ts).
    c.header("x-answered", result.unsupported !== null || result.summary?.count === 0 ? "no" : result.priceCheck || result.rentCheck ? "check" : "yes");
    return c.json(result);
  } catch (err) {
    console.error("ask failed:", err);
    return c.json({ error: "Something went wrong answering that. Please try again." }, 500);
  }
});

export default app;
