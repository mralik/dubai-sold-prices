import { expect, test } from "./visitor";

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

test("saves areas and buildings from the results", async ({ page }) => {
  await page.goto("/find#goal=live&home=apartment-1&budget=5000000&sort=choice");
  const save = page.getByRole("button", { name: /^Save / });
  await expect(page.getByRole("link", { name: "See your list" })).toHaveCount(0);
  await save.nth(0).click();
  await save.nth(1).click();
  await expect(save.nth(0)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Buildings", exact: true }).click();
  await expect(page.getByText(/^Buildings that fit: [1-9]/)).toBeVisible();
  await expect(save.nth(0)).toHaveAttribute("aria-pressed", "false");
  await save.nth(0).click();
  await page.getByRole("link", { name: "See your list" }).click();
  await expect(page.locator("main li")).toHaveCount(3);
});

test("a place saved from its own page is marked for the home it's shown with", async ({ page }) => {
  await page.goto("/areas/jvc");
  await expect(page.getByRole("heading", { name: "Most sold here: 1-bed apartments" })).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const jvc = page.getByRole("button", { name: "Save JVC", exact: true });
  for (const [search, pressed] of [["home=apartment-1", "true"], ["home=apartment-2", "false"], ["home=apartment-1&prices=off-plan", "false"]] as const) {
    await page.goto("about:blank");
    await page.goto(`/find#goal=live&budget=9000000&sort=choice&${search}`);
    await expect(jvc).toHaveAttribute("aria-pressed", pressed);
  }
  // Pressing it takes the place off the list.
  await page.goto("about:blank");
  await page.goto("/find#goal=live&budget=9000000&sort=choice&home=apartment-1");
  await jvc.click();
  await expect(jvc).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: "See your list" })).toHaveCount(0);
});

test("a saved place keeps the home searched for", async ({ page }) => {
  await page.goto("/find#goal=live&home=apartment-2&budget=9000000&sort=choice");
  const save = page.getByRole("button", { name: /^Save / });
  await save.nth(0).click();
  await save.nth(1).click();
  await page.getByRole("link", { name: "See your list" }).click();
  await expect(page.locator("main li").filter({ hasText: "2-bed apartments" })).toHaveCount(2);
  await page.getByRole("link", { name: "Compare saved areas" }).click();
  await expect(page).toHaveURL(/#areas=[a-z0-9,-]+&home=apartment-2/);
  await expect(page.locator("#compare-home")).toHaveValue("apartment-2");
  // The same area isn't marked as saved for another home.
  await page.goto("/find#goal=live&home=apartment-1&budget=9000000&sort=choice");
  await expect(save.first()).toBeVisible();
  await expect(page.locator('button[aria-label^="Save "][aria-pressed="true"]')).toHaveCount(0);
});

test("places saved while looking at off-plan homes are compared off-plan", async ({ page }) => {
  const save = page.getByRole("button", { name: /^Save / });
  const prices = page.getByRole("group", { name: "Ready or off-plan" });
  await page.goto("/find#goal=live&home=apartment-2&budget=9000000&sort=choice&prices=off-plan");
  await save.nth(0).click();
  await save.nth(1).click();
  // Undo puts a place back as it was saved.
  await page.getByRole("link", { name: "See your list" }).click();
  await page.getByRole("button", { name: /^Remove / }).first().click();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("link", { name: "Compare saved areas" }).click();
  await expect(page).toHaveURL(/#areas=[a-z0-9-]+,[a-z0-9-]+&home=apartment-2&prices=off-plan$/);
  await expect(page.locator("#compare-home")).toHaveValue("apartment-2");
  // Both are there to choose from, so off-plan isn't open only because ready prices are missing.
  await expect(prices.getByRole("button", { name: "Ready", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(prices.getByRole("button", { name: "Off-plan", exact: true })).toHaveAttribute("aria-pressed", "true");
  // The figures start with off-plan as well.
  await expect(page.locator("section[aria-labelledby=figures-heading] h3").first()).toHaveText("Off-plan price");
  // The same areas aren't marked as saved for ready homes.
  await page.goto("/find#goal=live&home=apartment-2&budget=9000000&sort=choice");
  await expect(save.first()).toBeVisible();
  await expect(page.locator('button[aria-label^="Save "][aria-pressed="true"]')).toHaveCount(0);
});

test("offers to try again when the buildings don't load", async ({ page }) => {
  await page.route("**/building-fits.json", (route) => route.abort());
  await page.goto("/find#goal=live&show=buildings");
  await expect(page.getByText("The buildings didn't load.")).toBeVisible();
  await page.unroute("**/building-fits.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/^Buildings that fit: /)).toBeVisible();
});

test("finds areas between two prices, loading the prices only then", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/find-prices.json")) loaded.push(request.url()); });
  await page.goto("/find#goal=live&home=apartment-1&budget=5000000&sort=choice");
  await expect(page.getByText(/^Areas that fit: [1-9]/)).toBeVisible();
  expect(loaded).toEqual([]);
  await page.getByLabel("Minimum price (optional)").fill("500K");
  await expect(page.getByText(/^Sold in your price range: /).first()).toBeVisible();
  await expect(page).toHaveURL(/min=500000/);
  await page.reload();
  await expect(page.getByText(/^Sold in your price range: /).first()).toBeVisible();
  // A minimum above the maximum shows an error, and no old results.
  await page.getByLabel("Minimum price (optional)").fill("6M");
  await expect(page.getByText("The minimum is higher than the maximum.")).toBeVisible();
  await expect(page.getByLabel("Minimum price (optional)")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("ol h3")).toHaveCount(0);
  // Purchase prices never carry over to rents.
  await page.getByRole("button", { name: "Rent a home" }).click();
  await expect(page.getByLabel("Minimum price (optional)")).toHaveCount(0);
  await expect(page).not.toHaveURL(/min=/);
});

test("says so when the prices don't load, and tries again", async ({ page }) => {
  await page.route("**/find-prices.json", (route) => route.abort(), { times: 1 });
  await page.goto("/find#goal=live&home=apartment-1&min=500000&budget=5000000");
  await expect(page.getByText("The prices didn't load.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/^Areas that fit: [1-9]/)).toBeVisible();
});

test("offers a way on when nothing is in the range", async ({ page }) => {
  await page.goto("/find#goal=live&home=apartment-1&min=900000000&budget=950000000");
  await expect(page.getByText(/^The records show no sales/)).toBeVisible();
  await page.getByRole("button", { name: "Remove the minimum" }).click();
  await expect(page.getByText(/^Areas that fit: [1-9]/)).toBeVisible();
});

test("a price range fits the narrowest phones, in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const path of ["/find", "/ar/find"]) for (const show of ["areas", "buildings"]) {
    await page.goto(`${path}?${show}#goal=live&home=apartment-1&min=1010000&budget=1990000&show=${show}`);
    await expect(page.locator("ol h3").first()).toBeVisible();
    // Too wide on the left isn't a scrollbar in Arabic, so the cards themselves are measured.
    const outside = await page.locator("ol > li").evaluateAll((cards) => cards.filter((card) => { const { left, right } = card.getBoundingClientRect(); return left < 0 || right > window.innerWidth; }).length);
    expect(outside).toBe(0);
  }
});
