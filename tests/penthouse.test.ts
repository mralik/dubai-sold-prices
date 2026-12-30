import { describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { largeHomeQuestions } from "../server/demoPlanner";

describe("a question about penthouses", () => {
  it("explains why, and offers searches for large apartments", async () => {
    const result = await ask("penthouses in Business Bay");
    expect(result.unsupported).toBe("The official records rarely label a home \"penthouse\", so I can't show them separately. Many are listed as ordinary large apartments.");
    expect(result.suggestionsRelated).toBe(true);
    expect(result.summary).toBeNull();
    expect(result.suggestions!.length).toBeGreaterThan(0);
    for (const question of result.suggestions!) {
      const found = await ask(question);
      expect(found.unsupported, question).toBeNull();
      expect(found.warnings, question).toEqual([]);
      expect(found.rent || found.summary!.count, question).toBeTruthy();
    }
  });

  it("keeps the place, bedrooms, rent and asking price", () => {
    expect(largeHomeQuestions("penthouse in Dubai Marina")).toEqual(["4-bed apartments in Dubai Marina", "5+ bed apartments in Dubai Marina", "Apartments over 3,000 sq ft in Dubai Marina"]);
    expect(largeHomeQuestions("3 bed penthouse in Dubai Marina")[0]).toBe("3-bed apartments in Dubai Marina");
    expect(largeHomeQuestions("penthouse for rent in Dubai Marina")).toEqual(["Rent for 4-bed apartments in Dubai Marina", "Rent for 5+ bed apartments in Dubai Marina"]);
    expect(largeHomeQuestions("Is AED 10M fair for a penthouse in Dubai Marina?")[0]).toBe("Is AED 10,000,000 fair for a 4-bed apartment in Dubai Marina?");
  });

  it("gives examples when no place is named", () => {
    expect(largeHomeQuestions("penthouse prices")).toHaveLength(3);
  });

  it("does the same in Arabic, with no English left", async () => {
    const result = await ask("بنتهاوس في الخليج التجاري", "ar");
    expect(result.unsupported).toContain("بنتهاوس");
    expect(result.suggestions!.length).toBeGreaterThan(0);
    for (const text of [result.unsupported!, ...result.suggestions!]) expect(text).not.toMatch(/[A-Za-z]|null/);
  });
});
