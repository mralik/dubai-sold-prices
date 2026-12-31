import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildArabicNames } from "./arabicNames";
import { buildCommercialFiles } from "./commercial";
import { buildHistoryFile } from "./history";
import { importDldCsv } from "./importer";
import { buildRentFiles } from "./rents";
import { newestExportGlob, newestTransactionCsvs } from "./rawFiles";

async function main(): Promise<void> {
  const dir = resolve("data/raw");
  const files = newestTransactionCsvs(await readdir(dir));
  const input = newestExportGlob(dir, files);
  console.log(`Importing ${files.join(", ")}`);
  const result = await importDldCsv(input, resolve("data/processed/sales.parquet"));
  console.log(`Imported ${result.kept.toLocaleString("en-US")} sales, ${result.from} to ${result.to}. Latest included ${result.latestIncludedDate}.`);
  const counts = Object.values(result.keptByMonth);
  const average = counts.reduce((sum, count) => sum + count, 0) / Math.max(1, counts.length);
  const lowMonths = Object.entries(result.keptByMonth).filter(([, count]) => count < average * 0.7);
  if (lowMonths.length) console.warn(`Warning: months below 70% of the average (${Math.round(average)}): ${lowMonths.map(([month, count]) => `${month} (${count})`).join(", ")}`);
  await buildHistoryFile(input);
  await buildArabicNames();
  await buildCommercialFiles();
  // Yields use the sales too, so they are worked out again after every sales import.
  await buildRentFiles();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
