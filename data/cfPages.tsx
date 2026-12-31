// Writes a ready-made file for the home page, every area and building page, the map, the calculator, the comparison, the finder and the market page, in both languages, plus the
// sitemap and the preview pictures of the areas and buildings. Each file holds the finished page and its figures, so visitors and
// search engines get it without any database reads or Worker time.
//
//   DATA_MODE=dld tsx data/cfPages.tsx     (after vite build)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import "../server/db";
import api from "../server/app";
import { areaData, pageMeta } from "../server/areaData";
import { MAP_SLUG, pointFor } from "../server/areaMap";
import { aboutData, legalData } from "../server/aboutData";
import { getAreaPages } from "../server/areaPages";
import { compareData } from "../server/compareAreas";
import { findData, findPrices } from "../server/findArea";
import type { AskResult } from "../server/ask";
import { READY_ANSWERS } from "../web/src/api";
import { buildingNames } from "../server/buildingNames";
import { packedFits } from "../server/buildingFitData";
import { suggestions } from "../server/suggestions";
import { commercialData, commercialKindData, commercialRecords, commercialSalesData, commercialSlugs } from "../server/commercialData";
import { salesData, salesFile, salesSlugs } from "../server/salesRecords";
import { priceChangesData } from "../server/changeRanking";
import { loadMarket, marketData } from "../server/market";
import { reportMonths, reportsData, reportSlug } from "../server/reports";
import { rentBuyData } from "../server/rentOrBuy";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import type { Meta, Snapshot } from "../web/src/api";
import App from "../web/src/App";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import type { HomeData } from "../web/src/homeData";
import { PlaceCard } from "../web/src/components/PlaceCard";
import { placeCard } from "../web/src/placeCard";
import { reportCard } from "../web/src/marketReport";
import { homeMeta, metaFor } from "../web/src/areaMeta";
import { aboutDataPath, areaPath, buildingPath, commercialPath, compareBuildingsPath, comparePath, findPath, marketPath, priceChangesPath, privacyPath, rentBuyPath, reportsPath, savedPath, termsPath } from "../web/src/areaRoute";
import { salesPath } from "../web/src/sales";
import { setLanguage, type Language } from "../web/src/language";
import { savedData, savedPlaces } from "../server/savedPlaces";
import { cardKey, drawCards, type CardJob } from "./drawCards";
import { fillPage, SITE, sitemap } from "./pageFile";
import { datePage, type PageDates } from "./pageDates";
import { checkPage, renderPage } from "./renderPage";

if (process.env.DATA_MODE !== "dld") throw new Error("Run with DATA_MODE=dld.");
// The public demo always uses the free built-in reader.
delete process.env.ANTHROPIC_API_KEY;

const dist = new URL("../dist/", import.meta.url);
const template = readFileSync(new URL("index.html", dist), "utf8");
if (!template.includes('<div id="root"></div>')) throw new Error("dist/index.html is already a finished page. Run the whole build again: npm run cf:build.");
const pages = await getAreaPages();
const slugs = [null, MAP_SLUG, ...pages.map((page) => page.slug)];
const unplaced = pages.filter((page) => !pointFor(page)).map((page) => `${page.kind}:${page.place}`);
if (unplaced.length) console.warn(`Not on the map until server/areaPoints.json has a position: ${unplaced.join(", ")}`);
const buildingSlugs = [null, ...(await getBuildingPages()).map((page) => page.slug)];
const reports = reportMonths().map(reportSlug);
/** The share picture is only here, where it's drawn (see cardFor). */
const reportData = async (slug: string | null, language: Language) => {
  const data = await reportsData(slug, language);
  return data && "report" in data ? { ...data, report: { ...data.report, picture: `/cards/${language}${reportsPath(slug, "en")}.jpg` } } : data;
};
const commercialPage = (slug: string | null, language: Language) => {
  if (slug === null) return commercialData(language);
  const [kind, area = null] = slug.split("/") as [string, string?];
  return kind === "sales" ? commercialSalesData(language) : commercialKindData(kind, area, language);
};
const sets = [
  { slugs, path: areaPath, load: areaData },
  { slugs: buildingSlugs, path: buildingPath, load: buildingData },
  { slugs: [null], path: (_slug: string | null, language: Language) => rentBuyPath(language), load: (_slug: string | null, language: Language) => rentBuyData(language) },
  { slugs: [null, "buildings"], path: (slug: string | null, language: Language) => (slug ? compareBuildingsPath : comparePath)(language), load: (slug: string | null, language: Language) => compareData(language, slug ? "buildings" : "areas") },
  { slugs: [null], path: (_slug: string | null, language: Language) => findPath(language), load: (_slug: string | null, language: Language) => findData(language) },
  { slugs: [null], path: (_slug: string | null, language: Language) => marketPath(language), load: () => marketData() },
  { slugs: [null], path: (_slug: string | null, language: Language) => priceChangesPath(language), load: (_slug: string | null, language: Language) => priceChangesData(language) },
  ...(reports.length ? [{ slugs: [null, ...reports], path: reportsPath, load: reportData }] : []),
  { slugs: [null], path: (_slug: string | null, language: Language) => salesPath(language), load: (_slug: string | null, language: Language) => salesData(language) },
  { slugs: [null, ...await commercialSlugs(), "sales"], path: commercialPath, load: commercialPage },
  { slugs: [null], path: (_slug: string | null, language: Language) => aboutDataPath(language), load: () => aboutData() },
  { slugs: [null], path: (_slug: string | null, language: Language) => privacyPath(language), load: () => legalData("privacy") },
  { slugs: [null], path: (_slug: string | null, language: Language) => termsPath(language), load: () => legalData("terms") },
];
if (!loadMarket()) throw new Error("data/processed/market.json is missing. Run npm run data:market.");
let bytes = 0;
const DATES = new URL("page-dates.json", import.meta.url);
const datesBefore: PageDates = existsSync(DATES) ? JSON.parse(readFileSync(DATES, "utf8")) as PageDates : {};
const dates: PageDates = {};
const today = new Date().toISOString().slice(0, 10);
const cards: CardJob[] = [];

