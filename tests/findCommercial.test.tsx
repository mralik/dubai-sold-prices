import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { COMMERCIAL_KINDS, KIND_SLUGS } from "../server/commercial";
import { commercialRecords } from "../server/commercialData";
import type { SaleRow, SalesFile } from "../server/saleRows";
import { opensAtAreas, readCommercialChoice, withAreas } from "../web/src/commercial";
import { FindCommercial } from "../web/src/components/FindCommercial";
import { commercialFindHash, findCommercial, findingHash, readCommercialWish, readFinding } from "../web/src/findCommercial";
import { setLanguage } from "../web/src/language";
import { matchSales, NO_CHOICE } from "../web/src/sales";

afterEach(() => setLanguage("en"));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

/** `count` sales in one area, each a little dearer than the one before. */
const row = (id: string, area: number, price: number, size: number, offPlan: 0 | 1 = 0, unusual: 0 | 1 = 0): SaleRow => [id, 1, area, -1, 0, 0, offPlan, size, price, price / size, unusual];
const many = (name: string, count: number, area: number, price: number, size: number, offPlan: 0 | 1 = 0) => Array.from({ length: count }, (_, i) => row(`${name}-${i}`, area, price + i * 1_000, size, offPlan));
const place = (id: string, name: string) => ({ id, name, arabicName: `منطقة ${id}`, within: null, sales: 1, page: id === "a" });
const places = [place("a", "Alpha"), place("b", "Beta"), place("c", "Gamma")];
const file: SalesFile = {
  slug: "all", from: "2025-12-01", projects: [], places,
  areas: [{ name: "Alpha", arabicName: "", places: ["a"] }, { name: "Beta", arabicName: "", places: ["b"] }, { name: "Gamma", arabicName: "", places: ["c"] }, { name: "Gamma", arabicName: "", places: ["c", "a"] }],
  sales: [...many("a", 30, 0, 1_000_000, 500), ...many("b", 12, 1, 800_000, 1_000), ...many("bo", 11, 1, 1_900_000, 700, 1), ...many("c", 4, 2, 600_000, 400), ...many("dear", 5, 1, 9_000_000, 3_000), row("low", 0, 10_000, 500, 0, 1)],
};
const wish = (hash: string) => readCommercialWish(hash);
const names = (hash: string) => findCommercial(file, places, wish(hash)).map(({ areas }) => areas.map((area) => area.place!.name));

describe("the address", () => {
  it("opens homes unless it names offices or shops, so older links still work", () => {
    expect(readFinding("#goal=let&home=apartment-1&budget=1200000")).toBe("home");
    expect(readFinding("")).toBe("home");
    expect(readFinding("#kind=offices&budget=1100000&status=ready")).toBe("office");
    expect(readFinding("#kind=shops")).toBe("shop");
  });

  it("keeps every choice, puts limits in order and ignores what it doesn't know", () => {
    const hash = "#kind=shops&min=500000&budget=2000000&size-from=300&size-to=900&status=any&sort=sqft";
    expect(commercialFindHash(wish(hash))).toBe(hash);
    expect(commercialFindHash(wish("#kind=offices&min=2m&budget=500k&size-from=-4&status=soon&sort=best"))).toBe("#kind=offices&min=500000&budget=2000000&status=ready");
    expect(opensAtAreas(withAreas(hash))).toBe(true);
    expect(commercialFindHash(wish(withAreas(hash)))).toBe(hash);
  });
});

describe("switching", () => {
  const rent = "#goal=rent&home=apartment-1&budget=90000&sort=choice", buy = "#goal=let&home=apartment-2&min=900000&budget=2000000&sort=price&prices=off-plan";
  it("takes prices to buy and off-plan along, both ways", () => {
    expect(findingHash("office", { at: "home", query: buy, ownBudget: true }, {})).toBe("#kind=offices&min=900000&budget=2000000&status=off-plan");
    expect(findingHash("home", { at: "shop", query: "#kind=shops&budget=1500000&size-from=400&status=ready", ownBudget: true }, { home: buy })).toBe("#goal=let&home=apartment-2&budget=1500000&sort=price");
    expect(findingHash("home", { at: "office", query: "#kind=offices&status=any", ownBudget: false }, {})).toBe("#goal=live");
  });
  it("never turns a yearly rent into a price, or a price into a rent", () => {
    expect(findingHash("office", { at: "home", query: rent, ownBudget: true }, {})).toBe("#kind=offices&status=ready");
    expect(findingHash("office", { at: "home", query: rent, ownBudget: true }, { office: "#kind=offices&budget=700000&status=ready" })).toBe("#kind=offices&budget=700000&status=ready");
    expect(findingHash("home", { at: "office", query: "#kind=offices&budget=2000000&status=off-plan", ownBudget: true }, { home: rent })).toBe(rent);
  });
  it("leaves out a budget nobody gave", () => {
    expect(findingHash("shop", { at: "home", query: "#goal=live&home=apartment-1&budget=1400000&sort=choice", ownBudget: false }, {})).toBe("#kind=shops&status=ready");
  });
  it("takes everything along between offices and shops", () => {
    expect(findingHash("shop", { at: "office", query: "#kind=offices&min=500000&budget=2000000&size-from=300&status=any&sort=space", ownBudget: true }, { shop: "#kind=shops&status=ready" })).toBe("#kind=shops&min=500000&budget=2000000&size-from=300&status=any&sort=space");
  });
});

