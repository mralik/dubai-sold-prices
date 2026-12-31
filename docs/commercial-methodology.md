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

## When a place has a page

- **A page** needs at least 20 counted sales in at least 3 buildings or projects. The rest are rows in the table that open their list of sales.
- **A median or range** needs at least 10 sales. With fewer, the page shows a dash and the number of sales, never a zero.
- **10 to 29 sales** are marked "rough guide".
- **A note** says so when half or more of a place's sales are in one project.

The limits are `COMMERCIAL_PAGE` in `server/commercial.ts` and `server/thresholds.ts`. An area whose sales are nearly all in one community gets the community's page, not a second copy of it.

## What isn't shown, and why

| Left out | Why |
|---|---|
| Office and shop rents | About two thirds of office contracts in the rent export are for a "virtual unit", which is a licence address and not a space. Many of the rest are identical contracts for shared desks. A median would describe licences, not offices |
| Yields | They need a rent that can be trusted |
| Land | One area can have plots for a villa and for a tower. The records don't give the floor area that may be built, so a price per sq ft of land can't be compared. Hundreds of plots are also registered on one day at one price |
| Whole buildings and commercial villas | Each one is different, and few are sold |
| Warehouses, showrooms and workshops | Too few are sold as units in a year |
| Hotel rooms and hotel apartments | Sold as investments in a few hotels, with very different prices |

These are classified and counted at each import ([Property classification](property-classification.md)), so a later version can use them.

## Known gaps

- The records don't show the floor, fit-out, parking, service charges or whether a tenant was in place.
- About a third of ready shops have no project name. They use the building's name, which every record has.
- Yearly medians cover whatever sold that year, so part of a change can come from different buildings.
- All registered sales are counted, including "initial sales", as for homes.
- Off-plan prices are mostly set by developers, and a few large launches can lead a place's figures.

## Checks

- `npm run data:commercial` rebuilds the files. `data:update` and `data:monthly` include it.
- `npm run data:validate` also counts the offices and shops again with separate SQL on the raw export, with the rules written a second time, and compares every place: counts, medians, ranges and values (`data/commercialValidate.ts`).
- The monthly report compares the new counts with the live ones, and warns about a new official class or a month with few sales.
