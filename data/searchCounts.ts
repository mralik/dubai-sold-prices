// Shows how many searches were answered, how many checked a price or rent, and how many reports were opened, by day.
//
//   npm run counts               the last 30 days on the live site
//   npm run counts -- --create   makes the table on the live database, or brings it up to date. The counts are kept
//   npm run counts -- --local    uses the local database instead

import { execFileSync } from "node:child_process";
import { COUNTS_SETUP, DAILY_LIMIT } from "../worker/searchCounts";

const place = process.argv.includes("--local") ? "--local" : "--remote";
const run = (sql: string) => {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "dubai-sold-prices", place, "--yes", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return (JSON.parse(out.slice(out.indexOf("["))) as { results: { day: string; answered: number; unanswered: number; checks: number; reports: number }[] }[])[0]!.results;
};

if (process.argv.includes("--create")) {
  run(COUNTS_SETUP);
  console.log("The table is ready.");
} else {
  const kind = (name: string) => `SUM(CASE WHEN kind = '${name}' THEN count ELSE 0 END)`;
  const rows = run(`SELECT day, ${kind("answered")} AS answered, ${kind("unanswered")} AS unanswered, ${kind("check")} AS checks, ${kind("report")} AS reports FROM search_counts GROUP BY day ORDER BY day DESC LIMIT 30`);
  if (rows.length === 0) console.log("Nothing has been counted yet.");
  else {
    console.table(rows.map(({ day, answered, unanswered, checks, reports }) => ({ day, searches: answered + unanswered, answered, "not answered": unanswered, "% answered": answered + unanswered ? Math.round((answered / (answered + unanswered)) * 100) : null, "price or rent checks": checks, "reports opened": reports })));
    if (rows.some((row) => Math.max(row.answered, row.unanswered, row.reports) >= DAILY_LIMIT)) console.log(`Counting stops at ${DAILY_LIMIT.toLocaleString("en-US")} of each kind a day, so a day at that number had more.`);
  }
}
