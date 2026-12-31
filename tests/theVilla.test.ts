// "The Villa" is a community in Wadi Al Safa 5, and also everyday English for one villa.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaleRecord } from "../server/sampleData";

const AREAS = ["Wadi Al Safa 5", "Al Barsha South Fourth", "Hadaeq Sheikh Mohammed Bin Rashid", "Palm Jumeirah"];
const JVC = "Al Barsha South Fourth";

const sale = (index: number, over: Partial<SaleRecord> = {}): SaleRecord => ({
  transaction_id: `1-102-2026-${index}`, instance_date: "2026-06-15", area_name_en: "Wadi Al Safa 5", master_project: "The Villa", project_name: "THE VILLA",
  property_type: "villa", rooms: "unknown", registration: "ready", size_sqft: 8000, price_aed: 7_000_000 + index * 100_000, price_per_sqft: 900, ...over,
} as SaleRecord);

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("DATA_MODE", "dld");
  vi.stubGlobal("__BUILDING_INDEX__", []);
  vi.stubGlobal("__UNUSUAL_SALES__", []);
  vi.stubGlobal("__BUILDING_PAGES__", {});
  vi.stubGlobal("__ARABIC_NAMES__", { areas: {}, communities: {}, buildings: [], shared: [] });
  vi.stubGlobal("__DLD_METADATA__", { sourceLabel: "", attribution: "", dateFrom: "2025-12-01", dateTo: "2026-11-30", latestDate: "2026-11-30", areas: AREAS, kept: 1 });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function read(question: string) {
  const { demoPlan } = await import("../server/demoPlanner");
  const { clarify } = await import("../server/wording");
  const { readArabic } = await import("../server/arabic/read");
  return demoPlan(clarify(readArabic(question)?.english ?? question).text);
}

describe("The Villa as a community", () => {
  it.each([
    ["The Villa", {}],
    ["4-bed villas in The Villa", { propertyType: "villa", rooms: "4" }],
    ["What did villas in The Villa sell for?", { propertyType: "villa" }],
    ["The Villa 5 bed villas", { rooms: "5+" }],
    ["The Villa sales in 2026", { dateFrom: "2026-01" }],
    ["The Villa Dubailand", {}],
    ["Villas in The Villa, Wadi Al Safa 5", { areas: [] }],
    ["The Villa project", {}],
    ["How have The Villa villa prices changed since 2020?", { propertyType: "villa" }],
    ["Rent in The Villa", { rentals: "rent" }],
    ["The Villa vs JVC", { areas: [JVC], groupBy: "area" }],
    ["Compare JVC and The Villa", { areas: [JVC], groupBy: "area" }],
    ["فلل في ذا فيلا", { propertyType: "villa" }],
    ["أسعار ذا فيلا", {}],
    ["كم سعر الفلل في مجمع ذا فيلا؟", { propertyType: "villa" }],
    ["قارن بين ذا فيلا و JVC", { areas: [JVC] }],
  ])("%s", async (question, expected) => {
    expect(await read(question)).toMatchObject({ status: "ok", communities: ["The Villa"], ...expected });
  });
});

describe("the villa as everyday English", () => {
  it.each([
    ["What is the villa price in JVC?", [JVC]],
    ["How much is the villa in Dubai Hills?", ["Hadaeq Sheikh Mohammed Bin Rashid"]],
    ["The villa prices in Palm Jumeirah", ["Palm Jumeirah"]],
    ["compare the villa prices in JVC and Dubai Hills", [JVC, "Hadaeq Sheikh Mohammed Bin Rashid"]],
    ["the villas in JVC", [JVC]],
    ["the villa market in Dubai", []],
    ["the villa price trend in Dubai", []],
    ["بكم الفيلا في دبي هيلز", ["Hadaeq Sheikh Mohammed Bin Rashid"]],
  ])("%s", async (question, areas) => {
    const plan = await read(question);
    expect(plan).toMatchObject({ status: "ok", communities: [], propertyType: "villa" });
    expect([...plan.areas].sort()).toEqual([...areas].sort());
  });

  it("doesn't take two kinds of home, or a numbered project, for the community", async () => {
    expect((await read("compare the villa and the apartment in JVC")).unsupportedReason).toContain("one property type at a time");
    expect(await read("The Villa 3")).toMatchObject({ status: "unsupported" });
  });
});

