<img src="docs/logo.svg" width="72" height="72" alt="">

# Sold in Dubai

[![CI](https://github.com/mralik/dubai-sold-prices/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mralik/dubai-sold-prices/actions/workflows/ci.yml)

Ask what Dubai homes actually sold for, in plain English or Arabic. Every answer comes from Dubai Land Department (DLD) sales records: the median price, the middle range, the number of sales, a monthly chart and the sales behind it.

**[Try the live app](https://soldindubai.com)** · [Read the case study](https://thealik.com/work/dubai-sold-prices/)

![Home page with the search box beside a map of 1-bed prices, above cards for the main tools](docs/screenshots/home-snapshot.jpg)

## What it does

- **Answers questions with evidence.** "What did 1-bed apartments in JVC sell for?" gives a median, the usual range and the sales themselves, with off-plan and ready homes apart.
- **Checks a price or a rent.** "Is AED 1.2M fair for a 1-bed apartment in JVC?" shows where it sits among past deals for similar homes.
- **Covers rents, gross yields and yearly prices** since 2015.
- **Follows the market.** [Monthly sales, prices, the off-plan share and the mortgage share](https://soldindubai.com/market) for all of Dubai since 2015.
- **Shows the records.** [Every sale](https://soldindubai.com/sales) in an area, with filters for building, price, size and date.
- **Helps people choose.** An [area finder](https://soldindubai.com/find), a [map](https://soldindubai.com/areas/map), side-by-side [comparisons](https://soldindubai.com/compare) and a [rent-or-buy calculator](https://soldindubai.com/rent-or-buy).
- **Has a page for each area and busy building,** such as [JVC](https://soldindubai.com/areas/jvc) and [Princess Tower](https://soldindubai.com/buildings/princess-tower).
- **Covers offices and shops too,** on [pages of their own](https://soldindubai.com/commercial), never mixed with homes.
- **Works in Arabic,** right to left, from the question to the printed report.
- **Gives agents something to send:** share cards, printable client reports and links that reopen the same answer.
- **Says no when it should.** It refuses forecasts and investment advice, and warns when there are too few sales.

| Answer | Asking-price check | Arabic |
|---|---|---|
| ![Answer for 1-bed apartments in JVC](docs/screenshots/jvc-answer.jpg) | ![Dial and chart placing AED 1.2M among past sales of 1-bed apartments in JVC](docs/screenshots/price-check.jpg) | ![Arabic answer for 2-bed apartments in Dubai Marina, laid out right to left](docs/screenshots/arabic-answer.jpg) |

[All features and more screenshots](docs/features.md)

## How it works

```text
question → reader → query plan → checks → SQL → figures → answer
```

1. A rule-based **reader** turns the question into a typed **query plan**: places, home type, bedrooms, dates and measure.
2. Code checks the plan, then builds the SQL from fixed column names, with a placeholder for every value.
3. Code works out the figures and writes the sentence from them.

**AI never writes SQL or produces a figure.** On the live site, a free Workers AI model helps only when the reader is unsure of the wording, and code checks its reply. Claude can be the reader locally, with an API key.

**Stack:** TypeScript, React, Vite, Tailwind CSS and Recharts; Hono on Cloudflare Workers with a D1 database; DuckDB for preparing the data; Vitest, Playwright, axe-core and GitHub Actions. The live site runs within Cloudflare's free plan.

[More about the design, the AI backup and the code layout](docs/how-it-works.md)

## Accuracy

The built-in reader is scored by comparing its query plan with the expected one.

| Question set | Score | What it tells you |
|---|---|---|
| Held-out | **47/60 (78%)** | How it copes with new wording. Written after the rules, and this is the first score. |
| Regression | 398/398 (100%) | Known wording still works. The reader was tuned on these. |
| Arabic | 89/89 (100%) | Known Arabic wording still works. |

Measured on 26 December 2026. Some held-out misses were fixed afterwards, so a new run scores 54/60. CI runs all three sets, and fails if the regression or Arabic score drops below 90%. [How the scores were made](docs/how-it-works.md#accuracy)

## Run it

Requires Node 22.19 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173 (the API runs on port 8787). It starts on a **synthetic sample** of about 24,000 sales, so there's nothing to download and no key to set up.

| Command | What it does |
|---|---|
| `npm test` | Runs the unit tests |
| `npm run test:browser` | Opens the site in Google Chrome and checks search, Arabic, phone size and accessibility |
| `npm run typecheck` | Type-checks the app, tests and data scripts |
| `npm run eval` | Scores the regression questions (`eval:arabic` and `eval:holdout` for the others) |
| `npm run build` | Type-checks and builds the web app into `dist/` |

To use the real records, refresh them each month or deploy the site, see [Data and deployment](docs/data-and-deploy.md).

## Find your way around

| Folder | What's in it |
|---|---|
| `server/` | The pipeline, from question to answer. Start with `ask.ts`, then `plan.ts` and `compile.ts` |
| `web/` | The React app |
| `worker/` | The Cloudflare Worker: caching, the human check and rate limits |
| `data/` | Imports, checks and publishes the DLD data |
| `evals/` | The three question sets and the script that scores them |
| `tests/` | Unit tests, and browser tests in `tests/browser/` |

**Docs:** [Features](docs/features.md) · [How it works](docs/how-it-works.md) · [Data and deployment](docs/data-and-deploy.md) · [Known limits](docs/known-limits.md) · [Offices and shops](docs/commercial-methodology.md) · [Property classification](docs/property-classification.md) · [Commercial data audit](docs/commercial-data-audit.md)

## Data licence and attribution

Source: Dubai Land Department, via [data.dubai](https://data.dubai/en/l/470061) (Open Data License). The records aren't included in this repository.

This project is not affiliated with or endorsed by Dubai Land Department or the Dubai Government. Figures are for information only, not a valuation or financial or investment advice.

The fonts (Inter, Plus Jakarta Sans and IBM Plex Sans Arabic) are under the [SIL Open Font License 1.1](https://openfontlicense.org). The copies of Inter and Plus Jakarta Sans in `web/src/fonts/` also draw "AED" before an amount as the [UAE dirham symbol](https://centralbank.ae/media/e4ebcgtb/the_guidelines_for_the_national_currency_symbol_uae_dirham_english.pdf) (`data/dirhamFont.py`).

The application code is licensed under the [MIT License](LICENSE). The DLD data is licensed separately under the data.dubai Open Data License. `server/areaPoints.json` and `server/mapShapes.json` come from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Author

Built by Ali Kalantari. Portfolio and contact: [thealik.com](https://thealik.com).
