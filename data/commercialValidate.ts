// Checks the office and shop figures against the raw export, with SQL of its own.
//
// It shares no code with the import or the pages, apart from the finished files it checks: the filters,
// the medians and the rules for sales that aren't counted are written again here.
//
//   npm run data:validate          (after the check of the homes)

import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import "../server/db";
import { getCommercial } from "../server/commercialData";
import { KIND_SLUGS } from "../server/commercial";
import { CHARGE_USAGE, MIN_WAITING_PROJECTS } from "../server/commercialExtras";
import { MIN_ON_THE_WAY, QUIET_MONTHS } from "../server/homesOnTheWay";
import { findCommercial, readCommercialWish } from "../web/src/findCommercial";
import { salesByArea } from "../web/src/sales";
import { rows, sqlString as s, withDuckDb } from "./duckdb";
import { newestChargesFile, newestExportGlob, newestProjectsFile } from "./rawFiles";

type Row = { kind: string; place: string; status: string; n: number; psf: number; price: number; size: number; value: number };

const dir = resolve("data/raw");
const names = await readdir(dir);
const input = newestExportGlob(dir, names);
const [registerFile, chargesFile] = [newestProjectsFile(dir, names), newestChargesFile(dir, names)];
const { overview, pages, files, places, period } = await getCommercial();
const problems: string[] = [];
let checks = 0;
const unnamed: string[] = [];
const same = (what: string, ours: unknown, raw: unknown) => {
  checks += 1;
  if (JSON.stringify(ours) !== JSON.stringify(raw)) problems.push(`${what}: the site has ${JSON.stringify(ours)}, the raw file ${JSON.stringify(raw)}`);
};

const SQL = `
  WITH typed AS (
    SELECT transaction_id AS id, instance_date[:10] AS day, try_cast(project_number AS DOUBLE)::INT AS number, instance_date[:7] AS month, instance_date[:4] AS year, lower(property_sub_type_en) AS kind, CASE reg_type_en WHEN 'Existing Properties' THEN 'ready' WHEN 'Off-Plan Properties' THEN 'offPlan' END AS status,
      area_name_en AS area, trim(coalesce(master_project_en, '')) AS master, lower(trim(coalesce(nullif(trim(building_name_en), ''), project_name_en))) AS building,
      CAST(actual_worth AS DOUBLE) AS price, CAST(procedure_area AS DOUBLE) * 10.7639 AS size
    FROM read_csv(${s(input)}, header = true, all_varchar = true, null_padding = true)
    WHERE trans_group_en = 'Sales' AND property_usage_en = 'Commercial' AND property_type_en = 'Unit' AND property_sub_type_en IN ('Office', 'Shop') AND instance_date[:7] BETWEEN '2015-01' AND ${s(period.to)}
  ), periods AS (
    -- A sale in the 12 months is compared with them, and an older one with its calendar year.
    SELECT *, round(price / size, 2) AS psf, 'recent' AS period FROM typed WHERE month >= ${s(period.from)}
    UNION ALL SELECT *, round(price / size, 2), year FROM typed
  ), low AS (
    SELECT *, count(*) OVER same AS same_n, median(psf) OVER same AS same_psf FROM periods WINDOW same AS (PARTITION BY period, area, building, status, kind)
  ), blocks AS (
    SELECT a.period, a.area, a.building, a.status, a.rounded FROM (SELECT period, area, building, status, round(psf) AS rounded, count(*) AS n, median(psf) AS psf FROM periods GROUP BY ALL) a
    JOIN periods b ON b.period = a.period AND b.area = a.area AND b.building = a.building AND b.status = a.status AND round(b.psf) <> a.rounded
    WHERE a.n >= 10 GROUP BY ALL HAVING count(*) >= 5 AND any_value(a.psf) < 0.5 * median(b.psf)
  ), judged AS (
    SELECT low.*, (round(low.size, 2) < 100 OR low.psf < 100 OR (same_n >= 10 AND low.psf < 0.3 * same_psf) OR blocks.rounded IS NOT NULL) AS out
    FROM low LEFT JOIN blocks ON blocks.period = low.period AND blocks.area = low.area AND blocks.building = low.building AND blocks.status = low.status AND blocks.rounded = round(low.psf)
    WHERE low.period = 'recent' OR low.month < ${s(period.from)}
  )`;

