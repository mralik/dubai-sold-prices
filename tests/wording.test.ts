import { describe, expect, it } from "vitest";
import { arabicSentence } from "../server/arabic/write";
import { ask } from "../server/ask";
import { demoPlan } from "../server/demoPlanner";
import { editDistance } from "../server/spelling";
import { clarify, similarPlaces } from "../server/wording";

// Sample data runs from January 2024 to October 2026.
const read = (question: string) => demoPlan(clarify(question).text);

describe("everyday wording", () => {
  it.each([
    ["How busy was JVC last year?", { metric: "count", dateFrom: "2025-01", dateTo: "2025-12" }],
    ["ppsf JVC", { metric: "median_price_per_sqft" }],
    ["Is JVC getting cheaper?", { groupBy: "month" }],
    ["JVC studios that aren't finished yet", { rooms: "studio", registration: "off-plan" }],
    ["JVC homes, off-plan excluded", { registration: "ready" }],
    ["JVC prices from 1 March 2026 to 31 May 2026", { dateFrom: "2026-03", dateTo: "2026-05" }],
    ["JVC prices in September", { dateFrom: "2026-09", dateTo: "2026-09" }],
    ["JVC prices in December", { dateFrom: "2025-12", dateTo: "2025-12" }],
    ["cost to buy a 1 bed in JVC", { rooms: "1", metric: "median_price" }],
    ["What return does a studio in JVC give?", { rentals: "yield" }],
    ["Will 900k get me a 1 bed in JVC?", { rooms: "1", budget: 900_000 }],
    ["half a million for a studio in JVC, is that a good deal?", { asking: { price: 500_000, perSqft: false, sizeSqft: null } }],
  ])("%s", (question, expected) => {
    expect(read(question)).toMatchObject({ status: "ok", areas: ["Jumeirah Village Circle"], ...expected });
  });

  it("still won't give advice on buying", () => {
    for (const question of ["Should I buy a 1 bed in JVC?", "Is it a good time to buy in JVC, prices are low"]) expect(read(question).unsupportedReason, question).toContain("advice");
  });

  it.each([
    ["DEWA bills for a 1 bed in Dubai Marina", "dewa"],
    ["Which developer sold the most in Business Bay?", "developer"],
    ["Flat prices in Sharjah", "sharjah"],
  ])("says what it can't answer: %s", (question, topic) => {
    expect(read(question)).toMatchObject({ status: "unsupported", unsupportedReason: expect.stringContaining(`"${topic}"`) });
  });

  it("still answers about a home near one of those", () => {
    expect(read("1 bed prices near the metro in JVC").status).toBe("ok");
  });
});

describe("spelling", () => {
  it("counts letters added, dropped, changed or swapped", () => {
    expect([editDistance("marnia", "marina"), editDistance("vila", "villa"), editDistance("same", "same"), editDistance("a", "abcdefgh")]).toEqual([1, 1, 0, 4]);
  });

  it("corrects a place name and says so", async () => {
    expect(clarify("2 bedrooom flat dubai marnia")).toEqual({ text: "2 bedroom flat dubai marina", corrected: [{ typed: "dubai marnia", read: "Dubai Marina" }] });
    const result = await ask("2 bed price in dubai marnia");
    expect(result.plan.areas).toEqual(["Dubai Marina"]);
    expect(result.warnings).toContain('I read "dubai marnia" as Dubai Marina.');
    expect((await ask("2 bed price in dubai marnia", "ar")).warnings.join()).toContain("قرأت");
  });

  it("leaves real words, and names that only look alike, alone", () => {
    for (const question of ["median prices in JVC", "complete list of sales in JVC", "Dubai Mall apartments", "Arabian Ranches 3 villas", "Prices in Narnia Heights"]) {
      expect(clarify(question), question).toEqual({ text: question, corrected: [] });
    }
  });

  it("offers places with a similar name when it isn't sure", () => {
    expect(clarify("1 bed in Busnez Bay").corrected).toEqual([]);
    expect(similarPlaces("1 bed in Busnez Bay")[0]).toBe("1 bed in Business Bay");
  });
});

