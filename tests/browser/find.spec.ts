import { expect, test } from "@playwright/test";

test("finds buildings for a budget, keeps the choice in the address, and opens one", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/building-fits.json")) loaded.push(request.url()); });
  await page.goto("/find#goal=live&home=apartment-1&budget=5000000&sort=choice");
  await expect(page.getByText(/^Areas that fit: \d+/)).toBeVisible();
  // The file is only for people who ask for buildings.
  expect(loaded).toEqual([]);
  await page.getByRole("button", { name: "Buildings", exact: true }).click();
  await expect(page.getByText(/^Buildings that fit: [1-9]/)).toBeVisible();
  await page.getByLabel("Area", { exact: true }).selectOption({ index: 1 });
  await expect(page).toHaveURL(/show=buildings&area=[a-z0-9-]+/);
  await page.reload();
  await expect(page.getByText(/^Buildings that fit: [1-9]/)).toBeVisible();
  await page.locator("ol h3 a").first().click();
  await expect(page).toHaveURL(/\/buildings\/[a-z0-9-]+/);
});

test("offers to try again when the buildings don't load", async ({ page }) => {
  await page.route("**/building-fits.json", (route) => route.abort());
  await page.goto("/find#goal=live&show=buildings");
  await expect(page.getByText("The buildings didn't load.")).toBeVisible();
  await page.unroute("**/building-fits.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/^Buildings that fit: /)).toBeVisible();
});
