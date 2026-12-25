import { describe, expect, it } from "vitest";
import "../server/db";
import { ask } from "../server/ask";
import { AREAS } from "../server/areas";
import { buildBudgetTable, MIN_SHARE, PRICE_STEP } from "../server/budget";
import { query } from "../server/database";
import { asksWithinBudget, demoPlan } from "../server/demoPlanner";
import { displayName } from "../server/displayName";

describe("reading a budget", () => {
  it.each([
    ["Where can I buy a 1-bed under AED 1M?", 1_000_000],
    ["2-bed apartment 1.5M or less", 1_500_000],
    ["What can I get for 900k?", 900_000],
    ["my budget is 1.5M for a 1 bed in JVC", 1_500_000],
    ["Where should I look for a 2-bed for 1,250,000?", 1_250_000],
    ["best areas to buy a studio with a budget of 600k", 600_000],
    ["I have 2M, where can I find a 2 bed", 2_000_000],
    ["villas in Dubai Hills up to 5 million", 5_000_000],
  ])("%s", (question, budget) => {
    const plan = demoPlan(question);
    expect(plan).toMatchObject({ status: "ok", budget });
    expect(plan.asking).toBeUndefined();
  });

  it.each([
    "2-bed over 2 million", "apartments in JVC between 1 and 1.5m", "1-bed rent under 80k in JVC", "1-bed under AED 1,500 per sq ft", "JVC flats under 800 sq ft",
    "Is AED 1.2M fair for a 1-bed apartment in JVC?", "Can I buy a 1 bed in JVC for 1.1M", "1-bed in JVC under 1M or 2M",
  ])("isn't a budget: %s", (question) => expect(asksWithinBudget(question)).toBe(false));

  it.each([
    ["2-bed over 2 million", "highest price"],
    ["1-bed under 40k", "too low"],
    ["1-bed rent under 80k in JVC", "can't filter rents by price"],
    ["Should I buy a 1-bed under 1M?", "investment advice"],
    ["1-bed under 1M in Atlantis City", "Atlantis City"],
    ["penthouse under 5M", "penthouse"],
    ["What can I get for 1M?", "Add the bedrooms or the type"],
  ])("refuses or asks for more: %s", async (question, reason) => {
    const result = await ask(question);
    expect(result.unsupported).toContain(reason);
    expect(result.budget).toBeUndefined();
  });

  it("offers questions it can answer when there's no home named", async () => {
    const { suggestions } = await ask("What can I get for 2M?");
    expect(suggestions).toHaveLength(4);
    for (const question of suggestions!) expect((await ask(question)).budget?.scope, question).toBe("city");
  });
});

interface Count { area: string; n: number; fits: number }
const counts = (where: string, budget: number) =>
  query<Count>(`SELECT area_name_en AS area, COUNT(*) AS n, SUM(price_aed <= ?) AS fits FROM sales WHERE ${where} GROUP BY area_name_en`, [budget]);

describe("finding areas", () => {
  it.each([
    ["Where can I buy a 1-bed apartment under AED 1M?", "rooms = '1' AND property_type = 'apartment'", 1_000_000],
    ["ready 2-bed under 2.5M", "rooms = '2' AND registration = 'ready'", 2_500_000],
    ["villas under 5M", "property_type = 'villa'", 5_000_000],
  ])("counts the same sales as SQL: %s", async (question, where, budget) => {
    const result = await ask(question);
    const expected = (await counts(where, budget)).filter((row) => row.n >= 10 && row.fits / row.n >= MIN_SHARE).sort((a, b) => b.fits - a.fits);
    expect(expected.length).toBeGreaterThan(0);
    expect(result.budget!.matching).toBe(expected.length);
    expect(result.budget!.rows.map((row) => [row.within, row.count])).toEqual(expected.slice(0, 10).map((row) => [row.fits, row.n]));
    const names = expected.map((row) => displayName(row.area, AREAS.find((area) => area.name === row.area)!.aliases));
    expect(result.budget!.rows.map((row) => row.name).sort()).toEqual(names.slice(0, 10).sort());
  });

  it("gives each area a question with the same figures", async () => {
    const { budget } = await ask("Where can I buy a 1-bed apartment under AED 1M?");
    for (const row of budget!.rows) {
      const area = await ask(row.question!);
      expect(area.budget!.rows, row.question!).toHaveLength(1);
      expect(area.budget!.rows[0]).toMatchObject({ within: row.within, count: row.count, pct: row.pct, median: row.median });
      expect(area.records.every((sale) => sale.price_aed <= 1_000_000)).toBe(true);
      expect((await ask(area.budget!.check!)).priceCheck, area.budget!.check!).toBeDefined();
    }
  });

  it("shows the lowest-priced areas when nothing fits", async () => {
    const { answer, budget } = await ask("4-bed villas under 200k");
    expect(answer!.headline).toMatch(/^No 4-bedroom villas sold for AED 200K or less/);
    expect(budget!.matching).toBe(0);
    const medians = budget!.rows.map((row) => row.median);
    expect(medians).toEqual([...medians].sort((a, b) => a - b));
  });

  it("doesn't round a handful of sales up to 1%", async () => {
    const [{ low }] = await query<{ low: number }>("SELECT MIN(price_aed) AS low FROM sales WHERE rooms = '1' AND area_name_en = 'Jumeirah Village Circle'") as [{ low: number }];
    expect((await ask(`1-bed in JVC under ${low}`)).answer!.headline).toContain("(<1%)");
  });

  it("rounds a budget down to the step and says so", async () => {
    const { budget, warnings } = await ask("1-bed under 1,234,567");
    expect(budget!.budget % PRICE_STEP).toBe(0);
    expect(warnings.join()).toContain("AED 1.23M");
  });

  it("says when it can't use a period or a trend", async () => {
    expect((await ask("1-bed under 1M last 3 months")).warnings.join()).toContain("compared over one period");
    expect((await ask("1-bed price trend in JVC under 1M")).warnings.join()).toContain("no trend");
  });

  it("covers two places at once", async () => {
    const { budget } = await ask("1-bed in JVC vs JLT under 1M");
    expect(budget).toMatchObject({ scope: "places" });
    expect(budget!.rows).toHaveLength(2);
  });

  it("counts every sale once", async () => {
    const table = await buildBudgetTable();
    const total = Object.values(table.prices).flatMap(Object.values).reduce((sum, list: number[]) => sum + list.reduce((part, value, i) => part + (i % 2 ? value : 0), 0), 0);
    expect(total).toBe((await query<{ n: number }>("SELECT COUNT(*) AS n FROM sales"))[0]!.n);
  });
});
