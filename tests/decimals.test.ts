// "1,2M" is 1.2 million to many visitors. It must never become 12 million.

import { describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { decimalCommas } from "../server/decimals";
import { readNumber } from "../web/src/components/RentBuyView";
import { parseBudget } from "../web/src/findArea";
import { readSizeText } from "../web/src/priceCheck";

describe("commas in typed amounts", () => {
  it.each([
    ["1.2M", 1_200_000], ["1,2M", 1_200_000], ["1,25m", 1_250_000], ["1,250M", 1_250_000], ["0,95M", 950_000], ["900,5K", 900_500], ["1٬2 مليون", 1_200_000], ["١٫٢ مليون", 1_200_000],
    ["1,200,000", 1_200_000], ["1.200.000", 1_200_000], ["1,250K", 1_250_000], ["12,00,000", 1_200_000], ["AED 900,000", 900_000], ["1 200 000", 1_200_000], ["1,2", null], ["1,25 AED", null], ["abc", null],
  ])("reads %s", (text, amount) => { expect(parseBudget(text)).toBe(amount); });

  it("reads sizes and percentages the same way", () => {
    expect(readSizeText("80,5 sqm")).toBe(readSizeText("80.5 sqm"));
    expect(readSizeText("1,050 sq ft")).toBe(1050);
    expect(readNumber("4,5", "rate")).toBe(4.5);
    expect(readNumber("1,5%", "rentGrowth")).toBe(1.5);
    expect(readNumber("1,250,000", "price")).toBe(1_250_000);
  });

  it("leaves lists, thousands and other text alone", () => {
    for (const text of ["1, 2 and 3 beds in JVC", "over 1,000 sq ft in JVC", "studio, 1 or 2 beds", "between 800,000 and 1,200,000", "JVC and Arjan 1,2 beds"]) expect(decimalCommas(text)).toBe(text);
  });

  it.each([
    ["1 bed in JVC under 1,2M", "1 bed in JVC under 1.2M"], ["is 1,2M fair for a 1 bed in JVC", "is 1.2M fair for a 1 bed in JVC"], ["1 bed in JVC between 1,2 and 1,5 million", "1 bed in JVC between 1.2 and 1.5 million"],
    ["شقق غرفة نوم في قرية جميرا الدائرية أقل من 1,2 مليون", "شقق غرفة نوم في قرية جميرا الدائرية أقل من 1.2 مليون"],
  ])("answers %s like the version with a point", async (comma, point) => {
    const [a, b] = [await ask(comma), await ask(point)];
    expect(a.plan).toEqual(b.plan);
    expect(a.unsupported).toBeNull();
    expect(a.question).toBe(comma);
  });
});