/** Choices on the page that finds areas, and the same in SQL. */
const FINDS: [string, string][] = [
  ["budget=1100000&status=ready", "round(price) <= 1100000"],
  ["budget=2000000&size-from=1000&status=ready", "round(price) <= 2000000 AND round(size, 2) >= 1000"],
  ["min=1000000&budget=5000000&size-to=1500&status=any", "round(price) BETWEEN 1000000 AND 5000000 AND round(size, 2) <= 1500"],
  ["status=any", "true"],
];
const FOUND_FIGURES = "count(*) FILTER ({fits})::DOUBLE AS n, count(*)::DOUBLE AS every, median(round(price)) FILTER ({fits}) AS price, median(psf) FILTER ({fits}) AS psf, median(round(size, 2)) FILTER ({fits}) AS size, quantile_cont(round(price), 0.25) FILTER ({fits}) AS low, quantile_cont(round(price), 0.75) FILTER ({fits}) AS high".replaceAll("FILTER (", "FILTER (WHERE ");

await withDuckDb(async (db) => {
  await db.run(`CREATE TEMP TABLE judged AS ${SQL} SELECT * FROM judged`);
  const measure = "count(*)::DOUBLE AS n, round(median(psf))::DOUBLE AS psf, round(median(round(price)))::DOUBLE AS price, round(median(round(size, 2)))::DOUBLE AS size, sum(round(price))::DOUBLE AS value";
  const recent = "FROM judged WHERE period = 'recent' AND NOT out";
  const dubai = await rows(db, `SELECT kind, '' AS place, status, ${measure} ${recent} GROUP BY ALL`) as unknown as Row[];
  const areas = await rows(db, `SELECT kind, area AS place, status, ${measure} ${recent} GROUP BY ALL`) as unknown as Row[];
  const jlt = await rows(db, `SELECT kind, 'JLT' AS place, status, ${measure} ${recent} AND master = 'DMCC Master Community' GROUP BY ALL`) as unknown as Row[];
  const years = await rows(db, `SELECT kind, status, year, count(*)::DOUBLE AS n, round(median(psf))::DOUBLE AS psf FROM judged WHERE NOT out GROUP BY ALL`);
  const out = new Map((await rows(db, "SELECT kind, count(*) FILTER (WHERE out)::DOUBLE AS n FROM judged WHERE period = 'recent' GROUP BY 1")).map((row) => [String(row.kind), Number(row.n)]));

  for (const kind of ["office", "shop"] as const) {
    const figures = overview[kind];
    const check = (name: string, page: Pick<typeof figures, "ready" | "offPlan" | "value" | "sales">, found: Row[]) => {
      same(`${name}, sales`, page.sales, found.reduce((sum, row) => sum + row.n, 0));
      same(`${name}, value`, page.value, found.reduce((sum, row) => sum + row.value, 0));
      for (const status of ["ready", "offPlan"] as const) {
        const side = page[status], row = found.find((item) => item.status === status);
        same(`${name}, ${status} sales`, side.count, row?.n ?? 0);
        for (const field of ["psf", "price", "size"] as const) same(`${name}, ${status} median ${field}`, side[field]?.median ?? null, row && row.n >= 10 ? row[field] : null);
      }
    };
    check(`All ${kind}s`, figures, dubai.filter((row) => row.kind === kind));
    same(`All ${kind}s, not counted`, figures.leftOut, out.get(kind));
    for (const page of pages[kind]) {
      if (page.key.startsWith("area:")) check(`${kind}s in ${page.name}`, page, areas.filter((row) => row.kind === kind && `area:${row.place}` === page.key));
      else if (page.key === "community:JLT") check(`${kind}s in JLT`, page, jlt.filter((row) => row.kind === kind));
    }
    for (const line of figures.trend!.lines) for (const point of line.points) {
      const row = years.find((item) => item.kind === kind && item.status === (line.label === "Ready" ? "ready" : "offPlan") && item.year === point.year);
      same(`All ${kind}s, ${line.label} in ${point.year}`, [point.count, point.value], [Number(row?.n ?? 0), row && Number(row.n) >= 10 ? Number(row.psf) : null]);
    }
    // The list of sales has every one, and marks the same ones as not counted.
    const ids = await rows(db, `SELECT id, out FROM judged WHERE period = 'recent' AND kind = ${s(kind)} ORDER BY id`);
    const listed = [...files[kind].get("all")!.sales].map((sale) => `${sale[0]}|${sale[10]}`).sort();
    same(`${kind}s in the list of sales`, listed.length, ids.length);
    const raw = new Set(ids.map((row) => `${row.id}|${row.out ? 1 : 0}`));
    same(`${kind}s marked differently in the list`, listed.filter((item) => !raw.has(item)).slice(0, 5), []);
    // By area: every sale is there, and each row has the same sales as the list it opens.
    const all = files[kind].get("all")!, counted = all.sales.filter((sale) => sale[10] === 0), byArea = salesByArea(all, counted, places[kind]);
    const inAreas = new Set(byArea.flatMap((row) => (row.place ? files[kind].get(row.place.id)!.sales.filter((sale) => sale[10] === 0).map((sale) => sale[0]) : [])));
    same(`${kind}s by area, all sales`, counted.filter((sale) => !inAreas.has(sale[0])).length, byArea.filter((row) => !row.place).reduce((sum, row) => sum + row.count, 0));
    for (const row of byArea) if (row.place) same(`${kind}s by area, ${row.place.name}`, row.count, files[kind].get(row.place.id)!.sales.filter((sale) => sale[10] === 0).length);
    // The page that finds areas for a budget: the same choices, asked of the raw file.
    for (const [choices, where] of FINDS) for (const group of findCommercial(all, places[kind], readCommercialWish(`#kind=${KIND_SLUGS[kind]}&${choices}`))) {
      const status = group.offPlan ? "offPlan" : "ready", name = `Finding ${kind}s, ${choices}, ${status}`;
      const asked = `${recent} AND kind = ${s(kind)} AND status = ${s(status)}`, fits = where;
      const [total] = await rows(db, `SELECT count(*)::DOUBLE AS n ${asked} AND ${fits}`);
      same(`${name}, sales`, group.sales, Number(total!.n));
      const found = await rows(db, `SELECT 'area:' || area AS key, * EXCLUDE (area) FROM (SELECT area, ${FOUND_FIGURES} ${asked} GROUP BY 1)
        UNION ALL SELECT 'community:JLT', ${FOUND_FIGURES} ${asked} AND master = 'DMCC Master Community'`.replaceAll("{fits}", fits));
      for (const page of pages[kind].filter(({ key }) => key.startsWith("area:") || key === "community:JLT")) {
        const ours = [...group.areas, ...group.few].find((area) => area.place?.id === page.slug), raw = found.find((row) => row.key === page.key);
        const n = Number(raw?.n ?? 0), figure = (field: string) => (n >= 10 ? Math.round(Number(raw![field])) : null);
        same(`${name}, ${page.name}`, ours ? [ours.count, ours.total, ...[ours.figures.price, ours.figures.perSqft, ours.figures.size].map((value) => value && Math.round(value)), ...(ours.half ?? [null, null])] : [0], n ? [n, Number(raw!.every), figure("price"), figure("psf"), figure("size"), figure("low"), figure("high")] : [0]);
      }
    }
  }

  // Unfinished projects, by project number, where the pages go by name and area.
  if (registerFile) for (const kind of ["office", "shop"] as const) {
    await db.run(`CREATE OR REPLACE TEMP TABLE waiting AS SELECT j.area, j.master, j.number, substr(p.project_end_date, 1, 10) AS ends FROM judged j
      JOIN read_csv(${s(registerFile.path)}, all_varchar = true, header = true) p ON try_cast(p.project_number AS DOUBLE)::INT = j.number
      WHERE NOT j.out AND j.kind = ${s(kind)} AND j.status = 'offPlan' AND p.project_status IN ('ACTIVE', 'NOT_STARTED', 'PENDING', 'CONDITIONAL_ACTIVATING')
      QUALIFY max(j.day) OVER (PARTITION BY j.number, j.area) >= strftime((${s(`${period.to}-01`)}::DATE - INTERVAL ${QUIET_MONTHS - 1} MONTH), '%Y-%m-%d')`);
    const count = async (where: string) => { const [row] = await rows(db, `SELECT count(*)::DOUBLE AS n, count(DISTINCT (number, area))::DOUBLE AS projects, count(*) FILTER (WHERE ends < ${s(registerFile.exportedOn)})::DOUBLE AS past FROM waiting WHERE ${where}`); return [Number(row!.n), Number(row!.projects), Number(row!.past)]; };
    const ours = (figures: { sales: number; projects: number; planned: { ends: { year: unknown; sales: number }[] } | null }) => [figures.sales, figures.projects, figures.planned?.ends.find(({ year }) => year === "past")?.sales ?? 0];
    const city = overview[kind].completions;
    same(`${kind}s in unfinished projects, all of Dubai`, city && ours(city), await count("true"));
    for (const page of pages[kind]) if (page.key.startsWith("area:") || page.key === "community:JLT") {
      const raw = await count(page.key === "community:JLT" ? "master = 'DMCC Master Community'" : `area = ${s(page.key.slice(5))}`);
      same(`${kind}s in unfinished projects in ${page.name}`, page.onTheWay && ours(page.onTheWay), raw[0]! >= MIN_ON_THE_WAY && raw[1]! >= MIN_WAITING_PROJECTS ? raw : null);
    }
  }
  // Service charges: every figure is within the budgets that the list has for that project, or for a building of that name.
  if (chargesFile) for (const kind of ["office", "shop"] as const) {
    const budgets = await rows(db, `SELECT lower(any_value(property_group_name_en)) AS name, lower(any_value(project_name)) AS project, budget_year::INT AS year, sum(service_cost::DECIMAL(18, 4)) FILTER (WHERE trim(service_category_name_en) NOT IN ('Parking', 'Meter Installation', 'Income'))::DOUBLE AS rate
      FROM read_csv(${s(chargesFile.path)}, all_varchar = true, header = true) WHERE usage_name_en = ${s(CHARGE_USAGE[kind])} GROUP BY property_group_id, budget_year`);
    const letters = (name: unknown) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^the/, "");
    const shown = new Map(pages[kind].flatMap((page) => page.charges?.rows ?? []).map((row) => [row.slug, row]));
    for (const row of shown.values()) {
      const own = row.name.split(" (").map(letters);
      for (const { year, rate } of [row, ...(row.earlier ?? [])]) {
        const found = budgets.filter((budget) => Number(budget.year) === year && own.some((name) => letters(budget.name).includes(name) || letters(budget.project).includes(name) || (letters(budget.name).length > 5 && name.includes(letters(budget.name))))).map((budget) => Number(budget.rate));
        if (!found.length) { if (year === row.year) unnamed.push(row.name); continue; }
        same(`Service charge of ${row.name}, ${kind}s: ${rate} in ${year} within ${found.join(", ")}`, rate >= Math.min(...found) - 0.0051 && rate <= Math.max(...found) + 0.0051, true);
      }
    }
  }
});
if (unnamed.length) console.log(`${unnamed.length} service charges are listed under another name, so they were matched by project number only: ${unnamed.join(", ")}.`);

if (problems.length) {
  console.error(`Office and shop figures: ${problems.length} of ${checks} checks failed.\n${problems.slice(0, 20).join("\n")}`);
  process.exitCode = 1;
} else console.log(`Office and shop figures: all ${checks} checks against the raw export passed, ${period.from} to ${period.to}.`);
