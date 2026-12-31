import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ask } from "../server/ask";
import { packedFits } from "../server/buildingFitData";
import { getBuildings } from "../server/buildingDirectory";
import { countPrices, packFits, salesBetween, unpackFits, type FitBuilding } from "../server/buildingFitRows";
import { getBuildingPages } from "../server/buildingPages";
import { findData } from "../server/findArea";
import { BuildingMatches } from "../web/src/components/BuildingMatches";
import { BudgetCard } from "../web/src/components/BudgetCard";
import { buildingHomes, readFindAddress } from "../web/src/components/FindView";
import type { Wish } from "../web/src/findArea";
import { areasWithBuildings, fewInBuildings, findBuildings, lowestInBuildings } from "../web/src/findBuildings";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

let fits: FitBuilding[];
beforeAll(async () => { fits = unpackFits(await packedFits()); });

const wish = (more: Partial<Wish> = {}): Wish => ({ goal: "live", home: "apartment-1", budget: 1_000_000, order: "choice", status: "ready", ...more });
const building = (slug: string, prices: number[], more: { yearly?: number | null; area?: string; size?: number } = {}): FitBuilding => {
  const sorted = [...prices].sort((a, b) => a - b);
  const area = more.area ?? "jvc";
  return {
    slug, name: slug.toUpperCase(), arabicName: slug, ask: slug, sales: prices.length, service: null, main: "apartment-1", areas: [{ place: `area:${area}`, slug: area, name: area.toUpperCase(), arabicName: area }],
    homes: [{ id: "apartment-1", ready: { count: prices.length, median: sorted[Math.floor(sorted.length / 2)]!, size: more.size ?? 700, prices: countPrices(prices) }, offPlan: null, yield: more.yearly ?? null }],
  };
};
const slugs = (buildings: FitBuilding[], more: Partial<Wish> = {}, area = "") => findBuildings(buildings, wish(more), area).map((match) => match.building.slug);

