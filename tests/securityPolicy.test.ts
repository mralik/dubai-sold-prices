import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { securityPolicy } from "../data/securityPolicy";

const policy = Object.fromEntries(securityPolicy(readFileSync(new URL("../web/index.html", import.meta.url), "utf8")).split("; ").map((part) => {
  const [name, ...values] = part.split(" ");
  return [name!, values];
}));

describe("the security policy", () => {
  it("allows scripts only from the site, the human check and the visitor counter", () => {
    expect(policy["script-src"]!.filter((value) => !value.startsWith("'sha256-"))).toEqual([
      "'self'", "https://challenges.cloudflare.com", "https://static.cloudflareinsights.com/beacon.min.js", "https://static.cloudflareinsights.com/beacon.min.js/",
    ]);
    expect(policy["script-src"]!.filter((value) => value.startsWith("'sha256-"))).toHaveLength(2);
  });

  it("lets pages report only to the site itself and the font service", () => {
    expect(policy["connect-src"]).toEqual(["'self'", "https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
    expect(policy["default-src"]).toEqual(["'self'"]);
    expect(policy["object-src"]).toEqual(["'none'"]);
  });
});
