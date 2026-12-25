// The Content Security Policy: which scripts, styles and connections the pages may use.

import { createHash } from "node:crypto";

/** The page's own inline scripts are allowed by their hash, so any other inline script is refused. */
export function securityPolicy(html: string): string {
  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
  const hashes = inlineScripts.map((script) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`);

  return [
    "default-src 'self'",
    // Cloudflare Turnstile, the human check, loads its script and frame from challenges.cloudflare.com.
    // Cloudflare's visitor counter comes from static.cloudflareinsights.com, with a version after the name.
    // It reports to /cdn-cgi/rum on this site, which 'self' in connect-src covers.
    `script-src 'self' ${hashes.join(" ")} https://challenges.cloudflare.com https://static.cloudflareinsights.com/beacon.min.js https://static.cloudflareinsights.com/beacon.min.js/`,
    "frame-src https://challenges.cloudflare.com",
    // React sets some inline styles, and the share card is drawn with them.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    // Share-card images are made in the browser as data: and blob: URLs.
    "img-src 'self' data: blob:",
    // html-to-image reads the font files to embed them in the card.
    "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}
