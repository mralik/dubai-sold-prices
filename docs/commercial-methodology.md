# Offices and shops

How the figures on `/commercial` are worked out, and what they can't show. Homes have their own import and rules, which these pages don't use or change.

## What's shown

- **Sales of offices and shops** registered as commercial units, for the same 12 complete months as the homes, with yearly medians since 2015.
- **Four figures for each place:** the median price per sq ft and the median whole price, for ready and off-plan sales apart. The price per sq ft comes first, because offices differ far more in size than homes do.
- **The usual range** is the middle half of sales, as for homes.
- **By size**, by building, by year and by month, and every sale one by one.

Medians come from the individual sales. They're never an average of other medians.

## Sales that are listed but not counted

The rules for homes don't fit offices, so these were set from the office and shop records themselves. The limits are in `server/commercial.ts` and the code in `server/commercialLeftOut.ts`.

| Name | Rule | Why |
|---|---|---|
| `part` | Smaller than 100 sq ft | Small parts of one unit, sold to several buyers |
| `nominal` | Under AED 100 per sq ft | Not a market price in any year since 2015 |
| `low` | Under 30% of the median of its building, which has at least 10 sales of the same kind and status | Often a share, or a transfer at a set price |
| `block` | At least 10 sales in one building at one price per sq ft, below half the median of its other sales, of which there are at least 5 | Many units moved together, which would drag the median down |

A sale in the 12 months is compared with those 12 months, and an older one with its calendar year. Nothing is hidden: these sales are on the list of sales, under "Show them", and each keeps its reason in `data/processed/commercial.json`. High prices are never left out, but the import reports any above AED 20,000 per sq ft.

Records that can't be used at all (no date, price or size, or a repeated number) are counted by reason in `data/processed/commercial.report.json`.

## Which registrations count as a sale

Every kind of record in the official "Sales" group counts, as for homes. Only the rules above leave a sale out. The group holds several procedures. DLD publishes no definitions, so these names are translated from the Arabic, and nothing is left out because of its name alone.

| Procedure in the English files | Arabic name | In words | How common |
|---|---|---|---|
| Sell - Pre registration | بيع - تسجيل مبدئي | Off-plan sale | Nearly all off-plan sales |
| Sell | بيع | Sale | Most ready sales |
| Sell Development, Development Registration | بيع حق منفعة، تسجيل حق منفعة | A right to use the unit for a period (usufruct), not full ownership | A few in a hundred ready offices, fewer shops |
| Development Registration Pre-Registration | تسجيل حق منفعة - تسجيل مبدئي | The same right to use a unit, bought off-plan | One office in the 12 months to November 2026 |
| Delayed Sell | بيع مبدئي | Initial sale | About 1 in 8 ready shops, few offices |
| Sale On Payment Plan | بيع مقيد بسنوات الدفع | Sale tied to a payment period | Few |
| Lease to Own Registration | تسجيل إيجارة تنتهي بالتملك | A bank's lease that ends in ownership | Few |

What this does to the figures, checked in December 2026:

- **Rights of use** are nearly all in Dubai Silicon Oasis and Dubai Investment Park 1, where they are the normal way to buy. In the towers that have both, they sold at much the same price per sq ft as the other sales. Without them, the median for ready offices in all of Dubai would be about 4% higher, because those two areas cost less than most. No area with a page would move by more than 1%.
- **The rest** can move a small area. Ready offices in Al Thanyah First (Barsha Heights) would be about 5% higher without five payment-plan sales in one tower, and ready shops in Al Merkadh about 5% lower without 30 initial sales, which are in newer buildings.
- Those are real differences between buildings, so leaving these sales out would hide part of the market.

The number for each procedure is under `procedures` in `data/processed/commercial.report.json` after each import. Those numbers include the sales left out by the rules above (73 of 6,887 in the 12 months to November 2026), so they add up to slightly more than the counts on the pages.

## When a place has a page

