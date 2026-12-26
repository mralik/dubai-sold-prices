# Dubai Sold Prices

[![CI](https://github.com/mralik/dubai-sold-prices/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mralik/dubai-sold-prices/actions/workflows/ci.yml)

Ask what Dubai homes actually sold for, in plain English or Arabic. Every answer comes from Dubai Land Department sales records: the median price, the middle range, the number of sales, a monthly chart and the sales behind it.

**[Try the live app](https://dubai.thealik.com)** · [Read the case study](https://thealik.com/work/dubai-sold-prices/)

![Home page with the search box beside a map of 1-bed prices, above cards for the main tools](docs/screenshots/home-snapshot.jpg)

## Features

- **Plain-English questions.** "What did 1-bed apartments in JVC sell for?", "Compare JLT and JVC", "Villas in Arabian Ranches 3 last year". Nicknames like JVC, JLT and Downtown map to the official DLD area or community.
- **Evidence, not guesses.** The headline, median, middle half and sale count are calculated in code from matching sales, and each sale is listed below the answer.
- **Off-plan and ready shown separately,** so one median doesn't mix two different markets.
- **Building and project answers.** "2-bed apartments in Princess Tower", "Compare Forte and Il Primo". It knows about 5,500 names, finds one from part of its name ("Marina Gate 1"), and asks which you mean when a name is unclear.
- **Filters on every answer.** Change the bedrooms, property type, off-plan or ready, period, or what is shown (price, price per sq ft, number of sales, rent or yield) with a tap, without retyping the question. A link keeps the changes. See [Filters](#filters).
- **Prices by year since 2015.** "How have JVC prices changed since 2020?" Off-plan and ready are separate lines, years with fewer than 10 sales are left out, and every answer about a place shows its yearly history.
- **Rents and gross yields.** "Rent for a 2-bed in JLT", "Rental yield for 1-beds in Dubai Marina", "Compare rents in JVC and Business Bay", "How have rents changed in JVC since 2020?" New and renewed contracts are shown separately, and sales answers show the rent and yield of similar ready homes beside them.
- **Asking-price check.** "Is AED 1.2M fair for a 1-bed apartment in JVC?" shows where that price sits among past sales of similar homes, on a dial and a chart, with a share card. See [Asking prices](#asking-prices).
- **Budget finder.** "Where can I buy a 1-bed under AED 1M?" lists the areas where most past sales fit, with the usual price, the share within the budget and the rental yield. Name a place, as in "1-bed in JVC under 1.2M", to see the share there. See [Budgets](#budgets).
- **Ranges and limits.** "1-bed in JVC between 800K and 1.2M", "2-beds over 2M", "apartments over 1,000 sq ft in Dubai Marina", "1-bed rent under 80K". It says how many past sales or new contracts were in the range.
- **Up to four things in one question.** "Compare JVC, JLT and Business Bay", "studios vs 1-beds in JVC", or two places with two bedroom counts, for prices, rents, yields and yearly figures.
- **Rent check.** "Is AED 85K a fair rent for a 1-bed in JVC?" shows where that rent sits among new and renewed one-year contracts for similar homes. A monthly amount works too. See [Checking a rent](#checking-a-rent).
- **A page for every area.** [JVC](https://dubai.thealik.com/areas/jvc), [Dubai Marina](https://dubai.thealik.com/areas/dubai-marina) and [98 more](https://dubai.thealik.com/areas), in both languages: prices by bedroom, yearly trends, rents, yields, the projects that sell most, and where the area stands among the others. See [Area pages](#area-pages).
- **A page for busy buildings.** Each building or project with at least 30 sales in the last 12 months has its own page, such as [Princess Tower](https://dubai.thealik.com/buildings/princess-tower): prices by bedroom, latest sales, how it compares with its area and the other buildings there, and rents where there are enough contracts. See [Building pages](#building-pages).
- **Rent or buy.** [A calculator](https://dubai.thealik.com/rent-or-buy) that compares what renting and buying the same home would cost, starting from the prices and rents of an area or building. See [Rent or buy](#rent-or-buy).
- **A map to compare places.** The same kind of home across Dubai, by price per sq ft, rent, gross yield or price change in a year. Tap a circle for its figures and page. See [Map](#map).
- **Find areas that fit.** [Say what you want](https://dubai.thealik.com/find): buy to live in, buy to rent out, or rent, with a home and a budget. It lists the areas that match past deals, with the reason for each and what to watch for. See [Finding areas](#finding-areas).
- **Off-plan or ready.** Buyers can choose either, to live in or to rent out. Choosing off-plan shows how prices changed from launch to after handover in 437 finished projects, beside ready homes over the same time. See [Finding areas](#finding-areas).
- **Homes on the way.** Each area page counts the off-plan sales in projects that aren't handed over yet, with the area's yearly rent contracts for scale. See [Area pages](#area-pages).
- **Areas side by side.** [Compare](https://dubai.thealik.com/compare) two to four areas for the same kind of home: ready and off-plan prices, rent, gross yield, sales and yearly prices. A link keeps the choice. [Buildings](https://dubai.thealik.com/compare/buildings) can be compared the same way. See [Comparing areas and buildings](#comparing-areas-and-buildings).
- **Everything from the home page.** The search box sits beside a small map of 1-bed prices, above shortcuts to the area finder, the price check, the calculator, the comparison, and the area and building pages.
- **Latest month at a glance.** The busiest places, plus price-per-sq-ft changes that compare the same kind of home in the same project in both periods, so a shift in which projects sold doesn't look like a price change. Sales surges from new project launches are listed separately.
- **English and Arabic.** Ask "كم سعر شقة غرفتين في دبي مارينا؟" and the answer, charts, share card and client report come back in Arabic, laid out from right to left. See [Arabic](#arabic).
- **Built for agents.** A share card (square or story) for every answer, ready for WhatsApp and Instagram, a printable client report, and a link that reopens the same answer.
- **Honest limits.** Past sales and rents only: it refuses forecast, net-yield and investment questions, warns when there are fewer than 10 sales, and says when it doesn't recognise a place instead of guessing.

| Answer | Share card | Client report |
|---|---|---|
| ![Answer for 1-bed apartments in JVC](docs/screenshots/jvc-answer.jpg) | ![Share card comparing JLT and JVC](docs/screenshots/share-card.jpg) | ![Printable client report](docs/screenshots/client-report.jpg) |

| Find areas | Compare areas | Compare buildings |
|---|---|---|
| ![Areas that fit an AED 1.1M budget for a ready 1-bed to rent out, each with its price, rent, yield, reasons and cautions](docs/screenshots/find-areas.jpg) | ![JVC, Business Bay and Dubai Marina side by side for 1-bed apartments, with ready and off-plan prices and price per sq ft as bars](docs/screenshots/compare.jpg) | ![Princess Tower, Torch Tower and Elite Residence side by side for 1-bed apartments, with prices, rent, yield and sales as bars](docs/screenshots/compare-buildings.jpg) |

| Off-plan or ready | Homes on the way |
|---|---|
| ![Price changes from launch to after handover for homes handed over from 2018 to 2026, beside ready homes over the same time](docs/screenshots/off-plan-history.jpg) | ![JVC page showing 23,644 off-plan sales in 131 projects that aren't handed over yet, by launch year, with the largest projects](docs/screenshots/homes-on-the-way.jpg) |

| Map | Price change in a year |
|---|---|
| ![Map of Dubai areas by price per sq ft for 1-bed apartments](docs/screenshots/map.jpg) | ![Map of Dubai areas coloured by price change in a year for 1-bed apartments, with JVC selected at +0.8%](docs/screenshots/price-change.jpg) |

| Asking-price check | Rent or buy |
|---|---|
| ![Dial and chart placing AED 1.2M among past sales of 1-bed apartments in JVC](docs/screenshots/price-check.jpg) | ![Calculator comparing five years of renting and buying a 1-bed in JVC](docs/screenshots/calculator.jpg) |

| Area page | Building page |
|---|---|
| ![JVC page showing where its 1-bed prices, rent, yield and price change stand among other areas](docs/screenshots/area-page.jpg) | ![Princess Tower page showing where its 1-bed price, rent and yield stand among other buildings in Dubai Marina](docs/screenshots/building.jpg) |

| Rental yield | Arabic answer |
|---|---|
| ![Gross rental yield for 1-bed apartments in Dubai Marina](docs/screenshots/rental-yield.jpg) | ![Arabic answer for 2-bed apartments in Dubai Marina, laid out right to left](docs/screenshots/arabic-answer.jpg) |

## Run it

Requires Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. The API runs on port 8787, and Vite forwards `/api` calls to it.

Without any setup, the app runs on a **synthetic sample** of about 24,000 sales, so you can try it without downloading anything. To use the real data, see [Real DLD data](#real-dld-data).

| Command | What it does |
|---|---|
| `npm run dev` | Starts the web app and API together, reloading on changes |
| `npm test` | Runs the unit tests (Vitest) |
| `npm run eval` | Runs the regression questions and saves a report in `evals/reports/` |
| `npm run eval:holdout` | Scores the held-out questions (see [Accuracy](#accuracy)) |
| `npm run eval:arabic` | Runs the Arabic questions |
| `npm run build` | Type-checks and builds the web app into `dist/` |
| `npm run data:update` | Imports the newest DLD export, validates it and runs the tests |
| `npm run data:history` | Rebuilds only the yearly history and the building files (`data:update` includes this) |
| `npm run data:arabic` | Rebuilds only the Arabic names of areas, projects and buildings (`data:update` includes this) |
| `npm run data:monthly` | Builds a new month from `data/raw/` and checks it against the live data |
| `npm run data:publish` | Shows what publishing that month would do; `-- --confirm` does it |
| `npm run data:rents` | Imports the rent contracts and works out rents and yields (`data:update` includes this) |
| `npm run data:inspect` | Lists the columns and row counts of the raw DLD CSV files |
| `npm run data:import` | Imports the latest 12 complete months into `data/processed/sales.parquet` |
| `npm run data:validate` | Checks the imported data and compares app answers with direct DuckDB queries |

### Using Claude to read questions

By default, questions are read by a free, rule-based **built-in reader**. Claude handles wording the built-in reader can't:

1. Copy `.env.example` to `.env`.
2. Add your `ANTHROPIC_API_KEY`.
3. Restart `npm run dev`. The reader badge in the header changes from "Built-in reader" to "Claude".

Claude calls are billed by Anthropic. `DAILY_CLAUDE_CALL_LIMIT` (default 50) caps calls per day. If Claude fails or the limit is reached, the built-in reader answers instead and the page says so.

### AI backup for unclear questions

The deployed site also asks a free Cloudflare Workers AI model (`gpt-oss-20b`) for help, but only when the built-in reader says it didn't follow a question. See `server/assist.ts`.

- **Code still finds the places and works out every figure.** Known place names are replaced with `PLACE1` and `PLACE2` before the question is sent, and the model only fills in a small form. Code turns the form into a plain question, and the built-in reader reads that with all its usual checks.
- **It can't add anything.** A reply is thrown away if it has an amount that isn't in the question, leaves one out, or names a place the site doesn't know. Details the built-in reader was sure of win.
- **It can still misread a question**, so the answer says an AI model helped and shows how the question was read.
- **It isn't needed.** If the model is slow, down or over the day's free allowance, the built-in answer is shown, and that answer isn't cached.

Cloudflare's free plan includes 10,000 units a day, and one of these questions uses about 17, so roughly 580 a day. To turn the backup off, remove the `ai` line from `wrangler.jsonc`. It's off in `npm run dev`, tests and evals.

### Filters

Each answer has a row of filters built from its query plan. A change is applied to the plan by code (`server/applyFilters.ts`), then checked and answered like any other, so no wording is involved. Only changes that fit are offered: a rent has no off-plan choice, and a price check always needs a bedroom count or a size. The link keeps them, as in `/?q=1-bed in JVC&beds=2&show=rent`. The AI backup's reading of a question is kept for a day, so changing a filter doesn't ask it again.

## How it works

```text
question ──► reader (Claude or built-in) ──► query plan ──► checked ──► SQL with placeholders ──► SQLite ──► statistics ──► answer
```

1. **Read the question.** The reader fills in a fixed **query plan**: places, property type, bedrooms, off-plan or ready, date range, measure and grouping. With Claude, the plan comes back as structured output that must match a Zod schema (`server/plan.ts`).
2. **Check the plan.** `validatePlan` rejects unknown places and fixes out-of-range dates, with a visible warning.
3. **Build safe SQL.** `compilePlan` uses fixed column names and a `?` placeholder for every value. **The AI never writes SQL.**
4. **Calculate.** Medians, percentiles and monthly series are computed in code (`server/aggregate.ts`), over every matching sale.
5. **Answer.** The sentence is written from those numbers by code (`server/answer.ts`), so it can't contain made-up figures.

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

## Asking prices

Name the place, the price, and the bedrooms or the size. You can also give a price per sq ft. The code in `server/priceCheck.ts` compares the price with sales in the same place, of the same type and bedrooms, over the last 12 months.

- **Off-plan and ready stay apart.** If you don't say which, it uses ready homes and shows the off-plan result beside them.
- **Size** narrows the comparison to homes within 15% of it. With fewer than 10 of those, it compares the price per sq ft instead.
- **At least 10 similar sales** are needed. With fewer, it says so and gives no result.
- **"Usual"** means the middle half of those sales.
- **Unusually low prices** are left out, as in every other answer.

These rules came from measuring 5,943 real sales. The typical gap between a home's price and the median of its group was 11.6% with off-plan and ready mixed, 9.6% with them apart, and 7.7% with a similar size as well.

It isn't a valuation. The records don't show the floor, view or condition, and two similar homes can fairly sell for different prices.

## Budgets

Give the most you'd pay and the bedrooms or the type of home. The code in `server/budget.ts` ranks areas by how many of those homes sold within the budget over the last 12 months.

- **An area is listed** when it has at least 10 such sales and at least a quarter of them fit. A few cheap sales don't make a place affordable. If no area qualifies, it says so and lists the areas with the lowest usual prices.
- **The usual price** is the median of all those sales, not only the ones within the budget.
- **Yield** is for ready homes. Without a home type, it's shown only where nearly all the sales are of one type.
- **With a place named**, it gives the share of sales within the budget there and lists only those sales.

Comparing every area means reading every sale, which is too much for the free Cloudflare plan. So prices are counted once, in steps of AED 10,000, when the data is prepared (`worker/generated/budget.json`). A question then only adds up counts and reads nothing from the database.

It shows past sales, not homes for sale now, because the official data has no listings.

## Checking a rent

Name the place, the bedrooms and the rent, for a year or a month. The code in `server/rentCheck.ts` compares it with one-year contracts in the same place, of the same type and bedrooms, over the latest 12 months.

- New and renewed contracts stay apart, because renewed rents are usually lower. A question about renewing leads with renewed contracts.
- Contracts at exactly the same rent count as half lower, half higher. Fewer than 10 similar contracts gives no result.
- The share comes from rents stored with each place. Up to 41 contracts, every rent is stored and the share is exact. Above that, 41 evenly spaced points are stored, and the answer says "about".
- Without the word "rent", an amount from AED 10,000 up to AED 200,000 a year is read as a rent, and the answer says so.
- With a size, the answer adds the rent per sq ft against the median. The share itself doesn't allow for size.
- It isn't Dubai's rental index, which decides how much a rent may go up on renewal. The app doesn't answer that.

## Area pages

Each area and community with at least 10 sales of one kind of home has a page, at `/areas/jvc` in English and `/ar/areas/jvc` in Arabic. `/areas` lists them all.

- The figures come from the same tables and rules as the answers, and each row links to the question behind it.
- **How it compares.** For each kind of home, a page shows where the area stands on price per sq ft, new rent, yield and yearly price change, such as "Lower than 63 of 81 other areas". It names the lowest and highest areas and marks the middle one.
  - An area counts with at least 20 sales or new contracts of that home, and both for a yield. A figure needs at least 10 other areas to be shown.
  - Areas that share sales with the page's own area are left out. The others can still overlap each other, such as Dubai Marina and JBR. Leaving out every larger area that holds another moves a position by 3 percentage points on average, and by 11 at most.
- **Homes on the way** counts off-plan sales in projects that aren't handed over yet, by launch year, with the largest projects. The area's yearly rent contracts are beside it for scale.
  - The records have no handover dates, so a project counts as finished after 5 ready sales or 5 rent contracts. In the 968 projects with both, the two typically fall in the same month.
  - It counts sales, not homes, so a home sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped.
  - The finder warns when these sales outnumber the area's yearly rent contracts. The rule is in `server/homesOnTheWay.ts`, and `data:validate` works it out again in SQL for every area.
- When a community makes up at least 95% of an official area's sales, they share one page under the community's name. Damac Hills 2 and Madinat Hind 4 are an example.
- `npm run cf:pages` writes each page, and the home page in both languages, as a finished HTML file with its figures inside, plus `sitemap.xml`. A visit reads no database rows and runs no Worker code, and search engines see the full page. `npm run cf:deploy` includes this step, then checks every file for unfinished parts and folders on this computer (`npm run check:dist`).
- Locally the same pages come from `/api/areas`, which the public site doesn't have.

## Building pages

`/buildings/princess-tower` (`/ar/buildings/princess-tower` in Arabic) covers one building or project, and `/buildings` lists them all. They are finished files, like the area pages.

- **Who gets one.** At least 30 sales in the last 12 months, with 10 or more of one kind of home. A building that falls below that loses its page at the next monthly update. The search still answers questions about it.
- **One page per project.** Towers whose sales nearly all belong to a larger project are listed on the project's page. A project that is also a community has only its area page.
- **Compared with the area.** Price per sq ft for the home sold most, against the same kind of home in the rest of the area, ready with ready or off-plan with off-plan. The building's own sales are left out of the area's side, and both sides need 10 sales.
- **Compared with other buildings.** For each kind of home, a page also shows where the building stands among the others in its official area on price per sq ft (ready and off-plan apart), new rent and yield, such as "Higher than 34 of 40 other buildings". Each figure needs at least 10 sales or new contracts, and at least 5 other buildings that have a page. Buildings that share sales are left out of each other's comparison. About 780 of the 970+ pages have enough to show it. The others keep the comparison with the area alone.
- **Same names.** When two areas have a building of the same name, the address includes the area.

## Visitor counts

Cloudflare Web Analytics counts page visits. Cloudflare adds its script to the live pages by itself, so there's no code for it here, only permission: `data/securityPolicy.ts` allows that one script. The figures are in the Cloudflare dashboard under Web Analytics.

- **What it sends:** the page's address without anything after `?` or `#`, the previous page's address cut the same way, loading times, how much the layout moved, memory use, and the browser and its version. Cloudflare adds the country and type of device.
- **What it doesn't send:** questions (`?q=`) and calculator numbers (`#price=`). This was checked in December 2026 by running the real script and reading what it sent. It set no cookies and stored nothing in the browser. Cloudflare can change its script, so check again now and then.
- **To turn it off,** remove the `static.cloudflareinsights.com` entries and the footer's sentence, or disable it in the dashboard, which can also leave out visitors in the EU.

## Preview pictures

A link to an area or building shows its own picture in WhatsApp, LinkedIn and similar apps: the name, the typical price of the home sold most, and its rent and yield where there are enough contracts. There is one per language, 1200 × 630 pixels and about 70 KB. Other pages keep the site's general picture.

- **Made during the build.** `npm run cf:pages` draws them with the Google Chrome on this computer and the site's own fonts, so it needs Chrome (or `CHROME_PATH`) and an internet connection. It stops with a message if either is missing.
- **Only what changed is drawn.** Finished pictures stay in `data/cards/`, which isn't in Git. The first build takes about 20 seconds longer. After that, only places whose figures or design changed are drawn again.
- **New figures, new address.** Apps keep the pictures they have seen, so the address ends in a code that changes with the picture.
- **The figures** come from the page itself (`web/src/placeCard.ts`), and the design is in `web/src/components/PlaceCard.tsx`. The build names any picture whose text doesn't fit.

## Rent or buy

`/rent-or-buy` (`/ar/rent-or-buy` in Arabic) compares the money you don't get back from renting and from buying the same home. The page holds all its figures, so the sums run in the browser. A copied link carries the visitor's numbers after a `#`, which browsers don't send to the server.

- **Starting numbers.** The median ready sale price and the median new rent, only where the homes sold and rented are alike enough to have a yield. A building without enough contracts borrows its area's rent, with a label, if homes in the area cost about the same (within the same limits).
- **The sums** are in `web/src/rentBuy.ts`, month by month. Buying: fees, mortgage interest, service charge, repairs, selling, any change in price, and what the money could have earned. Renting: rent, the agent, Ejari, and the same lost earnings.
- **No forecast.** Prices and rents stay as they are unless the visitor changes them. The page shows how much prices would have to change for both to cost the same.
- **Assumptions.** Fees are typical published ones, checked in December 2026. The mortgage rate, service charge, repairs, selling fee and savings rate are starting points, labelled as such, and can all be changed. They need a look now and then: `DEFAULTS` and the fees are at the top of `web/src/rentBuy.ts`, and the December 2026 dates are in the page text.
- **Left out:** the 5% housing fee (tenants and owners both pay it), moving, furniture, insurance, and rate changes after a mortgage's fixed years.

## Finding areas

`/find` (`/ar/find` in Arabic) sorts areas for a goal, a kind of home and a budget. The page holds every area's figures, so choices need no request to the server, read no database rows and never leave the browser.

- **An area fits** when its median price or rent for that home is within the budget, from at least 20 deals in the last 12 months. Buying to rent out also needs a yield.
- **Ready or off-plan**, for both kinds of buying. An off-plan home earns nothing until handover, so its yield divides today's rents for finished homes in the area by the off-plan price, with the same safeguards as any other yield. The card shows the ready price and yield beside it.
- **One order at a time.** The visitor picks it: most deals within the budget, highest yield, lowest price or rent, or largest home (apartments only, because a villa's recorded size can be its plot). There is no combined score, because its weights would be a guess.
- **Past growth never affects the order.** For studios, 1-beds and 2-beds from 2021 to 2026, an area's yield ranking carried over to the next year (rank correlation 0.68 to 0.91). Its price growth ranking mostly didn't (−0.38 to 0.67, and 0.04 to 0.26 in the latest year). Growth is shown as history.
- **No double entries.** Where a community and its official area share sales, only the first in the order is listed.
- **Share within the budget** is read from 21 evenly spaced prices, so it's shown to the nearest 5%.
- **Off-plan against ready, by handover year.** Choosing off-plan also shows how the same apartments' price per sq ft changed from their first year on sale to their first year after handover, beside ready homes over the same time. For handovers in 2018 to 2020 the usual price was lower after handover. In 2023 to 2026 off-plan and ready homes moved within 3 points of each other, so the gains came from the market. The rule is in `server/offPlanHistory.ts`, and `data:validate` works it out again in SQL. The records have no handover dates, so a project's fifth ready sale stands in. Unfinished and cancelled projects aren't in it.
- **It isn't advice.** The page says what the records leave out: building quality, service charges, schools, transport and views.

## Comparing areas and buildings

`/compare` (`/ar/compare` in Arabic) shows the same kind of home in up to four areas. The page holds the figures of every area, so choosing another needs no request to the server and reads no database rows.

- **Same figures as the area pages.** `server/compareAreas.ts` takes them from there, so the two always agree. Yearly prices come from the table behind the yearly questions.
- **Too few is said, not guessed.** A price needs 10 sales, and a yield needs homes sold and rented that are alike enough. Without them the card shows a dash and the reason.
- **An area keeps its colour** when another is removed. The four colours were checked against each other for the common kinds of colour blindness, and each line also has its own dash pattern.
- **Links.** The areas, home and chart choice follow a `#`, as in `/compare#areas=jvc,dubai-marina&home=apartment-1`. Area pages link to a comparison with the two places closest in price.
- **Buildings.** `/compare/buildings` (`/ar/compare/buildings`) works the same way for every building or project that has a page, with links such as `/compare/buildings#buildings=princess-tower,torch-tower&home=apartment-1`. A building page links to a comparison with the two buildings in its area whose price per sq ft is closest for the same kind of home.

## Map

`/areas/map` (`/ar/areas/map` in Arabic) shows one circle for every place with a page. Colour is the price per sq ft, yearly rent, gross yield or yearly price change of one kind of home, and size is how many of those homes sold.

- **Same home everywhere.** Comparing all homes at once would mostly show where villas are, so you choose the home: studio to 3-bed apartments, or 3- and 4-bed villas. Places with fewer than 10 sales of it get a dashed outline and no figure.
- **Price change** compares price per sq ft in the latest 12 months with the 12 before. The median of all sales moves whenever different buildings sell, so each project is compared only with itself, ready and off-plan apart, and the figure is the average of those changes, weighted by sales. A project needs 5 sales in each year, with median sizes within 15%, and a place needs 20 in each. Sales with no project name are left out: in one area they alone made 2-bed prices look 58% higher. A figure is also left out when re-drawing its sales at random shows it could be off by more than 5 points (a 90% range). New launches have no earlier price, so they don't count. See `server/priceChange.ts`.
- **Points, not boundaries.** Each position is one point from OpenStreetMap, kept in `server/areaPoints.json` with its OpenStreetMap ID. Every official area's point was checked to lie within that area's extent. Sobha Sanctuary, LUNAYA and Jaddaf Waterfront aren't in OpenStreetMap, so they sit near the middle of the larger area, and the page says so.
- **No outside map service.** The coast and main roads are drawn from `server/mapShapes.json`, made by `npx tsx data/mapShapes.ts`. The page loads nothing from other sites.
- **A new place** without a point is listed under the map, and `npm run cf:pages` names it so its position can be added.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). `server/areaPoints.json` and `server/mapShapes.json` are under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not this repository's licence.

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
  unusual.ts           the rule for sales at unusually low prices
  history.ts           yearly medians since 2015: how they're built, read and worded
  rents.ts             rents and gross yields: the yield rule, answers and yearly lines
  priceCheck.ts        compares an asking price with similar past sales
  rentCheck.ts         compares a rent with similar past contracts
  budget.ts            finds the areas where past sales fit a budget
  areaPages.ts         the figures on each area page, in both languages
  priceChange.ts       yearly price changes for the map, each project against itself
  offPlanHistory.ts    off-plan prices against those after handover, by year
  homesOnTheWay.ts     off-plan sales not handed over yet, for each area
  buildingStanding.ts  where a building stands among the others in its area
  areaStanding.ts      where an area stands among the others, on its own page
  findArea.ts          figures for the page that finds areas (sorted in web/src/findArea.ts)
  compareAreas.ts      the same figures for the pages that compare areas or buildings
  answer.ts            plain-English answer from the numbers
  arabic/              reads Arabic questions, writes Arabic answers, and holds the place names
  snapshot.ts          latest-month panel: busiest places, like-for-like changes, sales surges
  areas.ts             areas for the sample data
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

## Design

- **Themes:** light (desert sand) and dark (Dubai at night), following the system setting until you choose one with the header toggle.
- **Accents:** gold and Gulf teal, a stylised Dubai skyline and a faint eight-point star pattern.
- **Mobile:** the main price shows first, and sales show as compact cards on phones and as a table on larger screens.
- **Accessibility:** `/` focuses the search, visible focus rings throughout, and reduced-motion support.

## Client report and share card

Answers about sales, rents, rental yields and yearly figures can become a client report, in English or Arabic. A list of areas can't, but it can be shared as an image or a link. Select **Create client report**, add an agent name and, optionally, an agency and a note, then preview it. Agent details stay in the browser's local storage and are never sent to the API.

A sales report includes the key figures, the monthly chart, ten recent comparable sales and the filters used. When an answer covers both off-plan and ready homes, the report and the WhatsApp summary give each its own median first, and label the joint figures. Rent and yield reports show the figures by home, the rent check if there is one, and the yearly chart with its figures. Yearly reports show that chart and its figures. Each report credits the DLD dataset its figures come from, and leaves out the site's tips on what to ask next. Use **Print / Save PDF** for an A4 copy, or copy a short summary for WhatsApp. Share-card images are made in the browser with `html-to-image`.

## Real DLD data

The data isn't included in this repository. To use it:

1. Download the Real Estate Transactions CSV export from [data.dubai](https://data.dubai/en/l/470061). It comes as one or more CSV files.
2. Put all the files from the newest export in `data/raw/`.
3. Run `npm run data:update`, then `DATA_MODE=dld npm run dev`.

The importer keeps the latest 12 complete months of residential sales and leaves out the current, incomplete month. It converts sizes from square metres to square feet, removes duplicate transactions and reports every row it drops, with the reason. Only the fields the app needs are kept, and none of them identify a person. The import stops if the CSV columns don't match `data/dldMapping.ts`.

The same export also gives the **yearly history**. `data/history.ts` runs every sale since 2015 through the same importer, then works out the yearly count and medians for each place, property type, bedroom count and registration. Medians can't be added together, so they're worked out in advance and stored as one row per place.

**Unusually low prices** are left out of every figure and listed separately with a label. A sale counts as unusual when its price per sq ft is below 30% of the median for the same building, property type and registration (at least 10 sales, over the 12-month window or, for older sales, the calendar year), and its price is below half the median for the same number of bedrooms (checked when there are at least 5 such sales). The second test keeps large homes, which often cost less per sq ft. This is about 1 sale in 1,200. The data doesn't say why they're so low. The rule is in `server/unusual.ts`, and `data:validate` works it out again in SQL.

Questions about whole years before the 12-month window ("in 2022", "since 2020", "last 5 years") use the yearly history. Single months and quarters that far back aren't available.

**Buildings** come from the building and project names on each sale since 2015. Each one gets its recent sales and yearly figures in rows of its own, so the `sales` table doesn't change. Names such as "Building A" are joined to their project's name. DLD has no building names for villas, so villas are found by project.

**Rents** come from the [Rent Contracts](https://data.dubai/en/l/468586) export (Ejari), 11 CSV files of about 475 MB each. They're optional: put them in `data/raw/` and run `npm run data:rents`, or `data:update`. Without them the app only answers about sales.

- **What's kept:** residential contracts for one whole flat or villa, lasting about a year (350 to 380 days), since 2013, with a yearly rent of AED 10,000 to 5,000,000. Every row left out is counted by reason, and the import stops if the counts don't add up to the size of the export. Shared spaces ("virtual units"), labour camps and contracts for several homes are left out.
- **Rent** is the median yearly rent. New contracts lead, because a renewal can stay below the market.
- **Gross yield** is the median rent on new contracts ÷ the median price of ready sales, for the same place, type, bedrooms and months. It needs at least 10 of each. It isn't shown when the homes rented and sold aren't alike: median sizes more than 25% larger or 20% smaller, or a yield per sq ft more than a quarter away from the yield. There's no yield for the whole city, because homes rent and sell in different places.
- **Areas without recent sales,** such as Al Karama, answer rent questions only.

The rule is in `server/rents.ts` and the import in `data/rentImporter.ts`. `data:validate` checks rents and a yield against the raw contract files.

Nicknames are in `server/areaAliases.json` and `server/communityAliases.json`. Each one must point to an area or master project that exists in the imported data.

A community has its own yearly prices and rents, so after adding one run `npm run data:history`, `npm run data:rents` and `npm run data:validate`. It also needs a point in `server/areaPoints.json` and an Arabic name in `server/arabic/places.json`; the tests fail without them. Some communities are listed by project name because the records leave the master project blank or share it: Emaar Beachfront, Villanova, Mira, Mira Oasis, and two projects in The Valley. New phases of those have to be added by hand. An everyday name that covers several official areas, such as Meydan or Deira, is in `SPLIT` in `server/demoPlanner.ts`, and the answer asks which one is meant.

`data/raw/`, `data/processed/` and `data/live/` are ignored by Git, so the CSV and Parquet files are never committed.

## Deploying to Cloudflare (free plan)

The public demo runs as one Cloudflare Worker: the web app as static assets, the API in `worker/index.ts`, and the sales in Cloudflare D1. It's built to stay within the free plan:

- **Database reads** (5 million rows a day): the `sales` table is stored sorted by area and date, so a question about one area reads only that area. Dubai-wide questions, and answers over 25,000 sales, get a message asking for a narrower question instead. Answers are cached for a day.
- **Yearly history:** one small row per place in `price_history`, so it adds one or two row reads to a question. Dubai-wide yearly questions work on the demo too.
- **Rents:** one row per place in `rent_figures`, so they also add one or two row reads.
- **Computing** (10 ms a request): `/api/meta` and the home-page snapshot are pre-built at deploy time.
- **Database writes** (100,000 rows a day): the data is split into files of at most 90,000 rows, loaded one a day.
- **Bots:** a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) check is required before the first question. A passed check is remembered for 12 hours in a signed cookie.

Local `npm run dev` has none of these limits. The public demo uses the built-in reader with the free AI backup, not Claude.

```bash
npx wrangler login
npx wrangler d1 create dubai-sold-prices     # put the database_id in wrangler.jsonc
npm run d1:export                            # writes data/d1/*.sql
npx tsx data/d1Load.ts --remote 0-schema.sql 1-rows-01.sql   # day 1
npx tsx data/d1Load.ts --remote 1-rows-02.sql 2-history.sql  # day 2
npx tsx data/d1Load.ts --remote 3-buildings.sql 4-rents.sql  # day 3
npx wrangler secret put TURNSTILE_SECRET_KEY # from the Turnstile widget
npm run cf:deploy
```

Set `TURNSTILE_SITE_KEY` under `vars` in `wrangler.jsonc`. To try the Worker locally, run `npm run d1:load:local` and `npm run cf:dev`, with Cloudflare's [Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) in `.dev.vars`.

`npm run cf:typecheck` checks the Worker's types. It also works without the files in `worker/generated/`, which aren't in Git, so GitHub runs it too.

Questions are limited to 30 a minute for each visitor. `server/app.ts` counts them in memory, separately in each copy of the Worker, so on Cloudflare `worker/rateLimit.ts` adds a count the copies share (`ratelimits` in `wrangler.jsonc`). That count is approximate and kept per Cloudflare location. Bots are kept out by the human check, not by this limit.

### Monthly data refresh

data.dubai publishes a new export about once a month. Download the newest [sales](https://data.dubai/en/l/470061) and [rent](https://data.dubai/en/l/468586) CSV files, put all of them in `data/raw/`, then:

```bash
npm run data:monthly                # builds and checks the new month; never changes the live site
npm run data:publish                # shows what publishing would do; changes nothing
npm run data:publish -- --confirm   # loads the live database, deploys and checks the site
```

**`data:monthly`** takes about a minute. It builds everything from the newest files, then compares it with `data/live/`, a copy of the data that is live now. It also runs `data:validate`, the tests and the website build, and writes `data/monthly-report.md`.

- **It stops** when the data looks broken: a missing file, an export that shrank, a month with under 40% of the usual sales, prices far from normal, shared sales that vanished or changed, a renamed area, or more database writes than the free plan allows in a day. The live data is then put back in `data/processed/`.
- **It warns** about smaller things to look at, such as rents that end a month before sales, or a median that moved by more than 25%.
- **The limits** are in `data/monthlyChecks.ts`. They come from how much real months have differed since 2021.
- `npm run data:monthly -- --undo` puts the live data back if you decide not to publish.

**`data:publish`** only accepts files that passed and haven't changed since. It needs the `main` branch with nothing uncommitted, because it also deploys the code. It first checks that the live database holds the data the update was made from. If it fails partway, run it again and it carries on. To try it on the local database, use `-- --local`.

A refresh loads only what changed, about 50,000 written rows: the month that leaves the 12-month window is deleted, the new month and any corrections are added, and the history, building and rent tables are replaced.

`data:validate` takes its date windows from the data, so it needs no edits after a refresh.

## Data licence and attribution

Source: Dubai Land Department, via [data.dubai](https://data.dubai/en/l/470061) (Open Data License).

This project is not affiliated with or endorsed by Dubai Land Department or the Dubai Government. Figures are for information only, not a valuation or financial or investment advice.

The application code is licensed under the [MIT License](LICENSE). The DLD data is licensed separately under the data.dubai Open Data License.

## Known limits

- The built-in reader handles common wording only. It corrects common misspellings and those of place names, but not every typo. See [Accuracy](#accuracy).
- About 600 buildings have no usable Arabic name in the DLD files (missing, damaged or in Latin letters), so they show in English. The generated SQL and the Claude reader's own refusals also stay in English.
- It can use one price range, one range of sizes and one rent limit in a question. Sizes work for sales in a named place over the last 12 months, not for rents or yearly figures. It can't rank sales or pick out home types such as penthouses. It says so instead of answering without them, and it warns about any other word it didn't use.
- Rent limits count new one-year contracts. Where a place has many, the count is read from 41 evenly spaced rents, so it's a close estimate and the answer says "about".
- It compares up to four places, bedroom counts or both together in one question, but not property types.
- Parking, metro and freehold filters are left out on purpose. The records list parking for almost every apartment and never for villas, more than half have no metro station, and only the rent files say whether a home is freehold.
- The public demo answers one area or community at a time, to stay within Cloudflare's free plan.
- Yearly medians cover whatever sold that year, so part of a change can come from different buildings selling. They aren't a like-for-like price index.
- Unusually low prices can only be spotted in buildings with at least 10 similar sales in the period. A few may remain elsewhere.
- About 1 in 8 ready sales are recorded as "initial sales" (بيع مبدئي, "Delayed Sell" in the English files). They sell at the same prices as other ready homes in the same project, so they're counted. They're often in newer buildings, so where leaving them out would move a median by more than 5%, the answer and the area or building page say so (for one kind of home, such as 3-bed apartments). Yields get the same note, worked out with the same rents. Yearly figures, the map, the comparisons, the finder and the rent-or-buy calculator count them without a note. DLD publishes no definition of the term.
- Many one-word building names are ordinary words ("Waterfront"). They count as a building only when no place is named, or when the building is in the area named.
- With `ANTHROPIC_API_KEY` set, questions that name a building, a rent or an asking price still use the built-in reader, because there are too many building names to list for Claude, and code reads the amounts.
- Rents cover 12 months or whole years, not single months or quarters. The rent export may be refreshed only once a year. When it's older than the sales, rents and yields both use the last 12 months it covers.
- Rent records name the project, not the building, so a tower inside a larger project may have no rents of its own. They also don't say whether a home is furnished.
- Yields are gross. The data has no service charges, so a net yield can't be worked out.
- A list of areas, such as "where can I buy a 1-bed under 1M", has no client report. It can be shared as an image or a link.
- Sales counts for the most recent months may rise as late registrations are added.

## Author

Built by Ali Kalantari. Portfolio and contact: [thealik.com](https://thealik.com).
