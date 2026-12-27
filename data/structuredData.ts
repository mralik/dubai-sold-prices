// Facts about a page for search engines, as schema.org JSON-LD in its <head>.

const decode = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").trim();

/** The name Google shows above the site's results. It reads this only from the home page at the domain's root. */
const webSite = (site: string) => ({ "@context": "https://schema.org", "@type": "WebSite", name: "Sold in Dubai", alternateName: "soldindubai.com", url: `${site}/` });

/** Read from the trail at the top of the drawn page (Crumbs in AreaView.tsx), so the two always say the same. */
function breadcrumbs(site: string, path: string, body: string) {
  const current = body.indexOf('aria-current="page" class="text-ink-300"');
  const start = body.lastIndexOf("<nav ", current);
  if (current < 0 || start < 0) return null;
  const trail = body.slice(start, body.indexOf("</nav>", current));
  const links = [...trail.matchAll(/<a href="([^"?]*)[^"]*"[^>]*>(.*?)<\/a>/g)].map((link) => ({ name: decode(link[2]!), item: `${site}${link[1]}` }));
  const here = decode(/aria-current="page"[^>]*>(.*?)$/s.exec(trail)![1]!);
  if (!links.length || !here || links.some((link) => !link.name)) throw new Error(`${path} has a breadcrumb trail that can't be read.`);
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [...links, { name: here, item: `${site}${path}` }].map((entry, i) => ({ "@type": "ListItem", position: i + 1, ...entry })),
  };
}

export function structuredData(site: string, path: string, body: string): string {
  const data = path === "/" ? webSite(site) : breadcrumbs(site, path, body);
  // "<" is escaped, so no name can close the script.
  return data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>` : "";
}
