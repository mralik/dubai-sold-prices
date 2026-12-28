import { afterEach, describe, expect, it, vi } from "vitest";
import { findUnusualSales } from "../server/unusual";

type Sale = Parameters<typeof findUnusualSales>[0][number];
const sale = (id: string, extra: Partial<Sale> = {}): Sale => ({
  transaction_id: id, instance_date: "2026-05-01", area_name_en: "Marsa Dubai", project_name: "A Tower", building_name: "A Tower",
  property_type: "apartment", rooms: "1", registration: "ready", price_aed: 1_000_000, price_per_sqft: 1000, size_sqft: 1000, ...extra,
});
const normal = (count: number, extra: Partial<Sale> = {}) => Array.from({ length: count }, (_, i) => sale(`n${i}${JSON.stringify(extra)}`, extra));
const low = (extra: Partial<Sale> = {}) => sale("low", { price_aed: 90_000, price_per_sqft: 90, ...extra });
const found = (sales: Sale[]) => [...findUnusualSales(sales, "2025-12")];

describe("the rule for unusually low prices", () => {
  it("finds a sale far below similar homes in its building", () => {
    expect(found([...normal(9), low()])).toEqual(["low"]);
  });

  it("needs ten similar sales", () => {
    expect(found([...normal(8), low()])).toEqual([]);
    expect(found([...normal(9, { registration: "off-plan" }), low()])).toEqual([]);
    expect(found([...normal(9, { building_name: "B Tower" }), low()])).toEqual([]);
  });

  it("keeps an ordinary discount", () => {
    expect(found([...normal(9), low({ price_aed: 400_000, price_per_sqft: 400 })])).toEqual([]);
  });

  it("keeps a large home that sold for a normal price", () => {
    expect(found([...normal(9), low({ price_aed: 900_000, price_per_sqft: 250 })])).toEqual([]);
  });

  it("uses the price per sq ft alone when few homes have the same bedrooms", () => {
    expect(found([...normal(9), low({ rooms: "studio" })])).toEqual(["low"]);
  });

  it("compares a sale with its own year, not with later prices", () => {
    const early = { instance_date: "2016-03-01", price_aed: 200_000, price_per_sqft: 200 };
    expect(found([...normal(20), ...normal(10, early)])).toEqual([]);
    expect(found([...normal(9, early), sale("low", { ...early, price_aed: 20_000, price_per_sqft: 20 })])).toEqual(["low"]);
  });

  it("compares a recent sale with the 12-month window only", () => {
    // Four 1-beds this year and one in December 2025: enough for the bedroom check only over the whole window.
    const sales = [...normal(3), ...normal(9, { rooms: "2" }), sale("dec", { instance_date: "2025-12-05" }), low({ price_aed: 1_100_000, price_per_sqft: 250 })];
    expect(found(sales)).toEqual([]);
  });

  it("skips sales with no building or project name", () => {
    const none = { building_name: "", project_name: "Unspecified project" };
    expect(found([...normal(9, none), low(none)])).toEqual([]);
  });
});

describe("the rule for sales of part of a home", () => {
  // A twentieth of the size and price, so the price per sq ft is normal.
  const part = (extra: Partial<Sale> = {}) => sale("part", { size_sqft: 50, price_aed: 50_000, ...extra });

  it("finds a small share at a normal price per sq ft", () => {
    expect(found([...normal(5), part()])).toEqual(["part"]);
    expect(found([...normal(5), part({ size_sqft: 330, price_aed: 330_000 })])).toEqual(["part"]);
  });

  it("looks across the project's buildings, but not its other homes", () => {
    expect(found([...normal(5, { building_name: "Building 1" }), part({ building_name: "Building 2" })])).toEqual(["part"]);
    expect(found([...normal(5, { rooms: "3" }), part()])).toEqual([]);
    expect(found([...normal(5, { registration: "off-plan" }), part()])).toEqual([]);
  });

  it("keeps small homes, and a small size at a full price", () => {
    expect(found([...normal(5), part({ size_sqft: 400, price_aed: 400_000 })])).toEqual([]);
    expect(found([...normal(5), part({ price_aed: 900_000, price_per_sqft: 18_000 })])).toEqual([]);
  });

  it("leaves out homes with 5 or more bedrooms, whose sizes differ too much", () => {
    const large = { rooms: "5+" as const, size_sqft: 13_900, price_aed: 14_500_000 };
    expect(found([...normal(9, large), part({ rooms: "5+", size_sqft: 3490, price_aed: 3_975_000 })])).toEqual([]);
  });

  it("needs five homes to compare with, in a named project", () => {
    expect(found([...normal(3), part()])).toEqual([]);
    const none = { building_name: "", project_name: "Unspecified project" };
    expect(found([...normal(9, none), part(none)])).toEqual([]);
  });
});

describe("answers with an unusual sale (sample data)", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  // Each call builds the sample database again, so ask every question at once.
  async function askWith(ids: string[], questions: string[]) {
    vi.resetModules();
    vi.stubGlobal("__UNUSUAL_SALES__", ids);
    await import("../server/db");
    const { ask } = await import("../server/ask");
    const results = [];
    for (const question of questions) results.push(await ask(question));
    return results;
  }

  it("leave it out of every figure, and list it separately", async () => {
    const question = "1-bed apartments in Business Bay last 6 months month by month";
    const before = (await askWith([], [question]))[0]!;
    expect(before.unusual).toBeUndefined();
    const id = before.records[0]!.transaction_id;
    const after = (await askWith([id], [question]))[0]!;
    expect(after.summary!.count).toBe(before.summary!.count - 1);
    const total = (result: typeof after) => result.seriesCounts.flatMap((month) => Object.values(month)).reduce((sum, n) => sum + n, 0);
    expect(total(after)).toBe(total(before) - 1);
    expect(after.records.map((sale) => sale.transaction_id)).not.toContain(id);
    expect(after.unusual!.count).toBe(1);
    expect(after.unusual!.records.map((sale) => sale.transaction_id)).toEqual([id]);
    expect(after.answer!.details.at(-1)).toContain("1 sale at an unusually low price isn't counted");
  });

  it("do the same for a building and a comparison", async () => {
    const questions = ["1-bed apartments in Business Sample Tower 3", "Compare Business Sample Tower 3 with Business Bay"];
    const normally = await askWith([], questions);
    const id = normally[0]!.records[0]!.transaction_id;
    const without = await askWith([id], questions);
    for (const [index, before] of normally.entries()) {
      const after = without[index]!;
      expect(after.summary!.count).toBe(before.summary!.count - 1);
      expect(after.areas.map((area) => area.count)).toEqual(before.areas.map((area) => area.count - 1));
      expect(after.unusual!.count).toBe(1);
    }
  });
});
