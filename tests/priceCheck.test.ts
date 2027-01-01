import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { arabicSentence } from "../server/arabic/write";
import { ask } from "../server/ask";
import { query } from "../server/database";
import "../server/db";
import { asksAboutPrice, demoPlan } from "../server/demoPlanner";
import { validatePlan } from "../server/plan";
import { checkPrice, closestInSize, formatAsking } from "../server/priceCheck";
import type { SaleRecord } from "../server/sampleData";
import { salesBehind } from "../web/src/sales";
import { AnswerCard } from "../web/src/components/AnswerCard";

const asking = (question: string) => demoPlan(question).asking;

describe("reading an asking price", () => {
  it.each([
    ["Is AED 1.2M fair for a 1-bed apartment in JVC?", 1_200_000, false, null],
    ["1-bed JVC 1.3M", 1_300_000, false, null],
    ["2 bed in Dubai Marina asking 2.9 million, 1,250 sq ft", 2_900_000, false, 1250],
    ["Is 950k too much for a studio in Business Bay?", 950_000, false, null],
    ["Is AED 6,500,000 overpriced for a 4 bed villa in Dubai Hills", 6_500_000, false, null],
    ["Is 1,500 per sq ft a good price for a 1-bed in JVC?", 1500, true, null],
    ["Can I buy a 1 bed in JVC for 1.1M", 1_100_000, false, null],
    ["apartment of 80 sqm in JVC for 1.1M", 1_100_000, false, 861],
  ])("%s", (question, price, perSqft, sizeSqft) => {
    expect(asking(question)).toEqual({ price, perSqft, sizeSqft });
  });

  it.each([
    "1-bed in JVC under 1.2M", "apartments in JVC between 1 and 1.5m", "What can I get for 1M in JVC", "1 beds in JVC around 1M", "my budget is 1.5M for a 1 bed in JVC",
    "Rent under 100k in JVC", "Compare JVC and JLT 1-beds at 1M", "JVC apartments over 1,000 sq ft", "How have JVC prices changed since 2020?", "1-bed apartments in JVC in 2025",
  ])("isn't a price to check: %s", (question) => expect(asksAboutPrice(question)).toBe(false));

  it.each([
    ["Is 1.3M fair in JVC?", "Add the bedrooms or the size"],
    ["Is 1.3M fair for a 1 bed?", "Tell me which area"],
    ["Is 1.3M fair for a 1 bed in JVC or Dubai Marina?", "one place at a time"],
    ["Is AED 1,200 fair for a 1 bed in JVC?", "too low"],
    ["Should I pay 1.3M for a 1 bed in JVC?", "investment advice"],
  ])("asks for more or refuses: %s", async (question, reason) => {
    expect((await ask(question)).unsupported).toContain(reason);
  });

  it("uses every word of an ordinary question", async () => {
    for (const question of ["Is AED 1.2M fair for a 1-bed apartment in JVC?", "Is 1,500 per sq ft a good price for a 1-bed in JVC?", "The seller wants AED 1.2M for a 1 bed in JVC, is it overpriced?"]) {
      expect((await ask(question)).warnings.filter((line) => line.includes("didn't understand")), question).toEqual([]);
    }
  });
});

