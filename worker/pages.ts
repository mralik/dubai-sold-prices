// What the Worker answers for an address with no file: the Arabic home page's short address, and the "not found" page.

export interface Assets { fetch(request: Request): Promise<Response> }

/** Null when the address isn't one a person would open, such as a script, a picture or the API. */
export async function missingPage(request: Request, assets: Assets): Promise<Response | null> {
  const url = new URL(request.url);
  if ((request.method !== "GET" && request.method !== "HEAD") || /^\/(?:api|static)(?:\/|$)/.test(url.pathname)) return null;
  if (/^\/ar\/?$/.test(url.pathname)) {
    // Keeps a question in the link.
    url.searchParams.set("lang", "ar");
    return new Response(null, { status: 302, headers: { location: `/?${url.searchParams}` } });
  }
  if (!request.headers.get("accept")?.includes("text/html")) return null;
  const page = await assets.fetch(new Request(new URL(url.pathname.startsWith("/ar/") ? "/ar/404" : "/404", url)));
  if (!page.ok) return null;
  const headers = new Headers(page.headers);
  headers.set("cache-control", "no-store");
  headers.delete("etag");
  return new Response(request.method === "HEAD" ? null : page.body, { status: 404, headers });
}
