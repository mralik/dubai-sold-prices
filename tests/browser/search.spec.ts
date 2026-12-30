import type { Page } from "@playwright/test";
import { expect, test } from "./visitor";

// The search box is found by its id, not its role: the filters under an answer are comboboxes too.
// Locally the box is hidden until the first figures arrive, and typing doesn't wait for that. A click does.
const searchBox = async (page: Page) => {
  const box = page.locator("#question");
  await box.click();
  return box;
};

test("a question gets an answer with a price and its sales", async ({ page }) => {
  await page.goto("/");
  await (await searchBox(page)).fill("1-bed apartments in JVC");
  await page.keyboard.press("Enter");
  const main = page.locator("main");
  await expect(main).toContainText("median sale price for 1-bedroom apartments");
  await expect(main).toContainText(/from [\d,]+ sales/);
  await expect(page).toHaveURL(/\/answer\?q=1-bed\+apartments\+in\+JVC/);
});

for (const { language, path, question, button, send } of [
  { language: "English", path: "/answer", question: "Is AED 1.2M fair for a 1-bed apartment in JVC?", button: "Share card", send: "Share image" },
  { language: "Arabic", path: "/ar/answer", question: "كم سعر شقة غرفتين في دبي مارينا؟", button: "بطاقة للمشاركة", send: "مشاركة الصورة" },
]) test(`a shared card has a link to the answer in its caption, in ${language}`, async ({ page }) => {
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async (data) => { (window as unknown as { sent: unknown }).sent = { text: data?.text, types: data?.files?.map((file) => file.type) }; };
  });
  await page.goto(`${path}?${new URLSearchParams({ q: question })}`);
  await page.locator("[data-share-answer]").getByRole("button", { name: button }).click();
  await page.getByRole("dialog").getByRole("button", { name: send }).click();
  await page.waitForFunction(() => "sent" in window);
  const { text, types } = await page.evaluate(() => (window as unknown as { sent: { text: string; types: string[] } }).sent);
  expect(types).toEqual(["image/png"]);
  const [caption, link, ...rest] = text.split("\n");
  expect([caption, rest]).toEqual([question, []]);
  // The link opens the same answer.
  expect(new URL(link!).pathname).toBe(path);
  expect(new URL(link!).searchParams.get("q")).toBe(question);
  await page.goto(link!);
  await expect(page.locator("[data-share-answer]")).toBeVisible();
});

test("suggestions keep the rest of the question, by keyboard", async ({ page }) => {
  await page.goto("/");
  const box = await searchBox(page);
  await box.pressSequentially("2-bed in dubai mar");
  await expect(page.getByRole("option").first()).toContainText("Dubai Marina");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option")).toHaveCount(0);
  await box.pressSequentially("i");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(box).toHaveValue("2-bed in Dubai Marina");
  await expect(page.locator("main")).toContainText("median sale price for 2-bedroom");
});

test("a suggestion can be clicked, in Arabic", async ({ page }) => {
  await page.goto("/ar");
  const box = await searchBox(page);
  await box.pressSequentially("شقق في دبي مار");
  await page.getByRole("option", { name: "دبي مارينا" }).first().click();
  await expect(box).toHaveValue("شقق في دبي مارينا");
  await expect(page.locator("main")).toContainText("السعر الوسيط");
});

test("Enter searches what was typed when nothing is picked", async ({ page }) => {
  await page.goto("/");
  await (await searchBox(page)).pressSequentially("villas in dubai hills");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=villas\+in\+dubai\+hills/);
  await expect(page.locator("main")).toContainText(/from [\d,]+ sales/);
});

test("the search works when the names can't be read", async ({ page }) => {
  await page.route("**/suggestions.json", (route) => route.abort());
  await page.goto("/");
  await (await searchBox(page)).pressSequentially("studios in JVC");
  await expect(page.getByRole("option")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toContainText(/from [\d,]+ sales/);
});

test("a penthouse question explains itself and offers searches", async ({ page }) => {
  await page.goto("/answer?q=penthouse+in+Dubai+Marina");
  const main = page.locator("main");
  await expect(main).toContainText("rarely label a home");
  await main.getByRole("button", { name: /in Dubai Marina/ }).first().click();
  await expect(main).not.toContainText("rarely label a home");
  await expect(main).toContainText("Dubai Marina");
});

test("the language can be changed", async ({ page }) => {
  await page.goto("/areas/jvc");
  await page.getByRole("link", { name: "العربية" }).or(page.getByRole("button", { name: "العربية" })).first().click();
  await expect(page).toHaveURL(/\/ar\/areas\/jvc/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the theme can be changed, and is kept", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the phone menu opens and closes", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phones only");
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(page.getByRole("link", { name: "Market" }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});