describe("checking a price", () => {
  const sale = (price_aed: number, over: Partial<SaleRecord> = {}): SaleRecord =>
    ({ property_type: "apartment", registration: "ready", rooms: "1", size_sqft: 800, price_aed, price_per_sqft: price_aed / 800, ...over }) as SaleRecord;
  const planFor = (question: string) => validatePlan(demoPlan(question)).plan;
  const plan = planFor("Is AED 1M fair for a 1-bed in JVC?");
  const hundred = Array.from({ length: 100 }, (_, i) => sale(600_000 + i * 10_000));

  it("counts the lower and higher sales, and points the dial between those at the same price", () => {
    const { check } = checkPrice(hundred, plan, ["JVC"])!; // 40 lower, 1 equal, 59 higher
    expect(check.main).toMatchObject({ registration: "ready", count: 100, median: 1_095_000, lowerPct: 40, higherPct: 59, rank: 41, gapPct: -9 });
    expect(checkPrice(hundred, plan, ["JVC"])!.answer.headline).toContain("higher than 40% of sale prices");
    const same = checkPrice(Array.from({ length: 20 }, () => sale(1_000_000)), plan, ["JVC"])!;
    expect(same.check.main).toMatchObject({ lowerPct: 0, higherPct: 0, rank: 50 });
    expect(same.answer.headline).toContain("is the same as every sale price");
    expect(arabicSentence(same.answer.headline)).toContain("مساوٍ لكل أسعار بيع");
  });

  it("says 0% or 100% only when it's true of every sale", () => {
    const at = (price: number) => checkPrice([...hundred, ...hundred, ...hundred], { ...plan, asking: { price, perSqft: false, sizeSqft: null } }, ["JVC"])!;
    expect(at(599_000).check.main.lowerPct).toBe(0);
    expect(at(600_000).check.main).toMatchObject({ lowerPct: 0, higherPct: 99 });
    expect(at(1_590_000).check.main.lowerPct).toBe(99);
    expect(at(599_000).answer.headline).toContain("lower than every sale price");
    expect(at(600_000).answer.headline).toContain("lower than 99% of sale prices");
    expect(at(1_600_000).check.main.lowerPct).toBe(100);
    expect(at(1_600_000).answer.headline).toContain("higher than every sale price");
  });

  it("keeps off-plan and ready apart", () => {
    const offPlan = Array.from({ length: 30 }, (_, i) => sale(2_000_000 + i, { registration: "off-plan" }));
    const both = checkPrice([...hundred, ...offPlan], plan, ["JVC"])!;
    expect(both.rows).toHaveLength(100);
    expect(both.check.other).toMatchObject({ registration: "off-plan", count: 30, lowerPct: 0 });
    const onlyOffPlan = checkPrice([...hundred.slice(0, 9), ...offPlan], plan, ["JVC"])!;
    expect(onlyOffPlan.plan.registration).toBe("off-plan");
    expect(onlyOffPlan.answer.details.join(" ")).toContain("too few ready sales");
  });

  it("says what each side compared when only one has enough homes of the size", () => {
    const ready = Array.from({ length: 30 }, (_, i) => sale(1_000_000 + i, { size_sqft: 800, price_per_sqft: 1250 }));
    const offPlan = Array.from({ length: 30 }, (_, i) => sale(900_000 + i, { registration: "off-plan", size_sqft: 500, price_per_sqft: 1800 }));
    const { check } = checkPrice([...ready, ...offPlan], { ...plan, asking: { price: 1_000_000, perSqft: false, sizeSqft: 800 } }, ["JVC"])!;
    expect([check.basis, check.main.basis, check.other!.basis, check.other!.median]).toEqual(["price", "price", "psf", 1800]);
  });

  it("needs 10 similar sales", () => {
    expect(checkPrice(hundred.slice(0, 9), plan, ["JVC"])).toBeNull();
    expect(checkPrice(hundred.slice(0, 10), plan, ["JVC"])).not.toBeNull();
  });

  it("compares homes of a similar size, or the price per sq ft when there are too few", () => {
    const large = Array.from({ length: 50 }, () => sale(3_000_000, { size_sqft: 2000, price_per_sqft: 1500 }));
    const sized = checkPrice([...hundred, ...large], planFor("Is AED 1M fair for a 1-bed in JVC of 850 sq ft?"), ["JVC"])!;
    expect(sized.check).toMatchObject({ basis: "price", sized: true, main: { count: 100 } });
    const odd = checkPrice([...hundred, ...large], planFor("Is AED 1M fair for a 1-bed in JVC of 1,250 sq ft?"), ["JVC"])!;
    expect(odd.check).toMatchObject({ basis: "psf", sized: false, value: 800, main: { count: 150 } });
  });

  it("puts every sale in one bar", () => {
    expect(checkPrice(hundred, plan, ["JVC"])!.check.bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(100);
    expect(checkPrice(Array.from({ length: 20 }, () => sale(1_000_000)), plan, ["JVC"])!.check.bars).toEqual([]);
  });

  it("questions a price far from the rest", () => {
    expect(checkPrice(hundred, { ...plan, asking: { price: 10_000_000, perSqft: false, sizeSqft: null } }, ["JVC"])!.warnings[0]).toContain("very far");
  });

  it("keeps the digits people typed", () => {
    expect([1_325_000, 1_200_000, 950_000, 1_234_567].map(formatAsking)).toEqual(["AED 1.325M", "AED 1.2M", "AED 950K", "AED 1,234,567"]);
  });
});

describe("the whole answer", () => {
  it("matches a direct count, and covers only the sales it compared", async () => {
    const result = await ask("Is AED 1.2M fair for a 1-bed apartment in JVC?");
    const { main } = result.priceCheck!;
    const [direct] = await query<{ total: number; lower: number; same: number }>(
      `SELECT COUNT(*) AS total, SUM(price_aed < 1200000) AS lower, SUM(price_aed = 1200000) AS same FROM sales
       WHERE area_name_en = 'Jumeirah Village Circle' AND property_type = 'apartment' AND rooms = '1' AND registration = ? AND substr(instance_date, 1, 7) BETWEEN ? AND ?`,
      [main.registration, result.plan.dateFrom, result.plan.dateTo],
    );
    expect(main.count).toBe(direct!.total);
    expect(main.lowerPct).toBe(Math.round((direct!.lower / direct!.total) * 100));
    expect(result.summary).toMatchObject({ count: main.count, medianPrice: main.median });
    expect(new Set(result.records.map((record) => record.registration))).toEqual(new Set([main.registration]));
    expect(result.plan.registration).toBe(main.registration);
  });

  it("shows the homes it compared in the filters", async () => {
    const result = await ask("Is AED 1.2M fair for a 1-bed in JVC?");
    expect(result.filters).toMatchObject({ type: { value: "apartment", options: expect.not.arrayContaining(["any"]) }, status: { value: "ready", options: ["off-plan", "ready"] } });
    const offPlan = await ask("Is AED 1.2M fair for a 1-bed in JVC?", "en", { status: "off-plan" });
    expect(offPlan.priceCheck!.main.registration).toBe("off-plan");
    expect(offPlan.filters!.status!.value).toBe("off-plan");
    expect((await ask("Is AED 85K a fair rent for a 1-bed in JVC?")).filters!.type).toMatchObject({ value: "apartment", options: expect.not.arrayContaining(["any"]) });
    // Any other question can still cover every kind of home.
    expect((await ask("What did 1-beds in JVC sell for?")).filters!.status).toEqual({ value: "any", options: ["any", "off-plan", "ready"] });
  });

  it("leads with the price and the figures, each shown once", async () => {
    const result = await ask("Is AED 1.2M fair for a 1-bed apartment in JVC?");
    const words = renderToStaticMarkup(createElement(AnswerCard, { result })).replace(/<[^>]+>/g, " ");
    for (const text of ["the median", "Usual range", `${result.priceCheck!.main.lowerPct}% of ${result.priceCheck!.main.count} similar sales were lower`, "Ready only"]) expect(words.split(text), text).toHaveLength(2);
    expect(words).not.toContain(result.answer!.headline);
  });
});

describe("homes of a similar size", () => {
  const plan = demoPlan("Is AED 1.2M fair for a 1-bed apartment in JVC?");
  const homes = (sizes: number[]) => sizes.map((size_sqft, i) => ({ transaction_id: `s${i}`, size_sqft, price_aed: 1_000_000 + i, price_per_sqft: 1000, registration: "ready", property_type: "apartment", rooms: "1", instance_date: "2026-10-01", project_name: "P", area_name_en: "A" }) as SaleRecord);
  // At least 10 sales have to be close in size, so eight more are the same size.
  it.each([[1000, 850, 1150], [750, 637.5, 862.5], [861, 731.85, 990.15], [807.4, 686.29, 928.51]])("for %s sq ft, go from %s to %s, both included", (size, from, to) => {
    const sizes = [...Array<number>(8).fill(size), from, to, from - 0.01, to + 0.01];
    const found = checkPrice(homes(sizes), { ...plan, asking: { price: 1_200_000, perSqft: false, sizeSqft: size } }, ["JVC"])!;
    expect(found.check.sized).toBe(true);
    expect(found.rows.map((row) => row.size_sqft)).toEqual(sizes.slice(0, 10));
    const link = salesBehind({ plan: { ...found.plan, areas: ["JVC"], communities: [] }, summary: {} as never, priceCheck: found.check }, { areaPages: [{ places: ["area:JVC"], slug: "jvc" }], dataFrom: "", dataTo: "" } as never)!;
    expect([link.sizeFrom, link.sizeTo], "the page with every sale").toEqual([from, to]);
  });
});

describe("the sales listed under a price check", () => {
  const sale = (transaction_id: string, size_sqft: number, instance_date: string, price_aed = 1_000_000) => ({ transaction_id, size_sqft, instance_date, price_aed }) as SaleRecord;
  it("puts the closest in size first, then the newest, whatever the price", () => {
    const rows = [sale("far", 1140, "2026-11-20"), sale("old", 1000, "2026-01-05"), sale("smaller", 930, "2026-11-10"), sale("new", 960, "2026-10-01", 9_000_000)];
    expect(closestInSize(rows, 1000).map((row) => row.transaction_id)).toEqual(["new", "old", "smaller", "far"]);
  });
  // A plain division puts 850 sq ft and 1,150 sq ft in different steps for a home of 1,000.
  it.each([[1000], [750], [807.4], [861.11], [1234.56]])("puts sizes equally far above and below %s sq ft in one step, the newest first", (size) => {
    const at = (percent: number) => (size * (100 + percent)) / 100;
    for (const percent of [5, 10, 15]) {
      const ids = (above: string, below: string) => closestInSize([sale("above", at(percent), above), sale("below", at(-percent), below)], size).map((row) => row.transaction_id);
      expect(ids("2026-11-02", "2026-11-01"), `${percent}%`).toEqual(["above", "below"]);
      expect(ids("2026-11-01", "2026-11-02"), `${percent}%`).toEqual(["below", "above"]);
    }
  });
  it("counts a size exactly on an edge in the nearer step, as the 15% limit does", () => {
    // Older sales are nearer, so only the steps can put them first.
    const rows = [sale("15", 850, "2026-11-06"), sale("10.1", 1101, "2026-11-05"), sale("10", 900, "2026-11-04"), sale("5.1", 949, "2026-11-03"), sale("5", 1050, "2026-11-02"), sale("same", 1000, "2026-11-01")];
    expect(closestInSize(rows, 1000).map((row) => row.transaction_id)).toEqual(["5", "same", "10", "5.1", "15", "10.1"]);
  });
  it("handles sizes with decimals on an edge", () => {
    // 807.4 sq ft: 5% is 767.03 and 847.77, and 10% is 726.66 and 888.14.
    const rows = [sale("888.14", 888.14, "2026-11-01"), sale("726.66", 726.66, "2026-11-02"), sale("847.77", 847.77, "2026-10-01"), sale("767.03", 767.03, "2026-10-02")];
    expect(closestInSize(rows, 807.4).map((row) => row.transaction_id)).toEqual(["767.03", "847.77", "726.66", "888.14"]);
  });
  it("does so only when the question has a size", async () => {
    const gaps = (records: SaleRecord[]) => records.map((row) => Math.floor(Math.abs(row.size_sqft / 750 - 1) / 0.05));
    const sized = await ask("Is AED 1.2M fair for a 750 sq ft 1-bed apartment in JVC?");
    expect(sized.records.length).toBeGreaterThan(5);
    expect(gaps(sized.records)).toEqual([...gaps(sized.records)].sort((a, b) => a - b));
    const dates = (await ask("Is AED 1.2M fair for a 1-bed apartment in JVC?")).records.map((row) => row.instance_date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});
