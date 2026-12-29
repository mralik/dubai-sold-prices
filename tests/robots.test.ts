import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const text = readFileSync(new URL("../web/public/robots.txt", import.meta.url), "utf8");
const skipped = [...text.matchAll(/^Disallow: (\S+)$/gm)].map((match) => match[1]!);
/** The rules have no wildcards, so a rule covers every address that starts with it. */
const open = (address: string) => !skipped.some((start) => address.startsWith(start));

test("crawlers skip the question links, which are all the home page", () => {
  for (const address of ["/?q=1-bed+in+JVC", "/ar?q=%D9%87%D9%84", "/api/ask"]) expect(open(address), address).toBe(false);
});

test("pages and shared answers stay open to search engines and AI tools", () => {
  for (const address of ["/", "/ar", "/areas/jvc", "/ar/areas/jvc", "/buildings", "/answer?q=1-bed+in+JVC", "/ar/answer?q=1", "/?utm_source=instagram", "/og.png", "/llms.txt"]) expect(open(address), address).toBe(true);
  expect(text.match(/^User-agent: .*$/gm)).toEqual(["User-agent: *"]);
  expect(skipped.every((start) => !/[*$]/.test(start))).toBe(true);
  expect(text).toContain("Sitemap: https://soldindubai.com/sitemap.xml");
});
