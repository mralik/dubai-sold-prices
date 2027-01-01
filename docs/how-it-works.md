# How it works

How a question becomes an answer, how accurately questions are read, and where the code is.

## From question to answer

```text
question → reader (built-in or Claude) → query plan → checks
         → SQL with placeholders → SQLite → statistics → answer
```

1. **Read the question.** The reader fills in a fixed **query plan**: places, property type, bedrooms, off-plan or ready, date range, measure and grouping. With Claude, the plan comes back as structured output that must match a Zod schema (`server/plan.ts`).
2. **Check the plan.** `validatePlan` rejects unknown places and fixes out-of-range dates, with a visible warning.
3. **Build safe SQL.** `compilePlan` uses fixed column names and a `?` placeholder for every value. **The AI never writes SQL.**
4. **Calculate.** Medians, percentiles and monthly series are computed in code (`server/aggregate.ts`), over every matching sale.
5. **Answer.** The sentence is written from those numbers by code (`server/answer.ts`), so it can't contain made-up figures.

## Using Claude to read questions

By default, questions are read by a free, rule-based **built-in reader**. Claude handles wording the built-in reader can't:

1. Copy `.env.example` to `.env`.
2. Add your `ANTHROPIC_API_KEY`.
3. Restart `npm run dev`. The reader badge in the header changes from "Built-in reader" to "Claude".

Claude calls are billed by Anthropic. `DAILY_CLAUDE_CALL_LIMIT` (default 50) caps calls per day. If Claude fails or the limit is reached, the built-in reader answers instead and the page says so.

## AI backup for unclear questions

The deployed site also asks a free Cloudflare Workers AI model (`gpt-oss-20b`) for help, but only when the built-in reader says it didn't follow a question. See `server/assist.ts`.

- **Code still finds the places and works out every figure.** Known place names are replaced with `PLACE1` and `PLACE2` before the question is sent, in English and Arabic. If one can't be hidden in the Arabic, only the hidden English wording is sent, and the model only fills in a small form. Code turns the form into a plain question, and the built-in reader reads that with all its usual checks.
- **It can't add anything.** A reply is thrown away if it has an amount that isn't in the question, leaves one out, or names a place the site doesn't know. Details the built-in reader was sure of win.
- **It can still misread a question**, so the answer says an AI model helped and shows how the question was read.
- **It isn't needed.** If the model is slow, down or over the day's free allowance, the built-in answer is shown, and that answer isn't cached.

Cloudflare's free plan includes 10,000 units a day, and one of these questions uses about 17, so roughly 580 a day. To turn the backup off, remove the `ai` line from `wrangler.jsonc`. It's off in `npm run dev`, tests and evals.

## Accuracy

The built-in reader is scored on three question sets, by comparing the query plan it produces with the expected one.

| Question set | Built-in reader | What it tells you |
|---|---|---|
| Regression (`evals/questions.json`) | 398/398 (100%) | Known wording still works. The reader was tuned on these, and CI fails below 90%. |
| Arabic (`evals/arabic.json`) | 89/89 (100%) | Known Arabic wording still works, including Gulf phrasing. Written by the same author as the reader, so new wording will score lower. CI fails below 90%. |
| Held-out (`evals/holdout.json`) | **47/60 (78%)** | How it copes with new wording. These questions were written after the rules, and scored once. |

Measured on 26 December 2026. Everyday wording is handled in `server/wording.ts`, which runs before the reader: it corrects spelling, and turns phrases such as "how busy was JVC" or "ppsf" into words the reader knows. Place names are set aside first, so no rule can change one, and the answer says when a misspelled place was corrected.

Each earlier held-out set was moved into the regression questions once its misses had been studied, because rules written for a set say little about new wording. The last round shows it: its rules took the previous set from 47/60 to 59/60, but on the new set the reader scored 47/60 both with them and without them. So more rules mostly fix the questions they were written for, and the AI backup matters more for the rest.

The held-out figure is the first score. The misses that gave a wrong answer without saying so, such as "this month" read as the whole period and "over the next decade" not refused, were fixed afterwards, so a new run shows 54/60.

When the reader skips a word, the answer says so. When it can't answer, it suggests questions about the same home that it can. The Claude reader has not been scored yet; `ANTHROPIC_API_KEY=... npm run eval:holdout` runs the same questions through it.

The AI backup was scored separately on 26 December 2026, on the real records with new questions. The first 36, half slang and some Arabic, went from 26 right to 31. After changes, 26 more went from 20 to 22. Rules for the worst misses were added after that. Among the 547 questions in the three sets above, 52 trigger the backup.

## Arabic

