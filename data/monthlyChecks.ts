// Compares a newly built month with the data that is live now, before anything is published.
// "stop" means the new data looks broken, "warn" means a person should look, "info" is for the report.
//
// The limits come from real months: between the October and November 2026 exports, 0.01% of shared sales
// disappeared. Since 2021 a new month had 57% to 178% of the usual number of sales, and a median price
// per sq ft 6% below to 24% above the usual one. At most 1.7% of groups moved by over 15% in one month.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Completions, HomesOnTheWay } from "../server/homesOnTheWay";
import type { BuildingHomes } from "../server/buildingHomes";
import type { ServiceCharges } from "../server/serviceCharges";
import type { MarketFigures, MarketMonth } from "../server/market";
import type { AreaMortgages } from "../server/mortgages";
import { addMonths } from "../server/plan";
import { COMMERCIAL_KINDS } from "../server/commercial";
import type { CommercialExtras } from "../server/commercialExtras";
import type { CommercialReport } from "./commercialImporter";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { RENTS_FROM } from "./rentImporter";
import { newestBuildingsFile, newestChargesFile, newestProjectsFile, newestUnitsGlob } from "./rawFiles";

export interface Finding { level: "stop" | "warn" | "info"; text: string }
export interface SalesMeta { from: string; to: string; kept: number; dropped: Record<string, number>; areas: string[]; rents?: { windowFrom: string; windowTo: string } }

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const pct = (share: number) => `${(share * 100).toFixed(share !== 0 && Math.abs(share) < 0.01 ? 2 : 0)}%`;
const change = (ratio: number) => `${ratio >= 1 ? "+" : ""}${((ratio - 1) * 100).toFixed(1)}%`;
const json = <T>(dir: string, file: string): T => JSON.parse(readFileSync(join(dir, file), "utf8")) as T;
const total = (meta: { kept: number; dropped: Record<string, number> }) => meta.kept + Object.values(meta.dropped).reduce((sum, count) => sum + count, 0);
const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));

const monthsFrom = (from: string, to: string): string[] => { const months: string[] = []; for (let month = from; month <= to; month = addMonths(month, 1)) months.push(month); return months; };

/** Files of one export must be numbered 1, 2, 3... with none missing or empty. */
export function missingParts(files: { name: string; size: number }[]): string[] {
  const problems = files.filter((file) => file.size === 0).map((file) => `${file.name} is empty.`);
  const numbers = files.map((file) => Number(/_(\d+)\.csv$/.exec(file.name)?.[1])).sort((a, b) => a - b);
  for (let part = 1; part <= (numbers.at(-1) ?? 0); part++) {
    if (!numbers.includes(part)) problems.push(`Part ${String(part).padStart(4, "0")} of ${files[0]!.name.replace(/_\d+\.csv$/, "")} is missing.`);
  }
  return problems;
}

/** The day the live or new data's service charges, project progress or home counts were exported, or null when there are none. */
export function exportedOn(dir: string, file: "serviceCharges.json" | "officialProjects.json" | "buildingHomes.json", field: "asOf" | "villasAsOf" = "asOf"): string | null {
  return existsSync(join(dir, file)) ? json<Record<string, string> | null>(dir, file)?.[field] ?? null : null;
}

/** The files beside sales and rents. All are needed for a monthly update, and a newer one is reason enough for it. */
export function otherFiles(names: string[], live: string): { problems: string[]; newer: boolean; found: string } {
  const files = [
    { label: "project register", pattern: "projects_*.csv", url: "https://data.dubai/en/l/467654", date: newestProjectsFile("", names)?.exportedOn, live: exportedOn(live, "officialProjects.json") },
    { label: "service charges", pattern: "oa_service_charges_*.csv", url: "https://data.dubai/en/l/466633", date: newestChargesFile("", names)?.exportedOn, live: exportedOn(live, "serviceCharges.json") },
    { label: "units", pattern: "units_*.csv", url: "https://data.dubai/en/l/470193", date: newestUnitsGlob("", names)?.exportedOn, live: exportedOn(live, "buildingHomes.json") },
    { label: "buildings", pattern: "buildings_*.csv", url: "https://data.dubai/en/l/459613", date: newestBuildingsFile("", names)?.exportedOn, live: exportedOn(live, "buildingHomes.json", "villasAsOf") },
  ];
  return {
    problems: files.filter((file) => !file.date).map((file) => `No ${file.pattern} file in data/raw/ (${file.label}). Download it from ${file.url}`),
    newer: files.some((file) => (file.date ?? "") > (file.live ?? "")),
    found: files.map((file) => `${file.label} ${file.date ?? "none"}`).join(", "),
  };
}

