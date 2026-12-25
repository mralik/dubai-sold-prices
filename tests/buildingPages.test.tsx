import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { arabicSentence } from "../server/arabic/write";
import { ask } from "../server/ask";
import { buildingData } from "../server/buildingData";
import { buildingPageFor, getBuildings, MIN_PAGE_SALES } from "../server/buildingDirectory";
import { arabicBuildingPage, getBuildingPages } from "../server/buildingPages";
import { query } from "../server/database";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { buildingPath, readAreaRoute } from "../web/src/areaRoute";
import { setLanguage } from "../web/src/language";
import { fillPage } from "../data/pageFile";

afterEach(() => setLanguage("en"));

describe("which buildings get a page", () => {
  it("needs enough sales, and 10 of one kind of home", async () => {
    const pages = await getBuildingPages();
    expect(pages.length).toBeGreaterThan(5);
    for (const page of pages) {
      expect(page.sales).toBeGreaterThanOrEqual(MIN_PAGE_SALES);
      expect(page.main!.all.count).toBeGreaterThanOrEqual(10);
    }
  });

  it("gives each its own plain address", async () => {
    const slugs = (await getBuildingPages()).map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });

  it("leads from a building, and only from one with a page", async () => {
    const [first] = await getBuildings();
    expect(await buildingPageFor(first!.key)).toMatchObject({ slug: first!.slug, name: first!.name });
    expect(await buildingPageFor("atlantis|Palm Jumeirah")).toBeNull();
  });
});

describe("building figures", () => {
  it("add up to every sale", async () => {
    for (const page of await getBuildingPages()) {
      expect(page.ready + page.offPlan).toBe(page.sales);
      expect(page.homes.reduce((sum, home) => sum + home.all.count, page.otherSales)).toBe(page.sales);
      expect(page.latest.length).toBe(Math.min(10, page.sales));
      const dates = page.latest.map((sale) => sale.instance_date);
      expect(dates).toEqual([...dates].sort().reverse());
    }
  });

  it("are the ones the answers give, and the answer leads to the page", async () => {
    const page = (await getBuildingPages()).find((item) => item.main!.question)!;
    const result = await ask(page.main!.question!);
    expect(result.summary).toMatchObject({ count: page.main!.all.count, medianPrice: page.main!.all.median });
    expect(result.buildingPage?.slug).toBe(page.slug);
  });

  it("compares with the rest of the area, without the building's own sales", async () => {
    const page = (await getBuildingPages()).find((item) => item.comparison)!;
    const place = (await getBuildings()).find((item) => item.slug === page.slug)!;
    const { comparison: found, main } = page;
    const total = (await query<{ n: number }>("SELECT COUNT(*) AS n FROM sales WHERE area_name_en = ? AND property_type = ? AND rooms = ? AND registration = ?", [place.area, main!.type, main!.rooms, found!.registration]))[0]!.n;
    expect(found!.hereSales + found!.areaSales).toBe(total);
    expect(Math.min(found!.hereSales, found!.areaSales)).toBeGreaterThanOrEqual(10);
  });

  it("suggests only questions about the same building, in both languages", async () => {
    for (const page of (await getBuildingPages()).slice(0, 4)) for (const question of [...page.questions, ...arabicBuildingPage(page).questions]) {
      const result = await ask(question);
      expect(result.unsupported, question).toBeNull();
      expect(result.buildingPage?.slug, question).toBe(page.slug);
    }
  });

  it("writes a yield question about a building named with its area", () => {
    expect(arabicSentence("Rental yield for 1-bed apartments in The Haven in Majan")).toContain("العائد الإيجاري للشقق بغرفة نوم واحدة");
  });
});

describe("the building page", () => {
  it("reads its address", () => {
    expect(readAreaRoute("/ar/buildings/princess-tower")).toEqual({ section: "buildings", language: "ar", slug: "princess-tower" });
    expect(readAreaRoute(buildingPath(null, "en"))).toEqual({ section: "buildings", language: "en", slug: null });
    expect(readAreaRoute("/buildingsx")).toBeNull();
  });

  it("shows the figures and links to its area", async () => {
    const [page] = await getBuildingPages();
    const data = await buildingData(page!.slug, "en") as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    expect(html).toContain(`href="/areas/${page!.areaPage!.slug}"`);
    expect(html).not.toMatch(/NaN|undefined|null/);
    expect(metaFor(data).title).toContain(page!.name);
  });

  it("writes a finished file for each language", async () => {
    const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
    const [page] = await getBuildingPages();
    const data = await buildingData(page!.slug, "ar") as AreaData;
    const html = fillPage(template, { ...metaFor(data), language: "ar", path: buildingPath(page!.slug, "ar"), englishPath: buildingPath(page!.slug, "en"), arabicPath: buildingPath(page!.slug, "ar"), body: "", data });
    expect(html).toContain(`<link rel="canonical" href="https://dubai.thealik.com/ar/buildings/${page!.slug}" />`);
  });

  it("leaves no English on an Arabic page, apart from names", async () => {
    setLanguage("ar");
    const [page] = await getBuildingPages();
    for (const slug of [page!.slug, null]) {
      const html = renderToStaticMarkup(<AreaContent data={await buildingData(slug, "ar") as AreaData} />);
      const words = html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " ").match(/[A-Za-z]{3,}/g) ?? [];
      expect(words.filter((word) => !/^(?:data|dubai|Ali|Kalantari|Burj|Khalifa|Area)$/.test(word)), String(slug)).toEqual([]);
    }
  });

  it("has no page for an unknown building", async () => expect(await buildingData("atlantis", "en")).toBeNull());
});
