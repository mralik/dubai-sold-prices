import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** The addresses of the first areas or buildings in their list. */
const first = async (page: import("@playwright/test").Page, kind: string, count: number) => {
  await page.goto(`/${kind}`);
  const links = page.locator(`main ul a[href^="/${kind}/"]`);
  await expect(links.first()).toBeVisible();
  return (await links.evaluateAll((all) => all.map((link) => link.getAttribute("href")!))).slice(0, count);
};
const slug = (path: string) => path.split("/").pop()!;

test("saves places, lists them, compares them, and takes them off", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  const areas = await first(page, "areas", 2);
  const [building] = await first(page, "buildings", 1);
  for (const path of [...areas, building!]) {
    await page.goto(path);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  sent.length = 0;
  await page.getByRole("link", { name: "See your list" }).click();
  await expect(page.locator("main li")).toHaveCount(3);
  // Opening the list doesn't tell the site what's on it.
  await page.waitForLoadState("networkidle");
  expect(sent.filter((request) => areas.some((path) => request.includes(slug(path))))).toEqual([]);
  await expect(page.getByText("Save another building to compare them.")).toBeVisible();

  await page.getByRole("link", { name: "Compare saved areas" }).click();
  await expect(page).toHaveURL(new RegExp(`/compare#areas=${[...areas].reverse().map(slug).join(",")}`));
  for (const path of areas) await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();

  await page.goBack();
  await page.getByRole("button", { name: /^Remove / }).first().click();
  await expect(page.locator("main li")).toHaveCount(2);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("main li")).toHaveCount(3);
  await page.reload();
  await expect(page.locator("main li")).toHaveCount(3);
  await page.goto("/ar/saved");
  await expect(page.locator("main li")).toHaveCount(3);
});

test("lets the visitor choose which to compare when more than four are saved", async ({ page }) => {
  const areas = (await first(page, "areas", 6)).map(slug);
  await page.evaluate((list) => localStorage.setItem("saved-places", JSON.stringify({ areas: [...list, "no-such-place"] })), areas);
  await page.goto("/saved");
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(6);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(4);
  await expect(boxes.nth(5)).toBeDisabled();
  await boxes.nth(0).uncheck();
  await boxes.nth(5).check();
  await expect(page.getByRole("link", { name: "Compare saved areas" })).toHaveAttribute("href", `/compare#areas=${[1, 2, 3, 5].map((i) => areas[i]).join(",")}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]!.target.join(" ")}`)).toEqual([]);
  await page.getByRole("button", { name: "Take them off the list" }).click();
  await expect(page.getByText("Some places you saved")).toHaveCount(0);
});

test("offers to try again when the figures don't load, and says when nothing can be saved", async ({ page }) => {
  await page.goto("/saved");
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  const [area] = await first(page, "areas", 1);
  await page.evaluate((item) => localStorage.setItem("saved-places", JSON.stringify({ areas: [item] })), slug(area!));
  await page.route("**/saved-places.json", (route) => route.abort());
  await page.goto("/saved");
  await expect(page.getByText("The figures didn't load.")).toBeVisible();
  await page.unroute("**/saved-places.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("main li")).toHaveCount(1);

  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; });
  await page.goto("/buildings");
  await page.locator('main ul a[href^="/buildings/"]').first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("This browser doesn't allow saving.")).toBeVisible();
});
