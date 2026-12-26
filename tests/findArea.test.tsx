import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { getAreaPages } from "../server/areaPages";
import { findData, MIN_DEALS, spreadOf, type FindHome, type FindPlace } from "../server/findArea";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { metaFor } from "../web/src/areaMeta";
import { findPath, readAreaRoute } from "../web/src/areaRoute";
import { explain, homesFor, readFindAddress } from "../web/src/components/FindView";
import { findMatches, lowestBudget, ordersFor, parseBudget, shareWithin, usualBudget, usualYield, type Wish } from "../web/src/findArea";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const id = "apartment-1";
const side = (median: number, count = 100, size = 700) => ({ count, median, size, points: spreadOf([median * 0.5, median, median * 1.5]) });
const place = (slug: string, home: Partial<FindHome>, more: Partial<FindPlace> = {}): FindPlace => ({
  slug, name: slug.toUpperCase(), detail: null, sales: 1000, offPlan: 100, onTheWay: null, overlaps: [],
  homes: [{ id, home: "1-bed apartments", ready: null, offPlan: null, rent: null, yield: null, offPlanYield: null, change: null, ...home }], ...more,
});
const wish = (more: Partial<Wish> = {}): Wish => ({ goal: "live", home: id, budget: 1_000_000, order: "choice", status: "ready", ...more });
const names = (places: FindPlace[], more: Partial<Wish> = {}) => findMatches(places, wish(more)).map((match) => match.place.slug);

