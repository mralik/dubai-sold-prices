// Turns the built index.html into the file for one area page, and writes the sitemap.

export const SITE = "https://dubai.thealik.com";

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface PageFile {
  title: string;
  description: string;
  language: "en" | "ar";
  path: string;
  englishPath: string;
  arabicPath: string;
  /** The page's own preview picture. Without one, the site's stays. */
  image?: { url: string; alt: string };
  body: string;
  data: unknown;
  /** False keeps the page out of search engines. */
  listed?: boolean;
}

export function fillPage(template: string, page: PageFile): string {
  let html = template;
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
  meta('property="og:title"', page.title);
  meta('property="og:description"', page.description);
  if (page.image) {
    meta('property="og:image"', page.image.url);
    meta('property="og:image:alt"', page.image.alt);
  }
  // "<" is escaped, so nothing in the data can close the script.
  const data = JSON.stringify(page.data).replace(/</g, "\\u003c");
  put(/<div id="root"><\/div>/, `<div id="root">${page.body}</div>\n    <script type="application/json" id="area-data">${data}</script>`);
  return html;
}

export function sitemap(pages: { en: string; ar: string }[]): string {
  const urls = pages.flatMap(({ en, ar }) => [en, ar].map((path) => `  <url>
    <loc>${SITE}${path}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE}${en}" />
    <xhtml:link rel="alternate" hreflang="ar" href="${SITE}${ar}" />
  </url>`));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url><loc>${SITE}/</loc></url>
${urls.join("\n")}
</urlset>
`;
}
