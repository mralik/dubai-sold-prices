// Writes a ready-made file for every area page and the map, in both languages, plus the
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
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { areaPath } from "../web/src/areaRoute";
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
let bytes = 0;

for (const language of ["en", "ar"] satisfies Language[]) {
  setLanguage(language);
  mkdirSync(new URL(`.${areaPath(null, language)}/`, dist), { recursive: true });
  for (const slug of slugs) {
    const data = JSON.parse(JSON.stringify(await areaData(slug, language))) as AreaData;
    const html = fillPage(template, {
      ...metaFor(data),
      language, path: areaPath(slug, language), englishPath: areaPath(slug, "en"), arabicPath: areaPath(slug, "ar"),
      body: renderToString(<AreaContent data={data} />), data,
    });
    bytes += html.length;
    writeFileSync(new URL(`.${areaPath(slug, language)}.html`, dist), html);
  }
}
writeFileSync(new URL("sitemap.xml", dist), sitemap(slugs.map((slug) => ({ en: areaPath(slug, "en"), ar: areaPath(slug, "ar") }))));
console.log(`Wrote ${slugs.length * 2} area pages (${Math.round(bytes / slugs.length / 2 / 1024)} KB each on average) and sitemap.xml.`);