describe("sales with no bedroom count", () => {
  const load = async (sales: SaleRecord[]) => {
    const seen: string[] = [];
    const { useDatabase } = await import("../server/database");
    useDatabase({ all: async (sql, params) => {
      if (!/FROM sales\b/.test(sql)) return [];
      seen.push(sql);
      const asked = params.filter((value) => ["1", "2", "3", "4", "5+", "studio"].includes(String(value)));
      return sales.filter((item) => asked.length === 0 || asked.includes(item.rooms)) as never;
    } });
    return { ask: (await import("../server/ask")).ask, seen };
  };

  it("says so instead of saying there were no sales", async () => {
    const { ask } = await load(Array.from({ length: 12 }, (_, i) => sale(i)));
    expect((await ask("Villas in The Villa")).summary).toMatchObject({ count: 12 });
    const refused = await ask("4-bed villas in The Villa");
    expect(refused.unsupported).toBe("The records don't give the number of bedrooms for sales in The Villa. Leave out the bedrooms to see them.");
    expect(refused.suggestions).toEqual(["What did villas in The Villa sell for?", "Rent for villas in The Villa"]);
    expect((await ask("Is AED 8M fair for a 5-bed villa in The Villa?")).unsupported).toContain("Give the size in sq ft instead.");
    expect((await ask("4-bed villas in The Villa", "ar")).unsupported).toBe("لا تذكر السجلات عدد غرف النوم لصفقات البيع في ذا فيلا. احذف عدد الغرف لعرضها.");
  });

  it("adds a note when only one side of a comparison lacks it", async () => {
    const { ask } = await load([...Array.from({ length: 12 }, (_, i) => sale(i)), ...Array.from({ length: 12 }, (_, i) => sale(50 + i, { area_name_en: JVC, master_project: "Jumeirah Village Circle", project_name: "", rooms: "4" }))]);
    const result = await ask("Compare 4-bed villas in The Villa and JVC");
    expect(result.unsupported).toBeNull();
    expect(result.warnings).toContain("The records don't give the number of bedrooms for sales in The Villa.");
  });

  it("keeps the usual answer where some sales have one, and reads nothing twice for apartments", async () => {
    const { ask, seen } = await load([sale(1), sale(2, { rooms: "5+" })]);
    expect((await ask("4-bed villas in The Villa")).answer?.headline).toContain("No sales matched");
    seen.length = 0;
    await ask("4-bed apartments in The Villa");
    expect(seen).toHaveLength(1);
  });
});

describe("an area page without bedroom counts", () => {
  const build = async (sales: SaleRecord[]) => {
    const { useDatabase } = await import("../server/database");
    useDatabase({ all: async (sql) => (/FROM sales\b/.test(sql) ? sales : []) as never });
    return (await import("../server/areaPages")).buildAreaPages();
  };
  const villas = (count: number, over: Partial<SaleRecord> = {}, from = 0) => Array.from({ length: count }, (_, i) => sale(from + i, over));

  it("needs 50 villas, and has one row for all of them", async () => {
    expect((await build(villas(49))).map((page) => page.slug)).not.toContain("the-villa");
    const page = (await build(villas(51))).find((item) => item.slug === "the-villa")!;
    expect(page).toMatchObject({ main: null, mainYield: null, homes: [], otherSales: 0, villasLeftOut: 51, sales: 51 });
    // 7.0M to 12.0M in steps of 100K.
    expect(page.villas).toMatchObject({ rooms: "any", ready: { count: 51, median: 9_500_000 }, ranges: { ready: { price: [8_250_000, 10_750_000], check: null } } });
    const { areaList } = await import("../server/areaPages");
    expect(areaList([page])[0]).toMatchObject({ home: "villas, any bedrooms", ready: 9_500_000, yield: null });
  });

  it("counts the villas that are in no other row", async () => {
    const jvc = { area_name_en: JVC, master_project: "Jumeirah Village Circle", project_name: "" };
    const page = (await build([...villas(20, { ...jvc, rooms: "4" }), ...villas(12, jvc, 100), ...villas(3, { ...jvc, rooms: "2" }, 200)])).find((item) => item.sales === 35)!;
    expect(page.homes.map((home) => [home.rooms, home.all.count])).toEqual([["4", 20]]);
    expect(page).toMatchObject({ villasLeftOut: 15, otherSales: 0, villas: { all: { count: 35 } }, main: { rooms: "4" } });
  });
});
