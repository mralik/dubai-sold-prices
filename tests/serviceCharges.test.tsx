import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { newestChargesFile } from "../data/rawFiles";
import { buildingData } from "../server/buildingData";
import { getBuildingPages } from "../server/buildingPages";
import { rentBuyData, type RentBuyPlace } from "../server/rentOrBuy";
import { lastYears, matchCharges, twoDecimals, serviceCharge, type Budget } from "../server/serviceCharges";
import { AreaContent, type AreaData } from "../web/src/AreaApp";
import { ServiceChargeCard } from "../web/src/components/ServiceChargeCard";
import { setLanguage } from "../web/src/language";
import { serviceRate } from "../web/src/rentBuy";

afterEach(() => setLanguage("en"));

const budget = (more: Partial<Budget> = {}): Budget => ({ id: "1", name: "Tower A", names: ["tower a"], project: null, community: "dubai marina", year: 2026, rate: 17.46, full: true, ...more });
const tower = { key: "tower a|Marsa Dubai", projects: [7] };
const charge = (budgets: Budget[], buildings = [tower]) => matchCharges(buildings, budgets, 2025)[tower.key] ?? null;

describe("matching a charge to a building", () => {
  it("goes by project first, then by name", () => {
    expect(charge([budget({ project: 7, names: ["other"], rate: 20 }), budget({ id: "2" })])).toEqual({ rate: 20, year: 2026 });
    expect(charge([budget()])).toEqual({ rate: 17.46, year: 2026 });
    expect(charge([budget({ project: 8 })])).toBeNull();
  });

  it("doesn't take a namesake's charge", () => {
    const elsewhere = { key: "tower b|Business Bay", projects: [9] };
    const known = budget({ id: "9", name: "Tower B", names: ["tower b"], project: 9, community: "business bay" });
    expect(charge([known, budget({ community: "business bay" })], [tower, elsewhere])).toBeNull();
    expect(charge([budget({ community: "unspecified" })], [tower, { key: "tower a|Business Bay", projects: [] }])).toBeNull();
    expect(charge([budget({ community: "unspecified" }), budget({ id: "2", community: "arjan" })])).toBeNull();
  });

  it("always rounds a half up, however the sum was reached", () => {
    expect([21.24, 22.005, 17.545, 0.1 + 0.2 + 17.245, 17.5449].map(twoDecimals)).toEqual([21.24, 22.01, 17.55, 17.55, 17.54]);
    expect(twoDecimals(17.544999999999998)).toBe(twoDecimals(17.545000000000002));
  });

  it("uses the newest year, and nothing old", () => {
    expect(charge([budget({ year: 2025, rate: 15 }), budget()])?.rate).toBe(17.46);
    expect(charge([budget({ year: 2024 })])).toBeNull();
  });

  it("gives nothing when the figure would be partial or unclear", () => {
    const own = { project: 7 };
    expect(charge([budget(own), budget({ ...own, id: "2", name: "Shared Area - Tower A", rate: 1.07 })])).toBeNull();
    expect(charge([budget({ ...own, full: false })])).toBeNull();
    expect(charge([budget({ ...own, name: "Tower A - Vacant - Residential" })])).toBeNull();
    expect(charge([budget({ ...own, names: ["block 1"], rate: 14 }), budget({ ...own, id: "2", names: ["block 2"], rate: 25 })])).toBeNull();
    expect(charge([budget({ ...own, names: ["block 1"], rate: 14 }), budget({ ...own, id: "2", names: ["block 2"], rate: 15 })])?.rate).toBe(14.5);
  });

  it("is for one kind of home, and never a very low one for apartments", () => {
    const all = (rate: number) => ({ asOf: "2026-09-22", buildings: { [tower.key]: { rate, year: 2026 } } });
    expect(serviceCharge(tower.key, ["apartment"], all(17.5))).toEqual({ rate: 17.5, year: 2026, type: "apartment", asOf: "2026-09-22" });
    expect(serviceCharge(tower.key, ["apartment", "villa"], all(17.5))).toBeNull();
    expect(serviceCharge(tower.key, ["apartment"], all(3))).toBeNull();
    expect(serviceCharge(tower.key, ["villa"], all(3))?.rate).toBe(3);
    expect(serviceCharge(tower.key, ["apartment"], null)).toBeNull();
  });

  describe("the years before", () => {
    const years = (rates: number[], more: (year: number) => Partial<Budget> = () => ({})) => rates.map((rate, i) => budget({ year: 2026 - i, rate, ...more(2026 - i) }));

    it("go back to five years, and need three in a row", () => {
      expect(charge(years([20, 19, 18, 17, 16, 15]))).toEqual({ rate: 20, year: 2026, earlier: [{ year: 2025, rate: 19 }, { year: 2024, rate: 18 }, { year: 2023, rate: 17 }, { year: 2022, rate: 16 }] });
      expect(charge(years([20, 19]))).toEqual({ rate: 20, year: 2026 });
      expect(charge([...years([20, 19]), budget({ year: 2023, rate: 18 })])?.earlier).toBeUndefined();
    });

    it("stop at a year that's partial, from another budget, or too different to trust", () => {
      const at2023 = (more: Partial<Budget>) => charge(years([20, 19, 18, 17], (year) => (year === 2023 ? more : {})))?.earlier?.map(({ year }) => year);
      expect(at2023({})).toEqual([2025, 2024, 2023]);
      expect(at2023({ full: false })).toEqual([2025, 2024]);
      expect(at2023({ id: "2" })).toEqual([2025, 2024]);
      expect(at2023({ rate: 9 })).toEqual([2025, 2024]);
      expect(at2023({ rate: 30 })).toEqual([2025, 2024]);
    });

    it("say when a real part of the budget came or went", () => {
      const changed = (utilities: number) => charge(years([20, 19, 18], (year): Partial<Budget> => ({ items: year === 2026 ? { Maintenance: 20 - utilities, Utilities: utilities } : { Maintenance: 19 } })))?.changed;
      expect(changed(4)).toEqual([2026]);
      expect(changed(0.5)).toBeUndefined();
    });

    it("are cut without leaving too few, or a change with nothing to compare", () => {
      const earlier = [{ year: 2025, rate: 9 }, { year: 2024, rate: 9 }, { year: 2023, rate: 7 }];
      expect(lastYears({ earlier, changed: [2026, 2024] }, 3)).toEqual({ earlier: earlier.slice(0, 2), changed: [2026] });
      expect(lastYears({ earlier }, 2)).toEqual({});
      const own = { asOf: "2026-09-22", buildings: { [tower.key]: { rate: 10, year: 2026, earlier } } };
      expect(serviceCharge(tower.key, ["apartment"], own)?.earlier).toHaveLength(2);
      expect(serviceCharge(tower.key, ["villa"], own)?.earlier).toHaveLength(3);
    });
  });

  it("finds the newest list", () => {
    expect(newestChargesFile("/raw", ["oa_service_charges_2026-06-01_01-01-01_0001.csv", "oa_service_charges_2026-09-22_09-54-37_0001.csv", "projects_2026-12-01_15-09-39_0001.csv"])).toEqual({ path: "/raw/oa_service_charges_2026-09-22_09-54-37_0001.csv", exportedOn: "2026-09-22" });
    expect(newestChargesFile("/raw", [])).toBeNull();
  });
});