describe("the figures", () => {
  it("are the medians and yields on each area's page", async () => {
    const { find } = await findData("en");
    let checked = 0;
    for (const page of await getAreaPages()) for (const home of find.find((item) => item.slug === page.slug)!.homes) {
      const own = page.homes.find((item) => `${item.type}-${item.rooms}` === home.id)!;
      const rent = page.rent?.rows.find((row) => `${row.type}-${row.rooms}` === home.id);
      if (home.ready) expect([home.ready.count, home.ready.median]).toEqual([own.ready.count, own.ready.median]);
      if (home.offPlan) expect([home.offPlan.count, home.offPlan.median]).toEqual([own.offPlan.count, own.offPlan.median]);
      if (home.rent) expect([home.rent.count, home.rent.median]).toEqual([rent!.new.count, rent!.new.rent]);
      expect(home.yield).toBe(rent?.yield ?? null);
      for (const figures of [home.ready, home.offPlan, home.rent]) if (figures) { expect(figures.count).toBeGreaterThanOrEqual(MIN_DEALS); checked++; }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("the budget", () => {
  it("counts the share of deals it covers", () => {
    const prices = Array.from({ length: 400 }, (_, i) => 500_000 + ((i * 7919) % 400) * 3_000);
    const points = spreadOf(prices);
    for (const budget of [400_000, 500_000, 800_000, 1_234_567, 2_000_000]) expect(Math.abs(shareWithin(points, budget) - prices.filter((price) => price <= budget).length / prices.length)).toBeLessThan(0.02);
    expect(shareWithin(spreadOf([5, 5, 5]), 5)).toBe(1);
    expect(shareWithin(spreadOf([1, 5, 5, 5, 9]), 5)).toBeCloseTo(0.75, 1);
  });

  it("is read the way people write it", () => {
    expect(["1,200,000", "1.2m", " 1.2 M", "AED 90k", "٩٠٬٠٠٠", "1.5 مليون", "90 ألف"].map(parseBudget)).toEqual([1_200_000, 1_200_000, 1_200_000, 90_000, 90_000, 1_500_000, 90_000]);
    for (const text of ["", "abc", "-5", "0", "1.2.3", "9e99", "99999999999"]) expect(parseBudget(text), text).toBeNull();
  });

  it("keeps areas whose usual price fits, and names the lowest when none does", () => {
    const places = [place("a", { ready: side(900_000) }), place("b", { ready: side(1_000_000) }), place("c", { ready: side(1_000_001) })];
    expect(names(places).sort()).toEqual(["a", "b"]);
    expect(names(places, { budget: 500_000 })).toEqual([]);
    expect(lowestBudget(places, wish({ budget: 1 }))).toBe(900_000);
    expect(lowestBudget([], wish())).toBeNull();
    expect(names(places, { budget: usualBudget(places, wish()) }).length).toBeGreaterThan(1);
  });
});

describe("the order", () => {
  const places = [
    place("cheap", { ready: side(600_000, 50, 500), rent: side(50_000, 40), yield: 6 }),
    place("busy", { ready: side(900_000, 900, 700), rent: side(70_000, 900), yield: 7 }),
    place("large", { ready: side(950_000, 100, 1200), rent: side(80_000, 90, 1200), yield: null }),
    place("dear", { ready: side(3_000_000, 5000, 2000), yield: 9 }),
  ];
  it("is the one asked for", () => {
    expect(names(places)[0]).toBe("busy");
    expect(names(places, { order: "price" })).toEqual(["cheap", "busy", "large"]);
    expect(names(places, { order: "space" })[0]).toBe("large");
    // Buying to rent out needs a yield.
    expect(names(places, { goal: "let", order: "yield" })).toEqual(["busy", "cheap"]);
    expect(names(places, { goal: "rent", order: "price", budget: 75_000 })).toEqual(["cheap", "busy"]);
  });

  it("uses off-plan prices and yields when a buyer to let asks for them", () => {
    const both = [
      place("a", { ready: side(800_000), offPlan: side(1_000_000), yield: 8, offPlanYield: 5 }),
      place("b", { ready: side(900_000), offPlan: side(950_000), yield: 6, offPlanYield: 5.7 }),
      place("ready-only", { ready: side(700_000), yield: 9 }),
      place("no-rents", { offPlan: side(600_000) }),
    ];
    expect(names(both, { goal: "let", order: "yield" })).toEqual(["ready-only", "a", "b"]);
    expect(names(both, { goal: "let", order: "yield", status: "offPlan" })).toEqual(["b", "a"]);
    expect(usualYield(both, id, "offPlan")).toBe(5);
    expect(lowestBudget(both, wish({ goal: "let", status: "offPlan", budget: 1 }))).toBe(950_000);
    const first = findMatches(both, wish({ goal: "let", order: "yield", status: "offPlan" }))[0]!;
    expect(explain(first, "let", 5, "offPlan").history).toContain("Ready homes here: AED 900K, with a 6.0% yield.");
    expect(readFindAddress("#goal=let&prices=off-plan", [])).toMatchObject({ goal: "let", status: "offPlan" });
    expect(readFindAddress("#goal=rent&prices=off-plan", [])).toMatchObject({ goal: "rent", status: "ready" });
  });

  it("never follows past price growth", () => {
    const grown = places.map((item, i) => ({ ...item, homes: item.homes.map((home) => ({ ...home, change: [30, -30, 80, -80][i]! })) }));
    for (const goal of ["live", "let", "rent"] as const) for (const order of ordersFor(goal, id)) expect(names(grown, { goal, order })).toEqual(names(places, { goal, order }));
  });

  it("lists shared sales once, under the smaller place", () => {
    const home = { ready: side(900_000) };
    expect(names([place("area", home, { overlaps: ["jlt"], sales: 1001 }), place("jlt", home, { overlaps: ["area"] }), place("other", home)])).toEqual(["jlt", "other"]);
  });

  it("doesn't sort villas by size", () => {
    expect(ordersFor("live", "villa-3")).not.toContain("space");
    expect(ordersFor("live", id)).toContain("space");
  });
});

describe("the reasons", () => {
  const lines = (home: Partial<FindHome>, more: Partial<Wish> = {}, about: Partial<FindPlace> = {}) => { const chosen = wish({ budget: 2_000_000, ...more }); return explain(findMatches([place("a", home, about)], chosen)[0]!, chosen.goal, 6.5); };
  it("say what fits and what to watch for", () => {
    expect(lines({ ready: side(1_000_000), change: 3.2 })).toEqual({ reasons: ["Within your budget: all of 100 sales."], history: ["Price per sq ft in the same projects: +3.2% on a year earlier."], cautions: [] });
    const weak = lines({ ready: side(1_000_000, 24), yield: 5, change: -4 }, { goal: "let", order: "yield", budget: 1_000_000 }, { offPlan: 800 });
    expect(weak.reasons).toEqual(["Within your budget: about 50% of 24 sales."]);
    expect(weak.cautions).toHaveLength(4);
  });
  it("warn when many homes aren't handed over yet", () => {
    const caution = (onTheWay: FindPlace["onTheWay"], more: Partial<Wish> = {}) => lines({ ready: side(1_000_000), rent: side(80_000) }, more, { offPlan: 900, onTheWay }).cautions;
    expect(caution({ sales: 5_000, rented: 2_000 })).toEqual(["5,000 off-plan sales here aren't handed over yet, against 2,000 yearly rent contracts in 12 months. Many new homes are on the way."]);
    expect(caution({ sales: 5_000, rented: null })[0]).toContain("so many new homes");
    expect(caution({ sales: 1_000, rented: 2_000 })).toEqual([]);
    expect(caution({ sales: 5_000, rented: 2_000 }, { goal: "rent" })).toEqual([]);
    expect(caution(null)[0]).toContain("90% of all home sales here were off-plan");
  });
  it("leave sale prices out for people who rent", () => {
    const { reasons, history, cautions } = lines({ rent: side(80_000), change: -9 }, { goal: "rent", budget: 200_000 }, { offPlan: 900 });
    expect([...reasons, ...history, ...cautions]).toEqual(["Within your budget: all of 100 contracts."]);
  });
  it("judge a yield against the middle area", () => {
    expect(usualYield([5, 6, 9].map((value, i) => place(String(i), { yield: value })), id)).toBe(6);
  });
});

describe("the page", () => {
  it("has an address in each language, and keeps the choices in it", async () => {
    expect(readAreaRoute(findPath("ar"))).toEqual({ section: "find", language: "ar", slug: null });
    expect(readAreaRoute("/finder")).toBeNull();
    const { find } = await findData("en");
    const home = homesFor(find, { goal: "rent", status: "ready" }).at(-1)!.id;
    expect(readFindAddress(`#goal=rent&home=${home}&budget=123000&sort=price`, find)).toMatchObject({ goal: "rent", home, budget: 123_000, order: "price", ownBudget: true });
    expect(readFindAddress("#goal=castle&home=x&budget=-1&sort=growth", find)).toMatchObject({ goal: "live", home: id, order: "choice", ownBudget: false });
  });

  it("starts with areas that fit, linked and with a comparison", async () => {
    const data = await findData("en") as unknown as AreaData;
    const html = renderToStaticMarkup(<AreaContent data={data} />);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html).toMatch(/href="\/areas\/[a-z0-9-]+"/);
    expect(html).toContain("/compare#areas=");
    expect(html).toContain("It isn&#x27;t advice to buy or rent.");
    expect(metaFor(data).title).toContain("Find a Dubai area");
  });

  it("leaves no English in Arabic apart from names", async () => {
    setLanguage("ar");
    const data = await findData("ar");
    const html = renderToStaticMarkup(<AreaContent data={data as unknown as AreaData} />);
    const listed = data.find.flatMap((item) => [item.name, item.detail ?? ""]).filter((name) => /[A-Za-z]/.test(name));
    const text = listed.reduce((left, name) => left.replaceAll(name, ""), html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " "));
    expect((text.match(/[A-Za-z]{3,}/g) ?? []).filter((word) => !["data", "dubai"].includes(word))).toEqual([]);
  });
});
