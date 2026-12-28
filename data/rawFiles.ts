import { resolve } from "node:path";

const FILE_NAME = /^transactions_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})_\d+\.csv$/;

/** CSV parts from the latest data.dubai export in a file list. */
export function newestTransactionCsvs(fileNames: string[]): string[] {
  const matches = fileNames.flatMap((name) => {
    const match = FILE_NAME.exec(name);
    return match?.[1] ? [{ name, stamp: match[1] }] : [];
  });
  const newest = matches.map((file) => file.stamp).sort().at(-1);
  if (!newest) return [];
  return matches.filter((file) => file.stamp === newest).map((file) => file.name).sort();
}

/** One pattern that matches every part of the newest export. */
export function newestExportGlob(dir: string, fileNames: string[]): string {
  const stamp = FILE_NAME.exec(newestTransactionCsvs(fileNames)[0] ?? "")?.[1];
  if (!stamp) throw new Error("No transaction CSVs found in data/raw/.");
  return resolve(dir, `transactions_${stamp}_*.csv`);
}

const RENT_FILE = /^rent_contracts_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})_\d+\.csv$/;

/** Every part of the newest rent-contract export, or null when there is none. */
export function newestRentGlob(dir: string, fileNames: string[]): string | null {
  const stamp = fileNames.flatMap((name) => RENT_FILE.exec(name)?.[1] ?? []).sort().at(-1);
  return stamp ? resolve(dir, `rent_contracts_${stamp}_*.csv`) : null;
}

const PROJECT_FILE = /^projects_(\d{4}-\d{2}-\d{2})_\d{2}-\d{2}-\d{2}_\d+\.csv$/;

/** The newest project register and the day it was exported, or null when there is none. */
export function newestProjectsFile(dir: string, fileNames: string[]): { path: string; exportedOn: string } | null {
  const name = fileNames.filter((file) => PROJECT_FILE.test(file)).sort().at(-1);
  return name ? { path: resolve(dir, name), exportedOn: PROJECT_FILE.exec(name)![1]! } : null;
}

const CHARGES_FILE = /^oa_service_charges_(\d{4}-\d{2}-\d{2})_\d{2}-\d{2}-\d{2}_\d+\.csv$/;

/** The newest list of service charges and the day it was exported, or null when there is none. */
export function newestChargesFile(dir: string, fileNames: string[]): { path: string; exportedOn: string } | null {
  const name = fileNames.filter((file) => CHARGES_FILE.test(file)).sort().at(-1);
  return name ? { path: resolve(dir, name), exportedOn: CHARGES_FILE.exec(name)![1]! } : null;
}

const UNITS_FILE = /^units_((\d{4}-\d{2}-\d{2})_\d{2}-\d{2}-\d{2})_\d+\.csv$/;

/** Every part of the newest list of units, or none. */
export function newestUnitsCsvs(fileNames: string[]): string[] {
  const stamp = fileNames.flatMap((name) => UNITS_FILE.exec(name)?.[1] ?? []).sort().at(-1);
  return stamp ? fileNames.filter((name) => UNITS_FILE.exec(name)?.[1] === stamp).sort() : [];
}

/** One pattern for the newest list of units and the day it was exported, or null when there is none. */
export function newestUnitsGlob(dir: string, fileNames: string[]): { path: string; exportedOn: string } | null {
  const match = UNITS_FILE.exec(newestUnitsCsvs(fileNames)[0] ?? "");
  return match ? { path: resolve(dir, `units_${match[1]}_*.csv`), exportedOn: match[2]! } : null;
}

const BUILDINGS_FILE = /^buildings_(\d{4}-\d{2}-\d{2})_\d{2}-\d{2}-\d{2}_\d+\.csv$/;

/** The newest list of buildings and the day it was exported, or null when there is none. */
export function newestBuildingsFile(dir: string, fileNames: string[]): { path: string; exportedOn: string } | null {
  const name = fileNames.filter((file) => BUILDINGS_FILE.test(file)).sort().at(-1);
  return name ? { path: resolve(dir, name), exportedOn: BUILDINGS_FILE.exec(name)![1]! } : null;
}