There is no machine translation. A translated question can lose a filter, and a translated answer can change a figure, so both directions are done in code:

1. **Questions.** `server/arabic/read.ts` evens out spelling (أ/ا, ة/ه, ى/ي, ٢/2), then turns known words and place names into the wording the English reader already knows. Both languages then share one plan, one set of checks and one query. A word it doesn't know stays in Arabic and is reported, never dropped.
2. **Answers.** The English answer is finished first. `server/arabic/write.ts` matches each sentence to an Arabic one and copies its figures across, with the noun changed to suit the number (صفقتان، 3 صفقات، 11 صفقة). The tests fail if any sentence has no Arabic, or if a figure differs.
3. **Names.** Areas, projects and buildings use the official Arabic names in the DLD files (all areas, and about 4,900 of 5,500 buildings). Names people use, such as قرية جميرا الدائرية for JVC, are in `server/arabic/places.json`.
4. **The page.** `web/src/arabic.ts` holds the Arabic for every `t("...")` in the components. The header has a language switch, links keep the language, and an Arabic question opens the Arabic page by itself.

## Project layout

```text
server/
  app.ts               Hono API: GET /api/meta, GET /api/snapshot, POST /api/ask (30 questions/min per visitor)
  ask.ts               the full pipeline, question to answer
  demoPlanner.ts       built-in rule-based reader
  applyFilters.ts      changes a plan with the filters under an answer
  assist.ts            free AI backup for questions the built-in reader is unsure about
  claudePlanner.ts     Claude reader (structured outputs, prompt caching)
  plan.ts              query-plan schema, checks and the readable summary
  compile.ts           plan → parameterised SQL
  db.ts                SQLite in memory (sql.js), loaded from the sample or the DLD Parquet file
  aggregate.ts         medians, percentiles, monthly series
  buildings.ts         building and project names, matching and their sales
  unusual.ts           the rule for sales left out: unusually low prices, and what looks like part of a home
  history.ts           yearly medians since 2015: how they're built, read and worded
  rents.ts             rents and gross yields: the yield rule, answers and yearly lines
  priceCheck.ts        compares an asking price with similar past sales
  rentCheck.ts         compares a rent with similar past contracts
  budget.ts            finds the areas where past sales fit a budget
  areaPages.ts         the figures on each area page, in both languages
  priceChange.ts       yearly price changes for the map, each project against itself
  changeRanking.ts     the same, ready and off-plan apart, for the page that ranks areas
  offPlanHistory.ts    off-plan prices against those after handover, by year
  market.ts            the whole market by month, for its own page (counted in data/market.ts)
  reports.ts           the monthly reports, with names and links (worked out in data/reports.ts)
  salesRecords.ts      every sale by area, one file each, for the page that lists them
  priceTrend.ts        prices of ready homes across Dubai by quarter, each project against itself
  homesOnTheWay.ts     off-plan sales in unfinished projects, for each area
  officialProjects.ts  official progress and planned end of each building's project
  serviceCharges.ts    which approved service charge belongs to which building
  commercialExtras.ts  service charges and unfinished projects for offices and shops
  buildingHomes.ts     how many homes a building has, and sales per 100 homes
  areaHomes.ts         how many homes an area has, how many are being built, and how often they sell
  buildingStanding.ts  where a building stands among the others in its area
  areaStanding.ts      where an area stands among the others, on its own page
  findArea.ts          figures for the page that finds areas (sorted in web/src/findArea.ts)
  buildingFitData.ts   the same for buildings, prepared from every sale (buildingFits.ts answers with it)
  compareAreas.ts      the same figures for the pages that compare areas or buildings
  propertyClassification.ts  what kind of property each official record is
  commercial.ts        offices and shops: the rules for their sales and pages (the figures are in commercialPages.ts)
  answer.ts            plain-English answer from the numbers
  arabic/              reads Arabic questions, writes Arabic answers, and holds the place names
  snapshot.ts          latest-month panel: busiest places, like-for-like changes, sales surges
  areas.ts             areas and their nicknames, and price levels for the sample data
  communities.ts       communities such as JLT and Al Furjan, matched on DLD master projects
  areaAliases.json     nicknames for official DLD areas
  communityAliases.json  nicknames for DLD master projects
  dataMode.ts          sample or DLD mode, coverage and attribution
data/                  DLD import, inspection, validation and update scripts (DuckDB)
web/src/               React 19, Tailwind CSS 4 and Recharts, light and dark themes
  components/          answer, snapshot, share card, client report and the rest of the UI
tests/                 unit tests (Vitest)
evals/                 regression, Arabic and held-out questions, and the runner
```
