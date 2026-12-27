import { describe, expect, it } from "vitest";
import { createTable, computeRentFigures } from "../data/rentFigures";
import { withDuckDb } from "../data/duckdb";
import { ask } from "../server/ask";
import "../server/db";
import { demoPlan, rentQuestion } from "../server/demoPlanner";
import { rentPosition, SPREAD_POINTS } from "../server/rentCheck";
import { generateRents, generateSales } from "../server/sampleData";

const rent = (question: string) => demoPlan(question).rentCheck;

describe("reading a rent to check", () => {
  it.each([
    ["Is 90k a fair rent for a 1-bed in JLT?", 90_000, false, null, false],
    ["Is AED 85K fair for a 1-bed in JVC?", 85_000, false, null, true],
    ["Is 7,000 a month fair for a studio in Business Bay?", 7000, true, null, false],
    ["rent 6500 a month studio in JVC", 6500, true, null, false],
    ["1 bed JVC rent 85k", 85_000, false, null, false],
    ["My landlord wants 95k for my 1 bed in JVC, is that too much?", 95_000, false, null, false],
    ["I pay 85k rent for a 1 bed of 750 sq ft in JVC in 4 cheques", 85_000, false, 750, false],
    ["Is 300k a fair rent for a 4 bed villa in Dubai Hills?", 300_000, false, null, false],
    ["Is 85,000 AED/year ok for a 1 bed apartment in JVC", 85_000, false, null, false],
  ])("%s", (question, amount, monthly, sizeSqft, assumed) => {
    expect(rent(question)).toEqual({ amount, monthly, sizeSqft, assumed });
    expect(rentQuestion(question).topic).toBe("rent");
    expect(demoPlan(question)).toMatchObject({ rentals: "rent", groupBy: "none" });
  });

  it.each([
    "Is AED 1.2M fair for a 1-bed in JVC?", "Is a price of 90k fair for a 1 bed in JVC?", "Rent under 100k in JVC", "What can I rent for 90k in JVC", "1-bed in JVC under 90k", "Is 1,500 per sq ft a good price for a 1-bed in JVC?",
    "What's the rent for a 1 bed in JVC?", "How have rents changed in JVC since 2024?", "Compare rents in JVC and JLT", "Rental yield for 1-beds in JVC", "Rent for a 1 bed in JVC in 2025",
  ])("isn't a rent to check: %s", (question) => expect(rent(question)).toBeUndefined());

  it.each([
    ["Is 90k a fair rent for a 1 bed?", "Tell me which area"],
    ["Is 90k a fair rent in JVC?", "Add the bedrooms"],
    ["Is 90k a fair rent for a 1 bed in JVC or JLT?", "one place at a time"],
    ["Is 7,000 a fair rent for a studio in JVC?", "add \"a month\""],
    ["Should I pay 90k rent for a 1 bed in JVC?", "investment advice"],
    ["My landlord wants to increase the rent to 95k for a 1 bed in JVC", "rental index"],
    ["Is 90k a fair rent for an off-plan 1 bed in JVC?", "can't be rented until"],
  ])("asks for more or refuses: %s", async (question, reason) => expect((await ask(question)).unsupported).toContain(reason));

  it("uses every word of an ordinary question", async () => {
    for (const question of ["Is AED 85K a fair rent for a 1-bed apartment in JVC?", "My landlord wants 95k to renew my 1 bed in JVC, is that too much?", "I pay 7,000 a month for a 1 bed in JVC in 4 cheques"]) {
      expect((await ask(question)).warnings, question).toEqual([]);
    }
  });
});

describe("the share of lower rents", () => {
  it("is exact when every rent is known", () => {
    const rents = Array.from({ length: 20 }, (_, i) => 50_000 + i * 1000);
    expect(rentPosition(rents, 20, 55_000)).toEqual({ lowerPct: 25, higherPct: 70, rank: 28 }); // 5 lower, 1 the same
    expect([49_999, 50_000, 69_000, 69_001].map((value) => rentPosition(rents, 20, value).lowerPct)).toEqual([0, 0, 95, 100]);
    expect(rentPosition(Array(12).fill(60_000), 12, 60_000)).toEqual({ lowerPct: 0, higherPct: 0, rank: 50 });
  });

  it("reads between evenly spaced points", () => {
    const points = Array.from({ length: SPREAD_POINTS }, (_, i) => i * 1000);
    expect([10_000, 10_500, 20_000].map((value) => rentPosition(points, 5000, value).lowerPct)).toEqual([25, 26, 50]);
    // A quarter of contracts at one round figure: from a quarter to a half of the way.
    const lump = points.map((point, i) => (i >= 10 && i <= 20 ? 10_000 : point));
    expect(rentPosition(lump, 5000, 10_000)).toEqual({ lowerPct: 25, higherPct: 50, rank: 38 });
  });
});

