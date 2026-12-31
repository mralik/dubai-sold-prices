import { describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { filterIntentUnsupportedReason, unusedPhrases } from "../server/demoPlanner";
import { query } from "../server/db";
import { resolvedPlacesForQuestion } from "../server/placeLabels";
import type { QueryPlan } from "../server/plan";
import { displayName } from "../server/displayName";

describe("ask (demo reader, sample data)", () => {
  it("answers with numbers that match a direct SQL query", async () => {
    const result = await ask("2-bed apartments in JVC in 2025");
    const [direct] = await query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM sales WHERE area_name_en = ? AND property_type = ? AND rooms = ? AND instance_date >= ? AND instance_date < ?",
      ["Jumeirah Village Circle", "apartment", "2", "2025-01-01", "2026-01-01"],
    );
    expect(result.summary?.count).toBe(direct!.n);
    expect(result.answer?.headline).toContain(direct!.n.toLocaleString("en-US"));
  });

  it("declines questions the data can't answer", async () => {
    const result = await ask("What are the service charges for a studio in JLT?");
    expect(result.unsupported).toBeTruthy();
    expect(result.sql).toBeNull();
  });

  it("does not silently drop an unknown place", async () => {
    const result = await ask("Prices in Narnia Heights");
    expect(result.unsupported).toContain("I don't recognise 'Narnia Heights' yet.");
    expect(result.summary).toBeNull();
  });

  it("still recognises JLT in sample mode", async () => {
    const result = await ask("How much did apartments in JLT sell for?");
    expect(result.unsupported).toBeNull();
    expect(result.plan.areas).toEqual(["Jumeirah Lake Towers"]);
  });

  it("compares two areas", async () => {
    const result = await ask("Compare Downtown and Business Bay 1-bed prices in 2025");
    expect(result.areas.map((a) => a.area)).toEqual(["Downtown (Downtown Dubai)", "Business Bay"]);
    expect(result.answer?.headline).toMatch(/Downtown \(Downtown Dubai\).*Business Bay/);
  });

  it("treats lately as a time phrase, not a place", async () => {
    const result = await ask("What did 2 bedroom flats go for lately?");
    expect(result.unsupported).toBeNull();
    expect(result.plan.areas).toEqual([]);
    expect(result.plan.dateFrom).toBe("2026-05");
    expect(result.plan.dateTo).toBe("2026-10");
  });

  it("treats Dubai as all areas", async () => {
    const result = await ask("Apartments in Dubai");
    expect(result.unsupported).toBeNull();
    expect(result.plan.areas).toEqual([]);
    expect(result.plan.communities).toEqual([]);
  });

  it("uses canonical capitalization for community labels", async () => {
    const plan: QueryPlan = { status: "ok", unsupportedReason: "", areas: [], communities: ["Discovery Gardens"], propertyType: "apartment", rooms: "studio", registration: "any", dateFrom: "2026-01", dateTo: "2026-10", metric: "median_price", groupBy: "none" };
    expect(resolvedPlacesForQuestion("studios in discovery gardens", plan).map((place) => place.label)).toEqual(["Discovery Gardens"]);
  });

  it("calculates an all-areas median from more than 20,000 matching rows", async () => {
    const result = await ask("Sales in all areas");
    const prices = await query<{ price: number }>("SELECT price_aed AS price FROM sales ORDER BY price_aed");
    expect(prices.length).toBeGreaterThan(20_000);
    const middle = prices.length / 2;
    const directMedian = prices.length % 2 ? prices[Math.floor(middle)]!.price : (prices[middle - 1]!.price + prices[middle]!.price) / 2;
    expect(result.summary?.count).toBe(prices.length);
    expect(result.summary?.medianPrice).toBe(Math.round(directMedian));
  });

  it("declines comparisons with more than four places without dropping one", async () => {
    const result = await ask("Compare Dubai Marina, JLT, Downtown, Business Bay and JVC");
    expect(result.unsupported).toBe("I can compare up to 4 places at a time. Try 'Compare Dubai Marina and JVC'.");
    expect(result.summary).toBeNull();
  });

  it("groups a two-place comparison by place", async () => {
    const result = await ask("Dubai Marina vs JVC 1-bed prices");
    expect(result.plan.groupBy).toBe("area");
    expect(result.areas).toHaveLength(2);
    expect(result.registrationSplit).toBeNull();
  });

  it("declines property-type comparisons without silently selecting one", async () => {
    const result = await ask("Dubai Hills villas vs townhouses");
    expect(result.unsupported).toBe("I can answer one property type at a time. Ask about villas and townhouses separately, or leave the type out to include both.");
    expect(result.summary).toBeNull();
  });

  it.each(["2-3 bed apartments in JVC", "2–3 bed apartments in JVC", "2 to 3 bedroom flats in JVC", "2 through 3 bed apartments in JVC"])("compares each bedroom count in %s", async (question) => {
    const result = await ask(question);
    expect(result.plan).toMatchObject({ rooms: "any", compareRooms: ["2", "3"], propertyType: "apartment" });
    expect(result.areas.map((side) => side.area)).toEqual(["2-bed in JVC", "3-bed in JVC"]);
  });

  it("names the property types that were asked", async () => {
    const result = await ask("apartments and villas in Dubai Hills");
    expect(result.unsupported).toBe("I can answer one property type at a time. Ask about apartments and villas separately, or leave the type out to include both.");
  });

  it("does not resolve a numbered place to the unnumbered place", async () => {
    const result = await ask("Villas in Arabian Ranches 3 last year");
    expect(result.plan.areas).not.toContain("Arabian Ranches");
  });

  it.each([
    ["villas and townhouses in Arabian Ranches 3", "I can answer one property type at a time. Ask about villas and townhouses separately, or leave the type out to include both."],
  ])("does not silently drop a filter in %s", async (question, message) => {
    const result = await ask(question);
    expect(result.unsupported).toBe(message);
    expect(result.summary).toBeNull();
  });

  it.each([
    ["offices in Business Bay", "offices"], ["shop prices in JVC", "shops"], ["retail prices in JVC", "shops"], ["commercial sales in JVC", "both"], ["أسعار المكاتب في الخليج التجاري", "offices"],
    ["land in JVC", undefined], ["warehouses in Al Quoz", undefined], ["penthouse in Business Bay", undefined],
  ])("links %s to the office and shop pages only when they cover it", async (question, page) => {
    const result = await ask(question);
    expect(result.unsupported).toBeTruthy();
    expect(result.commercialPage).toBe(page);
  });

  it.each([
    ["most expensive villa sold in Palm Jumeirah", "only rank areas by their number of sales", "most expensive"],
    ["top 5 areas by price", "only rank areas by their number of sales", "top 5"],
    ["penthouse in Business Bay", "rarely label a home", "penthouse"],
    ["duplex in Business Bay", "apartments and villas apart", "duplex"],
    ["offices in Business Bay", "only covers homes", "offices"],
  ])("refuses a filter it can't apply in %s", async (question, reason, phrase) => {
    const result = await ask(question);
    expect(result.unsupported).toContain(reason);
    expect(result.unsupported).toContain(`"${phrase}"`);
    expect(result.summary).toBeNull();
  });

  it.each([
    ["Narnia Beachfront 1 bed", "Narnia Beachfront"],
    ["Binghatti Skyflame 1", "Binghatti Skyflame 1"],
    ["Compare JVC and Narnia", "Narnia"],
  ])("doesn't answer for somewhere else when it can't read the place in %s", async (question, place) => {
    const result = await ask(question);
    expect(result.unsupported).toContain(`I don't recognise '${place}' yet.`);
    expect(result.summary).toBeNull();
  });

  it("says it only reads English and Arabic", async () => {
    const result = await ask("квартиры в Дубай Марина");
    expect(result.unsupported).toContain("only read questions in English or Arabic");
  });

  it("warns about words it didn't use when the place is known", async () => {
    const result = await ask("furnished 1 bed in JVC with sea view");
    expect(result.unsupported).toBeNull();
    expect(result.warnings).toContain(`I didn't understand "furnished" or "sea view", so this answer doesn't take it into account.`);
  });

  it("reads since a month as running to the latest data", async () => {
    const result = await ask("JVC since March 2026");
    expect([result.plan.dateFrom, result.plan.dateTo]).toEqual(["2026-03", "2026-10"]);
    expect(result.warnings).toEqual([]);
  });

  it("reads a month without a place as a date", async () => {
    const result = await ask("What did homes sell for in October 2026?");
    expect(result.unsupported).toBeNull();
    expect([result.plan.dateFrom, result.plan.dateTo]).toEqual(["2026-10", "2026-10"]);
  });

  it.each([
    "What did 2-bed apartments in JVC sell for in the last 6 months?",
    "How much did 3 bedroom villas in Dubai Hills go for this year?",
    "psf for 1br in JLT last 3 months",
    "Dubai Marina price trend since 2024",
    "Compare off-plan sales count in Creek Harbour and Business Bay in 2025",
    "what did 1 bhk go for in the marina in 2025",
    "What did two bedroom flats go for lately?",
  ])("uses every word that matters in %s", (question) => {
    expect(unusedPhrases(question)).toEqual([]);
    expect(filterIntentUnsupportedReason(question)).toBeNull();
  });

  it("treats off-plan and ready together as no registration filter", async () => {
    expect(filterIntentUnsupportedReason("off-plan and ready villas in Damac Hills")).toBeNull();
    const result = await ask("off-plan and ready villas in DAMAC Hills 2");
    expect(result.unsupported).toBeNull();
    expect(result.plan.propertyType).toBe("villa");
    expect(result.plan.registration).toBe("any");
  });

  it.each([
    "2-bed in Al Furjan",
    "Villas in Arabian Ranches 3 last year",
    "Town Square 2 bed",
    "studios in discovery gardens",
    "Compare JLT and JVC 1-bed prices",
  ])("does not mistake a place name for a filter in %s", (question) => {
    expect(filterIntentUnsupportedReason(question)).toBeNull();
  });

  it("uses Dubai Marina as the friendly label for Marsa Dubai", async () => {
    expect(displayName("Marsa Dubai", ["marina", "dubai marina"])).toBe("Dubai Marina");
  });

  it("uses per-square-foot quartiles for a per-square-foot answer", async () => {
    const result = await ask("price per sqft palm jumeirah 3 bed this year");
    expect(result.answer?.details.join(" ")).toMatch(/AED [\d,]+ and AED [\d,]+ per sq ft/);
    expect(result.summary?.psfP25).not.toBeNull();
    expect(result.summary?.psfP75).not.toBeNull();
  });

describe("a year after a place name", () => {
  it("is read as the period, not as part of the place", async () => {
    const result = await ask("ready 3 bed apartments in Dubai Marina 2025");
    expect(result.unsupported).toBeNull();
    expect(result.plan.areas).toEqual(["Dubai Marina"]);
    expect(result.plan.dateFrom).toBe("2025-01");
    expect(result.plan.dateTo).toBe("2025-12");
  });
});
});
