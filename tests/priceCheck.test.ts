import { describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { query } from "../server/database";
import "../server/db";
import { asksAboutPrice, demoPlan } from "../server/demoPlanner";
import { validatePlan } from "../server/plan";
import { checkPrice, formatAsking } from "../server/priceCheck";
import type { SaleRecord } from "../server/sampleData";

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
    ["Is 90k a fair rent for a 1-bed in JLT?", "not rents yet"],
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

  it("counts lower sales, and half of those at the same price", () => {
    const { check } = checkPrice(hundred, plan, ["JVC"])!; // 40 lower, 1 equal, 59 higher
    expect(check.main).toMatchObject({ registration: "ready", count: 100, median: 1_095_000, lowerPct: 41, gapPct: -9 });
    expect(checkPrice(Array.from({ length: 20 }, () => sale(1_000_000)), plan, ["JVC"])!.check.main.lowerPct).toBe(50);
  });

  it("says 0% or 100% only when it's true of every sale", () => {
    const at = (price: number) => checkPrice([...hundred, ...hundred, ...hundred], { ...plan, asking: { price, perSqft: false, sizeSqft: null } }, ["JVC"])!;
    expect(at(599_000).check.main.lowerPct).toBe(0);
    expect(at(600_000).check.main.lowerPct).toBe(1);
    expect(at(1_590_000).check.main.lowerPct).toBe(99);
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
    expect(main.lowerPct).toBe(Math.round(((direct!.lower + direct!.same / 2) / direct!.total) * 100));
    expect(result.summary).toMatchObject({ count: main.count, medianPrice: main.median });
    expect(new Set(result.records.map((record) => record.registration))).toEqual(new Set([main.registration]));
    expect(result.plan.registration).toBe(main.registration);
  });
});
