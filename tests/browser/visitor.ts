import { randomUUID } from "node:crypto";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/** Each test is a visitor of its own, so together they don't use up the 30 questions a minute that one visitor has (server/app.ts). */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => { await use({ "x-forwarded-for": `test-${randomUUID()}` }); },
});
