import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { arabicAreaPage, getAreaPages, homesFrom, type AreaHome } from "../server/areaPages";
import { ask } from "../server/ask";
import { arabicBuildingPage, getBuildingPages } from "../server/buildingPages";
import { Homes, Tiles } from "../web/src/components/AreaView";
import { asShown, priceQuestion } from "../server/priceCheck";
import { aed, moneyRange } from "../web/src/format";
import { setLanguage } from "../web/src/language";
import { readPriceStart } from "../web/src/shareLink";

afterEach(() => setLanguage("en"));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ");
const sides = (homes: AreaHome[]) => homes.flatMap((home) => [{ home, side: home.ready, range: home.ranges.ready, registration: "ready" }, { home, side: home.offPlan, range: home.ranges.offPlan, registration: "off-plan" }]);
const sales = (count: number, price: number) => Array.from({ length: count }, (_, i) => ({ transaction_id: `1-11-2026-${i}`, property_type: "apartment", rooms: "1", registration: "ready", price_aed: price + i * 10_000, price_per_sqft: 1000 + i }) as Parameters<typeof homesFrom>[0][number]);

describe("the usual range of a home", () => {
  it("is there exactly when the median is, and holds it", async () => {
    for (const page of [...await getAreaPages(), ...await getBuildingPages()]) for (const { side, range } of sides(page.homes)) {
      expect(range === null).toBe(side.median === null);
      if (range) for (const [[from, to], median] of [[range.price, side.median!], [range.psf, side.psf!]] as const) {
        expect(from).toBeLessThanOrEqual(median);
        expect(to).toBeGreaterThanOrEqual(median);
      }
    }
  });

  it("is the one the price checker gives, which its link starts", async () => {
    let checked = 0;
    for (const page of [...(await getAreaPages()).slice(0, 4), ...(await getBuildingPages()).slice(0, 4)]) for (const { home, side, range, registration } of sides(page.homes)) {
      if (!range?.check) continue;
      const result = await ask(range.check);
      const { main, other, sized } = result.priceCheck!;
      expect({ kind: main.registration, count: main.count, price: [Math.round(main.p25), Math.round(main.p75)], other, sized }, range.check).toEqual({ kind: registration, count: side.count, price: range.price, other: null, sized: false });
      expect(result.plan, range.check).toMatchObject({ propertyType: home.type, rooms: home.rooms });
      checked++;
    }
    expect(checked).toBeGreaterThan(15);
  });

  it("starts the same check in Arabic", async () => {
    const [area, building] = [(await getAreaPages())[0]!, (await getBuildingPages())[0]!];
    let checked = 0;
    for (const page of [arabicAreaPage(area), arabicBuildingPage(building)]) for (const { side, range, registration } of sides(page.homes)) {
      if (!range?.check) continue;
      expect(range.check).toMatch(/[\u0600-\u06ff]/);
      expect((await ask(range.check)).priceCheck!.main, range.check).toMatchObject({ registration, count: side.count });
      checked++;
    }
    expect(checked).toBeGreaterThan(2);
  });
});

describe("the price a check starts with", () => {
  const amount = (question: string) => /AED [\d.,]+[KM]?/.exec(question)![0];
  const shown = (price: number) => aed(price).replace(/\u00a0/g, " ");

  it("is the median the page shows", async () => {
    for (const page of [...await getAreaPages(), ...await getBuildingPages()]) {
      for (const { side, range } of sides(page.homes)) if (range?.check) expect(amount(range.check), range.check).toBe(shown(side.median!));
      const top = page.questions.find((question) => /fair for a/.test(question));
      if (top) expect(amount(top), top).toBe(shown(page.main!.ready.median ?? page.main!.offPlan.median ?? page.main!.all.median!));
    }
    for (const price of [744_999, 1_183_418, 2_000_000, 610_400, 2_735_000]) expect(aed(asShown(price))).toBe(aed(price));
    expect([744_999, 1_183_418].map(asShown)).toEqual([745_000, 1_180_000]);
  });

  it("names ready or off-plan only when the other has too few sales", () => {
    const side = (median: number | null) => ({ median });
    const home = (ready: number | null, offPlan: number | null) => priceQuestion({ home: "1-bed apartments", ready: side(ready), offPlan: side(offPlan), all: side(1_000_000) }, "JVC");
    expect(home(null, 1_183_418)).toBe("Is AED 1.18M fair for an off-plan 1-bed apartment in JVC?");
    expect(home(744_999, null)).toBe("Is AED 745K fair for a ready 1-bed apartment in JVC?");
    expect(home(1_000_000, 1_160_000)).toBe("Is AED 1M fair for a 1-bed apartment in JVC?");
    expect(home(null, null)).toBe("Is AED 1M fair for a 1-bed apartment in JVC?");
  });
});

describe("the range on a page", () => {
  const show = (homes: AreaHome[]) => renderToStaticMarkup(<><Tiles page={{ main: homes[0]!, mainYield: null, rent: null }} /><Homes page={{ homes, otherSales: 0 }} /></>);

  it("sits under the median, with a price check for that home", () => {
    const html = show(homesFrom(sales(41, 800_000), () => null, { name: "JVC", fits: () => true }));
    expect(text(html)).toContain("Usual range AED 900K – AED 1.1M");
    expect(text(html)).toContain("AED 1,010 – AED 1,030");
    expect(html).not.toContain("rough guide");
    const link = /href="\/(#check=[^"]+)"/.exec(html)![1]!;
    expect(readPriceStart(link)).toBe("Is AED 1M fair for a ready 1-bed apartment in JVC?");
    expect(html).not.toMatch(/NaN|undefined|you should|fair price/i);
  });

  it("is called a rough guide with 10 to 29 sales, and left out with fewer", () => {
    expect(show(homesFrom(sales(29, 800_000), () => null, null))).toContain("rough guide");
    const few = homesFrom([...sales(9, 800_000), ...sales(9, 800_000).map((sale) => ({ ...sale, registration: "off-plan" as const }))], () => null, null);
    expect(few).toHaveLength(1);
    expect(show(few)).not.toMatch(/Usual range|rough guide|usual range|Check a price/);
  });

  it("is one amount when both ends read the same", () => {
    expect(moneyRange([1_000_100, 1_000_200])).toBe("AED\u00a01M");
    expect(moneyRange([845_000, 1_200_000])).toBe("AED\u00a0845K – AED\u00a01.2M");
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    const homes = homesFrom(sales(12, 800_000), () => null, null).map((home) => ({ ...home, home: "شقق" }));
    expect(text(show(homes))).not.toMatch(/[A-Za-z]/);
  });
});
