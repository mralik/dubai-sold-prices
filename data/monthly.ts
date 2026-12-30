// The monthly update: builds the newest export from data/raw/, checks it against the live data and
// prepares the files for the live site. It never changes the live site (see data/publish.ts).
//
//   npm run data:monthly             build and check
//   npm run data:monthly -- --rebuild   build again from the same files, after a rule changed
//   npm run data:monthly -- --undo   put the live data back in data/processed/

import { namingNotes, unnamedTowers } from "./buildingGroups";
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { compareWithLive, missingParts, otherFiles, reportText, type Finding, type SalesMeta } from "./monthlyChecks";
import { writeBuildingSql } from "./d1Buildings";
import { diffImports } from "./d1Diff";
import { writeHistorySql } from "./d1History";
import { writeRentSql } from "./d1Rents";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { D1, fingerprint, LIVE, PROCESSED, READY, replaceFolder, type Ready, type Totals } from "./liveCopy";
import { newestRentGlob, newestTransactionCsvs, newestUnitsCsvs } from "./rawFiles";

/** D1's free plan allows 100,000 written rows a day. */
const MAX_WRITES = 95_000;
const REPORT = resolve("data/monthly-report.md");
const LOG = join(D1, "monthly.log");

class Stop extends Error {}
let building = false;

