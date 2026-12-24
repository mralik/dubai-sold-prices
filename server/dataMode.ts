import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type DataMode = "sample" | "dld";

export interface DldMetadata {
  sourceLabel: string;
  attribution: string;
  dateFrom: string;
  dateTo: string;
  latestDate: string;
  latestIncludedDate?: string;
  keptByMonth?: Record<string, number>;
  areas: string[];
  kept: number;
  /** First year of the yearly price history. Missing until data/history.ts has run. */
  historyFrom?: string;
  /** Rent coverage. Missing until data/rents.ts has run. */
  rents?: RentCoverage;
}

export interface RentCoverage {
  /** First year of the yearly rents. */
  from: string;
  /** The 12 months that rents and yields cover by default, YYYY-MM. */
  windowFrom: string;
  windowTo: string;
  /** Areas with rent contracts but no home sales in the monthly data, such as Al Karama. */
  rentOnlyAreas: string[];
}

/** The Cloudflare Worker has no file system, so it sets the metadata here first (worker/setup.ts). */
const injected = (globalThis as { __DLD_METADATA__?: DldMetadata }).__DLD_METADATA__;

export const DATA_MODE: DataMode = process.env.DATA_MODE === "dld" ? "dld" : "sample";
export const DLD_PARQUET_PATH = injected ? "" : fileURLToPath(new URL("../data/processed/sales.parquet", import.meta.url));

function readDldMetadata(): DldMetadata {
  if (injected) return injected;
  const metadataUrl = new URL("../data/processed/sales.parquet.meta.json", import.meta.url);
  if (!existsSync(DLD_PARQUET_PATH) || !existsSync(metadataUrl)) {
    throw new Error("DATA_MODE=dld requires data/processed/sales.parquet. Run npm run data:import first.");
  }
  return JSON.parse(readFileSync(metadataUrl, "utf8")) as DldMetadata;
}

export const DLD_METADATA = DATA_MODE === "dld" ? readDldMetadata() : null;

export const DATA_INFO = DATA_MODE === "dld" && DLD_METADATA ? {
  mode: DATA_MODE,
  from: DLD_METADATA.dateFrom.slice(0, 7),
  to: DLD_METADATA.dateTo.slice(0, 7),
  latestTransactionDate: DLD_METADATA.latestIncludedDate ?? DLD_METADATA.dateTo,
  sourceLabel: DLD_METADATA.sourceLabel,
  attribution: DLD_METADATA.attribution,
  sampleData: false,
  historyFrom: DLD_METADATA.historyFrom ?? null,
  rents: (DLD_METADATA.rents ?? null) as RentCoverage | null,
} as const : {
  mode: "sample" as const,
  from: "2024-01",
  to: "2026-10",
  latestTransactionDate: "2026-10-31",
  sourceLabel: "Sample data",
  attribution: "Synthetic data for demonstration only. Not affiliated with Dubai Land Department.",
  sampleData: true,
  historyFrom: "2024",
  rents: { from: "2024", windowFrom: "2025-11", windowTo: "2026-10", rentOnlyAreas: [] } as RentCoverage | null,
} as const;