describe("the areas", () => {
  it("count matching sales against all of the same status, and leave out unusual ones", () => {
    const [ready, ...others] = findCommercial(file, places, wish("#kind=offices&budget=2000000&status=ready"));
    expect(others).toEqual([]);
    expect(ready!.sales).toBe(46);
    expect(ready!.areas.map((area) => [area.place!.name, area.count, area.total])).toEqual([["Alpha", 30, 30], ["Beta", 12, 17]]);
    expect(ready!.few.map((area) => [area.place!.name, area.count, area.figures.price, area.half])).toEqual([["Gamma", 4, null, null]]);
    expect(ready!.areas[1]!.figures).toMatchObject({ price: 805_500, size: 1_000 });
    expect(ready!.areas[1]!.half).toEqual([802_750, 808_250]);
  });

  it("follow each order, with too few sales always apart", () => {
    const at = (order: string) => names(`#kind=offices&budget=2000000&status=ready&sort=${order}`)[0];
    expect(at("choice")).toEqual(["Alpha", "Beta"]);
    expect(at("price")).toEqual(["Beta", "Alpha"]);
    expect(at("sqft")).toEqual(["Beta", "Alpha"]);
    expect(at("space")).toEqual(["Beta", "Alpha"]);
  });

  it("keep ready and off-plan in two lists", () => {
    const groups = findCommercial(file, places, wish("#kind=offices&status=any"));
    expect(groups.map(({ offPlan, sales }) => [offPlan, sales])).toEqual([[false, 51], [true, 11]]);
    expect(groups[1]!.areas.map((area) => [area.place!.name, area.total])).toEqual([["Beta", 11]]);
  });

  it("say when a sale counts in two of them", () => {
    const twice = { ...file, sales: [...file.sales, row("both", 3, 700_000, 400)] };
    expect(findCommercial(file, places, wish("#kind=offices&status=ready"))[0]!.overlap).toBe(false);
    expect(findCommercial(twice, places, wish("#kind=offices&status=ready"))[0]).toMatchObject({ overlap: true, sales: 52 });
  });

  it("have the same sales as the list each one opens", async () => {
    const files = await commercialRecords();
    for (const kind of COMMERCIAL_KINDS) for (const choices of ["status=any", "budget=2000000&status=ready", "min=1000000&size-to=2000&status=off-plan"]) {
      const all = files.get(`commercial-${KIND_SLUGS[kind]}-all`)!, asked = wish(`#kind=${KIND_SLUGS[kind]}&${choices}`);
      expect(all.places!.length).toBeGreaterThan(0);
      for (const group of findCommercial(all, all.places!, asked)) for (const area of [...group.areas, ...group.few]) {
        const own = files.get(`commercial-${KIND_SLUGS[kind]}-${area.place!.id}`)!, status = group.offPlan ? "off-plan" as const : "ready" as const;
        expect(matchSales(own, { ...asked.choice, status }).sales.length, `${kind} ${area.place!.id} ${choices}`).toBe(area.count);
        expect(matchSales(own, { ...NO_CHOICE, status }).sales.length).toBe(area.total);
      }
    }
  });
});

describe("the page", () => {
  const draw = (start: string) => renderToStaticMarkup(<FindCommercial start={start} initialFile={file} onAddress={() => undefined} />);

  it("shows the figures, and links to the same sales", () => {
    const html = draw("#kind=offices&budget=2000000&size-from=600&status=ready"), words = text(html);
    for (const part of ["Matching sales: 12", "Beta", "Median price", "Middle half", "Matching: 12 of 17 sales here, ready only.", "Based on only 12 sales", "not units for sale"]) expect(words, part).toContain(part);
    const link = /href="(\/commercial\/sales[^"]*)"/.exec(html)![1]!.replaceAll("&amp;", "&");
    expect(link).toBe("/commercial/sales#area=b&status=ready&price-to=2000000&size-from=600");
    expect(readCommercialChoice(link.slice(link.indexOf("#")))).toMatchObject({ area: "b", status: "ready", priceTo: 2_000_000, sizeFrom: 600 });
    expect(words).not.toMatch(/bedroom|yield|mortgage/i);
  });

  it("opens an area's page where there is one, and gives no prices for too few sales", () => {
    const html = draw("#kind=shops&status=ready");
    expect(html).toContain('href="/commercial/shops/a"');
    expect(text(html)).toContain("Areas with fewer than 10 matching sales: 1");
    expect(text(html)).toContain("4 of 4 sales");
  });

  it("says when nothing matches", () => {
    expect(text(draw("#kind=offices&budget=1000&status=ready"))).toContain("No sales match these choices.");
    expect(text(draw("#kind=offices&min=600000&budget=700000&status=ready"))).toContain("No area has 10 matching sales");
  });

  it("has no English on the Arabic page", () => {
    setLanguage("ar");
    const words = text(draw("#kind=offices&status=any"));
    expect(words).toContain("منطقة a");
    expect(words.replace(/منطقة [abc]/g, "")).not.toMatch(/[A-Za-z]{2,}/);
  });
});
