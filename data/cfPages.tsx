// Writes a ready-made file for every area and building page, the map and the calculator, in both languages, plus the
// sitemap. Each file holds the finished page and its figures, so visitors and
// search engines get it without any database reads or Worker time.
//
//   DATA_MODE=dld tsx data/cfPages.tsx     (after vite build)

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import "../server/db";
import { areaData } from "../server/areaData";
import { MAP_SLUG, pointFor } from "../server/areaMap";
import { getAreaPages } from "../server/areaPages";
import { rentBuyData } from "../server/rentOrBuy";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { areaPath, buildingPath, rentBuyPath } from "../web/src/areaRoute";
import { setLanguage, type Language } from "../web/src/language";
import { fillPage, sitemap } from "./pageFile";

if (process.env.DATA_MODE !== "dld") throw new Error("Run with DATA_MODE=dld.");
// The public demo always uses the free built-in reader.
delete process.env.ANTHROPIC_API_KEY;

const dist = new URL("../dist/", import.meta.url);
const template = readFileSync(new URL("index.html", dist), "utf8");
const pages = await getAreaPages();
const slugs = [null, MAP_SLUG, ...pages.map((page) => page.slug)];
const unplaced = pages.filter((page) => !pointFor(page)).map((page) => `${page.kind}:${page.place}`);
if (unplaced.length) console.warn(`Not on the map until server/areaPoints.json has a position: ${unplaced.join(", ")}`);
const buildingSlugs = [null, ...(await getBuildingPages()).map((page) => page.slug)];
const sets = [
  { slugs, path: areaPath, load: areaData },
  { slugs: buildingSlugs, path: buildingPath, load: buildingData },
  { slugs: [null], path: (_slug: string | null, language: Language) => rentBuyPath(language), load: (_slug: string | null, language: Language) => rentBuyData(language) },
];
let bytes = 0;

for (const language of ["en", "ar"] satisfies Language[]) {
  setLanguage(language);
  for (const { slugs: names, path, load } of sets) {
    mkdirSync(new URL(`.${path(null, language)}/`, dist), { recursive: true });
    for (const slug of names) {
      const data = JSON.parse(JSON.stringify(await load(slug, language))) as AreaData;
      const html = fillPage(template, {
        ...metaFor(data),
        language, path: path(slug, language), englishPath: path(slug, "en"), arabicPath: path(slug, "ar"),
        body: renderToString(<AreaContent data={data} />), data,
      });
      bytes += html.length;
      writeFileSync(new URL(`.${path(slug, language)}.html`, dist), html);
    }
  }
}
const addresses = sets.flatMap(({ slugs: names, path }) => names.map((slug) => ({ en: path(slug, "en"), ar: path(slug, "ar") })));
writeFileSync(new URL("sitemap.xml", dist), sitemap(addresses));
console.log(`Wrote ${slugs.length * 2} area pages and ${buildingSlugs.length * 2} building pages, the calculator (${Math.round(bytes / addresses.length / 2 / 1024)} KB each on average) and sitemap.xml.`);