describe("the prepared figures", () => {
  it("are the ones on each building's page", async () => {
    const pages = new Map((await getBuildingPages()).map((page) => [page.slug, page]));
    let checked = 0;
    for (const { slug, homes } of fits) for (const home of homes) {
      const own = pages.get(slug)!.homes.find((item) => `${item.type}-${item.rooms}` === home.id)!;
      for (const status of ["ready", "offPlan"] as const) {
        const side = home[status];
        if (side) { expect([side.count, side.median]).toEqual([own[status].count, own[status].median]); checked++; }
        else expect(own[status].count).toBeLessThan(10);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("count exactly the sales up to a price", async () => {
    const places = new Map((await getBuildings()).map((place) => [place.slug, place]));
    for (const { slug, homes } of fits) for (const { id, ready } of homes) if (ready) {
      const prices = places.get(slug)!.sales.filter((sale) => `${sale.property_type}-${sale.rooms}` === id && sale.registration === "ready").map((sale) => sale.price_aed);
      for (const limit of [ready.median, ready.median - 1, Math.ceil(ready.median / 10_000) * 10_000, prices[0]!, prices.at(-1)!]) {
        expect(salesBetween(ready.prices, null, limit)).toBe(prices.filter((price) => price <= limit).length);
        expect(salesBetween(ready.prices, limit, null)).toBe(prices.filter((price) => price >= limit).length);
      }
    }
  });

  it("come back the same from the file", () => expect(unpackFits(JSON.parse(JSON.stringify(packFits(fits))))).toEqual(fits));
});

describe("finding buildings", () => {
  const many = (price: number, count: number) => Array.from({ length: count }, () => price);
  it("keeps those whose usual price fits, in the order asked for", () => {
    const list = [building("a", many(900_000, 12), { yearly: 6, size: 600 }), building("b", many(1_000_000, 30), { size: 800 }), building("c", many(1_000_001, 50))];
    expect(slugs(list)).toEqual(["b", "a"]);
    expect(slugs(list, { order: "price" })).toEqual(["a", "b"]);
    expect(slugs(list, { order: "space" })).toEqual(["b", "a"]);
    // Buying to rent out needs a yield.
    expect(slugs(list, { goal: "let", order: "yield" })).toEqual(["a"]);
    expect(slugs(list, { status: "offPlan" })).toEqual([]);
  });

  it("can stay in one area, and names the lowest price there", () => {
    const list = [building("a", many(900_000, 12)), building("b", many(1_200_000, 12), { area: "jlt" }), building("d", many(1_300_000, 12), { area: "jlt" })];
    expect(slugs(list, {}, "jvc")).toEqual(["a"]);
    expect(slugs(list, {}, "jlt")).toEqual([]);
    expect(lowestInBuildings(list, wish(), "jlt")).toBe(1_200_000);
    expect(lowestInBuildings(list, wish(), "nowhere")).toBeNull();
    expect(areasWithBuildings(list).map(({ slug }) => slug)).toEqual(["jlt", "jvc"]);
  });

  it("puts equal ones in one order: the larger share, then the name", () => {
    const list = [building("z", [...many(900_000, 12), 2_000_000]), building("c", many(900_000, 12)), building("b", many(900_000, 12))];
    expect(slugs(list)).toEqual(["b", "c", "z"]);
    expect(slugs([...list].reverse())).toEqual(["b", "c", "z"]);
  });

  it("counts up to the exact budget, and says so", () => {
    const html = renderToStaticMarkup(<BuildingMatches buildings={[building("a", [...many(900_000, 11), 1_204_000])]} failed={false} wish={wish({ budget: 1_205_000 })} area="" homeName="" invalid={false} onRetry={() => {}} onBudget={() => {}} />);
    expect(html).toContain("1,205,000 or less: 12 of 12 sales");
    expect(renderToStaticMarkup(<BuildingMatches buildings={[building("a", [...many(900_000, 11), 1_204_000])]} failed={false} wish={wish({ budget: 1_203_999 })} area="" homeName="" invalid={false} onRetry={() => {}} onBudget={() => {}} />)).toContain("1,203,999 or less: 11 of 12 sales");
    expect(html).toContain("Based on only 12 sales");
  });

  it("opens from its address", async () => {
    const { find } = await findData("en");
    expect(readFindAddress("#goal=live&show=buildings&area=jvc&prices=off-plan", find)).toMatchObject({ show: "buildings", area: "jvc", status: "offPlan" });
    // Rents have no list of buildings.
    expect(readFindAddress("#goal=rent&show=buildings&area=jvc", find)).toMatchObject({ show: "areas", area: "" });
    expect(readFindAddress("", find).show).toBe("areas");
    for (const { label } of buildingHomes(fits, find, { goal: "live", status: "ready" })) expect(label).not.toBe("");
  });

  it("reads well in Arabic", () => {
    setLanguage("ar");
    const html = renderToStaticMarkup(<BuildingMatches buildings={fits} failed={false} wish={wish({ budget: 50_000_000 })} area="" homeName="" invalid={false} onRetry={() => {}} onBudget={() => {}} />);
    expect(html.replace(/<bdi>.*?<\/bdi>/g, "").replace(/<[^>]*>/g, " ")).not.toMatch(/[A-Za-z]{2,}/);
  });
});

describe("a minimum price", () => {
  const many = (price: number, count: number) => Array.from({ length: count }, () => price);
  const list = [building("mixed", [...many(500_000, 40), ...many(2_000_000, 10)]), building("cheap", many(500_000, 40)), building("nine", [...many(500_000, 40), ...many(3_000_000, 9)])];
  it("needs 10 sales in the range, whatever the usual price is", () => {
    const chosen = wish({ from: 2_000_000, budget: 3_000_000 });
    expect(findBuildings(list, chosen, "").map((match) => [match.building.slug, match.range?.median])).toEqual([["mixed", 2_000_000]]);
    expect(fewInBuildings(list, chosen, "").map((match) => [match.building.slug, match.within])).toEqual([["nine", 9]]);
    expect(fewInBuildings(list, wish({ from: null }), "")).toEqual([]);
  });

  it("is kept in the link from a search answer", async () => {
    const link = async (question: string) => { const result = await ask(question); return renderToStaticMarkup(<BudgetCard result={result} onAsk={() => {}} />).match(/href="([^"]*find#[^"]*)"/)?.[1]?.replaceAll("&amp;", "&") ?? null; };
    expect(await link("Which buildings in Dubai Marina have 1-beds between 1M and 3M?")).toContain("home=apartment-1&min=1000000&budget=3000000&show=buildings");
    expect(await link("Where can I buy a 1-bed under AED 2M?")).toContain("/find#goal=live&home=apartment-1&budget=2000000");
    expect(await link("Where can I rent a 1-bed under AED 90,000 a year?")).toBeNull();
  });
});

describe("asking for buildings", () => {
  it.each(["Which buildings in Dubai Marina have 1-beds under 3M?", "towers in Dubai Marina with 1 bed under 3M", "best buildings in Dubai Marina for a 1-bed under 3M"])("lists them: %s", async (question) => {
    const result = await ask(question);
    expect(result.unsupported).toBeNull();
    expect(result.budget).toMatchObject({ unit: "building", budget: 3_000_000 });
    expect(result.plan).toMatchObject({ registration: "ready", propertyType: "apartment", listBuildings: true });
    expect(result.warnings.join(" ")).toContain("ready homes");
    expect(result.warnings.join(" ")).not.toContain("didn't understand");
    expect(result.answer!.details.join(" ")).toContain("not homes for sale");
    expect(result.budget!.rows.length).toBeGreaterThan(0);
    // Each row opens an answer with the same figures.
    const [row] = result.budget!.rows;
    const own = await ask(row!.question!);
    expect(own.budget!.rows[0]).toMatchObject({ within: row!.within, count: row!.count, median: row!.median });
    expect(renderToStaticMarkup(<BudgetCard result={result} onAsk={() => {}} />)).toContain("show=buildings");
  });

  it("counts the same buildings as the page that finds them", async () => {
    const usual = fits.flatMap((item) => item.homes).filter((home) => home.id === "apartment-1" && home.ready).map((home) => home.ready!.median);
    for (const price of [2_000_000, 1_975_000, 2_345_678, ...usual, ...usual.map((value) => value - 1)]) {
      const { budget, warnings } = await ask(`Which buildings in Dubai Marina have 1-beds under ${price.toLocaleString("en-US")}?`);
      const found = findBuildings(fits, wish({ budget: price }), "dubai-marina");
      expect(budget).toMatchObject({ budget: price, matching: found.length });
      if (found.length) expect(budget!.rows.map((row) => [row.name, row.within])).toEqual(found.slice(0, 10).map((match) => [match.building.name, match.within]));
      expect(warnings.join(" ")).not.toContain("steps");
    }
  });

  it("asks for the bedrooms, and won't drop a size", async () => {
    const open = await ask("buildings in Dubai Marina under 3M");
    expect(open.unsupported).toContain("Add the bedrooms");
    expect((await ask(open.suggestions![1]!)).budget?.unit).toBe("building");
    expect((await ask("buildings in Dubai Marina with 1 beds over 700 sq ft under 3M")).unsupported).toContain("size");
  });

  it("leaves other questions as they were", async () => {
    expect((await ask("1-bed in Dubai Marina under 3M")).budget).toMatchObject({ scope: "places" });
    expect((await ask("Where can I buy a 1-bed under 3M?")).budget?.unit).toBeUndefined();
    expect((await ask((await ask("Which buildings in Dubai Marina have 1-beds under 3M?")).budget!.rows[0]!.question!)).budget?.scope).toBe("places");
    expect((await ask("How many 1-beds sold in buildings in Dubai Marina?")).budget).toBeUndefined();
  });

  it("answers in Arabic, and reads its own suggestions back", async () => {
    const result = await ask("ما المباني في دبي مارينا التي فيها شقق بغرفة نوم واحدة بأقل من 3 مليون", "ar");
    expect(result.budget).toMatchObject({ unit: "building", budget: 3_000_000 });
    expect([result.answer!.headline.replace(/\u2068.*?\u2069/g, ""), ...result.answer!.details, ...result.warnings].join(" ")).not.toMatch(/\b(?:the|had|sales|buildings|homes)\b/);
    for (const question of ["ما المباني في دبي مارينا التي فيها شقق بغرفة نوم واحدة بأقل من 250 ألف", "ما المباني في دبي مارينا التي فيها شقق بغرفة نوم واحدة بين 200 ألف و250 ألف", "ما المباني التي فيها فلل بخمس غرف نوم على الخارطة بأقل من 9 مليون"]) {
      const none = await ask(question, "ar");
      expect((none.unsupported ?? [none.answer!.headline, ...none.answer!.details].join(" "))).not.toMatch(/\b(?:in|the|for|had|did|sales|buildings?|homes|villas|apartments)\b/);
    }
    const open = await ask("المباني في دبي مارينا بأقل من 3 مليون", "ar");
    expect(open.unsupported).toContain("غرف النوم");
    expect((await ask(open.suggestions![1]!, "ar")).budget?.unit).toBe("building");
    expect((await ask(result.budget!.rows[0]!.question!, "ar")).budget).toBeDefined();
  });
});
