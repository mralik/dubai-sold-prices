import { describe, expect, it } from "vitest";
import { lastFullMonth, newestTransactionCsvs } from "../data/rawFiles";

describe("data update", () => {
  it("imports only the newest CSV export", () => {
    expect(newestTransactionCsvs([
      "transactions_2026-10-01_09-00-00_0001.csv",
      "transactions_2026-11-20_17-50-42_0002.csv",
      "transactions_2026-11-20_17-50-42_0001.csv",
      "notes.txt",
    ])).toEqual([
      "transactions_2026-11-20_17-50-42_0001.csv",
      "transactions_2026-11-20_17-50-42_0002.csv",
    ]);
  });
});
describe("the last full month of an export", () => {
  it.each([
    // Made on the last day: the rest of that day is missing.
    ["2026-12-31", "transactions_2026-12-31_09-00-00_*.csv", "2026-11"],
    ["2026-12-31", "transactions_2027-01-02_09-00-00_*.csv", "2026-12"],
    ["2027-01-05", "transactions_2027-01-06_09-00-00_*.csv", "2026-12"],
    ["2026-12-25", "transactions_2026-12-28_13-52-17_*.csv", "2026-11"],
    // Made in January, but its sales stop before the month ended.
    ["2026-12-25", "transactions_2027-01-02_09-00-00_*.csv", "2026-11"],
    ["2026-09-30", "other.csv", "2026-09"],
  ])("newest sale %s in %s: %s", (latest, file, month) => expect(lastFullMonth(latest, file)).toBe(month));
});
