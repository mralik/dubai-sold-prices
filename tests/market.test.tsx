import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { withDuckDb } from "../data/duckdb";
import { countMarket, countRanges } from "../data/market";
import { renderPage } from "../data/renderPage";
import type { MarketFigures, MarketMonth } from "../server/market";
import { buildPriceTrend, type TrendSale } from "../server/priceTrend";
import { readAreaRoute } from "../web/src/areaRoute";
import { MarketView } from "../web/src/components/MarketView";
import { AreaMortgageCard, bandName, bandsFor } from "../web/src/components/MortgageCards";
import { countAreas, countBands, mortgagesIn, type ReadySale } from "../server/mortgages";
import { setLanguage } from "../web/src/language";
import { against, billions, byYear, changes, leftOutLine, monthsFor, mortgageShare, offPlanShare, priceLine, readHomes, readMeasure, readSpan, marketHash, yearLine, yearPairs } from "../web/src/market";

afterEach(() => setLanguage("en"));

/** 1,000 sales a month in 2025 and 600 in 2026, to November. */
const market: MarketMonth[] = [2025, 2026].flatMap((year) => Array.from({ length: year === 2025 ? 12 : 11 }, (_, i) => {
  const sales = year === 2025 ? 1000 : 600;
  return { month: `${year}-${String(i + 1).padStart(2, "0")}`, sales, offPlan: sales / 2, value: sales * 2_000_000, mortgaged: year === 2025 ? 100 : 120 };
}));

/** The first quarter, then each quarter from Q3 2025 but the third. */
function trend(changes: number[]) { return ["2020-1", "2025-3", "2025-4", "2026-3", "2026-4"].map((quarter, i) => ({ quarter, change: changes[i]!, sales: 500 })); }

/** Villas are a tenth of the sales, and all of those that are ready have a mortgage. */
const villas = market.map((month) => ({ ...month, sales: month.sales / 10, offPlan: month.offPlan / 10, value: month.value / 10, mortgaged: month.offPlan / 10 }));
const figures: MarketFigures = { apartments: market.map((month, i) => ({ month: month.month, sales: month.sales - villas[i]!.sales, offPlan: month.offPlan - villas[i]!.offPlan, value: month.value - villas[i]!.value, mortgaged: month.mortgaged - villas[i]!.mortgaged })), villas,
  prices: { apartments: trend([0, 30, 50, 60, 52]), villas: trend([0, 60, 100, 140, 132]) },
  ranges: { apartments: [50, 100, 30, 10, 5, 1].map((offPlan) => ({ offPlan, ready: offPlan * 2 })), villas: [0, 4, 0, 0, 0, 0].map((offPlan) => ({ offPlan, ready: 0 })) },
  bands: { apartments: [300, 200, 150, 120, 100, 40].map((ready, i) => ({ ready, mortgaged: ready * [0.3, 0.5, 0.4, 0.4, 0.2, 0.1][i]! })), villas: [10, 100, 200, 400, 100, 60].map((ready, i) => ({ ready, mortgaged: ready * [0, 0.3, 0.7, 0.8, 0.6, 0.4][i]! })) } };

