import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasArabic } from "../server/arabic/letters";
import { homesFrom } from "../server/areaPages";
import { createTable, computeRentFigures } from "../data/rentFigures";
import { withDuckDb } from "../data/duckdb";
import { RentCard } from "../web/src/components/RentCard";
import { rentRows, type RentPlace } from "../server/rents";
import { demoPlan } from "../server/demoPlanner";
import { initialSalesIn, initialSalesNote, initialYieldNote, isInitialSale } from "../server/initialSales";
import type { AskResult } from "../server/ask";
import { initialSalesLines } from "../web/src/report";
import { Homes } from "../web/src/components/AreaView";
import { setLanguage } from "../web/src/language";

const sales = (count: number, price: number, type: number) => Array.from({ length: count }, (_, i) => ({
  transaction_id: `1-${type}-2026-${price}${i}`, property_type: "apartment" as const, rooms: "3" as const, registration: "ready" as const, price_aed: price, price_per_sqft: price / 1000,
}));

describe("initial sales", () => {
  afterEach(() => { setLanguage("en"); vi.unstubAllGlobals(); vi.resetModules(); });

  it("are known by the sale type in the id", () => {
    for (const id of ["1-41-2026-8515", "1-715-2026-3", "1-95-2026-3", "1-93-2026-3"]) expect(isInitialSale(id)).toBe(true);
    for (const id of ["1-11-2026-41", "1-102-2026-41", "1-411-2026-8", "S-000041"]) expect(isInitialSale(id)).toBe(false);
  });

  it("are mentioned only when they clearly move the median", () => {
    const usual = sales(14, 2_000_000, 11);
    expect(initialSalesIn([...usual, ...sales(16, 3_000_000, 41)])).toEqual({ count: 16, total: 30, without: 2_000_000 });
    expect(initialSalesIn([...usual, ...sales(16, 2_050_000, 41)])).toBeNull(); // moves it by 2.5%
    expect(initialSalesIn([...sales(5, 2_000_000, 11), ...sales(9, 3_000_000, 41)])).toBeNull(); // too few of them
    expect(initialSalesIn([...sales(9, 2_000_000, 11), ...sales(16, 3_000_000, 41)])).toBeNull(); // too few others
  });

  it("are described with the measure and the place asked about", () => {
    const mixed = [...sales(14, 2_000_000, 11), ...sales(16, 3_000_000, 41)];
    expect(initialSalesNote(mixed, { ready: true, perSqft: false })).toBe("16 of these 30 ready sales are recorded as initial sales, often in newer buildings. Without them, the ready median would be AED 2M.");
    expect(initialSalesNote(mixed, { ready: false, perSqft: true, side: "JVC" })).toBe("For JVC, 16 of the 30 sales are recorded as initial sales, often in newer buildings. Without them, the median would be AED 2,000 per sq ft.");
  });

  it("aren't put down to newer buildings within one building", () => {
    const mixed = [...sales(14, 2_000_000, 11), ...sales(16, 3_000_000, 41)];
    expect(initialSalesNote(mixed, { ready: true, perSqft: false, building: true })).toBe("16 of these 30 ready sales are recorded as initial sales. Without them, the ready median would be AED 2M.");
    expect(renderToStaticMarkup(<Homes building page={{ homes: homesFrom(mixed, () => null, null), otherSales: 0 }} />)).not.toContain("newer buildings");
  });

  it("stay in the figures of a page, with a note in both languages", () => {
    const homes = homesFrom([...sales(14, 2_000_000, 11), ...sales(16, 3_000_000, 41)], () => null, null);
    expect(homes[0]!.ready).toEqual({ count: 30, median: 3_000_000, psf: expect.any(Number) });
    const page = () => renderToStaticMarkup(<Homes page={{ homes, otherSales: 0 }} />);
    expect(page()).toContain("16 of the 30 ready sales are recorded as initial sales");
    setLanguage("ar");
    expect(page()).toContain("«بيع مبدئي»");
    expect(page()).not.toContain("initial sales");
    setLanguage("en");
    expect(renderToStaticMarkup(<Homes page={{ homes: homesFrom(sales(14, 2_000_000, 11), () => null, null), otherSales: 0 }} />)).not.toContain("initial sales");
  });

  it("are mentioned in a client report, next to the median they move", () => {
    const line = initialSalesNote([...sales(14, 2_000_000, 11), ...sales(16, 3_000_000, 41)], { ready: true, perSqft: false })!;
    const result = (split: object | null) => ({ answer: { headline: "", details: ["The middle half of sales were between AED 1M and AED 2M.", line] }, registrationSplit: split }) as unknown as AskResult;
    expect(initialSalesLines(result(null))).toEqual([line]);
    expect(initialSalesLines(result({}))).toEqual([line]); // the report shows the ready median on its own too
  });

  it("get a note beside a yield they move, with the same rents", async () => {
    const home = { area: "Marsa Dubai", master: "", project: "", type: "apartment", rooms: "3" };
    const text = { area: "VARCHAR", master: "VARCHAR", project: "VARCHAR", type: "VARCHAR", rooms: "VARCHAR", size: "DOUBLE" };
    const figuresFor = (initialPrice: number, otherSize: number) => withDuckDb(async (db) => {
      await createTable(db, "contracts", { ...text, start_date: "VARCHAR", kind: "VARCHAR", rent: "DOUBLE" }, Array.from({ length: 12 }, () => ({ ...home, start_date: "2026-03-01", kind: "new", rent: 120_000, size: 1500 })));
      await createTable(db, "ready_sales", { ...text, id: "VARCHAR", date: "VARCHAR", building: "VARCHAR", price: "DOUBLE" }, [
        ...sales(14, 2_000_000, 11).map((sale) => ({ ...home, id: sale.transaction_id, date: "2026-04-01", building: "", price: sale.price_aed, size: otherSize })),
        ...sales(16, initialPrice, 41).map((sale) => ({ ...home, id: sale.transaction_id, date: "2026-04-01", building: "", price: sale.price_aed, size: 1500 })),
      ]);
      return (await computeRentFigures(db, { from: "2025-12", to: "2026-11" }, () => true))["area:Marsa Dubai"]!;
    });
    const rowsFor = (data: RentPlace) => rentRows([{ label: "Dubai Marina", data }], { ...demoPlan("rental yield for 3-bed apartments in Dubai Marina") }, "recent");
    const [row] = rowsFor(await figuresFor(2_400_000, 1500));
    expect(row).toMatchObject({ yield: 5, sales: { count: 30, price: 2_400_000 }, initial: { count: 16, total: 30, yield: 6 } });
    expect(rowsFor(await figuresFor(2_050_000, 1500))[0]!.initial).toBeUndefined(); // moves the price by 2.5%
    expect(rowsFor(await figuresFor(2_400_000, 900))[0]!.initial).toEqual({ count: 16, total: 30, yield: null }); // the others are much smaller
    const card = (noted?: boolean) => renderToStaticMarkup(<RentCard result={{ rent: { role: "answer", period: "", rows: [row!], noted }, dataAttribution: "" }} />);
    expect(card()).toContain("the yield would be about 6.0% instead of 5.0%");
    expect(card(true)).not.toContain("initial sales"); // the answer above already says so
    setLanguage("ar");
    expect(card()).toContain("«بيع مبدئي»");
    expect(card()).not.toContain("initial sales");
  });

  it("are explained in Arabic answers", async () => {
    const { arabicSentence } = await import("../server/arabic/write");
    const mixed = [...sales(14, 2_000_000, 11), ...sales(16, 3_000_000, 41)];
    for (const options of [{ ready: true, perSqft: false }, { ready: true, perSqft: false, building: true }, { ready: true, perSqft: true, side: "JVC" }, { ready: false, perSqft: false, side: "3-bed in JVC" }]) {
      const text = arabicSentence(initialSalesNote(mixed, options)!)!;
      expect(hasArabic(text)).toBe(true);
      expect(text).toContain("«بيع مبدئي»");
      expect(text).not.toMatch(/[A-Za-z]/);
    }
    for (const without of [6, null]) for (const options of [{}, { side: "JVC" }, { building: true }]) {
      const text = arabicSentence(initialYieldNote({ count: 16, total: 30, yield: without }, options)!)!;
      expect(text).toContain("«بيع مبدئي»");
      expect(text).not.toMatch(/[A-Za-z]/);
    }
  });
});