describe("the stored rents", () => {
  it("keep every rent of a small group and 41 points of a large one", async () => {
    const row = { area: "A", master: "", project: "", type: "apartment", rooms: "1", size: 700, start_date: "2026-03-01" };
    const text = { area: "VARCHAR", master: "VARCHAR", project: "VARCHAR", type: "VARCHAR", rooms: "VARCHAR", size: "DOUBLE" };
    const make = (count: number, extra: object) => Array.from({ length: count }, (_, i) => ({ ...row, rent: 100_000 - i * 100, ...extra }));
    const figures = await withDuckDb(async (db) => {
      await createTable(db, "contracts", { ...text, start_date: "VARCHAR", kind: "VARCHAR", rent: "DOUBLE" }, [...make(41, { kind: "new" }), ...make(201, { kind: "renewed" }), ...make(9, { kind: "new", rooms: "2" }), ...make(5, { kind: "new", start_date: "2024-03-01", rent: 1 })]);
      await createTable(db, "ready_sales", { ...text, id: "VARCHAR", date: "VARCHAR", building: "VARCHAR", price: "DOUBLE" }, [{ ...row, id: "1-11-2026-1", date: "2026-04-01", building: "", price: 1_000_000 }]);
      return computeRentFigures(db, { from: "2025-12", to: "2026-11" }, () => true);
    });
    const spread = figures["area:A"]!.spread!;
    expect(Object.keys(spread)).toEqual(["apartment|1|new", "apartment|1|renewed"]);
    expect(spread["apartment|1|new"]).toEqual(Array.from({ length: 41 }, (_, i) => 96_000 + i * 100));
    expect(spread["apartment|1|renewed"]).toEqual(Array.from({ length: 41 }, (_, i) => 80_000 + i * 500));
  });
});

describe("the whole answer (sample data)", () => {
  const contracts = generateRents(generateSales()).filter((row) => row.area === "Jumeirah Village Circle" && row.type === "apartment" && row.rooms === "1" && row.start_date >= "2025-11-01");
  const share = (kind: string, value: number) => {
    const rents = contracts.filter((row) => row.kind === kind).map((row) => row.rent);
    return (rents.filter((x) => x < value).length / rents.length) * 100;
  };

  it("is close to a direct count for new and renewed contracts", async () => {
    for (const amount of [60_000, 65_000, 70_000, 75_000]) {
      const { main, other } = (await ask(`Is AED ${amount} a fair rent for a 1-bed apartment in JVC?`)).rentCheck!;
      expect([main.kind, other!.kind]).toEqual(["new", "renewed"]);
      expect(Math.abs(main.lowerPct - share("new", amount))).toBeLessThan(3);
      expect(Math.abs(other!.lowerPct - share("renewed", amount))).toBeLessThan(3);
    }
  });

  it("gives the same check for a month and a year", async () => {
    const month = await ask("Is 6,000 a month a fair rent for a 1-bed apartment in JVC?");
    const year = await ask("Is 72,000 a fair rent for a 1-bed apartment in JVC?");
    expect(month.rentCheck).toMatchObject({ rent: 72_000, main: year.rentCheck!.main });
    expect(month.answer!.headline).toMatch(/^AED 6,000 a month \(AED 72,000 a year\) is higher than/);
    expect(year.rent!.rows).toHaveLength(1);
    expect(year.history!.lines).toHaveLength(2);
  });

  it("leads with renewed contracts for a renewal", async () => {
    expect((await ask("Is 70k fair to renew my 1 bed in JVC?")).rentCheck!.main.kind).toBe("renewed");
  });

  it("says when it assumed a rent, and when the amount is far off", async () => {
    expect((await ask("Is AED 85K fair for a 1-bed in JVC?")).warnings).toEqual(["I read AED 85,000 as a yearly rent. If it's a sale price, add the word \"price\"."]);
    expect((await ask("Is 900k a fair rent for a 1 bed in JVC?")).warnings[0]).toContain("very far");
  });

  it("keeps to the latest 12 months", async () => {
    const result = await ask("Is 70k a fair rent for a 1 bed in JVC in 2024?");
    expect(result.plan).toMatchObject({ dateFrom: "2025-11", dateTo: "2026-10" });
    expect(result.warnings[0]).toContain("latest 12 months");
  });
});