describe("showing it", () => {
  const service = { rate: 17.5, year: 2026, type: "apartment", asOf: "2026-09-22" };

  it("gives the rate, an example and the source", () => {
    const html = renderToStaticMarkup(<ServiceChargeCard service={service} />);
    for (const text of ["AED 17.50", "17,500", "2026", "https://data.dubai/en/l/466633"]) expect(html).toContain(text);
    expect(html).toMatch(/22 Sept? 2026/);
    setLanguage("ar");
    expect(renderToStaticMarkup(<ServiceChargeCard service={service} />).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("lists the years before, and explains a change, in both languages", () => {
    const own = { ...service, earlier: [{ year: 2025, rate: 16.2 }, { year: 2024, rate: 15 }], changed: [2026] };
    const html = renderToStaticMarkup(<ServiceChargeCard service={own} />);
    for (const text of ["AED 16.20", "AED 15.00", "cost items changed", "like for like"]) expect(html).toContain(text);
    expect(renderToStaticMarkup(<ServiceChargeCard service={service} />)).not.toContain("<table");
    setLanguage("ar");
    expect(renderToStaticMarkup(<ServiceChargeCard service={own} />).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("is on a building's page only when known", async () => {
    const [page] = await getBuildingPages();
    const data = await buildingData(page!.slug, "en") as AreaData & { building: NonNullable<typeof page> };
    const html = (own: typeof service | null) => renderToStaticMarkup(<AreaContent data={{ ...data, building: { ...data.building, service: own } } as AreaData} />);
    expect(html(service)).toContain('href="#service-heading"');
    expect(html(null)).not.toContain("service-heading");
  });

  it("starts the calculator, which says whether it's official or a guess", async () => {
    const data = await rentBuyData("en");
    const jvc = data.calculator.find((place) => place.id === "area:jvc") ?? data.calculator[0]!;
    const home = jvc.homes[0]!;
    const html = (own: typeof home.service) => renderToStaticMarkup(<AreaContent data={{ ...data, calculator: [{ ...jvc, homes: [{ ...home, service: own }] }] as RentBuyPlace[] } as unknown as AreaData} />);
    expect(html({ rate: 60, year: 2026 })).toContain("official one for 2026");
    expect(html(null)).toContain("starts from a guess");
    expect(html({ rate: 60, year: 2026 })).not.toBe(html({ rate: serviceRate(home.type), year: 2026 }));
  });
});
