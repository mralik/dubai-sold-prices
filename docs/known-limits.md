# Known limits

What the site can't do, and what the records leave out.

- The built-in reader handles common wording only. It corrects common misspellings and those of place names, but not every typo. See [Accuracy](how-it-works.md#accuracy).
- About 600 buildings have no usable Arabic name in the DLD files (missing, damaged or in Latin letters), so they show in English. The generated SQL and the Claude reader's own refusals also stay in English.
- It can use one price range, one range of sizes and one rent limit in a question. Sizes work for sales in a named place over the last 12 months, not for rents or yearly figures. It can rank areas by their number of sales, but not by price, and it can't pick out home types such as penthouses, which the records rarely label. For those it offers searches for large apartments instead, and only ones that have sales. It says so instead of answering without them, and it warns about any other word it didn't use.
- Rent limits count new one-year contracts. Where a place has many, the count is read from 41 evenly spaced rents, so it's a close estimate and the answer says "about".
- It compares up to four places, bedroom counts or both together in one question, but not property types.
- Parking, metro and freehold filters are left out on purpose. The records list parking for almost every apartment and never for villas, more than half have no metro station, and only the rent files say whether a home is freehold.
- The public demo answers one area or community at a time, to stay within Cloudflare's free plan.
- Some villa sales have no bedroom count in the records. In a few places, such as The Villa, none of them do. A question about bedrooms there gets a note saying so, and prices can still be checked by size. Area pages show those villas in one row for every size, and The Villa's page has only that row. It mixes sizes, so it has no rental yield.
- "The villa" is everyday English as well as the name of a community. It means the community at the start of a question or after "in", when no other place is named, and in a comparison.
- Yearly medians cover whatever sold that year, so part of a change can come from different buildings selling. They aren't a like-for-like price index.
- Unusually low prices can only be spotted in buildings with at least 10 similar sales in the period. A few may remain elsewhere.
- About 1 in 8 ready sales are recorded as "initial sales" (بيع مبدئي, "Delayed Sell" in the English files). They sell at the same prices as other ready homes in the same project, so they're counted. They're often in newer buildings, so where leaving them out would move a median by more than 5%, the answer and the area or building page say so (for one kind of home, such as 3-bed apartments). Yields get the same note, worked out with the same rents. Yearly figures, the map, the comparisons, the finder and the rent-or-buy calculator count them without a note. DLD publishes no definition of the term.
- Many one-word building names are ordinary words ("Waterfront"). They count as a building only when no place is named, or when the building is in the area named.
- With `ANTHROPIC_API_KEY` set, questions that name a building, a rent or an asking price still use the built-in reader, because there are too many building names to list for Claude, and code reads the amounts.
- Rents cover 12 months or whole years, not single months or quarters. The rent export may be refreshed only once a year. When it's older than the sales, rents and yields both use the last 12 months it covers.
- Rent records name the project, not the building, so a tower inside a larger project may have no rents of its own. They also don't say whether a home is furnished.
- Yields are gross, and there's no net yield. Some building pages also show a yield after service charges, but repairs, empty months, other fees and tax aren't in it. Areas don't have one, because their charge would be a guess.
- A list of areas, such as "where can I buy a 1-bed under 1M", has no client report. It can be shared as an image or a link.
- Sales counts for the most recent months may rise as late registrations are added. A monthly report is worked out again at each update, so its figures can change a little too.
- Offices and shops have sales only, no rents or yields, and the search box doesn't answer questions about them. Land, whole buildings, warehouses and hotels aren't shown. See [Offices and shops](commercial-methodology.md#what-isnt-shown-and-why).
- An office or shop price doesn't say what the fit-out or floor was, how many parking spaces came with it, or whether a tenant was in place. Some sales, mostly in Silicon Oasis and Dubai Investment Park 1, are of a right to use a unit for a period. See [which registrations count](commercial-methodology.md#which-registrations-count-as-a-sale). In some areas one or two projects make up most of the sales, and the page says so.
