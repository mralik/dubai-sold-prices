import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { fillPage, sitemap } from "../data/pageFile";
import app from "../server/app";
import { areaData, moreBuildingsIn } from "../server/areaData";
import { areaList, arabicAreaPage, getAreaPages } from "../server/areaPages";
import { getBuildingPages } from "../server/buildingPages";
import { slugFor } from "../server/slug";
import { ask } from "../server/ask";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { areaPageMeta } from "../web/src/areaMeta";
import { areaPath, askPath, readAreaRoute } from "../web/src/areaRoute";
import { setLanguage } from "../web/src/language";
import { readFileSync } from "node:fs";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
const pageOf = async (slug: string) => (await getAreaPages()).find((page) => page.slug === slug)!;

afterEach(() => setLanguage("en"));

describe("area page figures", () => {
  it("adds up to every sale in the area", async () => {
    for (const page of await getAreaPages()) {
      expect(page.ready + page.offPlan).toBe(page.sales);
      expect(page.homes.reduce((sum, home) => sum + home.all.count, page.otherSales)).toBe(page.sales);
      expect(page.main!.all.count).toBe(Math.max(...page.homes.map((home) => home.all.count)));
    }
  });

  it("matches the answer to the question behind each row", async () => {
    const page = await pageOf("jvc");
    expect(page).toMatchObject({ name: "JVC", place: "Jumeirah Village Circle", official: ["Jumeirah Village Circle"] });
    for (const home of page.homes) {
      const result = await ask(home.question!);
      expect(result.summary).toMatchObject({ count: home.all.count, medianPrice: home.all.median });
    }
    const rent = (await ask(page.main!.question!)).rent!.rows[0]!;
    expect(page.mainYield).toBe(rent.yield);
  });

  it("charts the same yearly rents as the answer, new and renewed contracts apart", async () => {
    const page = await pageOf("jvc");
    expect(page.rentTrends.length).toBeGreaterThan(1);
    for (const { home, history } of page.rentTrends) {
      expect(history.lines.map((line) => line.label)).toEqual(["New contracts", "Renewed contracts"]);
      expect(history).toEqual((await ask(`rents for ${home} in JVC year by year`)).history);
      // A year with too few contracts is a gap, never a zero.
      for (const point of history.lines.flatMap((line) => line.points)) expect(point.value === null).toBe(point.count < 10);
    }
    expect(arabicAreaPage(page).rentTrends[0]!.history.lines.map((line) => line.label)).toEqual(["عقود جديدة", "عقود مجددة"]);
    const data = (await areaData("jvc", "en")) as AreaData;
    expect(renderToStaticMarkup(<AreaContent data={data} />)).toContain('id="rent-trends"');
  });

  it("hides a median from fewer than 10 sales", async () => {
    for (const { homes } of await getAreaPages()) for (const home of homes) for (const side of [home.ready, home.offPlan]) expect(side.median === null).toBe(side.count < 10);
  });

  it("answers every suggested question about the same place, in both languages", async () => {
    const page = await pageOf("dubai-marina");
    expect(page.questions).toHaveLength(5);
    expect(arabicAreaPage(page).questions).toHaveLength(5);
    for (const question of [...page.questions, ...arabicAreaPage(page).questions]) {
      const result = await ask(question);
      expect(result.unsupported, question).toBeNull();
      expect(result.plan.areas, question).toEqual(["Dubai Marina"]);
    }
  });

  it("links to other places, never to itself", async () => {
    const slugs = new Set((await getAreaPages()).map((page) => page.slug));
    for (const page of await getAreaPages()) for (const link of page.similar) {
      expect(slugs.has(link.slug)).toBe(true);
      expect(link.slug).not.toBe(page.slug);
    }
  });
});

describe("area page addresses", () => {
  it("reads the area and language from the address", () => {
    expect(readAreaRoute("/areas")).toEqual({ section: "areas", language: "en", slug: null });
    expect(readAreaRoute("/ar/areas/jvc/")).toEqual({ section: "areas", language: "ar", slug: "jvc" });
    for (const path of ["/", "/ar", "/areasx", "/areas/jvc/more", "/areas/<b>"]) expect(readAreaRoute(path), path).toBeNull();
    expect(readAreaRoute(areaPath("dip-1", "ar"))).toEqual({ section: "areas", language: "ar", slug: "dip-1" });
    expect(askPath("2-bed in JVC", "ar")).toBe("/ar?q=2-bed+in+JVC");
  });

  it("gives every page its own name in both languages", async () => {
    const pages = await getAreaPages();
    for (const names of [pages.map((page) => page.name), pages.map((page) => page.arabicName)]) expect(new Set(names).size).toBe(pages.length);
  });

  it("makes plain slugs", () => {
    expect(slugFor("Me'Aisem First")).toBe("meaisem-first");
    expect(slugFor("DIP 1")).toBe("dip-1");
  });

  it("lists every page for the home page and for answers", async () => {
    const meta = await (await app.request("/api/meta")).json() as { areaPages: { slug: string; places: string[] }[] };
    expect(meta.areaPages).toHaveLength((await getAreaPages()).length);
    expect(meta.areaPages.find((page) => page.slug === "jvc")!.places).toEqual(["area:Jumeirah Village Circle"]);
  });

  it("has no page for an unknown area", async () => expect(await areaData("atlantis", "en")).toBeNull());
});

