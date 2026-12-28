// Writes dist/_headers: security headers for the web app on Cloudflare.
// The Content Security Policy allows the page's one inline script (the
// theme script in index.html) by its hash, so run this after every build.
//
//   tsx data/cfHeaders.ts

import { readFileSync, writeFileSync } from "node:fs";
import { securityPolicy } from "./securityPolicy";

const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const csp = securityPolicy(html);
const hashes = csp.match(/'sha256-/g) ?? [];

// An answer's address holds the question. "strict-origin" keeps it out of the Referer header, which
// Cloudflare's request logs record: with the usual policy, this site's own requests carry the full address.
const headers = `/*
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: ${csp}

/static/*
  Cache-Control: public, max-age=31536000, immutable
`;

writeFileSync(new URL("../dist/_headers", import.meta.url), headers);
console.log(`Wrote dist/_headers (${hashes.length} inline script hash${hashes.length === 1 ? "" : "es"}).`);
