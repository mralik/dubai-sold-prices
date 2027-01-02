import type { Page } from "@playwright/test";
import { expect, test } from "./visitor";

// The client report's form and dialog, and what the browser prints.

const SALES = "/answer?q=1-bed+apartments+in+JVC";
const RENT = "/answer?q=2-bed+rent+in+Dubai+Marina";
const note = (page: Page) => page.getByLabel(/Note to the client/);
const openForm = async (page: Page, path: string) => {
  await page.goto(path);
  await page.getByRole("button", { name: "Create client report" }).click();
};
const preview = async (page: Page) => {
  await page.getByLabel(/Agent name/).fill("Sample Agent");
  await page.getByRole("button", { name: "Preview report" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

test("a note to one client is never in the next report", async ({ page }) => {
  await openForm(page, SALES);
  await page.getByLabel(/Agency/).fill("Sample Agency");
  await note(page).fill("Note for client A");
  await preview(page);
  await expect(page.getByRole("dialog")).toContainText("Note for client A");
  await page.keyboard.press("Escape");
  // Still there for the same answer, and gone with the next one.
  await expect(note(page)).toHaveValue("Note for client A");
  await page.getByRole("combobox").first().fill("2-bed rent in Dubai Marina");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/median yearly rent/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Create client report" }).click();
  await expect(note(page)).toHaveValue("");
  await openForm(page, RENT);
  await expect(note(page)).toHaveValue("");
  await expect(page.getByLabel(/Agency/)).toHaveValue("Sample Agency");
  await preview(page);
  await expect(page.getByRole("dialog")).not.toContainText("Note for client A");
});

test("changing a filter clears the note, and keeps the name", async ({ page }) => {
  await openForm(page, SALES);
  await preview(page);
  await page.keyboard.press("Escape");
  await page.getByLabel(/Agency/).fill("Sample Agency");
  await note(page).fill("Note for client A");
  await page.getByLabel("Bedrooms").selectOption("2");
  await expect(note(page)).toHaveValue("");
  await expect(page).toHaveURL(/beds=2/);
  await expect(page.getByLabel(/Agent name/)).toHaveValue("Sample Agent");
  await expect(page.getByLabel(/Agency/)).toHaveValue("Sample Agency");
  // Going back to the first answer doesn't bring it back.
  await note(page).fill("Note for client B");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(note(page)).toHaveValue("");
});

test("a note saved by an older visit is removed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dubai-sold-prices-agent", JSON.stringify({ name: "Sam", agency: "", note: "An old note" })));
  await openForm(page, SALES);
  await expect(page.getByLabel(/Agent name/)).toHaveValue("Sam");
  await expect(note(page)).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("dubai-sold-prices-agent"))).not.toContain("An old note");
});

test("the keyboard stays in the report, and returns to where it was", async ({ page }) => {
  await openForm(page, SALES);
  await preview(page);
  await expect(page.getByRole("dialog").getByRole("button", { name: "Close" })).toBeFocused();
  for (const key of ["Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", ...Array<string>(12).fill("Tab")]) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("#root"))), key).toBe(false);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Preview report" })).toBeFocused();
});

for (const path of [SALES, "/areas/jvc", "/ar/areas/jvc", "/about-data"]) test(`prints the page itself: ${path}`, async ({ page }) => {
  const response = await page.goto(path, { waitUntil: "networkidle" });
  // A mistyped address would test the "not found" page.
  expect(response?.status()).toBe(200);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("h1").first()).toBeVisible();
  // The source and the disclaimer stay. The footer's links don't.
  await expect(page.locator("footer").last().locator("p:visible")).toHaveCount(2);
  // White paper and dark letters, in the dark theme too.
  const colours = await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector("h1")!).color]);
  expect(colours).toEqual(["rgb(255, 255, 255)", "rgb(18, 24, 39)"]);
});

test("a report made on a phone prints full-width charts and a whole heading", async ({ page }) => {
  await openForm(page, SALES);
  await preview(page);
  const chart = page.locator(".report-chart .recharts-wrapper > .recharts-surface");
  await expect(chart).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await expect(chart).toHaveAttribute("width", "680");
  await page.emulateMedia({ media: "print" });
  const text = page.locator(".report-paper h2 + p", { hasText: "ten most recent" });
  expect(await text.evaluate((element) => [getComputedStyle(element).breakInside, getComputedStyle(element).breakAfter])).toEqual(["avoid", "avoid"]);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(chart).not.toHaveAttribute("width", "680");
});

test("a printed sale is never split between two pages", async ({ page }) => {
  await page.goto("/sales", { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  const sales = page.locator("li:has(> details)");
  await expect(sales.first()).toBeVisible();
  expect(await sales.evaluateAll((items) => items.filter((item) => getComputedStyle(item).breakInside !== "avoid").length)).toBe(0);
});

test("no price is cut off on paper", async ({ page }) => {
  await page.goto(SALES, { waitUntil: "networkidle" });
  // An A4 page inside its margins.
  await page.setViewportSize({ width: 703, height: 1000 });
  await page.emulateMedia({ media: "print" });
  const table = page.locator("main table").last();
  await expect(table).toBeVisible();
  const [right, edge] = await table.evaluate((element) => [Math.max(...[...element.querySelectorAll("td")].map((cell) => cell.getBoundingClientRect().left + cell.scrollWidth)), element.closest("section")!.getBoundingClientRect().right]);
  expect(right!).toBeLessThanOrEqual(edge! + 1);
});
