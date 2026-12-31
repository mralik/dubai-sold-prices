// Stops a build that would publish an unfinished page or a folder on the computer that built it.
//
//   tsx data/checkDist.ts     (after vite build, and again after the ready-made pages are written)

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FIRST_REPORT } from "../server/thresholds";
import { checkFile } from "./renderPage";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const files = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((file) => /\.(?:html|js|css|xml|json|txt)$/.test(file));
if (!files.includes("index.html")) throw new Error("dist/ has no index.html. Build the site first.");
// Reports before the first public one are only for trying the page (see server/reports.ts).
const early = files.flatMap((file) => {
  const [, month, year] = /^reports[/\\]([a-z]+)-(\d{4})\.html$/.exec(file) ?? [];
  return month && new Date(`1 ${month} ${year} UTC`) < new Date(`${FIRST_REPORT}-01`) ? [`${month} ${year}`] : [];
});
if (early.length) throw new Error(`This build has test reports (${early.join(", ")}), so it can't go live. Build again without REPORTS_FROM.`);
for (const file of files) checkFile(readFileSync(`${dist}${file}`, "utf8"), file);
console.log(`Checked ${files.length} files in dist/: no unfinished parts and no local folders.`);
