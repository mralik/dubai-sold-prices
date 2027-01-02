# Features

What each part of the site does, and the rules behind its figures. The [README](../README.md) has the short version.

## All features

- **Plain-English questions.** "What did 1-bed apartments in JVC sell for?", "Compare JLT and JVC", "Villas in Arabian Ranches 3 last year". Nicknames like JVC, JLT and Downtown map to the official DLD area or community. Where the records give no bedrooms for a place's sales, as in The Villa, a question about bedrooms says so and offers the prices without them.
- **Evidence, not guesses.** The headline, median, middle half and sale count are calculated in code from matching sales, and each sale is listed below the answer.
- **The official dirham symbol.** English pages show prices with the UAE dirham symbol. The text underneath stays "AED", so copying, screen readers and search engines still get the currency code. Arabic pages write درهم.
- **Off-plan and ready shown separately,** so one median doesn't mix two different markets.
- **Building and project answers.** "2-bed apartments in Princess Tower", "Compare Forte and Il Primo". It knows about 5,500 names, finds one from part of its name ("Marina Gate 1"), and asks which you mean when a name is unclear.
- **Filters on every answer.** Change the bedrooms, property type, off-plan or ready, period, or what is shown (price, price per sq ft, number of sales, rent or yield) with a tap, without retyping the question. A link keeps the changes. See [Filters](#filters).
- **Prices by year since 2015.** "How have JVC prices changed since 2020?" Off-plan and ready are separate lines, years with fewer than 10 sales are left out, and every answer about a place shows its yearly history.
- **Rents and gross yields.** "Rent for a 2-bed in JLT", "Rental yield for 1-beds in Dubai Marina", "Compare rents in JVC and Business Bay", "How have rents changed in JVC since 2020?" New and renewed contracts are shown separately, and sales answers show the rent and yield of similar ready homes beside them.
- **Asking-price check.** "Is AED 1.2M fair for a 1-bed apartment in JVC?" shows where that price sits among past sales of similar homes, on a dial and a chart, with a share card. See [Asking prices](#asking-prices).
- **Budget finder.** "Where can I buy a 1-bed under AED 1M?" lists the areas where most past sales fit, with the usual price, the share within the budget and the rental yield. Name a place, as in "1-bed in JVC under 1.2M", to see the share there. See [Budgets](#budgets).
- **Ranges and limits.** "1-bed in JVC between 800K and 1.2M", "2-beds over 2M", "apartments over 1,000 sq ft in Dubai Marina", "1-bed rent under 80K". It says how many past sales or new contracts were in the range.
- **Up to four things in one question.** "Compare JVC, JLT and Business Bay", "studios vs 1-beds in JVC", or two places with two bedroom counts, for prices, rents, yields and yearly figures. Prices compare ready homes with ready homes, then off-plan with off-plan, when every side has at least 10 sales of that kind.
- **Rent check.** "Is AED 85K a fair rent for a 1-bed in JVC?" shows where that rent sits among new and renewed one-year contracts for similar homes. A monthly amount works too. See [Checking a rent](#checking-a-rent).
- **A page for every area.** [JVC](https://soldindubai.com/areas/jvc), [Dubai Marina](https://soldindubai.com/areas/dubai-marina) and [99 more](https://soldindubai.com/areas), in both languages: prices by bedroom, yearly trends, rents, yields, the projects that sell most, and where the area stands among the others. See [Area pages](#area-pages).
- **A page for busy buildings.** Each building or project with at least 30 sales in the last 12 months has its own page, such as [Princess Tower](https://soldindubai.com/buildings/princess-tower): prices by bedroom, latest sales, how it compares with its area and the other buildings there, and rents where there are enough contracts. See [Building pages](#building-pages).
- **Rent or buy.** [A calculator](https://soldindubai.com/rent-or-buy) that compares what renting and buying a similar home would cost, starting from the prices and rents of an area or building. See [Rent or buy](#rent-or-buy).
- **A map to compare places.** The same kind of home across Dubai, by ready or off-plan price per sq ft, rent, gross yield or price change in a year. Tap a circle for its figures and page. See [Map](#map).
- **Busiest areas.** "Which area had the most sales in November 2026?" lists the areas with the most registered sales, for any kind of home and any months in the data. The counts are worked out when the data is prepared, so it reads nothing from the database (`server/busiest.ts`).
- **Find areas and buildings that fit.** [Say what you want](https://soldindubai.com/find): buy to live in, buy to rent out, or rent, with a home and a budget. It lists the areas that match past deals, with the reason for each and what to watch for. For buying, it can list buildings instead, in one area or all of Dubai. See [Finding areas](#finding-areas).
- **Every sale, one by one.** [Sales records](https://soldindubai.com/sales) lists the registered sales in an area, with filters, sorting and links to share. See [Sales records](#sales-records).
- **The market by month.** [Sales across Dubai](https://soldindubai.com/market), their total value, the off-plan share and the share of ready homes bought with a mortgage, by month and by year since 2015, and how prices of ready homes have moved since 2020. See [Market](#market).
- **Off-plan or ready.** Buyers can choose either, to live in or to rent out. Choosing off-plan shows how prices changed from launch to after handover in 437 finished projects, beside ready homes over the same time. See [Finding areas](#finding-areas).
- **Homes on the way.** Each area page counts the off-plan sales in projects that aren't finished yet, with their official progress and planned end dates, and the area's yearly rent contracts for scale. See [Area pages](#area-pages).
- **Areas side by side.** [Compare](https://soldindubai.com/compare) two to four areas for the same kind of home: ready and off-plan prices, rent, gross yield, sales, homes being built and yearly prices. A link keeps the choice. [Buildings](https://soldindubai.com/compare/buildings) can be compared the same way. See [Comparing areas and buildings](#comparing-areas-and-buildings).
- **Everything from the home page.** The search box sits beside a small map of 1-bed prices, above shortcuts to the area finder, the price check, the calculator, the comparison, and the area and building pages.
- **Latest month at a glance.** The busiest places, plus price-per-sq-ft changes that compare the same kind of home in the same project in both periods, so a shift in which projects sold doesn't look like a price change. Sales surges from new project launches are listed separately.
- **English and Arabic.** Ask "كم سعر شقة غرفتين في دبي مارينا؟" and the answer, charts, share card and client report come back in Arabic, laid out from right to left. See [Arabic](how-it-works.md#arabic).
- **Built for agents.** A share card (square or story) for every answer, ready for WhatsApp and Instagram, a printable client report, and a link that reopens the same answer.
- **Honest limits.** Past sales and rents only: it refuses forecast, net-yield and investment questions, warns when there are fewer than 10 sales, and says when it doesn't recognise a place instead of guessing.
- **Offices and shops.** What commercial units sold for, by area, size, year and building, apart from the homes. See [Offices and shops](#offices-and-shops).

## Screenshots

| Answer | Share card | Client report |
|---|---|---|
| ![Answer for 1-bed apartments in JVC](screenshots/jvc-answer.jpg) | ![Share card comparing JLT and JVC](screenshots/share-card.jpg) | ![Printable client report](screenshots/client-report.jpg) |

| Find by budget | Compare areas | Compare buildings |
|---|---|---|
| ![Areas that fit an AED 1.1M budget for a ready 1-bed to rent out, each with its price, rent, yield, reasons and cautions](screenshots/find-areas.jpg) | ![JVC, Business Bay and Dubai Marina side by side for 1-bed apartments, with ready and off-plan prices and price per sq ft as bars](screenshots/compare.jpg) | ![Princess Tower, Torch Tower and Elite Residence side by side for 1-bed apartments, with prices, rent, yield and sales as bars](screenshots/compare-buildings.jpg) |

| Off-plan or ready | Homes on the way |
|---|---|
| ![Price changes from launch to after handover for homes handed over from 2018 to 2026, beside ready homes over the same time](screenshots/off-plan-history.jpg) | ![JVC page showing 23,373 off-plan sales in 125 unfinished projects, by planned completion year, with the official progress of the largest projects](screenshots/homes-on-the-way.jpg) |

| Map | Price change in a year |
|---|---|
| ![Map of Dubai areas by ready price per sq ft for 1-bed apartments, with JVC selected](screenshots/map.jpg) | ![Map of Dubai areas coloured by price change in a year for 1-bed apartments, with JVC selected at +0.8%](screenshots/price-change.jpg) |

| Asking-price check | Rent or buy |
|---|---|
| ![Dial and chart placing AED 1.2M among past sales of 1-bed apartments in JVC](screenshots/price-check.jpg) | ![Calculator comparing five years of renting and buying a 1-bed in JVC](screenshots/calculator.jpg) |

| Area page | Building page |
|---|---|
| ![JVC page showing where its 1-bed prices, rent, yield and price change stand among other areas](screenshots/area-page.jpg) | ![Princess Tower page showing where its 1-bed price, rent and yield stand among other buildings in Dubai Marina](screenshots/building.jpg) |

| Rental yield | Arabic answer |
|---|---|
| ![Gross rental yield for 1-bed apartments in Dubai Marina](screenshots/rental-yield.jpg) | ![Arabic answer for 2-bed apartments in Dubai Marina, laid out right to left](screenshots/arabic-answer.jpg) |

## Filters

Each answer has a row of filters built from its query plan. A change is applied to the plan by code (`server/applyFilters.ts`), then checked and answered like any other, so no wording is involved. Only changes that fit are offered: a rent has no off-plan choice, and a price check always needs a bedroom count or a size. The link keeps them, as in `/?q=1-bed in JVC&beds=2&show=rent`. The AI backup's reading of a question is kept for a day, so changing a filter doesn't ask it again.

## Asking prices

Name the place, the price, and the bedrooms or the size. You can also give a price per sq ft. The code in `server/priceCheck.ts` compares the price with sales in the same place, of the same type and bedrooms, over the last 12 months.

- **Off-plan and ready stay apart.** If you don't say which, it uses ready homes and shows the off-plan result beside them.
- **Size** narrows the comparison to homes within 15% of it, with both ends included (`similarSizes`). With fewer than 10 of those, it compares the price per sq ft instead. An answer without a size asks for it, and adding it asks the same question again.
- **The verdict** has five steps, from where the price sits among similar sales, with those at exactly the same price counted as half lower: much lower than most (below 10%), lower than most (below 25%), in the usual range, higher than most (above 75%) and much higher than most (above 90%). Close to an edge it says the bottom (25 to 30%) or top (70 to 75%) of the usual range. It never says a price is good or bad.
- **At least 10 similar sales** are needed. With fewer, it says so and gives no result.
- **"Usual"** means the middle half of those sales. Area and building pages show the same range under each median (`ranges` in `server/areaPages.ts`), with the price per sq ft and a price check for each home in a part that opens. With 10 to 29 sales it's called a rough guide. `tests/homeRange.test.tsx` checks that both give the same figures.
- **"74% of similar sales were lower"** counts only sales below the price. Those at exactly the same price are neither lower nor higher. Rent checks work the same way.
- **The filters** show the type and status that were compared, also when the question didn't name them.
- **Unusually low prices** are left out, as in every other answer.

These rules came from measuring 5,943 real sales. The typical gap between a home's price and the median of its group was 11.6% with off-plan and ready mixed, 9.6% with them apart, and 7.7% with a similar size as well.

The list under an answer has the latest 25 sales. When a price check has a size, the sales closest to that size come first, in steps of 5% up or down (exactly 5% is in the first), with the newest first in each step (`closestInSize`). It never sorts by closeness to the asking price, because that would pick the sales that agree with it. The answer and the client report both say how the list is ordered. The client report follows the same order. Phones start with 8. Each sale shows its project, exact price and size, and links to the project's page if it has one. About 6% of sales have no project name, so those show the area instead.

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
- **Villas with no bedroom count.** The records leave it out for many villas, so they fit no row of the table. When 10 or more are left out, a last row counts every villa together, with its usual range and yearly prices, and says how many are in no other villa row. It has no yield, because it mixes sizes. With 50 or more villas sold, a place gets a page even if none has a bedroom count, as The Villa does: that page shows its rents by bedrooms and says why there's no yield. `data:validate` counts these villas again in SQL.
- **Rents by year.** Under the rents, a chart shows the median yearly rent since 2013 for the four kinds of home that rent most, with new and renewed contracts apart. Years with fewer than 10 contracts are gaps. The figures are the same as in an answer about rents year by year (`rentTrendsFor` in `server/areaPages.ts`).
- **How it compares.** For each kind of home, a page shows where the area stands on price per sq ft (ready and off-plan apart), new rent, yield and yearly price change, such as "Lower than 63 of 81 other areas". It names the lowest and highest areas and marks the middle one. Areas with exactly the same records, such as Dubai Harbour and Emaar Beachfront, count once, under the better-known name.
  - An area counts with at least 20 sales or new contracts of that home, and both for a yield. A figure needs at least 10 other areas to be shown.
  - Areas that share sales with the page's own area are left out. The others can still overlap each other, such as Dubai Marina and JBR. Leaving out every larger area that holds another moves a position by 3 percentage points on average, and by 11 at most.
- **Homes on the way** counts off-plan sales in projects that aren't finished yet, by planned end year, with the progress and planned end date of the largest projects. The area's yearly rent contracts are beside it for scale.
  - Whether a project is finished, its progress and its planned end date come from the Land Department's [project register](https://data.dubai/en/l/467654), joined by project number. It covers 99.9% of recent off-plan sales. A project that isn't in it counts as finished after 5 ready sales or 5 rent contracts, a rule that agreed with the register for 98% of projects.
  - Planned end dates change, and many have passed for projects still being built, so the page never calls a project late. The register's developer names aren't used, because every row repeats the master developer's.
- **Off-plan sales in unfinished projects.** The [market page](https://soldindubai.com/market) counts the same sales for all of Dubai by planned completion year, with the number of projects, for all homes, apartments or villas. Unsold homes aren't in it. The register gives a number of homes for each project, but about 1 unfinished project in 5 has more off-plan sales than that, so it isn't used.
- **Construction progress.** The page of an unfinished project shows its official progress and planned end date, and a finished one the month it was finished. About 95% of building pages match exactly one project in the register; the others show nothing. The finish date is left out when homes sold as ready more than 6 months before it, which happens in about 1 in 8 finished projects (`server/officialProjects.ts`).
- **Service charge.** A finished building's page shows the approved yearly service charge per sq ft for homes, from the Land Department's [list](https://data.dubai/en/l/466633). Parking, one-off meter fees and the building's own income aren't in it. Budgets are matched by project, or by name where the community fits. A building gets no figure when the latest budget is more than a year older than the list, when a second budget covers shared areas, when its towers differ by more than 20%, or when parts of the budget are missing (`server/serviceCharges.ts`).
  - **Earlier budgets.** Under it are up to five years of budgets, newest first, when at least three in a row can be compared. They stop at a year without one clear figure, from other budgets, or more than 1.5 times higher or lower than the next, which is probably part of a year. A year is marked when kinds of cost that came or went make up 5% of the charge. There's no yearly percentage, because a change in the budget isn't always a change in price.
- **Number of homes.** A building's page counts its homes by bedrooms, from the Land Department's lists of [units](https://data.dubai/en/l/470193) and, for villas, [buildings](https://data.dubai/en/l/459613). Shops, offices, hotel apartments and staff housing ("Single Room") aren't counted. Nor are unregistered homes in a finished project whose other homes are registered, because they were probably never built: Remraam lists 7,324 of them. It needs the page to cover one whole project, and the lists to be within 10% of the project register.
- **Sales per 100 homes.** Ready sales in the last 12 months, for buildings of 50 or more homes finished at least two years ago, beside the middle of all such buildings. Newer buildings are left out because many first sales are registered around handover. So are the few above 20, where an owner is probably selling a whole building, and buildings with villas, because about half of villa resales are recorded as sales of land (`server/buildingHomes.ts`). The lists' floors, parking, pools and lifts have too many gaps and mistakes to show.
- **An area's homes.** An area page counts homes now, homes being built and both by bedrooms, from the same lists. Homes now are those in finished projects, and those that aren't in a project. Homes being built are in unfinished projects with an off-plan sale in the last two years. An area with more yearly rent contracts than listed homes shows nothing, as many of its homes must be missing (`server/areaHomes.ts`).
  - The share the unfinished homes would add needs 500 homes now, and says "if all are finished", because some may not be. The number of projects can differ from Homes on the way, which counts them from the sales records.
  - Its sales per 100 apartments use projects finished at least two years ago with 500 or more apartments between them, beside the same figure for all of Dubai.
- **Yield after service charges.** Under a building's gross yield, for homes of the kind its official charge covers: the median new rent, less the charge for the median size of the homes rented, divided by the same median sale price (`web/src/yields.ts`). It isn't a net yield, as repairs, empty months, other fees and tax aren't in it. Areas don't have one, because their charge would be a guess.
  - It counts sales, not homes, so a home sold twice counts twice. Projects with no off-plan sale in two years are left out, as they may have stopped.
  - The finder warns when these sales outnumber the area's yearly rent contracts. The rule is in `server/homesOnTheWay.ts`, and `data:validate` works it out again in SQL for every area.
- **More buildings.** Under the projects with the most sales, a page links every other building in the area that has its own page, most sales first. Twelve show at first. The rest are in the page but hidden, so search engines can follow every link (`server/areaData.ts`).
- When a community makes up at least 95% of an official area's sales, they share one page under the community's name. Damac Hills 2 and Madinat Hind 4 are an example.
- `npm run cf:pages` writes each page, and the home page in both languages, as a finished HTML file with its figures inside, plus `sitemap.xml`. A visit reads no database rows and runs no Worker code, and search engines see the full page. `npm run cf:deploy` includes this step, then checks every file for unfinished parts and folders on this computer (`npm run check:dist`).
- Locally the same pages come from `/api/areas`, which the public site doesn't have.

## Building pages

`/buildings/princess-tower` (`/ar/buildings/princess-tower` in Arabic) covers one building or project, and `/buildings` lists them all. They are finished files, like the area pages.

- **Who gets one.** At least 30 sales in the last 12 months, with 10 or more of one kind of home. A building that falls below that loses its page at the next monthly update. The search still answers questions about it.
- **Finding the rest.** The box on `/buildings` also finds every named building without a page. It looks like the others in the list, with a median from 10 sales of one kind of home, and its row opens its own sales. Their names are one small file, `building-names.json` (`server/buildingNames.ts`), read only when someone searches.
- **Places offered while typing.** The main search box lists matching areas, projects and towers, by their official name, everyday name or Arabic name. Picking one puts its full name in the question and searches. The names are one file, `suggestions.json` (`server/suggestions.ts`), read when someone first uses the box. Every name in it is one the search reads as a single place. Without the file the box works as before.
- **One naming standard for every building.** The rules are at the top of `server/projectGroups.ts`:
  1. The official name comes first and is never changed.
  2. A project the records name is used as it is. Every tower on a project's page opens its own sales.
  3. Where the records leave the project blank, towers are grouped only if they're in `server/projectGroups.json`: numbered towers of one name (Sadaf 1, Sadaf 2), or a project people know (Shoreline Apartments, Oceana Residences). The page says the grouping is ours. If the records name the project of even one of them, the rest aren't grouped, because the page would look like the whole project.
  4. A name people use for a tower stands beside the official one ("Al Hatimi, also known as Shoreline 5") when the records or two sources agree.
  5. A building with only a code gets its community's name: "S-11 International City". Codes of single villas don't.

  Every update looks for new groups, new towers and new codes (`data/buildingGroups.ts`) and lists them in the monthly report. After changing the list, run `npm run data:monthly -- --rebuild`.
- **One page per project.** Towers whose sales nearly all belong to a larger project are listed on the project's page. A project that is also a community has only its area page.
- **Compared with the area.** Price per sq ft for the home sold most, against the same kind of home in the rest of the area, ready with ready or off-plan with off-plan. The building's own sales are left out of the area's side, and both sides need 10 sales.
- **Compared with other buildings.** For each kind of home, a page also shows where the building stands among the others in its official area on price per sq ft (ready and off-plan apart), new rent and yield, such as "Higher than 34 of 40 other buildings". Each figure needs at least 10 sales or new contracts, and at least 5 other buildings that have a page. Buildings that share sales are left out of each other's comparison. About 780 of the 970+ pages have enough to show it. The others keep the comparison with the area alone.
- **Same names.** When two areas have a building of the same name, the address includes the area.

## Rent or buy

`/rent-or-buy` (`/ar/rent-or-buy` in Arabic) compares the money you don't get back from renting and from buying a similar home. The page holds all its figures, so the sums run in the browser. A copied link carries the visitor's numbers after a `#`, which browsers don't send to the server.

- **Starting numbers.** The median ready sale price and the median new rent, only where the homes sold and rented are alike enough to have a yield. A building without enough contracts borrows its area's rent, with a label, if homes in the area cost about the same (within the same limits).
- **The sums** are in `web/src/rentBuy.ts`, month by month. Buying: fees, mortgage interest, service charge, repairs, selling, any change in price, and what the money could have earned. Renting: rent, the agent, Ejari, and the same lost earnings.
- **No forecast.** Prices and rents stay as they are unless the visitor changes them. The page shows how much prices would have to change for both to cost the same.
- **Service charge.** A building starts from its official charge when it has one. Other homes start from a guess, AED 18 per sq ft for apartments and AED 4 for villas, about the middle of the official ones. The page says which it is.
- **Assumptions.** Fees are typical published ones, checked in December 2026. The mortgage rate, a guessed service charge, repairs, selling fee and savings rate are starting points, labelled as such, and can all be changed. They need a look now and then: `DEFAULTS` and the fees are at the top of `web/src/rentBuy.ts`, and the December 2026 dates are in the page text.
- **Left out:** the 5% housing fee (tenants and owners both pay it), moving, furniture, insurance, and rate changes after a mortgage's fixed years.

## Finding areas

`/find` (`/ar/find` in Arabic) sorts areas for a goal, a kind of home and a budget, or for an [office or a shop](#finding-areas-for-an-office-or-a-shop). For homes, the page holds every area's figures, so choices need no request to the server, read no database rows and never leave the browser.

- **An area fits** when its median price or rent for that home is within the budget, from at least 20 deals in the last 12 months. Buying to rent out also needs a yield.
- **Ready or off-plan**, for both kinds of buying. An off-plan home earns nothing until handover, so its yield divides today's rents for finished homes in the area by the off-plan price, with the same safeguards as any other yield. The card shows the ready price and yield beside it.
- **A minimum price is optional**, for buying. A place then fits when at least 10 of its sales were in the range, both ends included, whatever its overall median is. The price and the middle half shown are worked out from those sales alone, and fewer than 30 get a small-sample warning. Rent, yield and size still cover the whole area or building and say so, because nothing links a rent to a home in a price range. Places with 1 to 9 sales in the range are listed apart, with only the count and a link. Every price of each area is in `find-prices.json`, which `data/cfPages.tsx` writes and which loads only when someone sets a minimum for areas.
- **Villas with any bedrooms**, for buying to live in. The records give no bedroom count for many villas, so those are in no other group. This choice puts all villas together, says so, and shows no rent or yield. Saved places and the comparison keep this choice, with the price of all villas. A few areas have enough villas for it but no page of their own. They link to their sales, and can't be saved or compared.
- **One order at a time.** The visitor picks it: most deals within the budget, highest gross yield, highest yearly rent (areas only), lowest price or rent, or largest home (apartments only, because a villa's recorded size can be its plot). There is no combined score, because its weights would be a guess. The order never changes which places are listed. A missing figure comes last, and equal ones follow the number of deals, then the address, so both languages agree.
- **Past growth never affects the order.** For studios, 1-beds and 2-beds from 2021 to 2026, an area's yield ranking carried over to the next year (rank correlation 0.68 to 0.91). Its price growth ranking mostly didn't (−0.38 to 0.67, and 0.04 to 0.26 in the latest year). Growth is shown as history.
- **No double entries.** Where a larger place shares sales with communities on the same list, it is left out when they hold at least half of its deals for that home, because it would mostly repeat them. Otherwise both are listed, and the larger one names the communities it includes. This is settled before sorting.
- **Share within the budget**, without a minimum, is read from 21 evenly spaced prices, so it's shown to the nearest 5%.

**Buildings** can be listed instead of areas, for both kinds of buying. A building fits when its median price for that home is within the budget, from at least 10 sales. Ready and off-plan homes are never mixed. Only buildings with their own page are listed, and buying to rent out also needs a yield from the building's own rents. The sales within the budget are counted from exact prices, so nothing is rounded. Buildings with equal figures are ordered by the larger share within the budget, then by name. The figures are in one file, `building-fits.json`, which loads only when someone chooses buildings.

The search uses the same figures, rule and order (`matchBuildings` in `server/buildingFitRows.ts`): "Which buildings in JVC have 1-beds under 1.2M?" lists the buildings with the most of these sales within the budget. It needs the bedrooms, counts ready homes unless the question says off-plan, and says so.
- **Off-plan against ready, by handover year.** Choosing off-plan also shows how the same apartments' price per sq ft changed from their first year on sale to their first year after handover, beside ready homes over the same time. For handovers in 2018 to 2020 the usual price was lower after handover. In 2023 to 2026 off-plan and ready homes moved within 3 points of each other, so the gains came from the market. The rule is in `server/offPlanHistory.ts`, and `data:validate` works it out again in SQL. The records have no handover dates, so a project's fifth ready sale stands in. Unfinished and cancelled projects aren't in it.
- **It isn't advice.** The page says what the records leave out: building quality, service charges, schools, transport and views.

## Comparing areas and buildings

`/compare` (`/ar/compare` in Arabic) shows the same kind of home in up to four areas. The page holds the figures of every area, so choosing another needs no request to the server and reads no database rows.

- **Same figures as the area pages.** `server/compareAreas.ts` takes them from there, so the two always agree. Yearly prices come from the table behind the yearly questions.
- **Too few is said, not guessed.** A price needs 10 sales, and a yield needs homes sold and rented that are alike enough. Without them the card shows a dash and the reason.
- **An area keeps its colour** when another is removed. The four colours were checked against each other for the common kinds of colour blindness, and each line also has its own dash pattern.
- **Links.** The areas, home and chart choice follow a `#`, as in `/compare#areas=jvc,dubai-marina&home=apartment-1`. Area pages link to a comparison with the two places closest in price.
- **Homes and sales activity.** Homes now, homes being built and sales per 100 apartments for each area, whichever kind of home is chosen. They're the figures from the area's own page, with a dash where that page doesn't show them.
- **Buildings.** `/compare/buildings` (`/ar/compare/buildings`) works the same way for every building or project that has a page, with links such as `/compare/buildings#buildings=princess-tower,torch-tower&home=apartment-1`. A building page links to a comparison with the two buildings in its area whose price per sq ft is closest for the same kind of home.
- **Range and size.** Each price has its usual range under it, the one on the place's own page. For apartments in buildings, the median size is there too, because a cheaper home may only be smaller. Villas have no size, as the recorded one can be the plot.
- **Service charge, yield after it, and completion.** A comparison of buildings shows them when at least one of the buildings has them, and says so for the others. The year is always beside a charge, as buildings can have different ones. Many buildings have no clear official figure.
- **Ready or off-plan first.** The figures start with off-plan prices when the visitor chose them, or when only off-plan has prices.

## Saved places

**Save**, on every area and building page and on each result of the finder, keeps the place in the visitor's browser (`web/src/saved.ts`). There are no accounts, and the list isn't sent anywhere.

- **The list:** `/saved` (`/ar/saved`) shows each place with its latest figures, the same as in the lists of areas and buildings. It reads one file with every place (`dist/saved-places.json`, `server/savedPlaces.ts`), so the site doesn't learn which ones were saved.
- **Which home:** a place saved from the finder keeps the home searched for, such as an off-plan 2-bed apartment. The comparison opens with that home when the places share one, and with off-plan prices when all of them were saved for off-plan homes. Otherwise it starts with ready prices. A place saved from its own page shows the home sold most there, and the finder's bookmark is on for that home with ready prices. Each place is on the list once, for the last home chosen.
- **Prices:** ready and off-plan are apart, with the yield under the ready price it's worked out from. Under each saved price is the number of sales behind it, as the total also counts other homes. The lists of areas and buildings show the same row (`web/src/components/PlaceRow.tsx`).
- **Comparing:** one button opens the saved areas, or the saved buildings, side by side. With more than four, the visitor chooses which.
- **Its limits:** the list is on one device, and some browsers clear it after a while without a visit. The page says so. A place that lost its page after a data update is mentioned, not dropped.
- **Search engines:** the page is marked `noindex` and isn't in the sitemap.

## Map

`/areas/map` (`/ar/areas/map` in Arabic) shows one circle for every place with a page. Colour is the ready or off-plan price per sq ft, yearly rent, gross yield or yearly price change of one kind of home, and size is how many of those homes sold. For a ready price or a yield, the circles, list and details count ready sales only, and for an off-plan price, off-plan sales only, and they say so.

- **Same home everywhere.** Comparing all homes at once would mostly show where villas are, so you choose the home: studio to 3-bed apartments, or 3- and 4-bed villas. Places with fewer than 10 sales of it get a dashed outline and no figure.
- **Price change** compares price per sq ft in the latest 12 months with the 12 before. The median of all sales moves whenever different buildings sell, so each project is compared only with itself, ready and off-plan apart, and the figure is the average of those changes, weighted by sales. A project needs 5 sales in each year, with median sizes within 15%, and a place needs 20 in each. Sales with no project name are left out: in one area they alone made 2-bed prices look 58% higher. A figure is also left out when re-drawing its sales at random shows it could be off by more than 5 points (a 90% range). New launches have no earlier price, so they don't count. See `server/priceChange.ts`.
- **The same records are ranked once.** Two places can hold exactly the same sales of a kind of home, such as Dubai Harbour and Emaar Beachfront inside it. Both keep their circle, but the list ranks the better-known name and says which other place repeats it (`markRepeats` in `server/areaMap.ts`).
- **Points, not boundaries.** Each position is one point from OpenStreetMap, kept in `server/areaPoints.json` with its OpenStreetMap ID. Every official area's point was checked to lie within that area's extent. Sobha Sanctuary, LUNAYA and Jaddaf Waterfront aren't in OpenStreetMap, so they sit near the middle of the larger area, and the page says so.
- **No outside map service.** The coast and main roads are drawn from `server/mapShapes.json`, made by `npx tsx data/mapShapes.ts`. The page loads nothing from other sites.
- **A new place** without a point is listed under the map, and `npm run cf:pages` names it so its position can be added.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). `server/areaPoints.json` and `server/mapShapes.json` are under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not this repository's licence.

## Market

`/market` (`/ar/market` in Arabic) covers all of Dubai: the newest month beside the same month a year earlier, the last 24 months, this year beside last year, and every year since 2015. The figures are in the page, so it reads no database rows.

- **What changed.** Up to five sentences under the headline figures, written by code (`changes` in `web/src/market.ts`): off-plan and ready sales against a year earlier, which of the two moved the total most (beside its usual weight), the number and share of ready homes with an estimated mortgage, and how many months it has gone on. It says where sales changed, never why.
- **Sales or value.** The sales chart shows the number of sales, split into off-plan and ready, or their total value (`show=value` in the link). "This year and last" draws January to December as two lines (`by=compare`), with nothing for months still to come.
- **Price changes by area** (`/market/price-changes`, `/ar/market/price-changes`). Areas ranked by how much the price per sq ft of one kind of home changed, ready or off-plan. It compares the latest 12 months with the 12 before, or the latest 6 with the 6 before (`period=6` in the link). It uses the map's rule (`server/priceChange.ts`), but never mixes ready and off-plan. Each area opens to show both periods' changes and the projects behind its figure, with both prices and both sales counts, and says when it is only one project. Two places with exactly the same sales are listed once, under the smaller one. Three months aren't offered: few areas have enough alike ready sales, and most of their changes are smaller than their own possible error. `data:validate` counts every official area again in SQL.
- **Sales by price.** The last 12 months in the same price bands as the mortgage shares. Off-plan and ready are each a share of their own sales, and need at least 100.
- **Unfinished periods.** A year that isn't over is drawn as a lighter bar labelled "2026 so far", and an unfinished year or quarter as a hollow dot.
- **Apartments or villas.** A filter changes every figure and chart on the page, and the link keeps the choice (`/market#homes=villas`). `by=year` in the link opens the yearly charts.
- **Same sales as everywhere else.** Apartments, villas and townhouses, without the unusually low prices. "How these are counted" says how many that leaves out of the footer's total. A part year is compared only with the same months of the year before.
- **Prices, like for like.** Prices of ready homes by quarter since 2020, apartments and villas apart. Homes with the same number of bedrooms in the same project and official area are compared only with each other, and one figure per quarter is fitted to all of them (`server/priceTrend.ts`). Off-plan homes are left out, as developers set those prices, and so are sales without a project name. In tests, re-drawing the projects moved the yearly change by about 1 point for apartments and 1.6 for villas, and later months moved past quarters by under 2%. Before 2020 there are too few sales: different methods gave very different answers. A new quarter shows once it has two months of sales.
- **Mortgages are an estimate.** The records don't link a mortgage to its sale. A ready sale counts when a mortgage was registered on the same day for a home of the same size in the same area, project and building, and two sales never share one mortgage (`data/market.ts`). Some areas, such as Dubai Silicon Oasis, file home loans as "Development Mortgage", and those count too. The typical loan matched this way is 80% of the price, and under 1% of the loans since 2020 are larger than the price. About 1 in 20 ready sales has a matching mortgage in the two months after, which isn't counted. The market page shows the share by price, and area pages show it for apartments and villas with at least 100 ready sales in the last 12 months (`server/mortgages.ts`).
- **Mortgage questions.** Search can't answer them, because the records don't say how a buyer paid. The reply links to the market's estimate and, when the question names an area with one, to that area's (`MORTGAGE_REASON`).
- **The rest aren't "cash".** Some loans are registered later or in another way, so the page doesn't call them that.
- **Checked each month.** `data:validate` counts every month again from the raw files, and the monthly update warns when the mortgage share moves far from the usual one.

## Monthly reports

`/reports/december-2026` (and the same under `/ar`) is a short report on one month, and `/reports` lists them. The first public one is December 2026 (`FIRST_REPORT`). Until its data is in, there are no report pages, no link and nothing in the sitemap.

- **What it shows.** Homes sold, their total value, the off-plan share and the estimated mortgage share, each beside the same month a year earlier and the month before. Then prices of ready homes, like for like, the busiest areas, the biggest changes in sales and the projects with the most sales. December adds the full year beside the year before.
- **Written by code.** Every sentence comes from the figures. The report says what happened, not why or what comes next. An area's change names a project only when that project makes up at least half of it.
- **Always matches the site.** Every update works out each report again from the dated sales, so a late or corrected sale changes it too. The page shows the date of the official file. Prices use only sales up to that month.
- **Left out on purpose.** Prices of single areas, because one month has too few sales in most of them.
- **Share picture.** Each report has a preview picture in both languages, which can be saved from the page.
- **Checked each month.** `data:validate` counts every area and project in the reports again in SQL.

## Sales records

`/sales` (`/ar/sales` in Arabic) lists the registered home sales of the last 12 months, one area at a time, 25 to a page.

- **Filters.** Area, building, type, bedrooms, ready or off-plan, price, size and months, sorted by date, price, size or price per sq ft. The address keeps every choice (`/sales#area=jvc&type=apartment&beds=1&status=ready`), so a link opens the same list.
- **Homes, offices and shops.** A switch under the heading opens the same list for each. The area, price, size, dates, ready or off-plan and sorting go along. A building, a kind of home and bedrooms don't. An area without such sales says so and shows nothing else. `/sales` opens the area with the most sales, and that area isn't taken along until the visitor chooses it.
- **Usual figures.** Above the list are the median price, price per sq ft and size of every matching sale, not just the page shown. Ready and off-plan are kept apart, groups under 10 sales show none, and a note says when different kinds of homes are mixed.
- **Details.** A sale opens to show its size and price in both units, its official area and its transaction number. The records have no unit number, floor or view.
- **Links that no longer fit.** If the area or building in a link isn't in the records, the page says what it shows instead. Limits given the wrong way round are swapped.
- **Unusual prices.** Sales registered far below similar homes are left out and counted under the list, and can be shown on their own.
- **Same sales as the answers.** "View all matching sales" under an answer opens exactly the sales behind it, and tests compare the counts. Comparisons, rents and yearly history have no such link, and neither do buildings whose sales the records list only under a larger project.
- **No database reads.** The build writes one file for each area (`dist/records/`, from `server/salesRecords.ts`), and the browser filters it. The largest has about 15,700 sales and is under 200 KB compressed.

### Finding areas for an office or a shop

A switch under the heading opens the same page for offices or shops (`/find#kind=offices&budget=1100000&status=ready`). It finds past purchases only: there are no rents or yields for them. A choice made while the page is still loading waits for its code, so the filters in the address aren't lost. The sales pages and the language button work the same way.

- **One set of rules.** It reads the file behind `/commercial/sales` and uses the same filters, medians and areas (`web/src/sales.ts`), so an area always has the same sales as the list it opens. `web/src/findCommercial.ts` only groups and sorts them. The file (under 100 KB compressed) loads when someone chooses offices or shops.
- **An area is listed** when any of its sales match. Prices need 10 matching sales. Areas with fewer come last, with only the count and a link.
- **The prices are those of the matching sales,** so they follow the budget. The card also says how many of the area's ready, or off-plan, sales match.
- **Orders:** most matching sales, lowest median price, lowest median price per sq ft, or largest median size. With ready and off-plan together, each has its own list in that order.
- **Switching** takes the prices to buy and ready or off-plan along, and sizes between offices and shops. A yearly rent never becomes a price, and each kind is otherwise as the visitor left it.
- **The budget box** on `/commercial` opens this page with its choices filled in.

## Offices and shops

What offices and shops sold for, on pages of their own (`/commercial`). They never mix with homes: they have their own import, rules and files.

- **The first page** has both side by side, and says what isn't shown and why. A budget box opens [the page that finds areas](#finding-areas-for-an-office-or-a-shop).
- **`/commercial/offices` and `/commercial/shops`** list every area with at least 10 sales by its median price per sq ft, ready and off-plan apart, with prices by size, by year and by month. The areas can be searched, and sorted by sales or by price.
- **An area's page** (`/commercial/offices/business-bay`) adds every building or project, most sales first, and the latest sales. It needs at least 20 sales in 3 projects. Smaller places open their list of sales instead.
- **When one project makes up half or more of an area's sales,** the page says so first.
- **Service charges.** An area's page lists the approved yearly charge per sq ft of each building with ready sales, where the Land Department's list has one clear figure for offices or for shops, and says how many buildings have none. The two budgets before are shown by the same rule as for homes.
- **Offices or shops on the way.** An area's page counts off-plan sales in unfinished projects by planned end year, with the official progress of the largest ones. It needs 20 such sales in 3 projects. `/commercial/offices` and `/commercial/shops` have the same for all of Dubai.
- **`/commercial/sales`** lists every sale, with filters for area, building, price, size and date. It shows which areas the matching sales are in, with a median price, size and price per sq ft for each. The choices stay after the `#`, so they never reach the server.
- **Links go both ways** between an area's homes, offices and shops, and between `/commercial` and `/market`, which counts homes only.
- **Questions about offices or shops** are still refused by the search box, which only knows homes. The answer links to these pages.
- **Rents and yields aren't shown.** Most registered office rents are for virtual offices and shared desks. Some shop contracts cover several units, and their rents vary widely within an area.

The rules are in [Offices and shops](commercial-methodology.md), the official names in [Property classification](property-classification.md), and what the records hold in the [audit](commercial-data-audit.md).

## About the data

`/about-data` (`/ar/about-data` in Arabic) says in plain words where the figures come from, how each kind is worked out, what the records can't show, how questions are read, and answers common questions (`#faq`). Its dates and counts come from the data. When one of those rules changes, change its sentence in `web/src/components/AboutDataView.tsx` too. The footer of every page links to it and keeps the DLD credit, which the data licence asks for.

## Privacy policy and terms

`/privacy` and `/terms` (and `/ar/…`) are in `web/src/components/LegalViews.tsx`. Each line of the policy describes what the code or Cloudflare does, so change them together, and change that page's date in `LEGAL_DATES` with the words. A lawyer hasn't reviewed either page. Have that done before charging money, running ads or passing leads to lenders.

An answer's address holds the question, and Cloudflare's request logs record the `Referer` header. Two settings keep questions out of those logs: `Referrer-Policy: strict-origin` (`data/cfHeaders.ts`, `worker/index.ts`) and `redact_query_string` (`wrangler.jsonc`).

## Client report and share card

Answers about sales, rents, rental yields and yearly figures can become a client report, in English or Arabic. A list of areas can't, but it can be shared as an image or a link. Select **Create client report**, add an agent name and, optionally, an agency and a note, then preview it. The agent's name and agency stay in the browser's local storage and are never sent to the API. The note isn't saved, and a new question or a changed filter starts with an empty one, so it can't reach another client. While a changed filter loads, the report and share buttons wait for the new figures. The keyboard and screen readers stay in an open preview, share card or human check, and Escape closes it (`web/src/popup.ts`).

A sales report includes the key figures, the monthly chart, ten comparable sales with their exact registered prices, and the filters used. A price check adds its chart, with the asking price marked among the similar sales. When an answer covers both off-plan and ready homes, the report and the WhatsApp summary give each its own median first, and label the joint figures. Rent and yield reports show the figures by home, the rent check if there is one, and the yearly chart with its figures. Yearly reports show that chart and its figures. Each report credits the DLD dataset its figures come from, and leaves out the site's tips on what to ask next. Use **Print / Save PDF** for an A4 copy, or copy a short summary for WhatsApp. Charts are redrawn at the width of the paper (`ChartSize`), so a report made on a phone prints like any other. Share-card images are made in the browser with `html-to-image`. Sent from a phone, the image has a caption with the question and a link that opens the same answer.

**Printing any other page** prints the page itself, in light colours, without its menus, search box and filters. Wide tables are fitted to the paper, so no price is cut off, a sale is never split between two pages, and the source and the disclaimer come last.

## Design

- **Menus:** from tablet width up, the header has Explore, Market, Sales records and Tools, with a line under the current page. Phones have one menu button. Both open before the page's code has loaded.
- **Where an area is:** each area page opens with a small map of its part of Dubai, with up to three well-known places to find your way by (`server/areaSpot.ts`). The background is one picture for each theme, drawn by `npm run data:map-pictures`. Run it again after changing the map's colours or shapes; a test checks this.
- **Links to answers:** an answer's address is `/answer?q=…` (`/ar/answer` in Arabic). The Worker sends the home page there with a link preview of its own (`worker/answerPage.ts`): what was asked, and the picture of the area or building. The preview is worked out from the question's plan, without the database or AI, so it doesn't give the result and never repeats the visitor's words. Older `/?q=…` links still open, with the home page's preview.
- **Logo:** an arch with three rising towers (`web/src/logo.ts`), used in the header, the footer and the preview pictures. The browser icon has two towers, so it stays clear when small. After a change, run `npm run logo:icons`, which also draws `docs/logo.svg` and `docs/logo-profile.png` (for social profiles). It redraws the home page's preview pictures too.
- **Themes:** light (desert sand) and dark (Dubai at night), following the system setting until you choose one with the header toggle.
- **Accents:** gold and Gulf teal, a stylised Dubai skyline and a faint eight-point star pattern.
- **Mobile:** the main price shows first, and sales show as compact cards on phones and as a table on larger screens.
- **Accessibility:** `/` focuses the search, visible focus rings throughout, and reduced-motion support.
