import type { Page } from "@playwright/test";
import { expect, test } from "./visitor";

// Popups over an answer, and what can be sent while a new answer loads.

const SALES = "/answer?q=1-bed+apartments+in+JVC";
const behind = (page: Page) => page.evaluate(() => Boolean(document.activeElement?.closest("#root")));
const tabsStayIn = async (page: Page) => {
  for (const key of ["Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", ...Array<string>(8).fill("Tab")]) {
    await page.keyboard.press(key);
    expect(await behind(page), key).toBe(false);
  }
};

test("an old answer can't be sent while the new one loads", async ({ page }) => {
  await page.goto(SALES);
  await page.getByRole("button", { name: "Create client report" }).click();
  await page.getByLabel(/Agent name/).fill("Sample Agent");
  let arrive = () => {};
  const wait = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route("**/api/ask", async (route) => { await wait; await route.continue(); });
  await page.getByLabel("Bedrooms").selectOption("2");
  const buttons = ["Preview report", "Share card", "Copy link"].map((name) => page.getByRole("button", { name }));
  for (const button of buttons) await expect(button).toBeDisabled();
  await page.getByLabel(/Agent name/).press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The filters can still be changed.
  await expect(page.getByLabel("Bedrooms")).toBeEnabled();
  arrive();
  for (const button of buttons) await expect(button).toBeEnabled();
  await buttons[0]!.click();
  await expect(page.getByRole("dialog")).toContainText("2-bedroom apartments");
});

test("the keyboard stays in a share card, also over a report", async ({ page }) => {
  await page.goto(SALES);
  await page.getByRole("button", { name: "Share card" }).click();
  const card = page.getByRole("dialog", { name: "Share card" });
  await expect(card).toBeFocused();
  await tabsStayIn(page);
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share card" })).toBeFocused();

  await page.getByRole("button", { name: "Create client report" }).click();
  await page.getByLabel(/Agent name/).fill("Sample Agent");
  await page.getByRole("button", { name: "Preview report" }).click();
  const share = page.locator(".report-overlay").getByRole("button", { name: "Share card" }).filter({ visible: true });
  await share.click();
  await expect(card).toBeFocused();
  // Escape closes only the one on top.
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(page.locator(".report-overlay")).toBeVisible();
  await expect(share).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Preview report" })).toBeFocused();
});

test("the keyboard stays in the human check, and Escape closes it", async ({ page }) => {
  // A stand-in for Cloudflare's check: a local copy has none. The server's part is tested in worker.test.ts.
  let passed = false;
  await page.route("**/api/meta", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), turnstileSiteKey: "test" } });
  });
  await page.route("**/api/ask", (route) => (passed ? route.continue() : route.fulfill({ status: 401, json: { needsHumanCheck: true, error: "Check" } })));
  await page.route("**/api/human", (route) => { passed = true; return route.fulfill({ json: { ok: true } }); });
  await page.route("https://challenges.cloudflare.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: `window.turnstile = { remove() {}, render(box, { callback }) { const button = document.createElement("button"); button.textContent = "I'm human"; button.onclick = () => callback("token"); box.append(button); return "1"; } };` }));
  await page.goto("/");
  const box = page.getByRole("combobox").first();
  await box.fill("2-bed apartments in JLT");
  await box.press("Enter");
  const check = page.getByRole("dialog", { name: "Quick check" });
  await expect(check).toBeFocused();
  await tabsStayIn(page);
  await page.keyboard.press("Escape");
  await expect(check).toHaveCount(0);
  await expect(page.getByText("Please complete the quick check to ask a question.")).toBeVisible();
  expect(await page.locator("[inert]").count()).toBe(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await check.getByRole("button", { name: "I'm human" }).click();
  await expect(check).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create client report" })).toBeVisible();
});
