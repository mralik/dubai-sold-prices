# Data and deployment

How to load the real records, refresh them each month and run the site on Cloudflare.

## Real DLD data

The data isn't included in this repository. To use it:

1. Download the Real Estate Transactions CSV export from [data.dubai](https://data.dubai/en/l/470061). It comes as one or more CSV files.
2. Put all the files from the newest export in `data/raw/`.
3. Run `npm run data:update`, then `DATA_MODE=dld npm run dev`.

The importer keeps the latest 12 complete months of residential sales and leaves out the current, incomplete month. A file made on the last day of a month doesn't complete it, because sales can still be registered that day (`lastFullMonth` in `data/rawFiles.ts`). It converts sizes from square metres to square feet, removes duplicate transactions and reports every row it drops, with the reason. Only the fields the app needs are kept, and none of them identify a person. The import stops if the CSV columns don't match `data/dldMapping.ts`.

The same export also gives the **yearly history**. `data/history.ts` runs every sale since 2015 through the same importer, then works out the yearly count and medians for each place, property type, bedroom count and registration. Medians can't be added together, so they're worked out in advance and stored as one row per place.

**Unusually low prices** are left out of every figure and listed separately with a label. A sale counts as unusual when its price per sq ft is below 30% of the median for the same building, property type and registration (at least 10 sales, over the 12-month window or, for older sales, the calendar year), and its price is below half the median for the same number of bedrooms (checked when there are at least 5 such sales). The second test keeps large homes, which often cost less per sq ft. A sale also counts as unusual when its size is no more than 35% of the median for the same homes in its project and its price is below half of theirs, which looks like a sale of only a share. Together this is about 1 sale in 650. The data doesn't say why they're so low. The rule is in `server/unusual.ts`, and `data:validate` works it out again in SQL.

Questions about whole years before the 12-month window ("in 2022", "since 2020", "last 5 years") use the yearly history. Single months and quarters that far back aren't available.

**Buildings** come from the building and project names on each sale since 2015. Each one gets its recent sales and yearly figures in rows of its own, so the `sales` table doesn't change. Names such as "Building A" are joined to their project's name. DLD has no building names for villas, so villas are found by project.

**Rents** come from the [Rent Contracts](https://data.dubai/en/l/468586) export (Ejari), 11 CSV files of about 475 MB each. They're optional: put them in `data/raw/` and run `npm run data:rents`, or `data:update`. Without them the app only answers about sales.

- **What's kept:** residential contracts for one whole flat or villa, lasting about a year (350 to 380 days), since 2013, with a yearly rent of AED 10,000 to 5,000,000. Every row left out is counted by reason, and the import stops if the counts don't add up to the size of the export. Shared spaces ("virtual units"), labour camps and contracts for several homes are left out.
- **Rent** is the median yearly rent. New contracts lead, because a renewal can stay below the market.
- **Gross yield** is the median rent on new contracts ÷ the median price of ready sales, for the same place, type, bedrooms and months. It needs at least 10 of each. It isn't shown when the homes rented and sold aren't alike: median sizes more than 25% larger or 20% smaller, or a yield per sq ft more than a quarter away from the yield. There's no yield for the whole city, because homes rent and sell in different places.
- **Areas without recent sales,** such as Al Karama, answer rent questions only.

**Offices and shops** come from the same sales export, through their own import (`data/commercial.ts`). It writes `commercial.json`, which only the ready-made pages read, and `commercial.report.json`, which counts everything left out. The live database isn't used or changed. The rules are in [Offices and shops](commercial-methodology.md).

**The project register** is the [Real Estate Projects](https://data.dubai/en/l/467654) export, one CSV file of about 3 MB. It says which projects are finished, how far the others are and when they're planned to end. It's optional too: put it in `data/raw/`. Without it, finished projects are found from their ready sales and rents. `data/projects.ts` reads it, and stops at a status it doesn't know. Keep the old files: each one is a dated record of progress, and the register itself only shows today's.

**Service charges** are the [Owners Association Service Charges](https://data.dubai/en/l/466633) export, one CSV file of about 70 MB. The first import works without it, but the monthly update needs both this and the project register. It changes a few times a year, so look for a new one every three months; the last one keeps working, and the monthly report warns when it's over six months old. `data/serviceCharges.ts` reads it.

**The number of homes** comes from [Registered Freehold Real Estate Units](https://data.dubai/en/l/470193), three CSV files of about 340 MB each, and [Building and Property Project Records](https://data.dubai/en/l/459613), one of about 105 MB. The first import works without them, but the monthly update needs both. The last ones keep working, and new ones add newly registered homes.

The rule for rents is in `server/rents.ts` and the import in `data/rentImporter.ts`. `data:validate` checks rents and a yield against the raw contract files.

Nicknames are in `server/areaAliases.json` and `server/communityAliases.json`. Each one must point to an area or master project that exists in the imported data.

A community has its own yearly prices and rents, so after adding one run `npm run data:history`, `npm run data:rents` and `npm run data:validate`. It also needs a point in `server/areaPoints.json` and an Arabic name in `server/arabic/places.json`; the tests fail without them. Some communities are listed by project name because the records leave the master project blank or share it: Emaar Beachfront, Villanova, Mira, Mira Oasis, and two projects in The Valley. New phases of those have to be added by hand. An everyday name that covers several official areas, such as Meydan or Deira, is in `SPLIT` in `server/demoPlanner.ts`, and the answer asks which one is meant.

`data/raw/`, `data/processed/` and `data/live/` are ignored by Git, so the CSV and Parquet files are never committed.

### Data commands

| Command | What it does |
|---|---|
| `npm run data:update` | Imports the newest DLD export, validates it and runs the tests |
| `npm run data:history` | Rebuilds only the yearly history and the building files (`data:update` includes this) |
| `npm run data:arabic` | Rebuilds only the Arabic names of areas, projects and buildings (`data:update` includes this) |
| `npm run data:monthly` | Builds a new month from `data/raw/` and checks it against the live data |
| `npm run data:publish` | Shows what publishing that month would do; `-- --confirm` does it |
| `npm run data:rents` | Imports the rent contracts and works out rents and yields (`data:update` includes this) |
| `npm run data:commercial` | Rebuilds only the office and shop sales (`data:update` includes this) |
| `npm run data:inspect` | Lists the columns and row counts of the raw DLD CSV files |
| `npm run data:import` | Imports the latest 12 complete months into `data/processed/sales.parquet` |
| `npm run data:validate` | Checks the imported data and compares app answers, and the office and shop figures, with direct DuckDB queries |

## Deploying to Cloudflare (free plan)

The public demo runs as one Cloudflare Worker: the web app as static assets, the API in `worker/index.ts`, and the sales in Cloudflare D1. It's built to stay within the free plan:

- **Database reads** (5 million rows a day): the `sales` table is stored sorted by area and date, so a question about one area reads only that area. Dubai-wide questions, and answers over 25,000 sales, get a message asking for a narrower question instead. Answers are cached for a day.
- **Yearly history:** one small row per place in `price_history`, so it adds one or two row reads to a question. Dubai-wide yearly questions work on the demo too.
- **Rents:** one row per place in `rent_figures`, so they also add one or two row reads.
- **Computing** (10 ms a request): `/api/meta` and the home-page snapshot are pre-built at deploy time. The Worker also reads one example question while it starts (`worker/warmUp.ts`), so a visitor's first question doesn't pay for preparing the word rules. Cloudflare allows 1 second for starting: check "Worker Startup Time" after a deploy.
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

**After a deploy**, `cf:deploy` runs `npm run check:live`, which compares the live site with the build:

- every script, style, font and example answer is there and is the file that was built;
- the main pages, in English and Arabic, belong to this version;
- the JVC price check gives the same count, median and share as the live list of sales.

A new version takes a while to reach all of Cloudflare, so it tries for up to two minutes and passes once everything is right twice in a row. If it fails, the site is already deployed: `npx wrangler rollback` goes back to the last version. It sees only the Cloudflare location nearest to you, and it can't ask a new question, because that needs the human check.

`npm run cf:typecheck` checks the Worker's types. It also works without the files in `worker/generated/`, which aren't in Git, so GitHub runs it too.

Questions are limited to 30 a minute for each visitor. `server/app.ts` counts them in memory, separately in each copy of the Worker, so on Cloudflare `worker/rateLimit.ts` adds a count the copies share (`ratelimits` in `wrangler.jsonc`). That count is approximate and kept per Cloudflare location. Bots are kept out by the human check, not by this limit.

### Addresses

The site is at `soldindubai.com`. `www.soldindubai.com` and the old `dubai.thealik.com` also belong to this Worker, so Cloudflare keeps their DNS records and certificates, and a redirect rule in each zone (Rules, Redirect Rules) sends them to the same path on `soldindubai.com` with a 301. Redirect rules run before the Worker. "Always Use HTTPS" is on for `soldindubai.com`, so `http://` links switch to `https://`. The Turnstile widget must list every address where questions can be asked.

### Monthly data refresh

data.dubai publishes a new export about once a month. Download the newest [sales](https://data.dubai/en/l/470061) and [rent](https://data.dubai/en/l/468586) CSV files and the [project register](https://data.dubai/en/l/467654), and keep the last [service charges](https://data.dubai/en/l/466633), [units](https://data.dubai/en/l/470193) and [buildings](https://data.dubai/en/l/459613) files or newer ones. Put all of them in `data/raw/`, then:

```bash
npm run data:monthly                # builds and checks the new month; never changes the live site
npm run data:publish                # shows what publishing would do; changes nothing
npm run data:publish -- --confirm   # loads the live database, deploys and checks the site
```

**`data:monthly`** takes about a minute. It builds everything from the newest files, then compares it with `data/live/`, a copy of the data that is live now. It also runs `data:validate`, the tests and the website build, and writes `data/monthly-report.md`.

- **It stops** when the data looks broken: a missing file, an export that shrank, a month since 2015 without home, office or shop sales, a month since 2013 without new or renewed rents, a month with under 40% of the usual sales, prices far from normal, shared sales that vanished or changed, a renamed area, or more database writes than the free plan allows in a day. The live data is then put back in `data/processed/`.
- **It warns** about smaller things to look at, such as rents that end a month before sales, or a median that moved by more than 25%.
- **Offices and shops** are part of it: it stops when their sales vanish or cover other months, and warns about a new official class. After an undo or a stopped update, the files are those of the live data.
- **The limits** are in `data/monthlyChecks.ts`. They come from how much real months have differed since 2021.
- The new month's report (`/reports`) goes live with the update. To look at a month before the first public one, run `REPORTS_FROM=2026-11 DATA_MODE=dld npm run dev`. A build made that way stops at `check:dist`, so it can't be deployed.
- `npm run data:monthly -- --undo` puts the live data back if you decide not to publish.

**`data:publish`** only accepts files that passed and haven't changed since. It needs the `main` branch with nothing uncommitted, because it also deploys the code. It first checks that the live database holds the data the update was made from. If it fails partway, run it again and it carries on. To try it on the local database, use `-- --local`.

A refresh loads only what changed, about 50,000 written rows: the month that leaves the 12-month window is deleted, the new month and any corrections are added, and the history, building and rent tables are replaced.

`data:validate` takes its date windows from the data, so it needs no edits after a refresh.

## Preview pictures

A link to an area or building shows its own picture in WhatsApp, LinkedIn and similar apps: the name, the typical price of the home sold most, and its rent and yield where there are enough contracts. There is one per language, 1200 × 630 pixels and about 70 KB. Other pages keep the site's general picture.

- **Made during the build.** `npm run cf:pages` draws them with the Google Chrome on this computer and the site's own fonts, so it needs Chrome (or `CHROME_PATH`). It stops with a message if Chrome is missing.
- **Only what changed is drawn.** Finished pictures stay in `data/cards/`, which isn't in Git. The first build takes about 20 seconds longer. After that, only places whose figures or design changed are drawn again.
- **New figures, new address.** Apps keep the pictures they have seen, so the address ends in a code that changes with the picture.
- **The figures** come from the page itself (`web/src/placeCard.ts`), and the design is in `web/src/components/PlaceCard.tsx`. The build names any picture whose text doesn't fit.

## Visitor counts

Cloudflare Web Analytics counts page visits. Cloudflare adds its script to the live pages by itself, so there's no code for it here, only permission: `data/securityPolicy.ts` allows that one script. The figures are in the Cloudflare dashboard under Web Analytics.

- **What it sends:** the page's address without anything after `?` or `#`, the previous page's address cut the same way, loading times, how much the layout moved, memory use, and the browser and its version. Cloudflare adds the country and type of device.
- **What it doesn't send:** questions (`?q=`) and calculator numbers (`#price=`). This was checked in December 2026 by running the real script and reading what it sent. It set no cookies and stored nothing in the browser. Cloudflare can change its script, so check again now and then.
- **To turn it off,** remove the `static.cloudflareinsights.com` entries and the sentence in the privacy policy, or disable it in the dashboard, which can also leave out visitors in the EU.

## Search totals

The Worker adds up, for each day in Dubai, the searches that got figures, those that didn't, those that checked a price or rent, and the client reports opened. They're in one small table, `search_counts`, with a day, one of four fixed words and a number (`worker/searchCounts.ts`). No question, place, address or browser is kept.

- **To read them:** `npm run counts` shows the last 30 days. In the Cloudflare dashboard, open the D1 database and its `daily_counts` view, which has one line per day and is always up to date.
- **To set it up,** or after adding a kind of count: `npm run counts -- --create`. It keeps the counts. Until the table exists, nothing is counted and answers work as usual.
- **What isn't counted:** the ready-made example answers, which are files, and changes to the filters under an answer. Asking the same thing again counts again.
- **A price or rent check** is also counted as answered. One with too few similar sales to compare counts as not answered.
- **"Not answered"** covers questions the reader refused or didn't understand, and those with no matching sales.
- **Limit:** each number stops at 5,000 a day, so a flood of requests can't use up the database's free daily writes.

## Browser tests

`npm run test:browser` opens the site in Google Chrome (`tests/browser/`), on ports of its own, with the sample data. GitHub runs it on every push.

- Every kind of page, in English and Arabic, on a computer and a phone: no errors, nothing wider than the screen, and no accessibility faults that axe-core can find, in the dark and light themes.
- Searching, the suggestions, a penthouse question, changing the language and theme, and the phone menu.
- `BROWSER_DATA=dld npm run test:browser -- pages` checks the pages with the real records, including the parts the sample data doesn't have.
- axe-core doesn't judge the contrast of Arabic letters or of text in charts, and no tool finds every accessibility problem.
