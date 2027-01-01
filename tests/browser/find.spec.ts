import type { Page } from "@playwright/test";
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

const kinds = (page: Page) => page.locator("main nav a.tap.rounded-full");
for (const language of ["", "/ar"]) test(`${language}/find finds areas for an office, and opens the same sales`, async ({ page }) => {
  await page.goto(`${language}/find#kind=offices&budget=3000000&status=ready`);
  const status = page.locator("#matches-heading [role=status]"), card = page.locator("ol > li").first();
  await expect(status).toContainText(/\d/);
  await expect(kinds(page).nth(1)).toHaveAttribute("aria-current", "page");
  const count = /[\d,]+/.exec(await card.locator("p", { has: page.locator("svg") }).first().innerText())![0];
  await card.locator('a[href*="/commercial/sales#"]').last().click();
  await expect(page).toHaveURL(/\/commercial\/sales#area=[a-z0-9-]+&status=ready&price-to=3000000$/);
  await expect(page.locator("#sales-heading [role=status]")).toContainText(count);
  await page.goBack();
  await expect(page).toHaveURL(/\/find#kind=offices&budget=3000000&status=ready$/);
  await expect(status).toContainText(/\d/);
});

test("switches between homes, offices and shops, with Back, Forward and a reload", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (request) => { if (/commercial-.*\.json$/.test(request.url())) loaded.push(request.url().replace(/.*commercial-/, "")); });
  await page.goto("/find#goal=live&home=apartment-1&budget=2000000&sort=price");
  const homes = page.getByText(/^Areas that fit: \d+/), sales = page.getByText(/^Matching sales: \d/);
  await expect(homes).toBeVisible();
  const before = await homes.innerText();
  // The sales of offices and shops are only for people who ask for them.
  expect(loaded).toEqual([]);
  await kinds(page).nth(1).click();
  await expect(page).toHaveURL(/\/find#kind=offices&budget=2000000&status=ready$/);
  await expect(sales).toBeVisible();
  await expect(kinds(page).nth(1)).toBeFocused();
  await expect(page.getByLabel("Bedrooms")).toHaveCount(0);
  await page.getByRole("button", { name: "Largest size" }).click();
  await kinds(page).nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/find#kind=shops&budget=2000000&status=ready&sort=space$/);
  await expect(sales).toBeVisible();
  await page.goBack();
  await expect(kinds(page).nth(1)).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(homes).toHaveText(before);
  await expect(page).toHaveURL(/#goal=live&home=apartment-1&budget=2000000&sort=price$/);
  await page.goForward();
  await expect(kinds(page).nth(1)).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(page).toHaveURL(/\/find#kind=offices&budget=2000000&status=ready&sort=space$/);
  await expect(sales).toBeVisible();
});

test("a yearly rent never becomes a price, and is still there afterwards", async ({ page }) => {
  await page.goto("/find#goal=rent&home=apartment-1&budget=90000&sort=choice");
  await expect(page.getByText(/^Areas that fit: \d+/)).toBeVisible();
  await kinds(page).nth(1).click();
  await expect(page).toHaveURL(/\/find#kind=offices&status=ready$/);
  await page.getByLabel("Highest price (AED)").fill("2m");
  await expect(page).toHaveURL(/budget=2000000/);
  await kinds(page).nth(0).click();
  await expect(page).toHaveURL(/#goal=rent&home=apartment-1&budget=90000&sort=choice$/);
});

test("offices show nothing for an amount that can't be read, and put limits in order", async ({ page }) => {
  await page.goto("/find#kind=offices&budget=2000000&status=any");
  const status = page.locator("#matches-heading [role=status]"), most = page.getByLabel("Highest price (AED)"), least = page.getByLabel("Lowest price (AED)");
  await expect(status).toContainText(/Matching sales: \d/);
  await expect(page.locator("section[aria-labelledby=matches-heading] h3")).toContainText([/^Ready/, /^Off-plan/]);
  await most.fill("3MM");
  await most.press("Enter");
  await expect(status).toContainText("Waiting for a correct amount");
  await expect(page.locator("section[aria-labelledby=matches-heading] ol")).toHaveCount(0);
  await most.fill("1m");
  await least.fill("4m");
  await least.press("Enter");
  await expect(page).toHaveURL(/min=1000000&budget=4000000/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/find#kind=offices&status=ready$/);
  await expect(most).toHaveValue("");
});

test("offers to try again when the offices don't load", async ({ page }) => {
  await page.route("**/commercial-offices-all.json", (route) => route.abort());
  await page.goto("/find#kind=offices&status=ready");
  await expect(page.getByText("The sales couldn't be loaded.", { exact: false })).toBeVisible();
  await page.unroute("**/commercial-offices-all.json");
  await page.getByRole("button", { name: /Try again|Retry/ }).click();
  await expect(page.getByText(/^Matching sales: \d/)).toBeVisible();
});

for (const [path, kind] of [["/commercial/sales", "#kind=shops&status=off-plan"], ["/find#kind=offices&status=ready", "#kind=shops&status=off-plan"]] as const) test(`a choice made right after switching on ${path.split("#")[0]} isn't lost`, async ({ page }) => {
  await page.goto(path);
  await expect(page.getByText(/^Matching sales: \d/)).toBeVisible();
  // Both in one go, before the browser has said that the address changed.
  await page.evaluate(async () => {
    document.querySelectorAll<HTMLElement>("main nav a.tap.rounded-full")[2]!.click();
    await Promise.resolve();
    const select = [...document.querySelectorAll("select")].find((item) => [...item.options].some(({ value }) => value === "off-plan"));
    if (select) { select.value = "off-plan"; select.dispatchEvent(new Event("change", { bubbles: true })); }
    else [...document.querySelectorAll<HTMLElement>("main button[aria-pressed]")].find((item) => item.textContent === "Off-plan")!.click();
  });
  await expect(page).toHaveURL(new RegExp(`${kind}$`));
  await expect(page.getByText(/^Matching sales: \d/)).toBeVisible();
});

/** The local server draws nothing ahead of time, so this opens the page as the live site has it, ready-made, and holds back its code. */
async function openSlowly(page: Page, from: string): Promise<() => void> {
  const path = from.split("#")[0]!;
  await page.goto(path);
  await expect(kinds(page)).toHaveCount(3);
  const ready = await page.locator("#root").innerHTML();
  await page.goto("about:blank");
  let load!: () => void;
  const loading = new Promise<void>((resolve) => { load = resolve; });
  await page.route("**/src/main.tsx*", async (route) => { await loading; await route.continue(); });
  await page.route((url) => url.pathname === path, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('<div id="root"></div>', () => `<div id="root">${ready}</div>`) });
  });
  await page.goto(from, { waitUntil: "commit" });
  return load;
}

for (const [from, pick, to, filters] of [
  ["/find#goal=live&home=apartment-1&budget=1100000", 1, /\/find#kind=offices&budget=1100000&status=ready$/, ["Highest price (AED)", "1,100,000"]],
  ["/ar/find#goal=live&home=apartment-1&budget=1100000", 2, /\/ar\/find#kind=shops&budget=1100000&status=ready$/, null],
  ["/find#goal=rent&home=apartment-1&budget=90000", 1, /\/find#kind=offices&status=ready$/, ["Highest price (AED)", ""]],
  ["/sales#area=business-bay&type=apartment&beds=1&status=ready&price-to=2000000", 1, /\/commercial\/sales#area=business-bay&status=ready&price-to=2000000$/, null],
  ["/commercial/sales#area=business-bay&status=ready&price-to=2000000", 2, /\/commercial\/sales#kind=shops&area=business-bay&status=ready&price-to=2000000$/, null],
] as const) test(`keeps the filters when switching before the code has loaded: ${from}`, async ({ page }) => {
  const load = await openSlowly(page, from);
  const before = page.url();
  // The last choice counts.
  await kinds(page).nth(pick === 1 ? 2 : 1).click({ noWaitAfter: true });
  await kinds(page).nth(pick).click({ noWaitAfter: true });
  await expect(kinds(page).nth(pick)).toHaveAttribute("data-chosen");
  expect(page.url()).toBe(before);
  load();
  await expect(page).toHaveURL(to);
  await expect(kinds(page).nth(pick)).toHaveAttribute("aria-current", "page");
  if (filters) await expect(page.getByLabel(filters[0])).toHaveValue(filters[1]);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${from.split("#")[0]}#${from.split("#")[1]!.split("&").slice(0, 2).join("&")}`));
});

test("keeps the filters when changing language before the code has loaded", async ({ page }) => {
  const load = await openSlowly(page, "/sales#area=business-bay&price-to=1100000");
  await page.locator("header a[hreflang=ar]").first().click({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/ar\/sales#area=business-bay&price-to=1100000$/);
  load();
});
