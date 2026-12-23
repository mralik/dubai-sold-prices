import { describe, expect, it } from "vitest";
import { demoPlan } from "../server/demoPlanner";

// Sample data runs from January 2024 to October 2026.
describe("built-in reader: periods", () => {
  it.each([
    ["JVC in Q2 2026", "2026-04", "2026-06"],
    ["JVC in the fourth quarter of 2025", "2025-10", "2025-12"],
    ["JVC in the first half of 2025", "2025-01", "2025-06"],
    ["JVC in H2 2025", "2025-07", "2025-12"],
    ["JVC between March and June 2025", "2025-03", "2025-06"],
    ["JVC from November 2025 to February 2026", "2025-11", "2026-02"],
    ["JVC from November to February 2026", "2025-11", "2026-02"],
    ["JVC in the last six months", "2026-05", "2026-10"],
    ["JVC over the past year", "2025-11", "2026-10"],
    ["JVC last year", "2025-01", "2025-12"],
  ])("%s", (question, dateFrom, dateTo) => {
    expect(demoPlan(question)).toMatchObject({ status: "ok", dateFrom, dateTo });
  });
});

describe("built-in reader: off-plan and ready", () => {
  it.each([
    ["1-beds in JVC, not off-plan", "ready"],
    ["JVC excluding off-plan", "ready"],
    ["JVC homes that are not ready", "off-plan"],
    ["completed apartments in JVC", "ready"],
    ["completed sales in JVC", "any"],
    ["off-plan and ready apartments in JVC", "any"],
  ])("%s", (question, registration) => {
    expect(demoPlan(question).registration).toBe(registration);
  });
});

describe("built-in reader: questions sales data can't answer", () => {
  it.each([
    "What will a JVC studio be worth in 2028?",
    "How much are service charges in Downtown?",
    "Who bought the most apartments in Palm Jumeirah?",
    "What's the weather in Dubai Marina?",
  ])("%s", (question) => {
    expect(demoPlan(question).status).toBe("unsupported");
  });
});
