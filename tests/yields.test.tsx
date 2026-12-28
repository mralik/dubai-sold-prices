import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { setLanguage } from "../web/src/language";
import { yieldAfterCharges } from "../web/src/yields";

afterEach(() => setLanguage("en"));

// 1,000 sq ft at AED 80 per sq ft a year, sold for AED 1 million.
const row = { type: "apartment", yield: 8, new: { rent: 80_000, psf: 80, count: 20 }, sales: { price: 1_000_000, count: 20 } } as unknown as Parameters<typeof yieldAfterCharges>[0];
const service = { rate: 15, year: 2026, type: "apartment", asOf: "2026-09-22" };

describe("the yield after service charges", () => {
  it("takes the charge for the homes rented off the rent", () => {
    expect(yieldAfterCharges(row, service)).toBeCloseTo(6.5);
  });

  it("needs a gross yield and a charge for the same kind of home", () => {
    expect(yieldAfterCharges(row, null)).toBeNull();
    expect(yieldAfterCharges(row, { ...service, type: "villa" })).toBeNull();
    expect(yieldAfterCharges({ ...row, yield: null }, service)).toBeNull();
  });

  it("is beside the gross yield on a building's page, only with an official charge", async () => {
    const page = (await getBuildingPages()).find((item) => item.mainYield !== null)!;
    const type = page.main!.type;
    const html = async (own: typeof service | null, language: "en" | "ar" = "en") => {
      setLanguage(language);
      const data = await buildingData(page.slug, language) as AreaData & { building: typeof page };
      return renderToStaticMarkup(<AreaContent data={{ ...data, building: { ...data.building, service: own } } as AreaData} />);
    };
    const main = page.rent!.rows.find((item) => item.type === type && item.rooms === page.main!.rooms)!;
    const after = yieldAfterCharges(main, { ...service, type })!;
    expect(after).toBeLessThan(page.mainYield!);
    const shown = await html({ ...service, type });
    expect(shown).toContain(`${after.toFixed(1)}% after service charges`);
    expect(shown).toContain(`${page.mainYield!.toFixed(1)}%`);
    expect(shown).toContain("approved charge for 2026 off the rent");
    expect(shown).not.toMatch(/net yield/i);
    expect(await html(null)).not.toContain("after service charges");
    expect(await html({ ...service, type }, "ar")).toContain("بعد رسوم الخدمات");
  });
});
