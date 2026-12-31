import { defineConfig } from "@playwright/test";

// Opens the site in a real browser with the made-up sample data (or, with
// BROWSER_DATA=dld, the real records), on ports of its own,
// so it can run beside `npm run dev`. It uses the Google Chrome already on the computer
// (GitHub's machines have one too), so there's no browser to download.
const [WEB, API] = [5183, 8797];
const phone = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: "tests/browser",
  outputDir: "node_modules/.cache/browser-tests",
  timeout: 60_000,
  // The first page waits while the local server works out its figures.
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: `http://localhost:${WEB}`, channel: "chrome", viewport: { width: 1280, height: 850 }, colorScheme: "dark", reducedMotion: "reduce", screenshot: "only-on-failure" },
  projects: [{ name: "desktop" }, { name: "phone", use: phone }],
  webServer: [
    // The built-in reader only, so no question goes to an AI.
    { command: "npx tsx server/dev.ts", url: `http://localhost:${API}/api/meta`, env: { PORT: String(API), DATA_MODE: process.env.BROWSER_DATA ?? "sample", REPORTS_FROM: "2025-12", ANTHROPIC_API_KEY: "" }, timeout: 90_000 },
    { command: `npx vite --port ${WEB} --strictPort`, url: `http://localhost:${WEB}`, env: { API_PORT: String(API) }, timeout: 60_000 },
  ],
});
