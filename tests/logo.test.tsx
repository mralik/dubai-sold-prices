import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { favicon } from "../data/logoIcons";
import { Footer } from "../web/src/components/Footer";
import { Header } from "../web/src/components/Header";
import { LOGO } from "../web/src/logo";

describe("the logo", () => {
  it("is in the header and the footer", () => {
    for (const html of [renderToStaticMarkup(<Header meta={null} languageHref="/ar" />), renderToStaticMarkup(<Footer meta={null} />)]) expect(html).toContain(LOGO.arch);
  });

  it("matches the browser icon. If this fails, run npm run logo:icons", () => {
    expect(readFileSync("web/public/favicon.svg", "utf8")).toBe(favicon());
  });

  it("has a browser icon and a phone icon of the right size", () => {
    const page = readFileSync("web/index.html", "utf8");
    for (const [name, size] of [["favicon-48.png", 48], ["apple-touch-icon.png", 180]] as const) {
      expect(page).toContain(`href="/${name}"`);
      const file = readFileSync(`web/public/${name}`);
      expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([size, size]);
    }
    expect(page).toContain('href="/favicon.svg"');
  });
});
