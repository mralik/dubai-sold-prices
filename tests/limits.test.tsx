import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { arabicSentence } from "../server/arabic/write";
import { ask, type AskResult } from "../server/ask";
import { applyFilters } from "../server/applyFilters";
import { PRICE_STEP } from "../server/budget";
import { query } from "../server/database";
import "../server/db";
import { demoPlan } from "../server/demoPlanner";
import { limitWords, readSide, sideLabel, sizeWords } from "../server/limits";
import { generateRents, generateSales } from "../server/sampleData";
import { PriceCard } from "../web/src/components/PriceCard";
import { SideBySide } from "../web/src/components/SideBySide";
import { canShareCard, cardFigures, cardFilters, cardPlaces } from "../web/src/shareCard";
import { buildReportTitle } from "../web/src/report";

const JVC = "area_name_en = 'Jumeirah Village Circle'";
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2;
};
const card = (result: AskResult, variant: "square" | "story" = "square") => renderToStaticMarkup(createElement(PriceCard, { result, variant }));

describe("reading limits", () => {
  it.each([
    ["2-bed over 2 million", { rooms: "2", priceFrom: 2_000_000 }],
    ["apartments in JVC between 1 and 1.5m", { priceFrom: 1_000_000, budget: 1_500_000 }],
    ["1-bed in JVC 800k to 1.2M", { priceFrom: 800_000, budget: 1_200_000 }],
    ["1-bed in JVC around 1M", { priceFrom: 900_000, budget: 1_100_000 }],
    ["villas in Dubai Hills at least 5M", { priceFrom: 5_000_000 }],
    ["apartments over 1,000 sq ft in JVC", { size: { from: 1000, to: null } }],
    ["apartments 800 to 1,000 sq ft in JVC under 1.2M", { size: { from: 800, to: 1000 }, budget: 1_200_000 }],
    ["1-bed rent under 80k in JVC", { rentals: "rent", rentLimit: { from: null, to: 80_000 } }],
    ["2-bed rent under 9,000 a month in JVC", { rentals: "rent", rentLimit: { from: null, to: 108_000 } }],
    ["1-bed rent between 70k and 90k", { rentLimit: { from: 70_000, to: 90_000 } }],
    ["1 to 3 bed prices in Dubai Marina", { rooms: "any", compareRooms: ["1", "2", "3"] }],
    ["studio vs 1-bed in JVC", { compareRooms: ["studio", "1"] }],
  ])("%s", (question, expected) => expect(demoPlan(question)).toMatchObject({ status: "ok", ...expected }));

  it.each([
    ["1-bed under 1M or 2M in JVC", "price of the whole home"],
    ["villas in JVC under 800 sq ft or 900 sq ft", "one size or one range"],
    ["apartments over 1,000 sq ft", "in a place you name"],
    ["1-3 bed in JVC and JLT", "up to 4 things at a time"],
  ])("refuses: %s", async (question, reason) => expect((await ask(question)).unsupported).toContain(reason));

  it("names limits and sides", () => {
    expect(limitWords({ from: 5, to: null }, String)).toBe("5 or more");
    expect(sizeWords({ from: 800, to: 1000 })).toBe("800 to 1,000 sq ft");
    for (const rooms of ["studio", "1", "5+"]) expect(readSide(sideLabel(rooms, "JVC"))).toEqual({ rooms, place: "JVC" });
    expect(readSide("JVC")).toBeNull();
  });
});

