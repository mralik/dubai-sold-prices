// Publishes a month that npm run data:monthly has built and checked.
//
//   npm run data:publish               shows what would happen; changes nothing
//   npm run data:publish -- --confirm  loads the live database, deploys the site and checks it
//   npm run data:publish -- --local    loads the local database instead, to try it
//
// It can be run again after a failure: it looks at what the database holds and carries on from there.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { D1, fingerprint, LIVE, PROCESSED, READY, replaceFolder, type Ready, type Totals } from "./liveCopy";

const DATABASE = "dubai-sold-prices";
const local = process.argv.includes("--local");
const confirmed = process.argv.includes("--confirm");
const place = local ? "--local" : "--remote";

function fail(message: string): never {
  console.error(`\n${message}`);
  process.exit(1);
}

function query(sql: string): Record<string, unknown> {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", DATABASE, place, "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return (JSON.parse(out.slice(out.indexOf("["))) as { results: Record<string, unknown>[] }[])[0]!.results[0]!;
}
const load = (file: string) => {
  console.log(`Loading ${file}...`);
  execFileSync("npx", ["wrangler", "d1", "execute", DATABASE, place, "--yes", `--file=${join(D1, file)}`], { stdio: ["ignore", "ignore", "inherit"] });
};
const salesNow = (): Totals => {
  const row = query("SELECT COUNT(*) AS sales, MIN(instance_date) AS first, MAX(instance_date) AS last, SUM(price_aed) AS value FROM sales");
  return { sales: Number(row.sales), first: String(row.first), last: String(row.last), value: Number(row.value) };
};
const same = (a: Totals, b: Totals) => a.sales === b.sales && a.first === b.first && a.last === b.last && a.value === b.value;
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

if (!existsSync(READY)) fail("No month is ready. Run npm run data:monthly first.");
const ready = JSON.parse(readFileSync(READY, "utf8")) as Ready;
if (fingerprint() !== ready.hash) fail("The files changed after they were checked. Run npm run data:monthly again.");
if (!local) {
  // Deploying also publishes the code in this folder, so it must be the finished code.
  if (git("branch", "--show-current") !== "main") fail("Switch to the main branch first. Publishing also deploys the code in this folder.");
  if (git("status", "--porcelain")) fail("There are uncommitted changes. Commit or remove them first, because publishing also deploys the code in this folder.");
}

const now = salesNow();
// With the same totals before and after, only names or other details changed, so the database can't show whether they're in.
// Loading them again is safe: each changed sale is replaced.
const unclear = same(ready.live, ready.next);
const loaded = same(now, ready.next) && !unclear;
if (!loaded && !same(now, ready.live)) {
  fail(`The ${local ? "local" : "live"} database doesn't hold the data this update was made from, so nothing was changed.\n  Expected ${ready.live.sales} sales, ${ready.live.first} to ${ready.live.last}\n  Found    ${now.sales} sales, ${now.first} to ${now.last}`);
}
console.log(`${local ? "Local" : "Live"} database: ${now.sales.toLocaleString("en-US")} sales, ${now.first} to ${now.last}${loaded ? " (the new sales are already loaded)" : unclear ? " (the totals stay the same, so changed sales are loaded again)" : ""}.`);
console.log(`This update: ${ready.next.sales.toLocaleString("en-US")} sales, ${ready.next.first} to ${ready.next.last}, about ${ready.rowsWritten.toLocaleString("en-US")} rows written.`);
if (!local && !confirmed) {
  console.log("\nNothing was changed. To load the live database and deploy the site:\n  npm run data:publish -- --confirm");
  process.exit(0);
}

if (!loaded && statSync(join(D1, "update.sql")).size > 0) {
  load("update.sql");
  if (!same(salesNow(), ready.next)) fail("The sales table doesn't match the checked data. The site was not deployed.");
}
load("2-history.sql");
load("3-buildings.sql");
if (ready.tables.rent_figures) load("4-rents.sql");
const counts = query(`SELECT (SELECT COUNT(*) FROM price_history) + (SELECT COUNT(*) FROM building_sales) AS history, (SELECT COUNT(*) FROM ${ready.tables.rent_figures ? "rent_figures" : "(SELECT 1 WHERE 0)"}) AS rents`);
if (Number(counts.history) !== ready.tables.price_history! + ready.tables.buildings! || Number(counts.rents) !== ready.tables.rent_figures) fail("The history, building or rent tables don't match the checked data. The site was not deployed.");
console.log("The database matches the checked data.");
if (local) process.exit(0);

// Not cf:deploy: its check of the live site comes last here, once the local copy is up to date.
execFileSync("npm", ["run", "-s", "cf:build"], { stdio: "inherit" });
execFileSync("npx", ["wrangler", "deploy"], { stdio: "inherit" });
const domain = /"pattern":\s*"([^"]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
let shown = "";
for (let attempt = 0; domain && attempt < 10 && shown !== ready.to; attempt++) {
  if (attempt) await new Promise((next) => setTimeout(next, 3000));
  shown = await fetch(`https://${domain}/api/meta?check=${Date.now()}`).then((response) => response.json()).then((meta) => String((meta as { dataTo?: string }).dataTo), () => "");
}
// The database and the site are both on the new data now, whatever the check says.
replaceFolder(PROCESSED, LIVE);
rmSync(READY);
if (domain && shown !== ready.to) fail(`Deployed, but https://${domain} doesn't show data to ${ready.to} yet (it says ${shown || "nothing"}). Check the site.`);
if (domain) execFileSync("npm", ["run", "-s", "check:live"], { stdio: "inherit" });
console.log(`\nPublished. ${domain ? `https://${domain}` : "The site"} now has data to ${ready.to}.`);
