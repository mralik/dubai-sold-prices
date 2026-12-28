import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { BusinessCard } from "../web/src/components/BusinessCard";
import { Footer } from "../web/src/components/Footer";
import { setLanguage } from "../web/src/language";

afterEach(() => setLanguage("en"));

describe("the invitation to agencies", () => {
  it("links to the contact form and the case study", () => {
    const html = renderToStaticMarkup(<BusinessCard />);
    for (const text of ["Need property insights for your business?", "https://thealik.com/#contact", "https://thealik.com/work/dubai-sold-prices/"]) expect(html).toContain(text);
  });

  it("leaves no English in Arabic", () => {
    setLanguage("ar");
    expect(renderToStaticMarkup(<BusinessCard />).replace(/<[^>]+>/g, " ")).not.toMatch(/[A-Za-z]/);
  });

  it("leaves the source code in the footer, for employers", () => {
    expect(renderToStaticMarkup(<Footer meta={null} />)).toContain("https://github.com/mralik/dubai-sold-prices");
  });
});