describe("price ranges and sizes", () => {
  it.each([
    ["1-bed in JVC between 800k and 1.2M", 800_000, 1_200_000],
    ["1-bed in JVC over 1M", 1_000_000, 1e12],
  ])("counts the same sales as SQL: %s", async (question, from, to) => {
    const { budget, records } = await ask(question);
    const [row] = await query<{ n: number; fits: number }>(`SELECT COUNT(*) AS n, SUM(price_aed BETWEEN ? AND ?) AS fits FROM sales WHERE ${JVC} AND rooms = '1'`, [from, to]);
    expect([budget!.rows[0]!.count, budget!.rows[0]!.within]).toEqual([row!.n, row!.fits]);
    expect(records.every((sale) => sale.price_aed >= from && sale.price_aed <= to)).toBe(true);
  });

  it("lists every area with sales in a range, counted like SQL", async () => {
    const [from, to] = [100 * PRICE_STEP, 150 * PRICE_STEP];
    const { budget } = await ask("1-bed between 1M and 1.5M");
    const expected = await query<{ fits: number }>("SELECT SUM(price_aed BETWEEN ? AND ?) AS fits FROM sales WHERE rooms = '1' GROUP BY area_name_en HAVING COUNT(*) >= 10 AND fits > 0 ORDER BY fits DESC", [from, to]);
    expect(budget!.rows.map((row) => row.within)).toEqual(expected.slice(0, 10).map((row) => row.fits));
    expect(budget!.matching).toBe(expected.length);
    // Each row leads to the same figures.
    const row = budget!.rows[0]!;
    expect((await ask(row.question!)).budget!.rows[0]).toMatchObject({ within: row.within, count: row.count });
  });

  it("filters by size", async () => {
    const { summary, records } = await ask("apartments 800 to 1,000 sq ft in JVC");
    const prices = await query<{ price: number }>(`SELECT price_aed AS price FROM sales WHERE ${JVC} AND property_type = 'apartment' AND size_sqft BETWEEN 800 AND 1000`, []);
    expect(prices.length).toBeGreaterThan(10);
    expect(summary).toMatchObject({ count: prices.length, medianPrice: Math.round(median(prices.map((row) => row.price))) });
    expect(records.every((sale) => sale.size_sqft >= 800 && sale.size_sqft <= 1000)).toBe(true);
  });
});

describe("rent limits", () => {
  it("counts new contracts, as an estimate when there are many", async () => {
    const { budget, answer } = await ask("1-bed rent under 80k in JVC");
    const rents = generateRents(generateSales()).filter((row) => row.area === "Jumeirah Village Circle" && row.rooms === "1" && row.kind === "new" && row.start_date >= "2025-11-01").map((row) => row.rent);
    const row = budget!.rows[0]!;
    expect(budget!.of).toBe("rent");
    expect(row.count).toBe(rents.length);
    expect(row.median).toBe(Math.round(median(rents)));
    expect(Math.abs(row.within - rents.filter((rent) => rent <= 80_000).length)).toBeLessThanOrEqual(Math.ceil(rents.length * 0.025));
    expect(answer!.details).toContain("These are past contracts, not homes to rent now.");
  });

  it("lists areas, each with a question that gives the same figures", async () => {
    const { budget } = await ask("1-bed rent under 80k");
    expect(budget!.scope).toBe("city");
    expect(budget!.rows.length).toBeGreaterThan(0);
    for (const row of budget!.rows.slice(0, 3)) expect((await ask(row.question!)).budget!.rows[0], row.question!).toMatchObject({ count: row.count, within: row.within, median: row.median });
  });
});

