// Turns the built index.html into the file for one area page, and writes the sitemap.

import { ARABIC, ARABIC_NAME } from "../web/src/arabic";
import { keepPreloads } from "./fontPreloads";
import { structuredData } from "./structuredData";

export const SITE = "https://soldindubai.com";
const ARABIC_IMAGE = { url: `${SITE}/og-ar.png?v=3`, alt: ARABIC["Sold in Dubai: what did Dubai homes actually sell for?"]! };

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface PageFile {
  title: string;
  description: string;
  language: "en" | "ar";
  path: string;
  englishPath: string;
  arabicPath: string;
  /** For link previews, when it differs from the title. */
  socialTitle?: string;
  /** The page's own preview picture. Without one, the site's is used, in the page's language. */
  image?: { url: string; alt: string };
  body: string;
  data: unknown;
  /** The id its figures are saved under, which tells the app what kind of page it is. */
  dataId?: "area-data" | "home-data";
  /** False keeps the page out of search engines. */
  listed?: boolean;
}

export function fillPage(template: string, page: PageFile): string {
  let html = keepPreloads(template.replace(/\s*<link rel="alternate" hreflang[^>]*>/g, ""), page.language);
  // Written as functions, so a "$" in the text isn't taken as a pattern. A tag that's missing stops the build.
  const put = (pattern: RegExp, text: string) => {
    if (!pattern.test(html)) throw new Error(`index.html has nothing matching ${pattern}`);
    html = html.replace(pattern, () => text);
  };
  const meta = (attribute: string, value: string) => put(new RegExp(`<meta ${attribute} content="[^"]*" ?/?>`), `<meta ${attribute} content="${escapeHtml(value)}" />`);
  put(/<html[^>]*>/, page.language === "ar" ? '<html lang="ar" dir="rtl" translate="no">' : '<html lang="en" dir="ltr">');
  put(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  put(/<link rel="canonical"[^>]*>/, page.listed === false ? '<meta name="robots" content="noindex" />' : [
    `<link rel="canonical" href="${SITE}${page.path}" />`,
    `<link rel="alternate" hreflang="en" href="${SITE}${page.englishPath}" />`,
    `<link rel="alternate" hreflang="ar" href="${SITE}${page.arabicPath}" />`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}${page.englishPath}" />`,
  ].join("\n    "));
  meta('name="description"', page.description);
  meta('property="og:url"', `${SITE}${page.path}`);
  meta('property="og:title"', page.socialTitle ?? page.title);
  meta('property="og:description"', page.description);
  const image = page.image ?? (page.language === "ar" ? ARABIC_IMAGE : null);
  if (image) {
    meta('property="og:image"', image.url);
    meta('property="og:image:alt"', image.alt);
  }
  if (page.language === "ar") meta('property="og:site_name"', ARABIC_NAME);
  const facts = page.listed === false ? "" : structuredData(SITE, page.path, page.body);
  if (facts) put(/<\/head>/, `  ${facts}\n  </head>`);
  // "<" is escaped, so nothing in the data can close the script.
  const data = JSON.stringify(page.data).replace(/</g, "\\u003c");
  put(/<div id="root"><\/div>/, `<div id="root">${page.body}</div>\n    <script type="application/json" id="${page.dataId ?? "area-data"}">${data}</script>`);
  return html;
}

/** Each page's date is the day its figures last changed. */
export function sitemap(pages: { en: string; ar: string; date: string }[]): string {
  const urls = pages.flatMap(({ en, ar, date }) => [en, ar].map((path) => `  <url>
    <loc>${SITE}${path}</loc>
    <lastmod>${date}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE}${en}" />
    <xhtml:link rel="alternate" hreflang="ar" href="${SITE}${ar}" />
  </url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