describe("the page itself", () => {
  // Project names come from the data, and some have no Arabic.
  const latin = (html: string) => (html.replace(/<bdi>[\s\S]*?<\/bdi>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " ").replace(/&\w+;|&#\w+;/g, " ").match(/[A-Za-z]{3,}/g) ?? [])
    .filter((word) => !/^(?:data|dubai|Ali|Kalantari|Burj|Khalifa|Area)$/.test(word));

  it("leaves no English on an Arabic page or list", async () => {
    setLanguage("ar");
    for (const slug of ["jvc", "dubai-hills", null]) expect(latin(renderToStaticMarkup(<AreaContent data={await areaData(slug, "ar") as AreaData} />)), String(slug)).toEqual([]);
  });

  it("links every building page from its area's page, hidden or not", async () => {
    const buildings = (await getBuildingPages()).filter((building) => building.areaPage);
    expect(buildings.length).toBeGreaterThan(5);
    for (const page of await getAreaPages()) {
      const linked = [...page.projects.flatMap((project) => project.page ?? []), ...(await moreBuildingsIn(page, "en")).map((building) => building.slug)];
      for (const building of buildings.filter((item) => item.areaPage!.slug === page.slug)) expect(linked, page.slug).toContain(building.slug);
    }
    setLanguage("ar");
    const { slug, areaPage } = buildings[0]!;
    expect(renderToStaticMarkup(<AreaContent data={await areaData(areaPage!.slug, "ar") as unknown as AreaData} />)).toContain(`href="/ar/buildings/${slug}"`);
  });

  it("names a building once, in the projects or in the list below them, and folds a long list", async () => {
    const [building] = (await getBuildingPages()).filter((item) => item.areaPage);
    const data = await areaData(building!.areaPage!.slug, "en") as unknown as Extract<AreaData, { page: unknown }>;
    const projects = data.page.projects.map((project) => project.page);
    expect(data.moreBuildings.filter((item) => projects.includes(item.slug))).toEqual([]);
    const draw = (count: number) => renderToStaticMarkup(<AreaContent data={{ ...data, moreBuildings: Array.from({ length: count }, (_, i) => ({ slug: `tower-${i}`, name: `Tower ${i}` })) }} />);
    expect(draw(12)).not.toContain("Show all 12");
    expect(draw(15)).toContain("Show all 15");
    expect(draw(15).match(/<li hidden=""><a href="\/buildings\/tower-/g)).toHaveLength(3);
    expect(draw(0)).not.toContain("buildings-heading");
  });

  it("writes a finished file with its own title, address and figures", async () => {
    const data = await areaData("jvc", "en") as unknown as AreaData & { page: Awaited<ReturnType<typeof pageOf>> };
    const page = { ...data.page, name: "</script><b>$&" };
    const html = fillPage(template, { ...areaPageMeta(data.page), language: "ar", path: "/ar/areas/jvc", englishPath: "/areas/jvc", arabicPath: "/ar/areas/jvc", body: "<p>$1 body</p>", data: { ...data, page } });
    expect(html).toContain('<html lang="ar" dir="rtl"');
    expect(html).toContain("<title>JVC property prices");
    expect(html).toContain('<link rel="canonical" href="https://soldindubai.com/ar/areas/jvc" />');
    expect(html).toContain('hreflang="en" href="https://soldindubai.com/areas/jvc"');
    expect(html).toContain('<div id="root"><p>$1 body</p></div>');
    const saved = /<script type="application\/json" id="area-data">([\s\S]*?)<\/script>/.exec(html)![1]!;
    expect(JSON.parse(saved)).toEqual(JSON.parse(JSON.stringify({ ...data, page })));
  });

  it("stops the build when the template has lost a tag", () => {
    expect(() => fillPage("<html></html>", { title: "", description: "", language: "en", path: "", englishPath: "", arabicPath: "", body: "", data: {} })).toThrow("nothing matching");
  });

  it("puts both languages in the sitemap", () => {
    const xml = sitemap([{ en: "/", ar: "/ar", date: "2026-12-01" }, { en: "/areas/jvc", ar: "/ar/areas/jvc", date: "2026-12-26" }]);
    expect(xml.match(/<loc>/g)).toHaveLength(4);
    expect(xml).toContain("<loc>https://soldindubai.com/ar</loc>\n    <lastmod>2026-12-01</lastmod>");
    expect(xml).toContain("<loc>https://soldindubai.com/ar/areas/jvc</loc>");
  });

  it("orders the list by sales", async () => {
    const sales = areaList(await getAreaPages()).map((row) => row.sales);
    expect(sales).toEqual([...sales].sort((a, b) => b - a));
  });
});
