// Local API server on http://localhost:8787. Vite forwards /api calls here.

import { readFileSync, existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import app from "./app";
import { areaData } from "./areaData";
import { buildingData } from "./buildingData";
import { compareData } from "./compareAreas";
import { findData, findPrices } from "./findArea";
import { buildingNames } from "./buildingNames";
import { packedFits } from "./buildingFitData";
import { suggestions } from "./suggestions";
import { commercialData, commercialKindData, commercialRecords } from "./commercialData";
import { commercialSalesData, salesData, salesFile } from "./salesRecords";
import { aboutData, legalData } from "./aboutData";
import { savedData, savedPlaces } from "./savedPlaces";
import { marketData } from "./market";
import { priceChangesData } from "./changeRanking";
import { reportsData } from "./reports";
import { rentBuyData } from "./rentOrBuy";
import { getDb } from "./db";
import { plannerMode } from "./ask";

// Load .env without an extra dependency.
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}

// The area pages. The live site has them as files instead (data/cfPages.tsx).
app.get("/api/areas/:slug?", async (c) => {
  const slug = c.req.param("slug");
  const data = await areaData(slug ?? null, c.req.query("lang") === "ar" ? "ar" : "en");
  return data ? c.json(data) : c.json({ error: "There's no page for this area." }, 404);
});

app.get("/api/buildings/:slug?", async (c) => {
  const data = await buildingData(c.req.param("slug") ?? null, c.req.query("lang") === "ar" ? "ar" : "en");
  return data ? c.json(data) : c.json({ error: "There's no page for this building." }, 404);
});

app.get("/api/rent-or-buy", async (c) => c.json(await rentBuyData(c.req.query("lang") === "ar" ? "ar" : "en")));

app.get("/api/commercial/:kind?/:slug?", async (c) => {
  const language = c.req.query("lang") === "ar" ? "ar" : "en", kind = c.req.param("kind"), slug = c.req.param("slug");
  const data = !kind ? await commercialData(language) : kind === "sales" && !slug ? await commercialSalesData(language) : await commercialKindData(kind, slug ?? null, language);
  return data ? c.json(data) : c.json({ error: "There's no page for this address." }, 404);
});
app.get("/api/sales", async (c) => c.json(await salesData(c.req.query("lang") === "ar" ? "ar" : "en")));
app.get("/find-prices.json", async (c) => c.json(await findPrices()));
app.get("/building-fits.json", async (c) => c.json(await packedFits()));
app.get("/suggestions.json", async (c) => c.json(await suggestions()));
app.get("/building-names.json", async (c) => c.json(await buildingNames()));
app.get("/saved-places.json", async (c) => c.json(await savedPlaces("en")));
app.get("/saved-places-ar.json", async (c) => c.json(await savedPlaces("ar")));
app.get("/api/saved", async (c) => c.json(await savedData()));
app.get("/records/:file{[a-z0-9-]+\\.json}", async (c) => {
  const name = c.req.param("file").replace(/\.json$/, "");
  const file = (await commercialRecords()).get(name) ?? await salesFile(name);
  return file ? c.json(file) : c.notFound();
});

// Counted on the live site only (worker/searchCounts.ts).
app.post("/api/report-opened", (c) => c.body(null, 204));
app.get("/api/about-data", async (c) => c.json(await aboutData()));
app.get("/api/privacy", async (c) => c.json(await legalData("privacy")));
app.get("/api/terms", async (c) => c.json(await legalData("terms")));
app.get("/api/reports/:slug?", async (c) => {
  const data = await reportsData(c.req.param("slug") ?? null, c.req.query("lang") === "ar" ? "ar" : "en");
  return data ? c.json(data) : c.json({ error: "There's no report for this month." }, 404);
});
app.get("/api/market/price-changes", async (c) => c.json(await priceChangesData(c.req.query("lang") === "ar" ? "ar" : "en")));
app.get("/api/market", async (c) => c.json(await marketData()));

app.get("/api/find", async (c) => c.json(await findData(c.req.query("lang") === "ar" ? "ar" : "en")));
app.get("/api/compare/:kind{buildings}?", async (c) => c.json(await compareData(c.req.query("lang") === "ar" ? "ar" : "en", c.req.param("kind") ? "buildings" : "areas")));

await getDb(); // build the sample database before the first request
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port });
console.log(`API ready on http://localhost:${port} (question reader: ${plannerMode() === "claude" ? "Claude" : "built-in"})`);
