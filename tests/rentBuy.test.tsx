import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { areaData } from "../server/areaData";
import { rentBuyData, rentBuyHome } from "../server/rentOrBuy";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { PAGES } from "../data/liveChecks";
import { readAreaRoute, rentBuyPath } from "../web/src/areaRoute";
import { readAddress, readNumber } from "../web/src/components/RentBuyView";
import { setLanguage } from "../web/src/language";
import { buyingFees, cheaperFrom, DEFAULTS, evenGrowth, minDeposit, monthlyPayment, rentOrBuy, type RentBuyInput } from "../web/src/rentBuy";

afterEach(() => setLanguage("en"));

const input: RentBuyInput = { ...DEFAULTS, price: 1_000_000, rent: 70_000, service: 12_000 };
const at = (changes: Partial<RentBuyInput>, year: number) => rentOrBuy({ ...input, ...changes })[year - 1]!;

describe("the sums", () => {
  it("gives the standard mortgage payment", () => {
    expect(monthlyPayment(800_000, 4.25, 25)).toBeCloseTo(4333.9, 1);
    expect(monthlyPayment(120_000, 0, 10)).toBe(1000);
  });

  it("adds up the buying fees", () => {
    // 4% + 2.1% + trustee 4,200 + deed 270, then the mortgage: 2,000 + 270 + 8,400 + 3,150.
    expect(buyingFees(1_000_000, 0)).toBeCloseTo(65_470);
    expect(buyingFees(1_000_000, 800_000)).toBeCloseTo(79_290);
  });

  it("matches a cash purchase worked out by hand", () => {
    const { buy, rent } = at({ deposit: 100, savings: 0, upkeep: 0 }, 5);
    expect(buy.total).toBeCloseTo(65_470 + 60_000 + 21_000);
    expect(rent.total).toBeCloseTo(350_000 + 3_675 + 220);
  });

  it("agrees with counting the cash in and out", () => {
    const { buy } = at({ savings: 0, priceGrowth: 3 }, 7);
    const payment = monthlyPayment(800_000, input.rate, 25);
    let balance = 800_000;
    for (let month = 0; month < 84; month++) balance = balance * (1 + input.rate / 1200) - payment;
    const value = 1_000_000 * 1.03 ** 7;
    const paid = 200_000 + buyingFees(1_000_000, 800_000) + 84 * payment + 7 * 17_000;
    expect(buy.total).toBeCloseTo(paid - (value * 0.979 - balance - Math.min(balance * 0.01, 10_000)), 2);
  });

  it("charges no interest or settlement fee after the loan is repaid", () => {
    expect(at({ loanYears: 5 }, 8).buy.interest).toBeCloseTo(at({ loanYears: 5 }, 5).buy.interest, 4);
    expect(at({ loanYears: 5 }, 8).buy.selling).toBeCloseTo(21_000);
  });

  it("raises the rent once a year", () => {
    expect(at({ rentGrowth: 10 }, 2).rent.rent).toBeCloseTo(70_000 + 77_000);
  });

  it("finds the year buying becomes cheaper, and the price change that evens it out", () => {
    const costs = rentOrBuy(input);
    const from = cheaperFrom(costs)!;
    expect(costs[from - 1]!.buy.total).toBeLessThanOrEqual(costs[from - 1]!.rent.total);
    expect(costs[from - 2]!.buy.total).toBeGreaterThan(costs[from - 2]!.rent.total);
    expect(cheaperFrom(rentOrBuy({ ...input, rent: 5_000 }))).toBeNull();
    const even = at({ priceGrowth: evenGrowth(input)! }, input.stay);
    expect(even.buy.total).toBeCloseTo(even.rent.total, 0);
  });

  it("asks for a larger deposit above AED 5 million", () => {
    expect([minDeposit(5_000_000), minDeposit(5_000_001)]).toEqual([20, 30]);
  });
});