describe("when a question can't be answered", () => {
  it("suggests questions about the same home that work", async () => {
    const result = await ask("DEWA bills for a 1 bed flat in Dubai Marina");
    expect(result).toMatchObject({ suggestionsRelated: true, suggestions: ["What did 1-bed apartments in Dubai Marina sell for?", "Rent for 1-bed apartments in Dubai Marina", "Rental yield for 1-bed apartments in Dubai Marina"] });
    for (const suggestion of result.suggestions!) expect((await ask(suggestion)).unsupported, suggestion).toBeNull();
  });

  it("does the same in Arabic", async () => {
    const result = await ask("فاتورة الكهرباء لشقة غرفتين في دبي مارينا", "ar");
    expect(`${result.unsupported} ${result.suggestions!.join(" ")}`).not.toMatch(/[A-Za-z]/);
    for (const suggestion of result.suggestions!) expect((await ask(suggestion, "ar")).unsupported, suggestion).toBeNull();
  });

  it("says in Arabic that a district is split, and never shows a half-written question", () => {
    expect(arabicSentence('The official records split "meydan" into smaller areas.')).toBe("تقسم السجلات الرسمية «meydan» إلى مناطق أصغر.");
    expect(arabicSentence("1-bed apartments in Dubai Marina")).toBe("شقق بغرفة نوم واحدة في دبي مارينا");
    expect(arabicSentence("price apartments in Dubai Marina")).toBeNull();
  });

  it("offers the bigger area for a place it can't show on its own", async () => {
    const result = await ask("2 bed prices in JBR");
    expect(result.unsupported).toContain("part of Dubai Marina");
    expect(result.suggestions![0]).toBe("2 bed prices in Dubai Marina");
    const arabic = await ask("سعر شقة غرفتين في جي بي آر", "ar");
    expect(arabic.suggestions!.length).toBeGreaterThan(1);
    expect(`${arabic.unsupported} ${arabic.suggestions!.join(" ")}`).not.toMatch(/[A-Za-z]/);
    expect((await ask(result.suggestions![0]!)).unsupported).toBeNull();
  });
});

describe("wording found in the held-out questions", () => {
  it("starts part way through a year, and runs to now", () => {
    expect(read("JVC prices from mid 2025 till now")).toMatchObject({ dateFrom: "2025-07", dateTo: "2026-10" });
    expect(read("JVC prices since late 2025")).toMatchObject({ dateFrom: "2025-10", dateTo: "2026-10" });
    expect(read("JVC prices from early 2025 to july 2025")).toMatchObject({ dateFrom: "2025-01", dateTo: "2025-07" });
    expect(read("JVC prices this month")).toMatchObject({ dateFrom: "2026-10", dateTo: "2026-10" });
    expect(read("JVC prices this summer")).toMatchObject({ dateFrom: "2026-06", dateTo: "2026-08" });
  });
  it("compares which place costs less, but doesn't advise buying over renting", () => {
    expect(read("cheaper to buy a 1 bed in JLT or JVC?")).toMatchObject({ status: "ok", groupBy: "area", rooms: "1" });
    for (const question of ["is it cheaper to buy or rent in JVC?", "cheaper to buy than rent a 1 bed in JLT"]) expect(read(question).status, question).toBe("unsupported");
  });
  it("doesn't take a landlord's request for a rise as a question about rents", () => {
    expect(read("how much do landlords get for a villa in Dubai Hills")).toMatchObject({ status: "ok", rentals: "rent" });
    expect(read("can my landlord ask for more rent in JVC").status).toBe("unsupported");
  });
  it("doesn't look ahead, or answer about sizes", () => {
    for (const question of ["Will Marina hold its value over the next decade?", "What size is a typical studio in JVC?"]) expect(read(question).status, question).toBe("unsupported");
  });
});
