// Runs a question test set and scores the query plans.
//   questions.json  regression set, written alongside the built-in reader. Must score 90% or more.
//   holdout.json    fresh wording the reader was not tuned on. Reported, never a pass mark.
//   arabic.json     questions in Arabic. Must score 90% or more.
//   npm run eval                          -> regression set, built-in reader
//   npm run eval:holdout                  -> held-out set, built-in reader
//   npm run eval:arabic                   -> Arabic set, built-in reader
//   ANTHROPIC_API_KEY=... npm run eval    -> uses Claude (billed; one call per question)

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readArabic } from "../server/arabic/read";
import { claudePlan } from "../server/claudePlanner";
import { asksAboutPrice, asksBusiest, asksWithinBudget, demoPlan, rentQuestion, unusedPhrases } from "../server/demoPlanner";
import { clarify } from "../server/wording";
import { validatePlan, type QueryPlan } from "../server/plan";

interface Case { q: string; expect?: Partial<QueryPlan>; unsupported?: boolean }

const holdout = process.argv.includes("--holdout");
const arabic = process.argv.includes("--arabic");
const set = holdout ? "holdout" : arabic ? "arabic" : "questions";
const cases: Case[] = JSON.parse(readFileSync(new URL(`./${set}.json`, import.meta.url), "utf8"));
const useClaude = Boolean(process.env.ANTHROPIC_API_KEY);

const showSkipped = process.argv.includes("--skipped");
const lines: string[] = [];
let passed = 0;
for (const c of cases) {
  let plan: QueryPlan;
  try {
    const original = readArabic(c.q)?.english ?? c.q;
    const question = clarify(original).text;
    const raw = useClaude && !rentQuestion(question).asked && !asksAboutPrice(question) && !asksWithinBudget(question) && !asksBusiest(question) ? (await claudePlan(original)).plan : demoPlan(question);
    plan = validatePlan(raw).plan;
  } catch (e) {
    lines.push(`FAIL  ${c.q}\n      error: ${(e as Error).message}`);
    continue;
  }
  const problems: string[] = [];
  if (c.unsupported) {
    if (plan.status !== "unsupported") problems.push("expected a refusal");
  } else {
    if (plan.status !== "ok") problems.push(`refused: ${plan.unsupportedReason}`);
    for (const [key, want] of Object.entries(c.expect ?? {})) {
      const got = plan[key as keyof QueryPlan];
      if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${key}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
    }
  }
  if (problems.length === 0) passed++;
  // Words the answer would say it left out. Not a failure, but worth reading.
  const skipped = showSkipped && !c.unsupported ? unusedPhrases(clarify(readArabic(c.q)?.english ?? c.q).text) : [];
  if (skipped.length) lines.push(`      skipped: ${skipped.join(" | ")}`);
  lines.push(`${problems.length ? "FAIL" : "PASS"}  ${c.q}${problems.length ? `\n      ${problems.join("\n      ")}` : ""}`);
}

const score = Math.round((passed / cases.length) * 100);
const report = [
  `# Evaluation report`,
  ``,
  `- Date: ${new Date().toISOString().slice(0, 10)}`,
  `- Questions: ${holdout ? "held-out set" : arabic ? "Arabic set" : "regression set"}`,
  `- Reader: ${useClaude ? "Claude" : "built-in reader"}`,
  `- Score: **${passed}/${cases.length} (${score}%)**`,
  ``,
  "```",
  ...lines,
  "```",
].join("\n");

mkdirSync(new URL("./reports/", import.meta.url), { recursive: true });
const file = new URL(`./reports/${new Date().toISOString().slice(0, 10)}-${useClaude ? "claude" : "demo"}${holdout ? "-holdout" : arabic ? "-arabic" : ""}.md`, import.meta.url);
writeFileSync(file, report);
console.log(lines.join("\n"));
console.log(`\nScore: ${passed}/${cases.length} (${score}%). Report saved to ${file.pathname}`);
process.exitCode = holdout || score >= 90 ? 0 : 1;
