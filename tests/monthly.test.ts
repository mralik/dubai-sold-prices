import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sqlString, withDuckDb } from "../data/duckdb";
import { fingerprint, replaceFolder } from "../data/liveCopy";
import { compareWithLive, missingParts, otherFiles, reportText } from "../data/monthlyChecks";

const root = mkdtempSync(join(tmpdir(), "monthly-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

interface Month { from: string; to: string; sales?: string; rents?: string; rentsTo?: string; exportRows?: number; rentRows?: number; places?: number; noRents?: boolean; arabic?: Record<string, string>; areas?: string[] }

/** A small data folder: 40 sales and 40 rents a month in each of three areas, changed by `sales` and `rents` (SQL). */
async function folder(name: string, month: Month): Promise<string> {
  const dir = join(root, name);
  mkdirSync(dir);
  const months = "(SELECT strftime(m, '%Y-%m') AS month FROM generate_series(DATE '2013-01-01', DATE '2027-12-01', INTERVAL 1 MONTH) t(m))";
  // Rents go back to 2013, whatever the sales cover.
  const cross = (to: string, from = month.from) => `FROM ${months}, (VALUES ('Alpha'), ('Beta'), ('Gamma')) a(area), range(40) r(i) WHERE month BETWEEN '${from}' AND '${to}'`;
  await withDuckDb(async (db) => {
    await db.run(`COPY (${month.sales ?? "SELECT * FROM base"}) TO ${sqlString(join(dir, "sales.parquet"))} (FORMAT PARQUET)`.replace("(", `(WITH base AS (SELECT month || area || i AS transaction_id, month || '-10' AS instance_date, area AS area_name_en, 'Master' AS master_project, 'Project' AS project_name,
        'apartment' AS property_type, '1' AS rooms, CASE WHEN i % 2 = 0 THEN 'ready' ELSE 'off-plan' END AS registration, 700.0 AS size_sqft, 1000000 + i * 1000 AS price_aed, (1000000 + i * 1000) / 700.0 AS price_per_sqft ${cross(month.to)}) `));
    if (!month.noRents) await db.run(`COPY (WITH base AS (SELECT month || '-05' AS start_date, CASE WHEN i % 2 = 0 THEN 'new' ELSE 'renewed' END AS kind, 70000.0 + i AS rent ${cross(month.rentsTo ?? month.to, "2013-01")}) ${month.rents ?? "SELECT * FROM base"}) TO ${sqlString(join(dir, "rents.parquet"))} (FORMAT PARQUET)`);
  });
  const save = (file: string, data: unknown) => writeFileSync(join(dir, file), JSON.stringify(data));
  save("sales.parquet.meta.json", { from: month.from, to: month.to, kept: 1440, dropped: { not_sale: (month.exportRows ?? 10_000) - 1440 }, areas: month.areas ?? ["Alpha", "Beta", "Gamma"] });
  if (!month.noRents) save("rents.parquet.meta.json", { total: month.rentRows ?? 50_000, kept: 1440, dropped: {}, to: month.rentsTo ?? month.to });
  const list = Object.fromEntries(Array.from({ length: month.places ?? 100 }, (_, i) => [`place ${i}`, 1]));
  save("history.json", list);
  save("rentFigures.json", list);
  save("buildings.index.json", list);
  save("arabicNames.json", { areas: month.arabic ?? {} });
  return dir;
}

const next: Month = { from: "2025-12", to: "2026-11", exportRows: 10_100, rentRows: 50_500 };
let live = "";
beforeAll(async () => { live = await folder("live", { from: "2025-11", to: "2026-10" }); });

let made = 0;
async function problems(month: Partial<Month>, places?: string[]) {
  const findings = await compareWithLive(live, await folder(`next-${made++}`, { ...next, ...month }), places);
  const of = (level: string) => findings.filter((finding) => finding.level === level).map((finding) => finding.text).join("\n");
  return { stop: of("stop"), warn: of("warn"), info: of("info") };
}

describe("a month with no home sales", () => {
  it("stops the update", async () => {
    expect((await problems({ sales: "SELECT * FROM base WHERE month(instance_date::DATE) <> 3" })).stop).toContain("There isn't a single home sale in 2026-03.");
    expect((await problems({})).stop).not.toContain("single home sale");
  });
});

describe("a month with no rents", () => {
  const without = (where: string) => problems({ rents: `SELECT * FROM base WHERE NOT (${where})` });
  it("stops the update, for new and renewed contracts apart", async () => {
    const both = (await without("start_date LIKE '2026-11%'")).stop;
    expect(both).toContain("There isn't a single new rent contract in 2026-11.");
    expect(both).toContain("There isn't a single renewed rent contract in 2026-11.");
    const one = (await without("start_date LIKE '2026-03%' AND kind = 'renewed'")).stop;
    expect(one).toContain("single renewed rent contract in 2026-03.");
    expect(one).not.toContain("single new rent");
    // The yearly rents use the older years.
    expect((await without("start_date LIKE '2013-01%' OR start_date LIKE '2019-06%'")).stop).toContain("single new rent contract in 2013-01, 2019-06.");
  });
  it("doesn't expect months after the rents end", async () => expect((await problems({ rentsTo: "2026-10" })).stop).toBe(""));
});

describe("a gap in the yearly prices", () => {
  it("stops the update", async () => {
    const check = async (keptByMonth: Record<string, number>) => {
      const dir = await folder(`history-${made++}`, next);
      writeFileSync(join(dir, "sales.history.parquet.meta.json"), JSON.stringify({ from: "2026-09", to: "2026-11", keptByMonth }));
      return (await compareWithLive(live, dir)).filter(({ level }) => level === "stop").map(({ text }) => text).join();
    };
    expect(await check({ "2026-09": 5, "2026-10": 5, "2026-11": 5 })).toBe("");
    expect(await check({ "2026-09": 5, "2026-11": 5 })).toContain("no sales in 2026-10.");
  });
});

describe("offices and shops", () => {
  const report = (to: string, office: number, warnings: string[] = []) => ({ to, warnings, recent: { office: { counted: office, ready: office, offPlan: 0, leftOut: { part: 2 } }, shop: { counted: 100, ready: 60, offPlan: 40, leftOut: {} } } });
  const compare = async (before: object | null, after: object | null) => {
    const [old, now] = [await folder(`shops-live-${made++}`, { from: "2025-11", to: "2026-10" }), await folder(`shops-next-${made++}`, next)];
    for (const [dir, data] of [[old, before], [now, after]] as const) if (data) writeFileSync(join(dir, "commercial.report.json"), JSON.stringify(data));
    const findings = (await compareWithLive(old, now)).filter(({ text }) => /office|shop/i.test(text));
    return (level: string) => findings.filter((finding) => finding.level === level).map(({ text }) => text).join("\n");
  };

  it("pass on their first month, and in a normal one", async () => {
    const first = await compare(null, report("2026-11", 500));
    expect(first("info")).toContain("500 office sales counted (500 ready, 0 off-plan) and 2 listed but not counted (new on the site).");
    const usual = await compare(report("2026-10", 480), report("2026-11", 500));
    expect(usual("stop") + usual("warn")).toBe("");
  });

  it("stop when they vanish, shrink or cover other months, and pass warnings on", async () => {
    expect((await compare(report("2026-10", 500), null))("stop")).toContain("the new data has none");
    expect((await compare(report("2026-10", 500), report("2026-11", 200)))("stop")).toContain("200 office sales");
    expect((await compare(report("2026-10", 500), report("2026-10", 500)))("stop")).toContain("end in 2026-10");
    expect((await compare(report("2026-10", 500), report("2026-11", 500, ["New official class"])))("warn")).toContain("Offices and shops: New official class");
  });
});

describe("export files", () => {
  const file = (part: number, size = 10) => ({ name: `transactions_2026-12-01_16-01-22_000${part}.csv`, size });
  it("finds missing and empty parts", () => {
    expect(missingParts([file(1), file(2)])).toEqual([]);
    expect(missingParts([])).toEqual([]);
    expect(missingParts([file(1), file(3)])).toEqual(["Part 0002 of transactions_2026-12-01_16-01-22 is missing."]);
    expect(missingParts([file(1), file(2, 0)])).toEqual(["transactions_2026-12-01_16-01-22_0002.csv is empty."]);
  });
});

describe("the project register and service charges", () => {
  const register = "projects_2026-12-01_15-09-39_0001.csv";
  const charges = "oa_service_charges_2026-09-22_09-54-37_0001.csv";
  const copy = (name: string, dates: Record<string, string>) => {
    const dir = join(root, name);
    mkdirSync(dir);
    for (const [file, asOf] of Object.entries(dates)) writeFileSync(join(dir, file), JSON.stringify({ asOf }));
    return dir;
  };

  const lists = ["units_2026-12-25_13-53-20_0001.csv", "units_2026-12-25_13-53-20_0002.csv", "buildings_2026-12-25_12-56-23_0001.csv"];

  it("are all needed, even when the live data has none yet", () => {
    const empty = copy("no-others", {});
    expect(otherFiles([register], empty).problems.join()).toMatch(/oa_service_charges.*466633/);
    expect(otherFiles([charges], empty).problems.join()).toMatch(/projects_.*467654/);
    expect(otherFiles([register, charges], empty).problems.join()).toMatch(/units_.*470193.*buildings_.*459613/);
    expect(otherFiles([register, charges, ...lists], empty)).toMatchObject({ problems: [], newer: true });
  });

  it("start an update when any is newer than the live one", () => {
    const same = copy("others", { "officialProjects.json": "2026-12-01", "serviceCharges.json": "2026-09-22" });
    writeFileSync(join(same, "buildingHomes.json"), JSON.stringify({ asOf: "2026-12-25", villasAsOf: "2026-12-25" }));
    expect(otherFiles([register, charges, ...lists], same).newer).toBe(false);
    expect(otherFiles([register, charges, ...lists, "oa_service_charges_2026-12-20_09-00-00_0001.csv"], same).newer).toBe(true);
    expect(otherFiles([register, charges, ...lists, "projects_2027-01-02_15-09-39_0001.csv"], same).newer).toBe(true);
    expect(otherFiles([register, charges, ...lists, "units_2027-01-25_13-53-20_0001.csv"], same).newer).toBe(true);
    expect(otherFiles([register, charges, ...lists, "buildings_2027-01-25_12-56-23_0001.csv"], same).newer).toBe(true);
  });

  it("warn when the service charges are over six months old", async () => {
    const dir = await folder("old-charges", next);
    writeFileSync(join(dir, "serviceCharges.json"), JSON.stringify({ asOf: "2026-09-22", buildings: {} }));
    const levels = async (day: string) => (await compareWithLive(live, dir, [], new Date(day))).filter((finding) => finding.text.startsWith("The service charges are from")).map((finding) => finding.level);
    expect(await levels("2027-01-05")).toEqual(["info"]);
    expect(await levels("2027-04-05")).toEqual(["warn"]);
  });
});

describe("comparing a new month with the live data", () => {
  it("passes an ordinary month", async () => {
    const { stop, warn, info } = await problems({}, ["Alpha", "Master"]);
    expect([stop, warn]).toEqual(["", ""]);
    expect(info).toContain("Sales now cover 2025-12 to 2026-11 (live: 2025-11 to 2026-10).");
    expect(info).toContain("0 of 1,320 sales in the shared months are gone (0%).");
    expect(info).toContain("2026-11 has 120 sales, 100% of a usual month (120).");
  });

  it.each<[string, Partial<Month>, string]>([
    ["a missing sales file", { exportRows: 6000 }, "a file is probably missing"],
    ["a missing rent file", { rentRows: 45_000 }, "The rent export has 45,000 rows"],
    ["no rent files", { noRents: true }, "the new data has none"],
    ["older sales", { from: "2025-08", to: "2026-07" }, "before the live data"],
    ["older rents", { rentsTo: "2026-08" }, "before the live rents"],
    ["a half-empty month", { sales: "SELECT * FROM base WHERE instance_date < '2026-11' OR transaction_id LIKE '%Alpha1%'" }, "2026-11 has 11 sales"],
    ["prices in the wrong unit", { sales: "SELECT * REPLACE (CASE WHEN instance_date >= '2026-11' THEN price_per_sqft * 10.76 ELSE price_per_sqft END AS price_per_sqft) FROM base" }, "median price per sq ft in 2026-11"],
    ["rewritten prices", { sales: "SELECT * REPLACE (price_aed + 5 AS price_aed) FROM base" }, "have new details (100%)"],
    ["sales that vanish", { sales: "SELECT * FROM base WHERE transaction_id NOT LIKE '%5'" }, "sales in the shared months are gone (10%)"],
    ["a renamed area", { sales: "SELECT * REPLACE (CASE area_name_en WHEN 'Beta' THEN 'Beta New' ELSE area_name_en END AS area_name_en) FROM base" }, "Beta had 480 sales and now has none"],
    ["rents in the wrong unit", { rents: "SELECT * REPLACE (CASE WHEN start_date >= '2026-11' THEN rent / 12 ELSE rent END AS rent) FROM base" }, "median new rent in 2026-11"],
    ["lost places", { places: 80 }, "80 places with rents (live: 100)"],
  ])("stops at %s", async (_, month, text) => expect((await problems(month)).stop).toContain(text));

  it.each<[string, Partial<Month>, string]>([
    ["rents a month behind", { rentsTo: "2026-10" }, "Rents end in 2026-10 but sales end in 2026-11"],
    ["two months at once", { from: "2026-01", to: "2026-12" }, "2 months at once"],
    ["a quiet month", { sales: "SELECT * FROM base WHERE instance_date < '2026-11' OR transaction_id NOT LIKE '%Alpha%' AND transaction_id NOT LIKE '%3_'" }, "of a usual month"],
    ["a new area without an Arabic name", { areas: ["Alpha", "Beta", "Delta", "Gamma"] }, "New area: Delta, which has no Arabic name"],
  ])("warns about %s", async (_, month, text) => {
    const { stop, warn } = await problems(month);
    expect(stop).toBe("");
    expect(warn).toContain(text);
  });

  it("warns when a nickname's place has gone, and names the median that jumped", async () => {
    expect((await problems({ sales: "SELECT * REPLACE ('Renamed' AS master_project) FROM base" }, ["Master", "Never there"])).warn).toBe("A nickname points to \"Master\", which has no sales any more.");
    const jump = await problems({ sales: "SELECT * REPLACE (CASE WHEN area_name_en = 'Alpha' AND registration = 'ready' THEN price_aed * 2 ELSE price_aed END AS price_aed) FROM base" });
    expect(jump.warn).toContain("Large move: Alpha, apartment, 1 bed, ready: AED 1,019,000 to AED 2,038,000.");
  });

  it("lists problems first in the report", () => {
    const report = reportText([{ level: "info", text: "fine" }, { level: "stop", text: "broken" }], "Monthly update");
    expect(report.indexOf("broken")).toBeLessThan(report.indexOf("fine"));
    expect(report).not.toContain("Please look");
  });
});

describe("the live copy", () => {
  it("replaces a folder whole and notices any changed file", () => {
    const [a, b, sql] = ["copy-a", "copy-b", "copy-sql"].map((name) => join(root, name)) as [string, string, string];
    for (const dir of [a, b, sql]) mkdirSync(dir);
    writeFileSync(join(a, "one.json"), "1");
    writeFileSync(join(b, "old.json"), "old");
    replaceFolder(a, b);
    expect(readFileSync(join(b, "one.json"), "utf8")).toBe("1");
    expect(() => readFileSync(join(b, "old.json"))).toThrow();
    const before = fingerprint(b, sql);
    expect(fingerprint(a, sql)).toBe(before);
    writeFileSync(join(sql, "update.sql"), "DELETE");
    expect(fingerprint(b, sql)).not.toBe(before);
  });
});