- **A page** needs at least 20 counted sales in at least 3 buildings or projects. The rest are rows in the table that open their list of sales.
- **A median or range** needs at least 10 sales. With fewer, the page shows a dash and the number of sales, never a zero.
- **10 to 29 sales** are marked "rough guide".
- **A note** says so when half or more of a place's sales are in one project.

The limits are `COMMERCIAL_PAGE` in `server/commercial.ts` and `server/thresholds.ts`. An area whose sales are nearly all in one community gets the community's page, not a second copy of it.

## Sales by area

The list of sales shows which areas the matching sales are in, with medians for ready and off-plan apart. A median needs 10 matching sales.

- A sale counts in its official area. Where a community stands for the area, as JLT does for Al Thanyah Fifth, it counts in the community.
- A row always has the same sales as the list it opens. `npm run data:validate` checks this. A few sales outside the community are listed under the official name, and a sale of the community in another area counts in both. The page says so when that makes the areas add up to more than the total.

## Service charges

The rule is the one for homes (`server/serviceCharges.ts`), with the budgets the list calls "Offices" or "Retail" in place of "Residential". A building gets a figure only when its latest budgets are complete, recent and within 20% of each other, and none of them is for a shared area. It's kept to two decimals, as the list gives it. Parking, one-off meter fees and the building's own income aren't in it. The two budgets before are shown when all three years are in a row and come from the same budgets, with a mark when the kinds of cost changed. International City's shops have almost none, as few of its buildings are on the list.

## Offices and shops on the way

The rule is the one for homes (`server/homesOnTheWay.ts`), with three differences:

- Projects are matched by name and official area. Motor City and JVC each have a tower called Capital One.
- Only projects in the register count. Every project with an off-plan sale in the last 12 months is in it. One that isn't, such as Polaris, first sold in 2009, has probably stopped.
- An area needs 3 unfinished projects as well as 20 sales.

Sales are counted since each project was first sold, so there can be more than in the page's 12 months, which is all that a project's link opens. The page says so. The progress is the whole project's, which can include homes. `data/homesOnTheWay.ts` writes both to `data/processed/commercialExtras.json`, and `data:monthly` stops if the next month's file loses them.

## What isn't shown, and why

| Left out | Why |
|---|---|
| Office rents | About two thirds of office contracts in the rent export are for a "virtual unit", which is a licence address and not a space. Many of the rest are identical contracts for shared desks. A median would describe licences, not offices |
| Shop rents | About 1 in 11 shop contracts covers several units at once, and they're 1 in 5 of the rows. In more than half of the areas with 30 or more new contracts, the middle half of rents per sq ft still spans more than double. Some areas look steady, such as International City, so this could be looked at again |
| Yields | They need a rent that can be trusted |
| Land | One area can have plots for a villa and for a tower. The records don't give the floor area that may be built, so a price per sq ft of land can't be compared. Hundreds of plots are also registered on one day at one price |
| Whole buildings and commercial villas | Each one is different, and few are sold |
| Warehouses, showrooms and workshops | Too few are sold as units in a year |
| Hotel rooms and hotel apartments | Sold as investments in a few hotels, with very different prices |

These are classified and counted at each import ([Property classification](property-classification.md)), so a later version can use them.

## Known gaps

- The records don't show the floor, the fit-out or whether a tenant was in place. A parking field marks nearly every office and most shops, but not how many spaces come with a unit, so it isn't used.
- About a third of ready shops have no project name. They use the building's name, which every record has.
- Yearly medians cover whatever sold that year, so part of a change can come from different buildings.
- Off-plan prices are mostly set by developers, and a few large launches can lead a place's figures.

## Checks

- `npm run data:commercial` rebuilds the files. `data:update` and `data:monthly` include it.
- `npm run data:validate` also counts the offices and shops again with separate SQL on the raw export, with the rules written a second time, and compares every place: counts, medians, ranges, values, unfinished projects (by project number) and service charges (`data/commercialValidate.ts`).
- The import stops, and saves nothing, when any month since 2015 has no office sales or no shop sales. The records have some of each in every month, though only 3 shops in April and in May 2020.
- The monthly report compares the new counts with the live ones, and warns about a new official class or a month with few sales.
