import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./visitor";

// Every kind of page, in English and Arabic, on a computer and a phone.
// BROWSER_DATA=dld uses the real records on this computer, for the parts the sample data doesn't have.
const real = process.env.BROWSER_DATA === "dld";
const BUILDING = real ? "shoreline-apartments" : "jumeirah-sample-tower-5-jvc";
const PATHS = ["/", "/answer?q=1-bed+apartments+in+JVC", "/answer?q=Is+AED+1.2M+fair+for+a+1-bed+apartment+in+JVC%3F", "/areas", "/areas/jvc", "/areas/map", "/buildings", `/buildings/${BUILDING}`,
  "/market", "/market/price-changes", "/sales", "/commercial", "/commercial/offices", "/commercial/shops", "/commercial/offices/business-bay", "/commercial/sales", "/compare", "/compare/buildings", "/find", "/rent-or-buy", "/about-data", "/privacy", "/terms", "/saved",
  // Only the real records have reports (playwright.config.ts adds the test ones), a page without bedroom counts, and a row for all villas.
  ...(real ? ["/market/price-changes#home=apartment-2&status=off-plan", "/market/price-changes#period=6", "/market#by=compare&show=value", "/market#homes=villas&by=year&show=value", "/reports", "/reports/november-2026", "/reports/december-2025", "/areas/the-villa", "/areas/damac-hills", "/compare#areas=the-villa,arabian-ranches&home=villa-any"] : [])];

for (const language of ["en", "ar"] as const) for (const path of PATHS) {
  const address = language === "en" ? path : path === "/" ? "/ar" : `/ar${path}`;
  test(`${address} works and is accessible`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(address);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("html")).toHaveAttribute("dir", language === "ar" ? "rtl" : "ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "wider than the screen").toBe(0);

    // axe can't judge text over a gradient or a blur, so both are taken off. The plain colour under them stays.
    await page.addStyleTag({ content: "*, ::before, ::after { background-image: none !important; backdrop-filter: none !important; transition: none !important } .pattern { display: none !important }" });
    for (const theme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const { violations, passes } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        // Large faint numbers and shapes that screen readers skip are decoration.
        .exclude("span[aria-hidden=true]").analyze();
      // axe skips the contrast of Arabic letters. The English page has the same colours, so it stands for both.
      if (language === "en") expect(passes.find((rule) => rule.id === "color-contrast")?.nodes.length ?? 0, "text whose contrast was judged").toBeGreaterThan(20);
      expect.soft(violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 4).map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? node.failureSummary}`).join(" | ")}`), theme).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

for (const path of ["/sales", "/commercial/sales"]) for (const language of ["", "/ar"]) test(`${language}${path} keeps its filters when a box is left as it was`, async ({ page }) => {
  await page.goto(`${language}${path}#price-from=500000&price-to=3000000&size-from=300&size-to=5000`);
  const status = page.locator("#sales-heading [role=status]"), boxes = page.locator("main details input");
  await expect(status).toContainText(/\d/);
  await expect(boxes).toHaveCount(4);
  const [before, url] = [await status.innerText(), page.url()];
  const values = await boxes.evaluateAll((all) => all.map((box) => (box as HTMLInputElement).value));
  expect(values).toEqual(["500,000", "3,000,000", "300", "5,000"]);
  for (let i = 0; i < 4; i++) { await boxes.nth(i).click(); await page.locator("h1").click(); }
  // By keyboard too, and with Enter.
  await boxes.first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await boxes.nth(1).press("Enter");
  expect(await boxes.evaluateAll((all) => all.map((box) => (box as HTMLInputElement).value))).toEqual(values);
  await expect(status).toHaveText(before);
  expect(page.url()).toBe(url);
});

for (const path of ["/sales", "/commercial/sales"]) test(`${path} shows no figures while an amount can't be read`, async ({ page }) => {
  await page.goto(path);
  const status = page.locator("#sales-heading [role=status]"), rows = page.locator("section[aria-labelledby=sales-heading] li"), box = page.getByLabel("Highest price (AED)");
  await expect(status).toContainText(/Matching sales: \d/);
  await page.getByText("Price, size and dates").click();
  await box.fill("2,000,000");
  await box.press("Enter");
  await expect(page).toHaveURL(/2000000/);
  const before = await status.innerText();
  await box.fill("3MM");
  await box.press("Enter");
  await expect(status).toHaveText("Waiting for a correct amount");
  await expect(rows).toHaveCount(0);
  await expect(page.locator("section[aria-labelledby=sales-heading]")).not.toContainText("Median");
  await expect(page).not.toHaveURL(/2000000|3000000/);
  // Still hidden after another choice, and back once it's right.
  await page.getByLabel("Ready or off-plan").selectOption("ready");
  await expect(rows).toHaveCount(0);
  await page.getByLabel("Ready or off-plan").selectOption("any");
  await box.fill("2,000,000");
  await expect(status).toHaveText(before);
  await box.fill("abc");
  await box.press("Enter");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(status).toContainText(/Matching sales: \d/);
  await expect(box).toHaveValue("");
});

test("the list of office and shop sales keeps its filters in the address", async ({ page }) => {
  await page.goto("/commercial/sales");
  await expect(page.getByRole("status")).toContainText(/Matching sales: \d/);
  await page.getByRole("button", { name: "Shops", exact: true }).click();
  await expect(page).toHaveURL(/#kind=shops$/);
  await page.getByLabel("Ready or off-plan").selectOption("ready");
  await expect(page).toHaveURL(/#kind=shops&status=ready$/);
  await expect(page.getByRole("status")).toContainText(/Matching sales: \d/);
  await expect(page.locator("section[aria-labelledby=sales-heading] li").first()).toContainText("Shop · Ready");
  const count = await page.getByRole("status").innerText();
  await page.reload();
  await expect(page.getByRole("status")).toHaveText(count);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/#kind=shops$/);
});

if (real) test("an area shows its change over 6 and 12 months", async ({ page }) => {
  await page.goto("/market/price-changes");
  await page.getByRole("button", { name: "Last 6 months" }).click();
  await expect(page).toHaveURL(/#period=6$/);
  await expect(page.locator("#ranking-heading")).toContainText("change in 6 months");
  const row = page.locator("ol button[aria-expanded]").first();
  const shown = /[+−]?[\d.]+%/.exec(await row.innerText())![0];
  await row.click();
  await expect(page.locator("ol dl > div").first()).toContainText(shown);
  await expect(page.locator("ol dl > div")).toHaveCount(2);
  // The sales it opens are those of the same months.
  await expect(page.getByRole("link", { name: "See all sales of this home here" })).toHaveAttribute("href", /&from=\d{4}-\d{2}$/);
});

// The sample data has too few areas for the button.
if (real) test("the full list of price changes keeps the keyboard's place", async ({ page }) => {
  await page.goto("/market/price-changes");
  const rows = page.locator("ol button[aria-expanded]");
  await expect(rows).toHaveCount(16);
  const last = (await rows.nth(7).innerText()).trim();
  const more = page.getByRole("button", { name: /areas in between/ });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveCount(0);
  // The first area it brought in, right after the last one shown before.
  expect((await rows.nth(7).innerText()).trim()).toBe(last);
  await expect(rows.nth(8)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows.nth(8)).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "See all sales of this home here" })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include("ol").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("span[aria-hidden=true]").analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
});