describe("counting the market", () => {
  it("matches a mortgage to a sale of the same home on the same day, once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "market-"));
    try {
      const columns = ["transaction_id", "trans_group_en", "procedure_name_en", "instance_date", "area_name_en", "procedure_area", "project_name_en", "building_name_en"];
      const row = (id: string, kind: string, procedure: string, day: string, size: string, building = "Tower A") => [id, kind, procedure, day, "Marsa Dubai", size, "", building].map((cell) => `"${cell}"`).join(",");
      const raw = join(dir, "raw.csv"), history = join(dir, "history.parquet");
      writeFileSync(raw, [columns.join(","),
        row("s1", "Sales", "Sell", "2026-10-05", "70.10"), row("m1", "Mortgages", "Mortgage Registration", "2026-10-05", "70.10"),
        // Two equal homes on one day, but only one loan.
        row("s2", "Sales", "Sell", "2026-10-06", "50.00"), row("s3", "Sales", "Sell", "2026-10-06", "50.00"), row("m2", "Mortgages", "Delayed Mortgage", "2026-10-06", "50.00"),
        // Another day, another building, and a change to an old loan.
        row("s4", "Sales", "Sell", "2026-10-07", "60.00"), row("m3", "Mortgages", "Mortgage Registration", "2026-10-08", "60.00"), row("m4", "Mortgages", "Mortgage Registration", "2026-10-07", "60.00", "Tower B"), row("m5", "Mortgages", "Modify Mortgage", "2026-10-07", "60.00"),
        // Off-plan, and a sale at an unusually low price.
        row("s5", "Sales", "Sell - Pre registration", "2026-11-01", "80.00"), row("m6", "Mortgages", "Mortgage Registration", "2026-11-01", "80.00"),
        row("s6", "Sales", "Sell", "2026-11-02", "90.00"), row("m7", "Mortgages", "Mortgage Registration", "2026-11-02", "90.00"),
        // Some areas file their homes under "Development".
        row("s7", "Sales", "Sell Development", "2026-11-03", "75.00"), row("m8", "Mortgages", "Development Mortgage", "2026-11-03", "75.00"), row("m9", "Mortgages", "Modify Development Mortgage", "2026-11-03", "75.00"),
      ].join("\n"));
      await withDuckDb(async (db) => {
        const sale = (id: string, day: string, registration = "ready", type = "apartment") => `('${id}', '${day}', '${registration}', 1000000, '${type}', 'Marsa Dubai', NULL, 'P')`;
        await db.run(`COPY (SELECT * FROM (VALUES ${[sale("s1", "2026-10-05"), sale("s2", "2026-10-06"), sale("s3", "2026-10-06", "ready", "villa"), sale("s4", "2026-10-07"), sale("s5", "2026-11-01", "off-plan"), sale("s6", "2026-11-02"), sale("s7", "2026-11-03")].join(", ")}) t(transaction_id, instance_date, registration, price_aed, property_type, area_name_en, master_project, project_name)) TO '${history}' (FORMAT PARQUET)`);
      });
      const { ready, ...counts } = await countMarket(raw, history, ["s6"]);
      expect(ready).toHaveLength(5);
      expect(ready.filter(({ mortgaged }) => mortgaged)).toHaveLength(3);
      expect(counts).toEqual({
        apartments: [{ month: "2026-10", sales: 3, offPlan: 0, value: 3_000_000, mortgaged: 2 }, { month: "2026-11", sales: 2, offPlan: 1, value: 2_000_000, mortgaged: 1 }],
        // A month without any still has its row, so the two lists line up.
        villas: [{ month: "2026-10", sales: 1, offPlan: 0, value: 1_000_000, mortgaged: 0 }, { month: "2026-11", sales: 0, offPlan: 0, value: 0, mortgaged: 0 }],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the price trend", () => {
  const sale = (instance_date: string, project_name: string, price_per_sqft: number, registration: TrendSale["registration"] = "ready"): TrendSale => ({ instance_date, area_name_en: "Area", project_name, price_per_sqft, registration, rooms: "1" });
  const many = (count: number, ...args: Parameters<typeof sale>) => Array.from({ length: count }, () => sale(...args));

  it("doesn't move when dearer homes sell, only when prices do", () => {
    // Every home gains 10%, while sales shift from the cheap project to the dear one: the plain median triples.
    const sales = [...many(9, "2020-01-10", "Cheap", 1000), ...many(1, "2020-01-10", "Dear", 3000), ...many(1, "2020-04-10", "Cheap", 1100), ...many(9, "2020-04-10", "Dear", 3300)];
    expect(buildPriceTrend(sales, "2020-06")).toEqual([{ quarter: "2020-1", change: 0, sales: 10 }, { quarter: "2020-2", change: 10, sales: 10 }]);
  });

  it("leaves out off-plan homes, sales without a project and years before 2020", () => {
    const real = [...many(5, "2020-01-10", "Tower", 1000), ...many(5, "2020-04-10", "Tower", 1200)];
    const others = [...many(50, "2020-04-10", "Tower", 9000, "off-plan"), ...many(50, "2020-04-10", "Unspecified project", 9000), ...many(50, "2019-04-10", "Tower", 9000)];
    expect(buildPriceTrend([...real, ...others], "2020-06")).toEqual(buildPriceTrend(real, "2020-06"));
  });

  it("doesn't mix projects of the same name in different areas", () => {
    // Prices don't move. Only the share of each area's sales does.
    const inArea = (area_name_en: string, sales: TrendSale[]) => sales.map((item) => ({ ...item, area_name_en }));
    const sales = [...inArea("A", [...many(9, "2020-01-10", "Botanica", 1000), ...many(1, "2020-04-10", "Botanica", 1000)]), ...inArea("B", [...many(1, "2020-01-10", "Botanica", 2000), ...many(9, "2020-04-10", "Botanica", 2000)])];
    expect(buildPriceTrend(sales, "2020-06").map(({ change }) => change)).toEqual([0, 0]);
  });

  it("waits for two months of a new quarter", () => {
    const sales = [...many(5, "2020-01-10", "Tower", 1000), ...many(5, "2020-04-10", "Tower", 1200)];
    expect(buildPriceTrend(sales, "2020-04").map(({ quarter }) => quarter)).toEqual(["2020-1"]);
    expect(buildPriceTrend(sales, "2020-05").map(({ quarter }) => quarter)).toEqual(["2020-1", "2020-2"]);
  });

  it("compares with a year earlier and with the start", () => {
    // 152 against 150 is 1% more. 232 against 200 is 16% more.
    expect(priceLine(figures.prices.apartments, "Apartments")).toBe("Apartments: 1% higher than a year earlier, and 52% higher than in Q1 2020.");
    expect(priceLine(figures.prices.villas, "Villas")).toBe("Villas: 16% higher than a year earlier, and 132% higher than in Q1 2020.");
    expect(priceLine(figures.prices.villas.slice(0, 2), "Villas")).toBeNull();
  });
});

describe("the sums on the market page", () => {
  it("adds up years, and takes mortgages as a share of ready homes", () => {
    const [first, second] = byYear(market);
    expect(first).toMatchObject({ key: "2025", sales: 12_000 });
    expect(second).toMatchObject({ key: "2026", sales: 6_600 });
    expect(offPlanShare(second!)).toBe(50);
    expect(mortgageShare(second!)).toBe(40);
    expect(mortgageShare({ sales: 5, offPlan: 5, value: 1, mortgaged: 0 })).toBe(0);
  });

  it("adds apartments and villas up to all homes", () => {
    expect(monthsFor(figures, "all")).toEqual(market.map((month) => expect.objectContaining(month)));
    expect(monthsFor(figures, "villas").at(-1)).toMatchObject({ month: "2026-11", sales: 60, mortgaged: 30 });
  });

  it("reads the kind of home from the address", () => {
    expect(["", "#by=year", "#homes=villas&by=year", "#by=week", "#by=compare"].map(readSpan)).toEqual(["months", "years", "years", "months", "compare"]);
    expect(["", "#show=value", "#show=all"].map(readMeasure)).toEqual(["sales", "value", "sales"]);
    expect(marketHash("apartments", "compare", "value")).toBe("#homes=apartments&by=compare&show=value");
    expect([marketHash("all", "months"), marketHash("all", "years"), marketHash("villas", "years")]).toEqual(["", "#by=year", "#homes=villas&by=year"]);
    expect(["", "#homes=villas", "#homes=apartments", "#homes=castles"].map(readHomes)).toEqual(["all", "villas", "apartments", "all"]);
  });

  it("names the homes in the sentence", () => {
    expect(yearLine(villas, "villas")).toContain("660 villas and townhouses were sold: 40% fewer");
    setLanguage("ar");
    expect(yearLine(villas, "villas")).toContain("عدد الفلل ومنازل التاون هاوس المبيعة 660");
  });

  it("compares a part year with the same months only", () => {
    expect(yearLine(market)).toBe("From January 2026 to November 2026, 6,600 homes were sold: 40% fewer than in the same months a year earlier.");
    expect(yearLine(market.slice(0, 13))).toBeNull(); // January
    expect(yearLine(market.slice(0, 12))).toBeNull(); // nothing before it
  });

  it("says fewer, more or about the same", () => {
    expect(against(600, 1000, "2025-11", "count")).toBe("40% fewer than in November 2025");
    expect(against(600, 1000, "2025-11", "value")).toBe("40% less than in November 2025");
    expect(against(1100, 1000, "2025-11", "count")).toBe("10% more than in November 2025");
    expect(against(1001, 1000, "2025-11", "count")).toBe("About the same as in November 2025");
    expect(billions(18_000_000_000)).toBe("AED 18B");
  });
});

describe("what changed", () => {
  const month = (key: string, offPlan: number, ready: number, mortgaged: number): MarketMonth => ({ month: key, sales: offPlan + ready, offPlan, value: 1, mortgaged });
  const pair = (before: [number, number, number], now: [number, number, number]) => changes([month("2025-11", ...before), month("2026-11", ...now)]);

  it("says where sales moved, with the usual weight of the part that moved most", () => {
    expect(pair([800, 200, 80], [400, 150, 75])).toEqual([
      "Off-plan sales: 50% fewer than in November 2025 (400, from 800).",
      "Ready sales: 25% fewer than in November 2025 (150, from 200).",
      "Off-plan made up 89% of the fall. It was 80% of all sales in November 2025.",
      "Ready homes with a mortgage (estimated): 6% fewer than in November 2025 (75, from 80). Their share of ready sales went from 40% to 50%. The share rose because other ready sales fell by more.",
    ]);
    expect(pair([200, 200, 80], [210, 400, 160])[2]).toBe("Ready homes made up 95% of the rise. They were 50% of all sales in November 2025.");
  });
  it("names no part when the two moved in different ways or the total hardly did", () => {
    expect(pair([500, 500, 200], [700, 400, 160]).join(" ")).not.toContain("made up");
    expect(pair([500, 500, 200], [490, 490, 200]).join(" ")).not.toContain("made up");
  });
  it("leaves out the mortgages of a few ready sales, and everything without the year before", () => {
    expect(pair([500, 99, 40], [400, 120, 60]).join(" ")).not.toContain("mortgage");
    expect(changes([month("2026-10", 5, 5, 1), month("2026-11", 5, 5, 1)])).toEqual([]);
  });
  it("says how long it has gone on, from three months", () => {
    const run = (totals: number[]) => changes([...totals.map((_, i) => month(`2025-0${i + 1}`, 500, 500, 200)), ...totals.map((total, i) => month(`2026-0${i + 1}`, total / 2, total / 2, 100))]).at(-1);
    expect(run([1100, 900, 900, 900])).toBe("Total sales have been lower than a year earlier in every month since February 2026.");
    expect(run([900, 1100, 1100, 1100])).toBe("Total sales have been higher than a year earlier in every month since February 2026.");
    expect(run([1100, 1100, 900, 900])).not.toContain("every month");
  });
  it("is in Arabic", () => {
    setLanguage("ar");
    expect(pair([800, 200, 80], [400, 150, 75]).join(" ")).not.toMatch(/[A-Za-z]/);
  });
});

describe("the sales left out for their price", () => {
  const total = monthsFor(figures, "all").slice(-12).reduce((sum, month) => sum + month.sales, 0);
  const meta = { dataFrom: "2025-12", dataTo: "2026-11", totalSales: total + 226 };

  it("matches the market's total with the footer's", () => {
    expect(leftOutLine(figures, meta)).toBe(`This leaves out 226 of the ${(total + 226).toLocaleString("en-US")} sales from December 2025 to November 2026.`);
    setLanguage("ar");
    expect(leftOutLine(figures, meta)).toContain("226");
    expect(leftOutLine(figures, meta)).not.toMatch(/[A-Za-z]/);
  });
  it("says nothing when no sale is left out, or the two cover different months", () => {
    expect(leftOutLine(figures, { ...meta, totalSales: total })).toBeNull();
    expect(leftOutLine(figures, { ...meta, dataTo: "2026-12" })).toBeNull();
    expect(leftOutLine(figures, null)).toBeNull();
  });
});

describe("the sales charts", () => {
  it("puts this year beside last year, with nothing for months to come", () => {
    const { years, rows } = yearPairs(market, "sales");
    expect(years).toEqual(["2026", "2025"]);
    expect(rows).toHaveLength(12);
    expect(rows[10]).toEqual({ month: "2026-11", now: 600, before: 1000 });
    expect(rows[11]).toEqual({ month: "2026-12", now: null, before: 1000 });
    expect(yearPairs(market, "value").rows[0]!.now).toBe(1_200_000_000);
  });
  it("counts the last 12 months by price, off-plan and ready apart", () => {
    const sale = (instance_date: string, price_aed: number, registration = "ready", property_type = "apartment") => ({ instance_date, price_aed, registration, property_type }) as Parameters<typeof countRanges>[0][number];
    const { apartments, villas } = countRanges([sale("2025-12-01", 999_999), sale("2026-01-01", 1_000_000, "off-plan"), sale("2025-11-30", 1_000_000), sale("2026-02-01", 10_000_000, "ready", "townhouse")], "2025-12");
    expect(apartments.slice(0, 3)).toEqual([{ offPlan: 0, ready: 1 }, { offPlan: 1, ready: 0 }, { offPlan: 0, ready: 0 }]);
    expect(villas.at(-1)).toEqual({ offPlan: 0, ready: 1 });
  });
  it("shows the price ranges, but no shares of a few sales", () => {
    const html = renderToStaticMarkup(<MarketView market={figures} meta={null} />);
    expect(html).toContain("Most common: AED 1M to AED 2M, with 51% of all sales.");
    expect(html).toContain("Ready: a share of 392 sales.");
    const few = renderToStaticMarkup(<MarketView market={{ ...figures, ranges: { ...figures.ranges!, apartments: figures.ranges!.villas } }} meta={null} />);
    expect(few).not.toContain("Most common");
    // Data built before the ranges were counted.
    expect(renderToStaticMarkup(<MarketView market={{ ...figures, ranges: undefined }} meta={null} />)).not.toContain("Most common");
  });
  it("leads with what changed and the sales, before prices, mortgages and completions", () => {
    const html = renderToStaticMarkup(<MarketView market={figures} meta={null} />);
    const places = ["latest-heading", "changes-heading", "sales-heading", "shares-heading", "price-ranges-heading", "mortgage-price-heading", "how-heading"].map((id) => html.indexOf(`id="${id}"`));
    expect(places.every((at) => at > 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

describe("the market page", () => {
  it("has an address in each language", () => {
    expect(readAreaRoute("/market")).toEqual({ section: "market", language: "en", slug: null });
    expect(readAreaRoute("/ar/market")).toEqual({ section: "market", language: "ar", slug: null });
    expect(readAreaRoute("/marketing")).toBeNull();
  });

  it("shows the newest month beside the same month a year earlier", async () => {
    const html = await renderPage(<MarketView market={figures} meta={null} />);
    for (const text of ["November 2026", ">600<", "40% fewer than in November 2025", "AED 1.2B", ">50%<", ">40%<", "20% in November 2025", "an estimate", "not a forecast", "All homes", "Villas and townhouses", "Prices of ready homes since Q1 2020", "Q4 2026 is not a full quarter, so its dots are hollow."]) expect(html).toContain(text);
  });

  it("is in Arabic too", async () => {
    setLanguage("ar");
    const html = await renderPage(<MarketView market={figures} meta={null} />);
    const main = html.slice(html.indexOf('id="main"'), html.indexOf("</main>")).replace(/<[^>]+>/g, " ");
    expect(main.slice(main.indexOf(">") + 1)).not.toMatch(/[A-Za-z]{2,}/);
    expect(html).toContain("1.2 مليار درهم");
  });

  it("says so when there are no figures", () => {
    expect(renderToStaticMarkup(<MarketView market={null} meta={null} />)).toContain("sample data");
  });
});

describe("mortgages by price and by area", () => {
  const sold = (count: number, mortgaged: number, more: Partial<ReadySale> = {}): ReadySale[] => Array.from({ length: count }, (_, i) => ({ area_name_en: "Marsa Dubai", master_project: null, project_name: "P", property_type: "apartment", price_aed: 1_500_000, mortgaged: i < mortgaged, ...more }) as ReadySale);

  it("puts a price on a boundary into the band that starts there", () => {
    const { apartments, villas } = countBands([...sold(1, 1, { price_aed: 999_999 }), ...sold(1, 0, { price_aed: 1_000_000 }), ...sold(1, 1, { price_aed: 10_000_000, property_type: "villa" })]);
    expect(apartments.map(({ ready }) => ready)).toEqual([1, 1, 0, 0, 0, 0]);
    expect(villas.at(-1)).toEqual({ ready: 1, mortgaged: 1 });
  });

  it("keeps an area's apartments and villas apart, and leaves out those with under 100 ready sales", () => {
    const all = countAreas([...sold(100, 40), ...sold(99, 90, { property_type: "villa" }), ...sold(50, 10, { area_name_en: "Mirdif" })]);
    expect(all.places).toEqual({ "area:Marsa Dubai": { apartments: { ready: 100, mortgaged: 40 }, villas: null } });
    expect(all.dubai).toEqual({ apartments: { ready: 150, mortgaged: 50 }, villas: { ready: 99, mortgaged: 90 } });
    expect(mortgagesIn("area:Mirdif", all)).toBeNull();
    const html = renderToStaticMarkup(<AreaMortgageCard figures={mortgagesIn("area:Marsa Dubai", all)!} from="2025-12" to="2026-11" />);
    for (const text of ["40%", "40 of 100 ready sales", "All of Dubai: 33%", "didn&#x27;t all pay cash"]) expect(html).toContain(text);
    expect(html).not.toContain("Villas");
  });

  it("shows shares by price for the chosen homes, but not from too few sales", () => {
    expect(bandsFor(figures.bands, "all")[1]).toEqual({ ready: 300, mortgaged: 130 });
    expect([0, 3, 5].map(bandName)).toEqual(["Under AED 1M", "AED 3M to AED 5M", "AED 10M or more"]);
    const html = renderToStaticMarkup(<MarketView market={figures} meta={null} />);
    expect(html).toContain("Estimated mortgage share by price");
    expect(html).toContain("Highest at AED 3M to AED 5M: about 71% of ready sales had a matching mortgage.");
    expect(renderToStaticMarkup(<MarketView market={{ ...figures, bands: { ...figures.bands, villas: figures.bands.villas.map(() => ({ ready: 0, mortgaged: 0 })) } }} meta={null} />)).toContain("Too few sales · 40 sales");
  });

  it("has no Latin words in Arabic", () => {
    setLanguage("ar");
    const all = countAreas([...sold(100, 40), ...sold(100, 90, { property_type: "villa" })]);
    expect(renderToStaticMarkup(<AreaMortgageCard figures={mortgagesIn("area:Marsa Dubai", all)!} from="2025-12" to="2026-11" />).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });
});
