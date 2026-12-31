// Builds the office and shop files from the newest official export:
//   data/processed/commercial.json          every office and shop sale since 2015 (see server/commercial.ts)
//   data/processed/commercial.report.json   what was read, left out and why
//
//   npm run data:commercial          (npm run data:update runs this too)

import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { COMMERCIAL_KINDS, packCommercial } from "../server/commercial";
import { emptyMonths, importCommercial, REJECTIONS, type Rejection } from "./commercialImporter";
import { HISTORY_FROM } from "./history";
import { newestExportGlob } from "./rawFiles";

const n = (value: number) => value.toLocaleString("en-US");

export async function buildCommercialFiles(): Promise<void> {
  const dir = resolve("data/raw");
  // The same months as the homes, so the whole site covers one period.
  const { from, to } = JSON.parse(await readFile(resolve("data/processed/sales.parquet.meta.json"), "utf8")) as { from: string; to: string };
  const range = { from, to, historyFrom: HISTORY_FROM };
  const { sales, arabic, report } = await importCommercial(newestExportGlob(dir, await readdir(dir)), range);
  // Stops before anything is written, so neither the monthly update nor a build can go on.
  const empty = emptyMonths(sales, `${HISTORY_FROM}-01`, to);
  if (empty.length) throw new Error(`No sales in ${empty.join(", ")}. Part of the export is probably missing, or an official name changed (see server/propertyClassification.ts). Nothing was saved.`);
  const save = async (name: string, data: string) => {
    const out = resolve("data/processed", name);
    await writeFile(`${out}.tmp`, data, "utf8");
    await rename(`${out}.tmp`, out);
  };
  await save("commercial.json", JSON.stringify(packCommercial({ ...range, arabic, sales })));
  await save("commercial.report.json", `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Read ${n(report.read)} office and shop records since ${report.historyFrom} and kept ${n(report.kept)} sales. Not used: ${Object.entries(report.rejected).map(([reason, count]) => `${n(count)} (${REJECTIONS[reason as Rejection].toLowerCase()})`).join(", ") || "none"}.`);
  for (const kind of COMMERCIAL_KINDS) {
    const { counted, ready, offPlan, leftOut } = report.recent[kind];
    console.log(`${kind === "office" ? "Offices" : "Shops"}, ${from} to ${to}: ${n(counted)} sales counted, ${n(ready)} ready and ${n(offPlan)} off-plan. Listed but not counted: ${Object.entries(leftOut).map(([reason, count]) => `${count} ${reason}`).join(", ") || "none"}.`);
  }
  for (const warning of report.warnings) console.warn(`Warning: ${warning}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildCommercialFiles().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
