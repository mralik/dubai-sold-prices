import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { getBuildingPages } from "../server/buildingPages";
import { compareData } from "../server/compareAreas";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { compareBuildingsPath, readAreaRoute } from "../web/src/areaRoute";
import { readCompareAddress } from "../web/src/components/CompareView";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

describe("comparing buildings", () => {
  it("uses the figures on each building's page", async () => {
    const { compare } = await compareData("en", "buildings");
    const pages = await getBuildingPages();
    expect(pages.length).toBeGreaterThan(1);
    expect(compare.places.map((item) => item.slug)).toEqual(pages.map((page) => page.slug));
    for (const [i, page] of pages.entries()) {
      expect(compare.places[i]).toMatchObject({ name: page.name, detail: page.areaName, sales: page.sales, offPlan: page.offPlan });
      for (const home of page.homes) {
        const row = page.rent?.rows.find((item) => item.type === home.type && item.rooms === home.rooms);
        expect(compare.places[i]!.homes.find((item) => item.id === `${home.type}-${home.rooms}`)).toMatchObject({ sales: home.all.count, psf: home.psf, ready: home.ready, offPlan: home.offPlan, yield: row?.yield ?? null, rent: row?.new.rent ? { median: row.new.rent } : null });
      }
    }
  });

  it("has the same yearly prices as the building's own chart", async () => {
    const { compare } = await compareData("en", "buildings");
    let compared = 0;
    for (const page of await getBuildingPages()) for (const trend of page.trends) {
      const home = compare.places.find((item) => item.slug === page.slug)!.homes.find((item) => item.home === trend.home)!;
      for (const [key, label] of [["ready", "Ready"], ["offPlan", "Off-plan"]] as const) {
        const line = trend.history.lines.find((item) => item.label === label);
        if (!line || !home.years[key]) continue;
        expect(home.years[key]).toEqual(line.points.map((point) => [point.count, point.value]));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("has its own address in each language, and keeps the choice in it", async () => {
    expect(readAreaRoute("/compare/buildings")).toEqual({ section: "compare", language: "en", slug: "buildings" });
    expect(readAreaRoute("/ar/compare/buildings/")).toEqual({ section: "compare", language: "ar", slug: "buildings" });
    expect(readAreaRoute("/compare/castles")).toBeNull();
    const { places } = (await compareData("en", "buildings")).compare;
    const two = places.slice(0, 2);
    const hash = compareBuildingsPath("en", two.map((item) => item.slug), two[0]!.homes[0]!.id).split("/buildings")[1]!;
    expect(readCompareAddress(hash, places, "buildings")).toMatchObject({ places: two, home: two[0]!.homes[0]!.id });
  });

  it("shows the buildings, each with its area and page", async () => {
    const data = await compareData("en", "buildings") as unknown as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html).toContain("Compare buildings</h1>");
    expect(html).toContain('href="/buildings/');
    expect(html).not.toContain("Not sure which areas?");
    expect(metaFor(data).title).toContain("Compare Dubai buildings");
  });

  it("leaves no English in Arabic apart from names", async () => {
    setLanguage("ar");
    const data = await compareData("ar", "buildings");
    const html = renderToStaticMarkup(<AreaContent data={data as unknown as AreaData} />);
    const names = data.compare.places.flatMap((item) => [item.name, item.detail ?? ""]).filter((name) => /[A-Za-z]/.test(name));
    const text = names.reduce((left, name) => left.replaceAll(name, ""), html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " "));
    expect((text.match(/[A-Za-z]{3,}/g) ?? []).filter((word) => !["data", "dubai"].includes(word))).toEqual([]);
  });
});