describe("the starting numbers", () => {
  it("are the ones on the area page", async () => {
    const { calculator } = await rentBuyData("en");
    expect(calculator.length).toBeGreaterThan(3);
    for (const place of calculator.filter((item) => item.id.startsWith("area:"))) {
      const data = await areaData(place.id.slice(5), "en") as unknown as Extract<AreaData, { page: unknown }>;
      expect(data.rentBuy).toBe(place.homes[0]!.id);
      for (const home of place.homes) {
        const row = data.page.rent!.rows.find((item) => `${item.type}-${item.rooms}` === home.id)!;
        expect(row.yield).not.toBeNull();
        expect([home.price, home.rent]).toEqual([row.sales.price, row.new.rent]);
      }
    }
    expect(await rentBuyHome("area:atlantis")).toBeNull();
  });

  it("have a sensible size and enough sales everywhere", async () => {
    for (const { homes } of (await rentBuyData("en")).calculator) for (const home of homes) {
      expect(home.sales).toBeGreaterThanOrEqual(10);
      expect(home.contracts).toBeGreaterThanOrEqual(10);
      expect(home.size).toBeGreaterThan(150);
    }
  });
});

describe("the page", () => {
  it("reads its address", async () => {
    expect(readAreaRoute("/ar/rent-or-buy")).toEqual({ section: "rent-or-buy", language: "ar", slug: null });
    expect(readAreaRoute("/rent-or-buyer")).toBeNull();
    const { calculator } = await rentBuyData("en");
    const place = calculator[1]!;
    const home = place.homes.at(-1)!;
    const search = rentBuyPath("en", place.id, home.id).split("#")[1]!;
    expect(readAddress(`#${search}&stay=12&rate=99&price=abc`, calculator)).toEqual({ place, home, edits: { stay: "12" } });
    expect(readAddress("#place=area:nowhere", calculator).place).toBeDefined();
  });

  it("takes the language from the address, whatever the visitor chose before", () => {
    const html = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).find((text) => text.includes('getItem("language")'))!;
    const opened = (pathname: string, saved: string) => {
      const root = { dataset: {}, lang: pathname.startsWith("/ar/") ? "ar" : "en" };
      runInNewContext(script, {
        document: { documentElement: root, createElement: () => ({}), head: { appendChild: () => undefined } }, location: { pathname, search: "" }, URLSearchParams,
        localStorage: { getItem: (key: string) => (key === "language" ? saved : null) }, navigator: { language: saved }, window: { matchMedia: () => ({ matches: false }) },
      });
      return root.lang;
    };
    const paths = PAGES.filter((path) => path !== "/" && !/^\/ar(\/|$)/.test(path));
    expect(paths).toEqual(expect.arrayContaining(["/privacy", "/terms", "/about-data", "/areas/jvc"]));
    for (const path of [...paths, "/buildings/princess-tower", "/compare/buildings"]) {
      expect(readAreaRoute(path)?.language, path).toBe("en");
      expect(opened(path, "ar"), path).toBe("en");
      expect(opened(`/ar${path}`, "en"), path).toBe("ar");
    }
    expect(opened("/", "ar")).toBe("ar");
    // The "not found" page follows its address too, as the server does (worker/pages.ts).
    expect([opened("/nowhere", "ar"), opened("/ar/nowhere", "en")]).toEqual(["en", "ar"]);
  });

  it("reads numbers as people type them", () => {
    expect(readNumber("1,250,000", "price")).toBe(1_250_000);
    expect(readNumber("٤٫٥", "rate")).toBe(4.5);
    expect(readNumber("-2", "priceGrowth")).toBe(-2);
    for (const text of ["", "abc", "1.2.3", "-5"]) expect(readNumber(text, "rate"), text).toBeNull();
    expect(readNumber("2.5", "stay")).toBeNull();
  });

  it("shows a result, and leaves no English in Arabic apart from names", async () => {
    const english = renderToStaticMarkup(<AreaContent data={await rentBuyData("en") as unknown as AreaData} />);
    expect(english).toMatch(/costs about AED|cost about the same/);
    expect(english).toContain("This assumes home prices and rents stay as they are.");
    expect(english).not.toContain("same home");
    expect(english).not.toMatch(/NaN|undefined|Infinity/);
    setLanguage("ar");
    const html = renderToStaticMarkup(<AreaContent data={await rentBuyData("ar") as unknown as AreaData} />);
    const words = html.replace(/<bdi[^>]*>[\s\S]*?<\/bdi>/g, "").replace(/<[^>]+lang="en"[^>]*>[\s\S]*?<\/(?:p|a)>/g, "").replace(/<[^>]+>/g, " ").match(/[A-Za-z]{3,}/g) ?? [];
    expect(words.filter((word) => !/^(?:data|dubai|Ali|Kalantari)$/.test(word))).toEqual([]);
  });
});
