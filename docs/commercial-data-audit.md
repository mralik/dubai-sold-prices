# Audit of the commercial data

What the official files hold about offices, shops, land and hotels, and whether it's good enough to publish. This is a snapshot of the exports of 28 December 2026, for sales from December 2025 to November 2026. It isn't updated each month: `data/processed/commercial.report.json` has the current counts.

## Sales, by official class

Every class with at least 5 sales in the 12 months. No class here has a missing or zero price or size.

| Usage / type / sub-type | Sales | Ready | Off-plan | AED bn | Areas | No project name |
|---|---:|---:|---:|---:|---:|---:|
| Residential / Unit / Flat | 128,478 | 33,337 | 95,141 | 233.62 | 70 | 6% |
| Residential / Villa / Villa | 13,203 | 3,609 | 9,594 | 52.64 | 37 | 3% |
| **Commercial / Unit / Office** | **5,283** | **1,942** | **3,341** | **26.09** | **32** | **6%** |
| Residential / Land | 4,357 | 4,357 | 0 | 35.59 | 86 | 13% |
| Commercial / Land | 2,885 | 2,885 | 0 | 51.75 | 57 | 29% |
| Hospitality / Unit / Hotel Apartment | 2,342 | 978 | 1,364 | 4.75 | 20 | 4% |
| Other / Land | 2,148 | 2,148 | 0 | 38.05 | 54 | 23% |
| **Commercial / Unit / Shop** | **1,604** | **671** | **933** | **6.47** | **42** | **15%** |
| Residential / Villa / no sub-type | 1,390 | 1,390 | 0 | 10.77 | 69 | 58% |
| Hospitality / Unit / Hotel Rooms | 934 | 573 | 361 | 0.96 | 13 | 0% |
| Multi-Use / Land | 747 | 747 | 0 | 14.65 | 11 | 4% |
| Commercial / Villa | 627 | 627 | 0 | 10.66 | 30 | 49% |
| Commercial / Building | 284 | 284 | 0 | 9.20 | 48 | 99% |
| Industrial / Land | 159 | 159 | 0 | 4.68 | 7 | 99% |
| Residential / Commercial / Land | 140 | 140 | 0 | 1.00 | 2 | 1% |
| أخرى / Land | 126 | 126 | 0 | 1.91 | 6 | 50% |
| Residential / Building | 118 | 118 | 0 | 2.29 | 44 | 93% |
| Other / Villa, أخرى / Villa | 104 | 104 | 0 | 1.23 | 18 | 19% |
| Industrial, Other, Multi-Use and Agricultural / Building | 58 | 58 | 0 | 2.52 | – | – |
| Commercial / Unit / Show Rooms | 11 | 2 | 9 | 0.04 | 2 | 0% |
| Industrial / Unit / Workshop | 10 | 10 | 0 | 0.01 | 1 | 0% |
| Residential / Unit / Stacked Townhouses | 8 | 8 | 0 | 0.02 | 1 | 0% |
| Industrial / Villa | 8 | 8 | 0 | 0.12 | 1 | 25% |
| Storage / Unit / Warehouse | 7 | 7 | 0 | 0.03 | 2 | 100% |
| Agricultural / Land | 5 | 5 | 0 | 0.09 | 3 | 100% |

The figures for homes are before the site's own rules. Records marked "Mortgages" and "Gifts" aren't sales and are never counted.

## Offices and shops since 2015

| Year | Offices | Shops |
|---|---:|---:|
| 2015 | 2,385 | 525 |
| 2016 | 1,658 | 439 |
| 2017 | 1,580 | 463 |
| 2018 | 1,223 | 295 |
| 2019 | 1,323 | 266 |
| 2020 | 912 | 244 |
| 2021 | 1,851 | 473 |
| 2022 | 2,241 | 727 |
| 2023 | 2,794 | 1,088 |
| 2024 | 2,962 | 1,303 |
| 2025 | 4,568 | 1,527 |
| 2026, to November | 4,703 | 1,420 |

- **Transaction numbers** are unique across the whole export.
- **Building names** are on every office and shop sale, so a missing project name can be replaced by the building.
- **Unusual sales:** parts of units of 30 to 90 sq ft sold one after another, blocks of units in one building at one low price, and a few prices of a few dirhams per sq ft in earlier years. The rules are in [Offices and shops](commercial-methodology.md#sales-that-are-listed-but-not-counted).
- **Concentration:** in several areas nearly all office sales are in one project, so those areas have no page of their own.

## Other files

| File | Offices and shops | Good enough? |
|---|---|---|
| Rent contracts | About 272,700 office rows in 12 months, 65% of them for a "virtual unit". About 76,000 shop rows, 45,300 of them usable | Not yet. Offices: only a few areas, such as Business Bay and JLT, look plausible. Shops: better, but about 1 in 11 contracts covers several units (1 in 5 rows), and in more than half of the areas with 30 or more new contracts the middle half of rents spans more than double |
| Project register | Joins by project name, as for homes | Yes. Unfinished projects are shown with their progress and planned end date |
| Service charges | Per project and usage | Yes, by the rule for homes. Buildings without one clear figure show none |
| Units, buildings | Register offices and shops too | Not used. The share of units sold isn't shown for commercial property |

## Decision

| Group | Published | Reason |
|---|---|---|
| Offices, shops | Sales | Enough sales, complete records, and every figure matches a separate count |
| Office and shop rents, yields | No | Licence addresses and shared desks can't be told apart from real offices everywhere, and shop rents vary too much within an area |
| Residential land | No | Many sales, but many plots are registered in blocks at one price, and the area that may be built isn't given |
| Commercial, industrial and mixed-use land | No | As above, and plots differ far more |
| Hotel apartments and rooms | No | A few projects make up most sales |
| Everything else | No | Too few sales, or each property is different |

The reasons are explained in [Offices and shops](commercial-methodology.md#what-isnt-shown-and-why).