describe("comparing up to four", () => {
  it.each([
    ["Compare JVC, JLT and Dubai Marina 1-bed prices", ["JVC", "JLT", "Dubai Marina"]],
    ["studio and 1-bed prices in JVC and JLT", ["Studio in JVC", "1-bed in JVC", "Studio in JLT", "1-bed in JLT"]],
  ])("gives every side the figures it has alone: %s", async (question, labels) => {
    const result = await ask(question);
    expect(result.areas.map((side) => side.area.replace(/ \(.*\)$/, ""))).toEqual(labels);
    for (const side of result.areas) {
      const { rooms, place } = readSide(side.area) ?? { rooms: "1", place: side.area };
      const alone = await ask(`${rooms === "studio" ? "studio" : `${rooms}-bed`} prices in ${place.replace(/ \(.*\)$/, "")}`);
      expect([side.count, side.medianPrice], side.area).toEqual([alone.summary!.count, alone.summary!.medianPrice]);
    }
  });

  it("shows each side instead of one median for all", async () => {
    const result = await ask("Compare studios and 1-beds in JVC");
    const html = renderToStaticMarkup(createElement(SideBySide, { result }));
    for (const side of result.areas) expect(html).toContain(side.area);
    expect(result.answer!.headline).toMatch(/^Median sale price .*Studio in JVC AED .*1-bed in JVC AED /);
    expect(buildReportTitle(result.plan, result.placeLabels)).toMatch(/^Sales evidence: Studio in JVC, 1-bed in JVC, /);
  });

  it("never pools off-plan and ready across the sides", async () => {
    const result = await ask("1 to 3 bed price trend in Dubai Marina");
    expect(result.registrationSplit).toBeNull();
    expect(arabicSentence("For 2-bed in Dubai Marina, the latest month was down 2.7% from the previous month.")).toBe("غرفتا نوم في دبي مارينا: سجل آخر شهر انخفاضًا بنسبة 2.7% عن الشهر السابق.");
  });

  it("goes back to one bedroom count from the filters", async () => {
    const { plan, filters } = await ask("Compare studios and 1-beds in JVC");
    expect(filters!.beds!.value).toBe("");
    const changed = applyFilters(plan, { beds: "1" });
    expect(changed).toMatchObject({ rooms: "1" });
    expect(changed.compareRooms).toBeUndefined();
  });
});

describe("share cards for every answer", () => {
  it.each([
    "1-bed rent in JVC", "Rent for JVC, JLT and Dubai Marina", "studio and 1-bed rent in JVC", "Rental yield for 1-bed apartments in JVC", "Rental yield in JVC", "Rental yield in JVC and JLT",
    "1-bed prices in JVC since 2024", "1-bed and 2-bed prices in JVC since 2024", "How many sales in JVC since 2024?", "JVC rents since 2024", "1-bed rent under 80k in JVC", "1-bed rent under 80k", "2-bed over 2 million", "Is 90k a fair rent for a 1-bed in JVC?",
    "Compare JVC, JLT and Dubai Marina", "number of sales in JVC vs JLT",
  ])("%s", async (question) => {
    const result = await ask(question);
    expect(result.unsupported, question).toBeNull();
    expect(canShareCard(result)).toBe(true);
    for (const variant of ["square", "story"] as const) {
      const html = card(result, variant);
      expect(html).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(html).toContain(result.dataAttribution!);
    }
  });

  it("shows the figures of the answer", async () => {
    const rent = await ask("1-bed rent in JVC");
    expect(rent.answer!.headline).toContain(cardFigures(rent)!.rows[0]!.value);
    const yields = await ask("Rental yield for 1-bed apartments in JVC");
    expect(yields.answer!.headline).toContain(cardFigures(yields)!.rows[0]!.value);
    const sides = await ask("Rent for JVC, JLT and Dubai Marina");
    expect(cardPlaces(sides)).toEqual(["Side by side"]);
    for (const row of cardFigures(sides)!.rows) expect(sides.answer!.headline).toContain(row.value);
    expect(cardFigures(sides)!.rows.map((row) => row.name)).toEqual(["JVC", "JLT", "Dubai Marina"]);
    expect(cardFilters(sides)).toContain("New contracts");
    const limited = await ask("1-bed in JVC between 800k and 1.2M");
    expect(cardFilters(limited)).toContain("AED 800K to AED 1.2M");
    const { within, count } = limited.budget!.rows[0]!;
    expect(cardFigures(limited)!.rows[0]!.note).toContain(`${within.toLocaleString("en-US")} of ${count.toLocaleString("en-US")} sales`);
  });

  it("doesn't compare part of a year with a full one for counts", async () => {
    const result = await ask("Number of sales by year in JVC since 2024");
    const { partial, lines } = result.history!;
    const full = lines[0]!.points.filter((point) => point.year !== partial?.year);
    expect(cardFigures(result)!.rows[0]!.value).toBe(full.at(-1)!.count.toLocaleString("en-US"));
  });
});
