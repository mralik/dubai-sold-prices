// Checks the live site against the build in dist/. Runs at the end of npm run cf:deploy.
//
//   npm run check:live
//
// A new version takes a while to reach all of Cloudflare, so it tries for up to
// two minutes, and passes once everything is right twice in a row. It only
// sees the Cloudflare location nearest to this computer.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { liveProblems, type Get } from "./liveChecks";

const LONGEST = 120_000;
const PAUSE = 5_000;

const domain = /"pattern":\s*"([^"]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
if (!domain) throw new Error("wrangler.jsonc has no domain to check.");
const get: Get = async (path) => {
  const response = await fetch(`https://${domain}${path}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "site-check" } });
  return { status: response.status, body: Buffer.from(await response.arrayBuffer()) };
};

const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);
let clean = 0;
let problems: string[] = [];
console.log(`Checking https://${domain} ...`);
while (clean < 2 && Date.now() - started < LONGEST) {
  if (clean || problems.length) await new Promise((next) => setTimeout(next, PAUSE));
  problems = await liveProblems(fileURLToPath(new URL("../dist/", import.meta.url)), get);
  clean = problems.length ? 0 : clean + 1;
  if (problems.length) console.log(`  after ${seconds()} s: ${problems.length} not right yet, such as ${problems[0]}`);
}
if (clean < 2) {
  console.error(`\nThe site was deployed, but it isn't right after ${seconds()} seconds:\n${problems.slice(0, 20).map((line) => `  ${line}`).join("\n") || "  It was only right once."}\n\nTry npm run check:live again in a few minutes. To go back to the last version: npx wrangler rollback`);
  process.exit(1);
}
console.log(`The live site matches this build: every script, style and example answer, the main pages, and the JVC figures (${seconds()} s).`);
