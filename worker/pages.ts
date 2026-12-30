// What the Worker answers for an address with no file: the "not found" page.

import type { BuildingPageIndex } from "../server/buildingDirectory";
import { slugFor } from "../server/slug";

export interface Assets { fetch(request: Request): Promise<Response> }

/**
 * The address of a tower that has no page of its own leads to its project's page:
 * /buildings/sadaf-7 -> /buildings/sadaf. Null when there's none, or when two
 * towers of that name are in different projects.
 */
export function towerPage(pathname: string, pages: BuildingPageIndex): string | null {
  const [, start, tower] = /^((?:\/ar)?\/buildings\/)([a-z0-9-]+)\/?$/.exec(pathname) ?? [];
  if (!start || !tower) return null;
  const found = new Set(Object.entries(pages).filter(([key]) => slugFor(key.slice(0, key.indexOf("|"))) === tower).map(([, [slug]]) => slug));
  const [slug] = found;
  return found.size === 1 && slug !== tower ? `${start}${slug}` : null;
}

/** Null when the address isn't one a person would open, such as a script, a picture or the API. */
export async function missingPage(request: Request, assets: Assets): Promise<Response | null> {
  const url = new URL(request.url);
  if ((request.method !== "GET" && request.method !== "HEAD") || /^\/(?:api|static)(?:\/|$)/.test(url.pathname)) return null;
  const project = towerPage(url.pathname, (globalThis as { __BUILDING_PAGES__?: BuildingPageIndex }).__BUILDING_PAGES__ ?? {});
  if (project) return new Response(null, { status: 301, headers: { location: `${project}${url.search}`, "cache-control": "public, max-age=3600" } });
  if (!request.headers.get("accept")?.includes("text/html")) return null;
  const page = await assets.fetch(new Request(new URL(url.pathname.startsWith("/ar/") ? "/ar/404" : "/404", url)));
  if (!page.ok) return null;
  const headers = new Headers(page.headers);
  headers.set("cache-control", "no-store");
  headers.delete("etag");
  return new Response(request.method === "HEAD" ? null : page.body, { status: 404, headers });
}