/** Service charges are set once a year and the list changes a few times a year. */
const OLD_CHARGES_DAYS = 183;

/** `places` are the names behind nicknames such as JVC and JLT, which must keep matching. */
export async function compareWithLive(live: string, next: string, places: string[] = [], today = new Date()): Promise<Finding[]> {
  const findings: Finding[] = [];
  const add = (level: Finding["level"], text: string) => { findings.push({ level, text }); };
  /** Stops outside the outer limits and warns outside the inner ones. */
  const limit = (value: number, [stopLow, warnLow, warnHigh, stopHigh]: [number, number, number, number], text: string) =>
    add(value < stopLow || value > stopHigh ? "stop" : value < warnLow || value > warnHigh ? "warn" : "info", text);

  const before = json<SalesMeta>(live, "sales.parquet.meta.json");
  const after = json<SalesMeta>(next, "sales.parquet.meta.json");
  const steps = monthNumber(after.to) - monthNumber(before.to);
  if (steps < 0) add("stop", `The new sales end in ${after.to}, before the live data (${before.to}).`);
  else add(steps > 1 ? "warn" : "info", `Sales now cover ${after.from} to ${after.to} (live: ${before.from} to ${before.to})${steps > 1 ? `, ${steps} months at once` : steps === 0 ? ", so no new month" : ""}.`);
  const exportSize = total(after) / total(before);
  add(exportSize < 0.995 ? "stop" : "info", `The sales export has ${n(total(after))} rows (${change(exportSize)}).${exportSize < 0.995 ? " It should only grow, so a file is probably missing or cut short." : ""}`);

  await withDuckDb(async (db) => {
    const table = (dir: string, file: string) => `read_parquet(${sqlString(join(dir, file))})`;
    const old = table(live, "sales.parquet");
    const now = table(next, "sales.parquet");

    const [shared] = await rows(db, `SELECT count(*) AS total, count(*) FILTER (WHERE c.transaction_id IS NULL) AS gone,
        count(*) FILTER (WHERE c.transaction_id IS NOT NULL AND (c.price_aed, c.size_sqft, c.area_name_en, c.property_type, c.rooms, c.registration) IS DISTINCT FROM (p.price_aed, p.size_sqft, p.area_name_en, p.property_type, p.rooms, p.registration)) AS changed
      FROM ${old} p LEFT JOIN ${now} c USING (transaction_id) WHERE substr(p.instance_date::VARCHAR, 1, 7) BETWEEN '${after.from}' AND '${after.to}'`);
    if (Number(shared!.total)) {
      const gone = Number(shared!.gone) / Number(shared!.total);
      const changed = Number(shared!.changed) / Number(shared!.total);
      limit(gone, [0, 0, 0.005, 0.02], `${n(Number(shared!.gone))} of ${n(Number(shared!.total))} sales in the shared months are gone (${pct(gone)}).`);
      limit(changed, [0, 0, 0.01, 0.05], `${n(Number(shared!.changed))} sales in the shared months have new details (${pct(changed)}).`);
    }

    const found = new Set((await rows(db, `SELECT DISTINCT substr(instance_date::VARCHAR, 1, 7) AS month FROM ${now}`)).map((row) => String(row.month)));
    const empty = monthsFrom(after.from, after.to).filter((month) => !found.has(month));
    if (empty.length) add("stop", `There isn't a single home sale in ${empty.join(", ")}. Part of the export is probably missing.`);

    if (existsSync(join(next, "sales.history.parquet.meta.json"))) {
      const history = json<{ from: string; to: string; keptByMonth: Record<string, number> }>(next, "sales.history.parquet.meta.json");
      const gaps = monthsFrom(history.from, history.to).filter((month) => !history.keptByMonth[month]);
      if (gaps.length) add("stop", `The yearly prices have no sales in ${gaps.join(", ")}. Part of the export is probably missing.`);
    }

    // Each new month against the usual month in the live data.
    const byMonth = (source: string, where: string) => `SELECT substr(instance_date::VARCHAR, 1, 7) AS month, count(*) AS sales, median(price_per_sqft)::DOUBLE AS psf, avg((registration = 'off-plan')::INT) AS off_plan FROM ${source} WHERE ${where} GROUP BY 1`;
    const [usual] = await rows(db, `SELECT median(sales) AS sales, median(psf) AS psf, median(off_plan) AS off_plan FROM (${byMonth(old, "true")})`);
    for (const month of await rows(db, `${byMonth(now, `substr(instance_date::VARCHAR, 1, 7) > '${before.to}'`)} ORDER BY 1`)) {
      const sales = Number(month.sales) / Number(usual!.sales);
      const psf = Number(month.psf) / Number(usual!.psf);
      const offPlan = Number(month.off_plan) - Number(usual!.off_plan);
      limit(sales, [0.4, 0.65, 1.8, 3], `${month.month} has ${n(Number(month.sales))} sales, ${pct(sales)} of a usual month (${n(Number(usual!.sales))}).`);
      limit(psf, [0.7, 0.9, 1.25, 1.5], `The median price per sq ft in ${month.month} is AED ${n(Number(month.psf))} (${change(psf)} against a usual month).`);
      limit(Math.abs(offPlan), [0, 0, 0.15, 0.35], `Off-plan is ${pct(Number(month.off_plan))} of ${month.month} (usually ${pct(Number(usual!.off_plan))}).`);
    }

    // Medians people see: the same place, type, bedrooms and registration, one update apart.
    const groups = (source: string) => `(SELECT area_name_en, property_type, rooms, registration, count(*) AS sales, median(price_aed)::DOUBLE AS price FROM ${source} GROUP BY ALL HAVING count(*) >= 30)`;
    const moves = await rows(db, `SELECT area_name_en AS area, property_type AS type, rooms, registration, a.price AS old_price, b.price AS new_price FROM ${groups(old)} a JOIN ${groups(now)} b USING (area_name_en, property_type, rooms, registration) ORDER BY abs(b.price / a.price - 1) DESC, 1, 2, 3, 4`);
    const moved = moves.filter((row) => Math.abs(Number(row.new_price) / Number(row.old_price) - 1) > 0.15);
    // A few groups can always move, so a small set of groups never stops the update by itself.
    add(moves.length && moved.length > 5 && moved.length / moves.length > 0.05 ? "stop" : "info", `${moved.length} of ${moves.length} median prices moved by more than 15%.`);
    for (const row of moved.filter((move) => Math.abs(Number(move.new_price) / Number(move.old_price) - 1) > 0.25).slice(0, 10)) {
      add("warn", `Large move: ${row.area}, ${row.type}, ${row.rooms === "studio" ? "studio" : `${row.rooms} bed`}, ${row.registration}: AED ${n(Number(row.old_price))} to AED ${n(Number(row.new_price))}.`);
    }

    // Renamed places would break nicknames, area pages and Arabic names.
    const gonePlaces = await rows(db, `SELECT area_name_en AS place, count(*) AS sales FROM ${old} WHERE area_name_en NOT IN (SELECT area_name_en FROM ${now}) GROUP BY 1 ORDER BY 2 DESC`);
    for (const row of gonePlaces) add(Number(row.sales) >= 30 ? "stop" : "warn", `${row.place} had ${n(Number(row.sales))} sales and now has none. It may have a new name in the export.`);
    if (places.length) {
      const names = (source: string) => `(SELECT DISTINCT unnest([area_name_en, master_project, project_name]) AS place FROM ${source})`;
      const lost = await rows(db, `SELECT place FROM ${names(old)} WHERE place IN (${places.map(sqlString).join(", ")}) AND place NOT IN (SELECT place FROM ${names(now)}) ORDER BY 1`);
      for (const row of lost.filter((name) => !gonePlaces.some((area) => area.place === name.place))) add("warn", `A nickname points to "${row.place}", which has no sales any more.`);
    }

    if (existsSync(join(live, "rents.parquet.meta.json")) && !existsSync(join(next, "rents.parquet.meta.json"))) add("stop", "The live data has rents, but the new data has none. Put the rent files in data/raw/.");
    else if (existsSync(join(live, "rents.parquet.meta.json"))) {
      const oldRents = json<{ kept: number; dropped: Record<string, number>; total: number; to: string }>(live, "rents.parquet.meta.json");
      const newRents = json<typeof oldRents>(next, "rents.parquet.meta.json");
      const rentSize = newRents.total / oldRents.total;
      add(rentSize < 0.995 ? "stop" : "info", `The rent export has ${n(newRents.total)} rows (${change(rentSize)}).${rentSize < 0.995 ? " It should only grow, so a file is probably missing or cut short." : ""}`);
      if (newRents.to < oldRents.to) add("stop", `The new rents end in ${newRents.to}, before the live rents (${oldRents.to}).`);
      else if (newRents.to < after.to) add("warn", `Rents end in ${newRents.to} but sales end in ${after.to}. Download the newest rent export too, or publish with older rents.`);
      const rentMonths = await rows(db, `SELECT DISTINCT kind, substr(start_date, 1, 7) AS month FROM ${table(next, "rents.parquet")}`);
      for (const kind of ["new", "renewed"]) {
        const found = new Set(rentMonths.filter((row) => row.kind === kind).map((row) => String(row.month)));
        const none = monthsFrom(`${RENTS_FROM}-01`, newRents.to).filter((month) => !found.has(month));
        if (none.length) add("stop", `There isn't a single ${kind} rent contract in ${none.join(", ")}. Part of the export is probably missing.`);
      }
      const rentMonth = (dir: string, where: string) => `SELECT substr(start_date, 1, 7) AS month, kind, count(*) AS contracts, median(rent) AS rent FROM ${table(dir, "rents.parquet")} WHERE ${where} GROUP BY 1, 2`;
      const usualRents = await rows(db, `SELECT kind, median(contracts) AS contracts, median(rent) AS rent FROM (${rentMonth(live, `substr(start_date, 1, 7) > '${Number(oldRents.to.slice(0, 4)) - 1}${oldRents.to.slice(4)}'`)}) GROUP BY 1`);
      for (const month of await rows(db, `${rentMonth(next, `substr(start_date, 1, 7) > '${oldRents.to}'`)} ORDER BY 1, 2`)) {
        const usualKind = usualRents.find((row) => row.kind === month.kind)!;
        const contracts = Number(month.contracts) / Number(usualKind.contracts);
        const rent = Number(month.rent) / Number(usualKind.rent);
        limit(contracts, [0.3, 0.6, 1.75, 3], `${month.month} has ${n(Number(month.contracts))} ${month.kind} rent contracts, ${pct(contracts)} of a usual month.`);
        limit(rent, [0.65, 0.8, 1.2, 1.5], `The median ${month.kind} rent in ${month.month} is AED ${n(Number(month.rent))} (${change(rent)}).`);
      }
    }
  });

  const count = (dir: string, file: string) => (existsSync(join(dir, file)) ? Object.keys(json<object>(dir, file)).length : 0);
  for (const [file, label] of [["history.json", "places with yearly prices"], ["priceChanges.json", "places with a yearly price change"], ["statusChanges.json", "places ranked by price change"], ["rentFigures.json", "places with rents"], ["homesOnTheWay.json", "places with homes on the way"], ["buildings.index.json", "buildings and projects"]] as const) {
    const was = count(live, file);
    const is = count(next, file);
    if (was) add(is < was * 0.95 ? "stop" : "info", `${n(is)} ${label} (live: ${n(was)}).`);
  }
  const registerDate = (dir: string) => (existsSync(join(dir, "homesOnTheWay.json")) ? Object.values(json<HomesOnTheWay>(dir, "homesOnTheWay.json"))[0]?.planned?.asOf ?? null : null);
  const [oldRegister, newRegister] = [registerDate(live), registerDate(next)];
  if (oldRegister && !newRegister) add("stop", "The live data uses the project register, but the new data has none. Put the newest projects_*.csv in data/raw/.");
  else if (newRegister && newRegister.slice(0, 7) <= after.to) add("warn", `The project register is from ${newRegister}, but sales end in ${after.to}. Download the newest one too, or publish with older project progress.`);
  else if (newRegister) add("info", `The project register is from ${newRegister}.`);
  const upcoming = (dir: string) => (existsSync(join(dir, "completions.json")) ? json<Completions | null>(dir, "completions.json")?.all.sales ?? 0 : 0);
  if (upcoming(live)) {
    const ratio = upcoming(next) / upcoming(live);
    limit(ratio, [0.8, 0.9, 1.1, 1.25], `${n(upcoming(next))} off-plan sales in unfinished projects on the market page (${change(ratio)}).`);
  }
  const charged = (dir: string) => (existsSync(join(dir, "serviceCharges.json")) ? Object.keys(json<ServiceCharges | null>(dir, "serviceCharges.json")?.buildings ?? {}).length : 0);
  if (charged(live)) add(charged(next) < charged(live) * 0.85 ? "stop" : "info", `${n(charged(next))} buildings with a service charge (live: ${n(charged(live))}).${charged(next) ? "" : " Put the newest oa_service_charges_*.csv in data/raw/."}`);
  const withHistory = (dir: string) => (existsSync(join(dir, "serviceCharges.json")) ? Object.values(json<ServiceCharges | null>(dir, "serviceCharges.json")?.buildings ?? {}).filter(({ earlier }) => earlier).length : 0);
  if (withHistory(live)) add(withHistory(next) < withHistory(live) * 0.7 ? "warn" : "info", `${n(withHistory(next))} buildings with earlier service charges (live: ${n(withHistory(live))}).`);
  const chargesDate = exportedOn(next, "serviceCharges.json");
  if (chargesDate) {
    const old = (today.getTime() - Date.parse(chargesDate)) / 86_400_000 > OLD_CHARGES_DAYS;
    add(old ? "warn" : "info", `The service charges are from ${chargesDate}.${old ? " That's over six months ago, so look for a newer list on https://data.dubai/en/l/466633. The site keeps showing these with their date." : ""}`);
  }
  const counted = (dir: string) => (existsSync(join(dir, "buildingHomes.json")) ? Object.keys(json<BuildingHomes | null>(dir, "buildingHomes.json")?.buildings ?? {}).length : 0);
  if (counted(live)) add(counted(next) < counted(live) * 0.85 ? "stop" : "info", `${n(counted(next))} buildings with a number of homes (live: ${n(counted(live))}).${counted(next) ? "" : " Put the newest units_*.csv and buildings_*.csv in data/raw/."}`);
  const mortgageAreas = (dir: string) => (existsSync(join(dir, "areaMortgages.json")) ? Object.keys(json<AreaMortgages>(dir, "areaMortgages.json").places).length : 0);
  if (mortgageAreas(live)) add(mortgageAreas(next) < mortgageAreas(live) * 0.85 ? "stop" : "info", `${n(mortgageAreas(next))} places with a mortgage share (live: ${n(mortgageAreas(live))}).`);
  const handovers = (dir: string) => (existsSync(join(dir, "offPlanHistory.json")) ? json<{ years: unknown[] } | null>(dir, "offPlanHistory.json")?.years.length ?? 0 : 0);
  if (handovers(live)) add(handovers(next) < handovers(live) ? "stop" : "info", `${handovers(next)} handover years in the off-plan history (live: ${handovers(live)}).`);
  // The mortgage share comes from matching records, so a change in how they're written would break it quietly.
  const market = (dir: string): MarketFigures => (existsSync(join(dir, "market.json")) ? json<MarketFigures>(dir, "market.json") : { apartments: [], villas: [], prices: { apartments: [], villas: [] }, bands: { apartments: [], villas: [] } });
  const [oldFigures, newFigures] = [market(live), market(next)];
  for (const homes of ["apartments", "villas"] as const) {
    const [oldMarket, newMarket] = [oldFigures[homes], newFigures[homes]];
    if (!oldMarket.length) continue;
    add(newMarket.length < oldMarket.length ? "stop" : "info", `${n(newMarket.length)} months of ${homes} on the market page (live: ${n(oldMarket.length)}).`);
    const share = (months: MarketMonth[]) => { const ready = months.reduce((sum, month) => sum + month.sales - month.offPlan, 0); return ready ? months.reduce((sum, month) => sum + month.mortgaged, 0) / ready : 0; };
    const usual = share(oldMarket.slice(-12));
    for (const month of newMarket.filter((item) => item.month > oldMarket.at(-1)!.month)) limit(Math.abs(share([month]) - usual), [0, 0, 0.12, 0.25], `${pct(share([month]))} of ready ${homes} sold in ${month.month} had a mortgage (usually ${pct(usual)}).`);
  }
  // New sales move past quarters of the price trend a little: by under 2% when tested on the 2025 and 2026 data.
  for (const homes of ["apartments", "villas"] as const) {
    const [old, now] = [oldFigures.prices?.[homes] ?? [], newFigures.prices?.[homes] ?? []];
    if (!old.length) continue;
    const at = (list: typeof old, quarter: string) => 100 + (list.find((item) => item.quarter === quarter)?.change ?? NaN);
    // The live data's newest quarter may still have been filling up.
    const revised = Math.max(0, ...old.slice(0, -1).map(({ quarter }) => Math.abs(at(now, quarter) / at(old, quarter) - 1)));
    limit(Number.isNaN(revised) ? 1 : revised, [0, 0, 0.03, 0.1], `Past quarters of the price trend for ${homes} moved by up to ${pct(revised)}.`);
    const [before, last] = now.slice(-2);
    if (before && last) limit((100 + last.change) / (100 + before.change), [0.8, 0.9, 1.1, 1.2], `Prices of ready ${homes} moved ${change((100 + last.change) / (100 + before.change))} in the newest quarter.`);
  }
  // Offices and shops have their own file and rules (data/commercialImporter.ts).
  const shops = (dir: string) => (existsSync(join(dir, "commercial.report.json")) ? json<CommercialReport>(dir, "commercial.report.json") : null);
  const [oldShops, newShops] = [shops(live), shops(next)];
  if (oldShops && !newShops) add("stop", "The live data has office and shop sales, but the new data has none. Run npm run data:commercial.");
  if (newShops) {
    if (newShops.to !== after.to) add("stop", `Office and shop sales end in ${newShops.to}, but home sales end in ${after.to}.`);
    for (const warning of newShops.warnings) add("warn", `Offices and shops: ${warning}`);
    for (const kind of COMMERCIAL_KINDS) {
      const { counted, ready, offPlan, leftOut } = newShops.recent[kind];
      const text = `${n(counted)} ${kind} sales counted (${n(ready)} ready, ${n(offPlan)} off-plan) and ${n(Object.values(leftOut).reduce((sum, count) => sum + count, 0))} listed but not counted`;
      // One new month in twelve, so a year's count moves slowly. Few shops are sold, so the limits are wide.
      if (oldShops) limit(counted / oldShops.recent[kind].counted, [0.6, 0.8, 1.25, 1.6], `${text} (live: ${n(oldShops.recent[kind].counted)} counted).`);
      else add("info", `${text} (new on the site).`);
    }
  }
  const extras = (dir: string) => (existsSync(join(dir, "commercialExtras.json")) ? json<CommercialExtras>(dir, "commercialExtras.json") : null);
  const [oldExtras, newExtras] = [extras(live), extras(next)];
  if (oldExtras && !newExtras) add("stop", "The live data has service charges and projects for offices and shops, but the new data has none. Run npm run data:rents.");
  if (newExtras) for (const kind of COMMERCIAL_KINDS) {
    const count = (own: CommercialExtras | null) => [Object.keys(own?.charges[kind]?.buildings ?? {}).length, own?.completions[kind]?.sales ?? 0] as const;
    const [[charges, waiting], [oldCharges, oldWaiting]] = [count(newExtras), count(oldExtras)];
    add(charges < oldCharges * 0.85 || waiting < oldWaiting * 0.6 ? "stop" : "info", `${n(charges)} buildings with ${kind} service charges (live: ${n(oldCharges)}) and ${n(waiting)} off-plan ${kind} sales in unfinished projects (live: ${n(oldWaiting)}).`);
  }
  const arabic = json<{ areas: Record<string, string> }>(next, "arabicNames.json").areas;
  for (const area of after.areas.filter((name) => !before.areas.includes(name))) add(arabic[area] ? "info" : "warn", `New area: ${area}${arabic[area] ? ` (${arabic[area]})` : ", which has no Arabic name in the export"}.`);
  return findings;
}

/** A short Markdown report, with problems first. */
export function reportText(findings: Finding[], title: string): string {
  const section = (level: Finding["level"], heading: string) => {
    const list = findings.filter((finding) => finding.level === level);
    return list.length ? [`## ${heading}`, "", ...list.map((finding) => `- ${finding.text}`), ""] : [];
  };
  return [`# ${title}`, "", ...section("stop", "Problems: not safe to publish"), ...section("warn", "Please look at these"), ...section("info", "All figures")].join("\n");
}
