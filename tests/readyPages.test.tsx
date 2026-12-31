// Draws every kind of ready-made page from the sample data, as data/cfPages.tsx does from the real records.

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { fillPage } from "../data/pageFile";
import { checkFile, checkPage, renderPage } from "../data/renderPage";
import app from "../server/app";
import { areaData, pageMeta } from "../server/areaData";
import { MAP_SLUG } from "../server/areaMap";
import { getAreaPages } from "../server/areaPages";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import { commercialData, commercialKindData, commercialSlugs } from "../server/commercialData";
import { compareData } from "../server/compareAreas";
import { findData } from "../server/findArea";
import { marketData } from "../server/market";
import { commercialSalesData, salesData } from "../server/salesRecords";
import { rentBuyData } from "../server/rentOrBuy";
import type { Meta, Snapshot } from "../web/src/api";
import App from "../web/src/App";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import type { HomeData } from "../web/src/homeData";
import { setLanguage, type Language } from "../web/src/language";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
afterEach(() => setLanguage("en"));

const getJson = async <T,>(path: string) => await (await app.request(path)).json() as T;
async function drawHome(language: Language) {
  setLanguage(language);
  const home: HomeData = { language, meta: await getJson<Meta>("/api/meta"), snapshot: await getJson<Snapshot>(`/api/snapshot?lang=${language}`) };
  return { home, html: await renderPage(<App home={home} />) };
}

describe("the ready-made home page", () => {
  it("has the search box, tools, map, figures and skip link before any code runs", async () => {
    const { home, html } = await drawHome("en");
    for (const part of ['href="#main"', 'id="main"', 'id="question"', 'href="/find"', 'href="/areas/map"', 'id="snapshot-heading"', home.snapshot.monthLabel, home.snapshot.busiest[0]!.name, "How it works"]) expect(html, part).toContain(part);
    expect(html).not.toMatch(/animate-pulse|invisible/);
    expect(html.match(/<circle/g)!.length).toBeGreaterThan(3);
  });

  it("links to Arabic pages, with Arabic figures, on /ar", async () => {
    const { home, html } = await drawHome("ar");
    expect(html).toContain('href="/ar/find"');
    expect(html).toContain(home.snapshot.monthLabel);
    expect(home.snapshot.monthLabel).not.toMatch(/[A-Za-z]/);
    const file = fillPage(template, { title: "t", description: "d", language: "ar", path: "/ar", englishPath: "/", arabicPath: "/ar", body: html, data: home, dataId: "home-data" });
    const saved = /<script type="application\/json" id="home-data">([\s\S]*?)<\/script>/.exec(file)![1]!;
    expect(JSON.parse(saved)).toEqual(home);
    expect(file).not.toContain('id="area-data"');
  });
});

describe("every kind of ready-made page", () => {
  it.each(["en", "ar"] satisfies Language[])("finishes drawing and shows no folder (%s)", async (language) => {
    setLanguage(language);
    const [area] = await getAreaPages();
    const [building] = await getBuildingPages();
    const office = (await commercialSlugs()).find((slug) => slug.startsWith("offices/"));
    expect(office).toBeDefined();
    const pages: Record<string, unknown> = {
      areas: await areaData(null, language), map: await areaData(MAP_SLUG, language), area: await areaData(area!.slug, language),
      buildings: await buildingData(null, language), ...(building ? { building: await buildingData(building.slug, language) } : {}),
      rentOrBuy: await rentBuyData(language), compare: await compareData(language, "areas"), compareBuildings: await compareData(language, "buildings"),
      find: await findData(language), market: await marketData(), sales: await salesData(language),
      commercial: await commercialData(language), offices: await commercialKindData("offices", null, language), shops: await commercialKindData("shops", null, language), commercialSales: await commercialSalesData(language),
      ...(office ? { officeArea: await commercialKindData("offices", office.split("/")[1]!, language) } : {}), missing: { meta: await pageMeta(), notFound: true },
    };
    for (const [name, data] of Object.entries(pages)) {
      const html = await renderPage(<AreaContent data={JSON.parse(JSON.stringify(data)) as AreaData} />);
      expect(html.length, name).toBeGreaterThan(1000);
      expect(() => checkPage(html, name)).not.toThrow();
    }
  });

  it("finds a folder in a built script, but not a script's own code", () => {
    expect(() => checkFile('x="/Users/someone/app/web/src/App.tsx"', "static/a.js")).toThrow("/Users/someone/app");
    expect(() => checkFile('/^file:\\/\\//.test(u);y="/home/"', "static/a.js")).not.toThrow();
    expect(() => checkFile("<!--$!-->", "index.html")).toThrow("didn't finish");
  });
});

describe("opening the home page's address", () => {
  const script = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).find((text) => text.includes('getItem("language")'))!;
  function open(pathname: string, search = "", { saved = null as string | null, browser = "en", page = pathname.startsWith("/ar") ? "ar" : "en", hash = "" } = {}) {
    const root = { lang: page, dir: "ltr", dataset: {} as { wait?: string } };
    let sentTo: string | null = null;
    runInNewContext(script, { URLSearchParams, location: { pathname, search, hash, replace: (to: string) => { sentTo = to; } }, localStorage: { getItem: (key: string) => (key === "language" ? saved : null) }, navigator: { language: browser }, window: { matchMedia: () => ({ matches: false }) }, document: { documentElement: root, createElement: () => ({}), head: { appendChild: () => undefined } } });
    return { sentTo, hidden: root.dataset.wait !== undefined, language: root.lang };
  }

  it("sends an old ?lang=ar link to /ar, with its question", () => {
    expect(open("/", "?lang=ar", { saved: "en" })).toEqual({ sentTo: "/ar", hidden: true, language: "ar" });
    expect(open("/", "?q=villas+in+JVC&lang=ar&beds=2", { hash: "#main" }).sentTo).toBe("/ar?q=villas+in+JVC&beds=2#main");
    for (const search of ["", "?lang=en", "?q=JVC"]) expect(open("/", search).sentTo, search).toBeNull();
    expect(open("/ar", "?lang=ar").sentTo).toBeNull();
  });

  it("shows the ready-made page only to visitors it's right for", () => {
    expect(open("/").hidden).toBe(false);
    expect(open("/ar").hidden).toBe(false);
    expect(open("/", "?q=villas in JVC").hidden).toBe(true);
    expect(open("/", "", { saved: "ar" })).toMatchObject({ hidden: true, language: "ar" });
    expect(open("/", "", { browser: "ar-AE" }).hidden).toBe(true);
    expect(open("/areas/jvc", "?q=villas").hidden).toBe(false);
  });
});

describe("the home page's language switch", () => {
  it.each([["en", "/ar", "ar", "العربية"], ["ar", "/?lang=en", "en", "English"]] as const)("is a real link on the %s page", async (language, href, next, name) => {
    const { html } = await drawHome(language);
    const header = /<header[\s\S]*?<\/header>/.exec(html)![0];
    expect(header).toMatch(new RegExp(`<a href="${href.replace("?", "\\?")}" lang="${next}" hrefLang="${next}"[^>]*>${name}</a>`));
    expect(header).not.toMatch(new RegExp(`<button[^>]*lang="${next}"`));
  });
});
