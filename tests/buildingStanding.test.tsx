import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { AreaHome } from "../server/areaPages";
import type { BuildingSale } from "../server/buildingDirectory";
import type { BuildingPage } from "../server/buildingPages";
import { closestBuildings, comparedBuilding, MIN_OTHER_BUILDINGS, standingAmong } from "../server/buildingStanding";
import type { HomeStanding } from "../server/areaStanding";
import { BuildingStandingCard, standingText } from "../web/src/components/StandingCard";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const side = (count: number) => ({ count, median: null, psf: null });
interface Options { area?: string; ready?: number; offPlan?: number; offPlanPsf?: number; rent?: number; contracts?: number; yield?: number; prefix?: string }
function building(slug: string, psf: number, { area = "Marina", ready = 12, offPlan = 0, offPlanPsf = 3000, rent, contracts = 30, yield: value, prefix = slug }: Options = {}) {
  const sale = (registration: "ready" | "off-plan", price_per_sqft: number, i: number) => ({ transaction_id: `${prefix}-${registration}-${i}`, property_type: "apartment", rooms: "1", registration, price_per_sqft }) as BuildingSale;
  const sales = [...Array.from({ length: ready }, (_, i) => sale("ready", psf, i)), ...Array.from({ length: offPlan }, (_, i) => sale("off-plan", offPlanPsf, i))];
  const home = { home: "1-bed apartments", type: "apartment", rooms: "1", all: side(sales.length), ready: side(ready), offPlan: side(offPlan), question: null } as AreaHome;
  const rents = rent ? { rows: [{ type: "apartment", rooms: "1", new: { count: contracts, rent }, sales: { count: ready, price: 1 }, yield: value ?? null }] } : null;
  return comparedBuilding({ area, sales }, { slug, name: slug.toUpperCase(), arabicName: `مبنى ${slug}`, homes: [home], rent: rents as unknown as BuildingPage["rent"] });
}
const others = (count: number, more: Options = {}) => Array.from({ length: count }, (_, i) => building(`b${i}`, 1000 + i * 100, { offPlan: 10, offPlanPsf: 2000 + i * 100, rent: 50_000 + i * 1000, yield: 5 + i, ...more }));
const find = (homes: HomeStanding[], measure: string) => homes[0]?.standings.find((item) => item.measure === measure);

describe("where a building stands", () => {
  it("keeps ready and off-plan prices apart", () => {
    const own = building("own", 1250, { offPlan: 15, offPlanPsf: 5000, rent: 40_000, yield: 7.5 });
    const homes = standingAmong(own, [own, ...others(6).reverse()], "en");
    expect(find(homes, "readyPsf")).toMatchObject({ value: 1250, count: 12, others: [1000, 1100, 1200, 1300, 1400, 1500], lowest: { slug: "b0" }, highest: { slug: "b5" } });
    expect(find(homes, "offPlanPsf")).toMatchObject({ value: 5000, count: 15, others: [2000, 2100, 2200, 2300, 2400, 2500] });
    expect(standingText(find(homes, "offPlanPsf")!, "building")).toBe("The highest of 7 buildings");
    expect(standingText(find(homes, "rent")!, "building")).toBe("The lowest of 7 buildings");
    expect(standingText(find(homes, "yield")!, "building")).toBe("Higher than 3 of 6 other buildings");
    // The smaller of 12 ready sales and 30 contracts.
    expect(find(homes, "yield")).toMatchObject({ count: 12, deals: "sales" });
  });

  it("looks only at the same area, and never at shared sales", () => {
    const own = building("own", 1250);
    expect(find(standingAmong(own, [own, ...others(6), building("far", 1, { area: "Deira" })], "en"), "readyPsf")!.others).toHaveLength(6);
    expect(find(standingAmong(own, [own, ...others(6), building("twin", 1, { prefix: "own" })], "en"), "readyPsf")!.others).toHaveLength(6);
  });

  it("needs 10 deals here and there, and enough other buildings", () => {
    const own = building("own", 1250);
    expect(standingAmong(own, [own, ...others(MIN_OTHER_BUILDINGS - 1)], "en")).toEqual([]);
    expect(standingAmong(own, [own, ...others(MIN_OTHER_BUILDINGS - 1), building("thin", 1, { ready: 9 })], "en")).toEqual([]);
    const thin = building("own", 1250, { ready: 9, rent: 50_000, contracts: 9 });
    expect(standingAmong(thin, [thin, ...others(6)], "en")).toEqual([]);
  });
});

describe("the section on a building page", () => {
  const card = (language: "en" | "ar", lineHome = "apartment-1") => {
    const own = building("own", 1250);
    return renderToStaticMarkup(<BuildingStandingCard slug="own" closest={closestBuildings(own, [own, ...others(6)])} name="Own" area={language === "ar" ? "المارينا" : "Marina"} line={{ home: lineHome, text: language === "ar" ? "سطر" : "A line." }} homes={standingAmong(own, [own, ...others(6)], language)} />);
  };
  it("links to the lowest and highest building, and warns about few sales", () => {
    const html = card("en");
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html).toContain("How this building compares");
    expect(html).toContain('href="/buildings/b0"');
    expect(html).toContain('href="/buildings/b5"');
    expect(html).toContain("Based on only 12 sales");
  });

  it("opens a comparison with the two buildings closest in price", () => {
    const own = building("own", 1250);
    const closest = closestBuildings(own, [own, ...others(6, { offPlan: 0 }), building("far", 1250, { area: "Deira" })])["apartment-1"]!;
    expect([...closest].sort()).toEqual(["b2", "b3"]);
    expect(card("en")).toContain("/compare/buildings#buildings=own,b2,b3&amp;home=apartment-1");
  });

  it("compares with the area only for the home that sentence is about", () => {
    expect(card("en")).toContain("A line.");
    expect(card("en", "apartment-2")).not.toContain("A line.");
  });

  it("is in Arabic on the Arabic page", () => {
    setLanguage("ar");
    const html = card("ar");
    expect(html).toContain('href="/ar/buildings/b0"');
    expect(html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+>/g, " ").match(/[A-Za-z]{2,}/g)).toBeNull();
  });
});