/** The preview picture of an area or building. Its address changes with it, because apps keep the pictures they have seen. */
function cardFor(data: AreaData, path: string, language: Language) {
  const card = "page" in data ? placeCard(data.page) : "building" in data ? placeCard(data.building) : "report" in data ? reportCard(data.report) : null;
  if (!card) return undefined;
  const html = renderToStaticMarkup(<PlaceCard card={card} />);
  const file = `/cards/${language}${path}.jpg`;
  cards.push({ html, file: fileURLToPath(new URL(`.${file}`, dist)) });
  return { url: `${SITE}${file}?v=${cardKey(html).slice(0, 8)}`, alt: card.alt };
}

async function getJson<T>(path: string): Promise<T> {
  const response = await api.request(path);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return await response.json() as T;
}

for (const language of ["en", "ar"] satisfies Language[]) {
  setLanguage(language);
  for (const { slugs: names, path, load } of sets) {
    for (const slug of names) {
      const data = JSON.parse(JSON.stringify(await load(slug, language))) as AreaData;
      // The small map and the links to offices and shops are part of the design, so they don't change the page's date.
      const { spot: _spot, commercial: _commercial, ...figures } = data as AreaData & { spot?: unknown; commercial?: unknown };
      // Every update has a new file date, which isn't new information either.
      datePage(datesBefore, dates, path(slug, language), "report" in figures ? { ...figures, report: { ...figures.report, asOf: "" } } : figures, today);
      const html = fillPage(template, {
        ...metaFor(data),
        language, path: path(slug, language), englishPath: path(slug, "en"), arabicPath: path(slug, "ar"),
        image: cardFor(data, path(slug, "en"), language),
        body: await renderPage(<AreaContent data={data} />), data,
      });
      checkPage(html, path(slug, language));
      bytes += html.length;
      const file = new URL(`.${path(slug, language)}.html`, dist);
      mkdirSync(new URL("./", file), { recursive: true });
      writeFileSync(file, html);
    }
  }
  const homePath = language === "ar" ? "/ar" : "/";
  const home: HomeData = { language, meta: await getJson<Meta>("/api/meta"), snapshot: await getJson<Snapshot>(`/api/snapshot?lang=${language}`) };
  const homeHtml = fillPage(template, {
    ...homeMeta(), language, path: homePath, englishPath: "/", arabicPath: "/ar",
    body: await renderPage(<App home={home} />), data: home, dataId: "home-data",
  });
  checkPage(homeHtml, homePath);
  // The answers to the examples on the home page (see askQuestion in web/src/api.ts).
  const examples = ((language === "ar" ? home.meta.arabicExamples : home.meta.examples) ?? []).slice(0, READY_ANSWERS);
  mkdirSync(new URL("answers/", dist), { recursive: true });
  for (const [i, question] of examples.entries()) {
    const response = await api.request("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, language }) });
    const answer = await response.json() as AskResult;
    if (!response.ok || answer.unsupported || answer.question !== question) throw new Error(`The example "${question}" has no answer.`);
    writeFileSync(new URL(`answers/${language}-${i}.json`, dist), JSON.stringify(answer));
  }
  writeFileSync(new URL(language === "ar" ? "ar.html" : "index.html", dist), homeHtml);
  // The saved places are in the visitor's browser, so this page has nothing for a search engine and isn't in the sitemap.
  const saved = JSON.parse(JSON.stringify(await savedData())) as AreaData;
  const savedHtml = fillPage(template, { ...metaFor(saved), language, path: savedPath(language), englishPath: savedPath("en"), arabicPath: savedPath("ar"), body: await renderPage(<AreaContent data={saved} />), data: saved, listed: false });
  checkPage(savedHtml, savedPath(language));
  writeFileSync(new URL(`.${savedPath(language)}.html`, dist), savedHtml);
  writeFileSync(new URL(language === "ar" ? "saved-places-ar.json" : "saved-places.json", dist), JSON.stringify(await savedPlaces(language)));
  // For addresses the site doesn't have. The Worker sends it (worker/pages.ts).
  const missing = JSON.parse(JSON.stringify({ meta: await pageMeta(), notFound: true })) as AreaData;
  const html = fillPage(template, { ...metaFor(missing), language, path: "/", englishPath: "/", arabicPath: "/ar", body: await renderPage(<AreaContent data={missing} />), data: missing, listed: false });
  checkPage(html, "404");
  writeFileSync(new URL(language === "ar" ? "ar/404.html" : "404.html", dist), html);
}
// Every sale, one file for each place. The sales page filters them in the browser, so they cost no database reads.
mkdirSync(new URL("records/", dist), { recursive: true });
const recordPlaces = await salesSlugs();
for (const slug of recordPlaces) writeFileSync(new URL(`records/${slug}.json`, dist), JSON.stringify(await salesFile(slug)));
console.log(`Wrote the sales of ${recordPlaces.length} places for the sales page.`);
const commercialFiles = await commercialRecords();
for (const [name, file] of commercialFiles) writeFileSync(new URL(`records/${name}.json`, dist), JSON.stringify(file));
console.log(`Wrote ${commercialFiles.size} lists of office and shop sales.`);
// Buildings without a page of their own, for the box on the list of buildings.
const names = await buildingNames();
writeFileSync(new URL("building-names.json", dist), JSON.stringify(names));
console.log(`Wrote the names of ${names.rows.length} more buildings for the search on the buildings page.`);
// Every place the search knows, for the list shown while someone types.
const offered = await suggestions();
writeFileSync(new URL("suggestions.json", dist), JSON.stringify(offered));
console.log(`Wrote ${offered.rows.length} names for the search box's suggestions.`);
// Each building's prices, for finding buildings that fit a budget.
const fits = await packedFits();
writeFileSync(new URL("building-fits.json", dist), JSON.stringify(fits));
console.log(`Wrote the prices of ${fits.rows.length} buildings for the page that finds them by budget.`);
// Every price in each area, for a search with a minimum price.
writeFileSync(new URL("find-prices.json", dist), JSON.stringify(await findPrices()));
// The home page shows the newest month, so its date is the data's.
const homeDate = datePage(datesBefore, dates, "/", await pageMeta(), today);
const addresses = [{ en: "/", ar: "/ar", date: homeDate }, ...sets.flatMap(({ slugs: names, path }) => names.map((slug) => {
  const [en, ar] = [path(slug, "en"), path(slug, "ar")];
  return { en, ar, date: dates[en]!.date > dates[ar]!.date ? dates[en]!.date : dates[ar]!.date };
}))];
writeFileSync(new URL("sitemap.xml", dist), sitemap(addresses));
writeFileSync(DATES, JSON.stringify(dates));
console.log(`${Object.keys(dates).filter((path) => dates[path]!.hash !== datesBefore[path]?.hash).length} of ${Object.keys(dates).length} pages have new figures since the last build.`);
console.log(`Wrote the home page in both languages, ${slugs.length * 2} area pages and ${buildingSlugs.length * 2} building pages, the calculator, the comparisons, the finder, the market page and the page about the data (${Math.round(bytes / addresses.length / 2 / 1024)} KB each on average) and sitemap.xml.`);

const pictures = await drawCards(cards);
console.log(`Wrote ${cards.length} preview pictures (${Math.round(pictures.bytes / cards.length / 1024)} KB each on average), ${pictures.drawn} of them newly drawn.`);
if (pictures.tooLong.length) console.warn(`Text doesn't fit on: ${pictures.tooLong.join(", ")}`);