const started = Date.now();
const say = (text: string) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(3)}s] ${text}`);

function run(label: string, command: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((done, fail) => {
    const log = createWriteStream(LOG, { flags: "a" });
    let tail = "";
    log.write(`\n===== ${label}\n`);
    const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const keep = (chunk: Buffer) => { log.write(chunk); tail = (tail + chunk.toString()).slice(-3000); };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", fail);
    child.on("close", (code) => {
      log.end();
      if (code === 0) { say(`${label}: done`); done(); } else fail(new Stop(`${label} failed. The last lines were:\n${tail.trim().split("\n").slice(-25).join("\n")}`));
    });
  });
}

const salesMeta = (dir: string) => JSON.parse(readFileSync(join(dir, "sales.parquet.meta.json"), "utf8")) as SalesMeta;

const totals = (dir: string): Promise<Totals> => withDuckDb(async (db) => {
  const [row] = await rows(db, `SELECT count(*) AS sales, min(instance_date)::VARCHAR AS first, max(instance_date)::VARCHAR AS last, sum(price_aed)::DOUBLE AS value FROM read_parquet(${sqlString(join(dir, "sales.parquet"))})`);
  return { sales: Number(row!.sales), first: String(row!.first), last: String(row!.last), value: Number(row!.value) };
});

/** Looks at the files before the slow work, and returns false when there is nothing newer than the live data. */
function checkRawFiles(): boolean {
  const raw = resolve("data/raw");
  const names = existsSync(raw) ? readdirSync(raw) : [];
  const sized = (list: string[]) => list.map((name) => ({ name, size: statSync(join(raw, name)).size }));
  const sales = newestTransactionCsvs(names);
  if (!sales.length) throw new Stop("No transactions_*.csv files in data/raw/. Download them from https://data.dubai/en/l/470061");
  const rentStamp = /rent_contracts_(.+)_\*\.csv$/.exec(newestRentGlob(raw, names) ?? "")?.[1];
  const rents = rentStamp ? names.filter((name) => name.startsWith(`rent_contracts_${rentStamp}_`)) : [];
  const others = otherFiles(names, LIVE);
  const problems = [...missingParts(sized(sales)), ...missingParts(sized(rents)), ...missingParts(sized(newestUnitsCsvs(names))), ...others.problems];
  if (problems.length) throw new Stop(problems.join("\n"));
  say(`Newest files: ${sales.length} for sales (${sales[0]!.slice(13, 23)}), ${rents.length} for rents (${rentStamp?.slice(0, 10) ?? "none"}), ${others.found}.`);

  // An export made in a month can complete the month before it at the latest, or its own on its last day.
  const live = salesMeta(LIVE);
  const [year, month] = sales[0]!.slice(13, 20).split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate() === Number(sales[0]!.slice(21, 23));
  const complete = new Date(Date.UTC(year, month - (lastDay ? 1 : 2), 1)).toISOString().slice(0, 7);
  const rentMeta = join(LIVE, "rents.parquet.meta.json");
  const liveRents = existsSync(rentMeta) ? (JSON.parse(readFileSync(rentMeta, "utf8")) as { exportedOn: string }).exportedOn : "";
  return complete > live.to || (rentStamp?.slice(0, 10) ?? "") > liveRents || others.newer;
}

/** Every official name behind a nickname. */
function nicknamePlaces(): string[] {
  const read = (file: string) => JSON.parse(readFileSync(resolve("server", file), "utf8")) as Record<string, { values: string[]; projects?: string[] }>;
  return [...Object.keys(read("areaAliases.json")), ...Object.values(read("communityAliases.json")).flatMap((entry) => [...entry.values, ...(entry.projects ?? [])])];
}

async function build(): Promise<void> {
  const findings: Finding[] = [];
  const save = (title: string) => writeFileSync(REPORT, reportText(findings, title));
  await run("Import sales, history, buildings, Arabic names and rents", "npx", ["tsx", "data/update.ts"]);

  findings.push(...await compareWithLive(LIVE, PROCESSED, nicknamePlaces()));
  for (const text of namingNotes(await unnamedTowers(join(PROCESSED, "sales.history.parquet")))) findings.push({ level: "warn", text });
  const { from, to } = salesMeta(PROCESSED);
  const changes = await diffImports(join(LIVE, "sales.parquet"), join(PROCESSED, "sales.parquet"), join(D1, "update.sql"));
  const tables = { price_history: writeHistorySql(), buildings: writeBuildingSql(), rent_figures: writeRentSql() ?? 0 };
  // Those three tables are replaced whole: every old row is deleted and every new one is written.
  const rowsWritten = changes.writes + 2 * (tables.price_history + tables.buildings + tables.rent_figures);
  findings.push({ level: rowsWritten > MAX_WRITES ? "stop" : "info", text: `Publishing writes about ${rowsWritten.toLocaleString("en-US")} rows to the live database (the free plan allows 100,000 a day): ${(changes.windowDelete?.rows ?? 0).toLocaleString("en-US")} sales leave the 12 months, ${changes.inserts.toLocaleString("en-US")} are added, and the ready-made tables are replaced.` });
  save(`Monthly update to ${to}`);
  if (findings.some((finding) => finding.level === "stop")) throw new Stop(`The new data looks wrong:\n${findings.filter((finding) => finding.level === "stop").map((finding) => `  - ${finding.text}`).join("\n")}`);
  say("Compared with the live data: no serious problems");

  await Promise.all([
    run("Check the answers against the raw files", "npm", ["run", "-s", "data:validate"]),
    run("Tests", "npm", ["test"]),
  ]);
  await run("Build the website", "npm", ["run", "-s", "cf:build"]);
  await run("Check the Worker", "npm", ["run", "-s", "cf:typecheck"]);

  const ready: Ready = { from, to, live: await totals(LIVE), next: await totals(PROCESSED), rowsWritten, tables: { sales: 0, price_history: tables.price_history, buildings: tables.buildings, rent_figures: tables.rent_figures }, hash: fingerprint() };
  ready.tables.sales = ready.next.sales;
  writeFileSync(READY, `${JSON.stringify(ready, null, 2)}\n`);

  const warnings = findings.filter((finding) => finding.level === "warn");
  console.log(`\nReady: ${from} to ${to}. The live site has not changed.`);
  if (warnings.length) console.log(`\nPlease look at these first:\n${warnings.map((finding) => `  - ${finding.text}`).join("\n")}`);
  console.log("\nFull report: data/monthly-report.md\nTo see what publishing does: npm run data:publish\n");
}

async function main(): Promise<void> {
  mkdirSync(D1, { recursive: true });
  if (process.argv.includes("--undo")) {
    if (!existsSync(LIVE)) throw new Stop("There is no copy of the live data to go back to.");
    rmSync(READY, { force: true });
    replaceFolder(LIVE, PROCESSED);
    say("data/processed/ holds the live data again.");
    return;
  }
  if (!existsSync(LIVE)) {
    if (!existsSync(join(PROCESSED, "sales.parquet"))) throw new Stop("There is no data to compare with yet. Run npm run data:update for the first import.");
    // Publishing checks this against the live database, so a wrong guess can't get through.
    replaceFolder(PROCESSED, LIVE);
    say("First run: kept a copy of the current data as the live data.");
  }
  // A changed rule needs new figures from the same files.
  if (!checkRawFiles() && !process.argv.includes("--rebuild")) {
    console.log(`\nNothing new: the files in data/raw/ are no newer than the live data (${salesMeta(LIVE).to}).`);
    return;
  }
  rmSync(READY, { force: true });
  writeFileSync(LOG, "");
  building = true;
  try {
    await build();
  } catch (error) {
    rmSync(READY, { force: true });
    replaceFolder(LIVE, PROCESSED);
    say("Put the live data back in data/processed/. The live site has not changed.");
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error(`\n${error instanceof Stop ? error.message : error instanceof Error ? error.stack : error}`);
  if (building) console.error("Full log: data/d1/monthly.log");
  process.exitCode = 1;
});
