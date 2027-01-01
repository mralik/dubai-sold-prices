import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ask, type AskResult } from "../server/ask";
import { PriceCheckCard } from "../web/src/components/PriceCheckCard";
import { setLanguage } from "../web/src/language";
import { withBuilding, withSize, yieldAtPrice } from "../web/src/priceCheck";

const Q = "Is AED 1M fair for a ready 1-bed apartment in Business Bay?";
const draw = (result: AskResult) => renderToStaticMarkup(<PriceCheckCard result={result as never} onSize={() => undefined} onBuilding={() => undefined} />);
afterEach(() => setLanguage("en"));

describe("a yield at the asking price", () => {
  const group = { registration: "ready", count: 100, median: 1_000_000, p25: 1, p75: 2, gapPct: 20 };
  const row = { yield: 7, new: { rent: 70_000, psf: 100, count: 50 } };
  const at = (check: object, rows: object[] = [row], main: object = group) => yieldAtPrice({ priceCheck: { price: 1_200_000, value: 1_200_000, basis: "price", sizeSqft: null, main, ...check }, rent: { rows } } as never);

  it("divides the usual rent by that price", () => {
    expect(at({})).toEqual({ value: 5.8, usual: 7, rent: 70_000, size: null });
    expect(at({ price: 1_000_000, value: 1_000_000 })!.value).toBe(7);
  });
  it("allows for the size, but not for one far from the usual", () => {
    expect(at({ sizeSqft: 800 })).toEqual({ value: 6.7, usual: 7, rent: 80_000, size: 800 });
    expect(at({ sizeSqft: 1200 })).toBeNull();
  });
  it("works for a price per sq ft", () => {
    expect(at({ price: 1400, value: 1400, basis: "psf" }, [row], { ...group, median: 1300 })).toEqual({ value: 7.1, usual: 7, rent: null, size: null });
  });
  it("is left out when it would mislead", () => {
    expect(at({}, [row], { ...group, registration: "off-plan" })).toBeNull();
    expect(at({}, [{ ...row, yield: null }])).toBeNull();
    expect(at({}, [row, row])).toBeNull();
    expect(at({}, [])).toBeNull();
    // Far from the usual price, so the usual rent wouldn't suit that home.
    expect(at({ price: 600_000, value: 600_000 })).toBeNull();
    expect(at({ price: 1_600_000, value: 1_600_000 })).toBeNull();
  });
});

describe("what a price check compared", () => {
  it("says so when off-plan homes are compared another way", async () => {
    const result = await ask(withSize(Q, 780));
    const group = { ...result.priceCheck!.main, registration: "off-plan" as const };
    const drawn = (basis: "price" | "psf") => draw({ ...result, priceCheck: { ...result.priceCheck!, basis: "price", other: { ...group, basis } } });
    expect(drawn("psf")).toContain("This one compares the price per sq ft");
    expect(drawn("price")).not.toContain("This one compares");
    setLanguage("ar");
    expect(drawn("psf")).toContain("هذه المقارنة بسعر القدم المربعة");
  });
  it("lists what matched and what the question left open", async () => {
    const html = draw(await ask(Q) as never);
    for (const text of ["What was compared", "1-bedroom", "Building not given", "Size not given", "Know the building?"]) expect(html).toContain(text);
    expect(html).not.toContain("Bedrooms not given");
    const sized = draw(await ask(withSize(Q, 780)) as never);
    expect(sized).not.toContain("Size not given");
    expect(sized).toContain("780 sq ft");
  });

  it("offers only buildings that can be checked, and each one works", async () => {
    const { priceCheck } = await ask(Q);
    expect(priceCheck!.buildings!.length).toBeGreaterThan(0);
    for (const { name, count } of priceCheck!.buildings!) {
      expect(count).toBeGreaterThanOrEqual(10);
      const next = await ask(withBuilding(Q, name));
      expect(next.placeLabels[0], name).toContain(name);
      expect(next.priceCheck!.main.count).toBe(count);
      expect(next.priceCheck!.buildings).toBeUndefined();
      expect(draw(next as never)).not.toContain("Building not given");
      // A size can still be added after it.
      const both = await ask(withSize(withBuilding(Q, name), 780));
      expect(both.placeLabels[0]).toContain(name);
    }
  });

  it("has no English in Arabic", async () => {
    setLanguage("ar");
    const result = await ask("هل مليون درهم سعر مناسب لشقة جاهزة غرفة نوم في الخليج التجاري؟", "ar");
    expect(result.priceCheck).toBeDefined();
    expect(draw(result as never).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]{2,}/);
    expect(withBuilding(result.question, "Business Sample Tower 3")).toMatch(/، في Business Sample Tower 3؟$/);
  });
});
