// The header's Explore and Tools lists on tablets and computers.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { HeaderNav } from "../web/src/components/HeaderNav";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

const rows = (html: string) => [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, row]) => ({ href: row!.match(/href="([^"]*)"/)![1], icon: row!.match(/<svg[^>]*class="([^"]*)"/)![1], text: row!.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").split("|").map((part) => part.trim()).filter(Boolean) }));

describe("header menus", () => {
  it.each(["en", "ar"] as const)("give every link its own icon, a name and a short line (%s)", (language) => {
    setLanguage(language);
    const links = rows(renderToStaticMarkup(<HeaderNav />));
    expect(links).toHaveLength(10);
    expect(new Set(links.map(({ href }) => href)).size).toBe(10);
    expect(new Set(links.map(({ icon }) => icon)).size).toBe(10);
    for (const { text } of links) expect(text).toHaveLength(2);
    if (language === "ar") expect(links.flatMap(({ text }) => text).join(" ")).not.toMatch(/[A-Za-z]/);
  });

  it("keeps a space between a link's name and its line, for screen readers", () => {
    expect(renderToStaticMarkup(<HeaderNav />).replace(/<[^>]+>/g, "")).toContain("Price map See prices, rents and yields across Dubai");
  });
});
