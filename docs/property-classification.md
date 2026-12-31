# Property classification

Each official record has a usage, a type and a sub-type. `server/propertyClassification.ts` is the only place that turns them into the site's own names, and `tests/commercial.test.ts` checks it.

- **One class for each record.** Land is decided first, by its type. Then the usage decides the category, and the type and sub-type the kind.
- **A combination that isn't listed is "unknown".** It's never read as a home or an office. `npm run data:commercial` and the monthly report name each new one.
- **Official names are kept as they are.** Capital letters and extra spaces make no difference.
- **Homes still use their own import** (`data/importer.ts`). This list agrees with it, but doesn't change it.

| Category | Kind | Official usage / type / sub-type | On the site |
|---|---|---|---|
| Residential | Apartment | Residential / Unit / Flat, Unit, Stacked Townhouses | Yes |
| | Villa | Residential / Villa / Villa, or no sub-type | Yes |
| | Townhouse | Residential / … / Townhouse | Yes |
| | Building | Residential / Building | No |
| Commercial | Office | Commercial / Unit / Office | Yes |
| | Shop | Commercial / Unit / Shop | Yes |
| | Showroom | Commercial / Unit / Show Rooms | No |
| | Warehouse | Storage / Unit / Warehouse | No |
| | Workshop | Industrial / Unit / Workshop | No |
| | Building, villa | Commercial / Building, Commercial / Villa | No |
| | Other | Gymnasium, Clinic, Nursery, Store | No |
| Land | Residential, commercial, industrial, hospitality, agricultural | The usage / Land. Storage land counts as industrial | No |
| | Mixed use | Multi-Use / Land, Residential / Commercial / Land | No |
| | Other | Other / Land, أخرى / Land | No |
| Hospitality | Hotel apartment, hotel room, hotel building | Hospitality / Unit or Building | No |
| Other | Other | Buildings and villas with any other usage, parking, parts of units | No |

**Cases worth knowing**

- **Warehouses and workshops** aren't filed under Commercial. The records put them under Storage and Industrial, so looking only at "Commercial" would miss them.
- **Stacked Townhouses** are registered as units, and the homes' import counts them as apartments. That stays, so no home figure changes. There are only a handful of sales a year.
- **"أخرى"** is Arabic for "Other". Some rows have it in the English column.
- **Commercial villas** are mostly villas on plots with a commercial usage. They aren't shown as homes or as offices.

[Why some of these aren't shown](commercial-methodology.md#what-isnt-shown-and-why)
