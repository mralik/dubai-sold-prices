import { PROJECT_GROUPS } from "../server/projectGroups";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { DLD_PARQUET_PATH } from "../server/dataMode";
import { addMonths } from "../server/plan";
import type { SavedReports } from "../server/reports";
import { rows, sqlString, withDuckDb } from "./duckdb";
import { newestBuildingsFile, newestChargesFile, newestExportGlob, newestProjectsFile, newestRentGlob, newestUnitsGlob } from "./rawFiles";

const EXPECTED_COLUMNS = [
  "transaction_id", "instance_date", "area_name_en", "master_project", "project_name", "property_type",
  "rooms", "registration", "size_sqft", "price_aed", "price_per_sqft",
];

async function main() {
  if (process.env.DATA_MODE !== "dld") throw new Error("Run validation with DATA_MODE=dld.");
  const file = DLD_PARQUET_PATH;
  const everySale = `read_parquet(${sqlString(file)})`;
  const data = await withDuckDb(async (db) => {
    const schema = await rows(db, `DESCRIBE SELECT * FROM ${everySale}`);
    const columns = schema.map((column) => String(column.column_name));
    if (JSON.stringify(columns) !== JSON.stringify(EXPECTED_COLUMNS)) throw new Error(`Unexpected schema: ${columns.join(", ")}`);
    const [checks] = await rows(db, `SELECT
      count(*) AS rows,
      count(*) - count(DISTINCT transaction_id) AS duplicates,
      count(*) FILTER (WHERE transaction_id IS NULL OR instance_date IS NULL OR area_name_en IS NULL OR master_project IS NULL OR property_type IS NULL OR rooms IS NULL OR registration IS NULL) AS missing,
      count(*) FILTER (WHERE size_sqft <= 0 OR price_aed <= 0 OR price_per_sqft NOT BETWEEN 100 AND 20000) AS impossible,
      min(instance_date) AS earliest,
      max(instance_date) AS latest
      FROM ${everySale}`);
    console.table([checks]);
    if (Number(checks?.duplicates) || Number(checks?.missing) || Number(checks?.impossible)) throw new Error("Parquet integrity checks failed.");
    const combos = await rows(db, `SELECT area_name_en, property_type, rooms, count(*) AS count
      FROM ${everySale} GROUP BY 1,2,3 HAVING count(*) >= 10 ORDER BY count(*) DESC LIMIT 5`);
    return { combos, earliest: String(checks!.earliest).slice(0, 7), latest: String(checks!.latest).slice(0, 7) };
  });
  const { combos: candidates, earliest, latest } = data;

  // The note about "initial sales" reads the sale type from the id. The raw files must agree.
  const { isInitialSale } = await import("../server/initialSales");
  const types = await withDuckDb((db) => rows(db, `SELECT split_part(s.transaction_id, '-', 2) AS code, r.name, min(s.transaction_id) AS example, count(*) AS count
    FROM ${everySale} s JOIN (SELECT DISTINCT transaction_id, procedure_name_en AS name FROM read_csv(${sqlString(resolve("data/raw/transactions_*.csv"))}, all_varchar = true, union_by_name = true, ignore_errors = true) WHERE trans_group_en = 'Sales') r USING (transaction_id)
    WHERE s.registration = 'ready' GROUP BY 1, 2`));
  const wrongTypes = types.filter((type) => isInitialSale(String(type.example)) !== /delayed/i.test(String(type.name)));
  if (types.length === 0 || wrongTypes.length) throw new Error(`Sale types no longer match their ids: ${wrongTypes.map((type) => `${type.code} ${type.name}`).join(", ") || "no raw sales found"}. Update server/initialSales.ts.`);
  console.log(`Initial sales: ${types.filter((type) => isInitialSale(String(type.example))).reduce((sum, type) => sum + Number(type.count), 0)} ready sales, matching the raw files`);

  // Sales at unusually low prices are in no figure. The rule in server/unusual.ts is worked out again
  // here in SQL, so the check doesn't rely on the app's own list.
  const { MAX_PRICE_SHARE, MAX_PSF_SHARE, MAX_PART_SIZE, MIN_BUILDING_SALES, MIN_ROOMS_SALES, OPEN_ROOMS, isUnusual } = await import("../server/unusual");
  const historyFile = file.replace("sales.parquet", "sales.history.parquet");
  const unusualIn = (period: string, where: string) => `SELECT transaction_id FROM (
      SELECT *, median(price_per_sqft) OVER building AS building_psf, count(*) OVER building AS building_sales, median(price_aed) OVER same_rooms AS rooms_price, count(*) OVER same_rooms AS rooms_sales
      FROM (SELECT *, ${period} AS period, lower(trim(CASE WHEN trim(building_name) = '' THEN project_name ELSE building_name END)) AS name FROM read_parquet(${sqlString(historyFile)}) WHERE ${where})
      WINDOW building AS (PARTITION BY period, area_name_en, name, property_type, registration), same_rooms AS (PARTITION BY period, area_name_en, name, property_type, registration, rooms)
    ) WHERE name <> '' AND name NOT LIKE 'unspecified%' AND building_sales >= ${MIN_BUILDING_SALES} AND price_per_sqft < ${MAX_PSF_SHARE} * building_psf
      AND (rooms_sales < ${MIN_ROOMS_SALES} OR price_aed < ${MAX_PRICE_SHARE} * rooms_price)
    UNION SELECT transaction_id FROM (
      SELECT *, median(size_sqft) OVER same AS same_size, median(price_aed) OVER same AS same_price, count(*) OVER same AS same_sales
      FROM (SELECT *, ${period} AS period, lower(trim(project_name)) AS name FROM read_parquet(${sqlString(historyFile)}) WHERE ${where})
      WINDOW same AS (PARTITION BY period, area_name_en, name, property_type, registration, rooms)
    ) WHERE name <> '' AND name NOT LIKE 'unspecified%' AND rooms NOT IN (${OPEN_ROOMS.map(sqlString).join(", ")}) AND same_sales >= ${MIN_ROOMS_SALES} AND size_sqft <= ${MAX_PART_SIZE} * same_size AND price_aed < ${MAX_PRICE_SHARE} * same_price`;
  const unusual = await withDuckDb(async (db) => (await rows(db, `SELECT DISTINCT transaction_id, instance_date >= '${earliest}-01' AS recent FROM read_parquet(${sqlString(historyFile)})
    WHERE (instance_date < '${earliest}-01' AND transaction_id IN (${unusualIn("substr(instance_date, 1, 4)", "true")})) OR transaction_id IN ( ${unusualIn("'recent'", `instance_date >= '${earliest}-01'`)})`))
    .map((row) => ({ id: String(row.transaction_id), recent: Boolean(row.recent) })));
  const recentUnusual = unusual.filter((sale) => sale.recent);
  const listed = JSON.parse(await readFile(new URL("./processed/unusual.json", import.meta.url), "utf8")) as string[];
  if (listed.length !== recentUnusual.length || !recentUnusual.every((sale) => isUnusual(sale.id))) throw new Error(`Unusual sales differ: ${recentUnusual.length} from SQL, ${listed.length} in the app. Run npm run data:history.`);
  const counted = (parquet: string) => `(SELECT * FROM read_parquet(${sqlString(parquet)})${unusual.length ? ` WHERE transaction_id NOT IN (${unusual.map((sale) => sqlString(sale.id)).join(", ")})` : ""})`;
  const source = counted(file);

  // Date windows follow the data, so a monthly refresh never needs this file edited.
  // `between(from, to)` covers whole months, from the 1st of `from` to the end of `to`.
  const between = (from: string, to: string) => `instance_date >= '${from}-01' AND instance_date < '${addMonths(to, 1)}-01'`;
  const year = latest.slice(0, 4);
  const thisYear = between(`${year}-01` > earliest ? `${year}-01` : earliest, latest);
  const wholeRange = between(earliest, latest);
  const lastSix = between(addMonths(latest, -5), latest);

  await import("../server/db");
  const { ask } = await import("../server/ask");
  const { areaDisplay, askableBuilding } = await import("../server/buildingDirectory");
  const { buildingKey } = await import("../server/buildings");
  const comparisons: Record<string, unknown>[] = [];
  for (const candidate of candidates) {
    const area = String(candidate.area_name_en);
    const propertyType = String(candidate.property_type);
    const rooms = String(candidate.rooms);
    const roomText = rooms === "studio" ? "studio" : rooms === "5+" ? "5 bedroom" : `${rooms} bedroom`;
    const question = `What was the median price for ${roomText} ${propertyType}s in ${area} in ${year}?`;
    const result = await ask(question);
    const expected = await withDuckDb(async (db) => {
      const [direct] = await rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price, median(price_per_sqft) AS median_psf
        FROM ${source}
        WHERE area_name_en=${sqlString(area)} AND property_type=${sqlString(propertyType)} AND rooms=${sqlString(rooms)}
          AND ${thisYear}`);
      return direct;
    });
    const actual = result.summary;
    const ok = Boolean(actual)
      && Number(expected?.count) === actual?.count
      && Math.round(Number(expected?.median_price)) === actual?.medianPrice
      && Math.round(Number(expected?.median_psf)) === actual?.medianPricePerSqft;
    comparisons.push({ question, expected_count: expected?.count, app_count: actual?.count, ok });
    if (!ok) throw new Error(`Direct-query comparison failed: ${question}`);
  }
  const communityCases = [
    { question: "How much did apartments in JLT sell for?", masters: ["DMCC Master Community"], propertyType: "apartment", rooms: null },
    { question: "2-bed in Al Furjan", masters: ["Al Furjan"], propertyType: null, rooms: "2" },
    { question: "1-bed apartments in JBR", masters: ["Jumeriah Beach Residence  - JBR"], propertyType: "apartment", rooms: "1" },
    { question: "3-bed in Arabian Ranches 2", masters: ["Arabian Ranches II"], propertyType: null, rooms: "3" },
  ];
  for (const testCase of communityCases) {
    const result = await ask(testCase.question);
    const expected = await withDuckDb(async (db) => {
      const filters = [`master_project IN (${testCase.masters.map(sqlString).join(", ")})`];
      if (testCase.propertyType) filters.push(`property_type=${sqlString(testCase.propertyType)}`);
      if (testCase.rooms) filters.push(`rooms=${sqlString(testCase.rooms)}`);
      const [direct] = await rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price, median(price_per_sqft) AS median_psf
        FROM ${source} WHERE ${filters.join(" AND ")}`);
      return direct;
    });
    const actual = result.summary;
    const ok = result.unsupported === null
      && Boolean(actual)
      && Number(expected?.count) === actual?.count
      && Math.round(Number(expected?.median_price)) === actual?.medianPrice
      && Math.round(Number(expected?.median_psf)) === actual?.medianPricePerSqft;
    comparisons.push({ question: testCase.question, expected_count: expected?.count, app_count: actual?.count, ok });
    if (!ok) throw new Error(`Community direct-query comparison failed: ${testCase.question}`);
  }
  const damacVillasQuestion = "Villas in Damac Hills";
  const damacVillasResult = await ask(damacVillasQuestion);
  const [directDamacVillas] = await withDuckDb((db) => rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price, median(price_per_sqft) AS median_psf
    FROM ${source} WHERE area_name_en='Al Hebiah Third' AND property_type='villa'`));
  const damacVillasOk = damacVillasResult.unsupported === null
    && damacVillasResult.summary?.count === Number(directDamacVillas?.count)
    && damacVillasResult.summary?.medianPrice === Math.round(Number(directDamacVillas?.median_price))
    && damacVillasResult.summary?.medianPricePerSqft === Math.round(Number(directDamacVillas?.median_psf));
  comparisons.push({ question: damacVillasQuestion, expected_count: directDamacVillas?.count, app_count: damacVillasResult.summary?.count, ok: damacVillasOk });
  if (!damacVillasOk) throw new Error(`Direct-query comparison failed: ${damacVillasQuestion}`);
  const trendQuestion = "JVC 1-bed price per sq ft month by month";
  const trendResult = await ask(trendQuestion);
  const directTrend = await withDuckDb((db) => rows(db, `SELECT substr(instance_date, 1, 7) AS month, count(*) AS count
    FROM ${source} WHERE area_name_en='Al Barsha South Fourth' AND rooms='1' AND ${wholeRange}
    GROUP BY 1 ORDER BY 1`));
  const appTrendCounts = trendResult.series.map((point, index) => ({ month: point.month, count: trendResult.seriesCounts[index]?.value ?? 0 }));
  const trendOk = JSON.stringify(appTrendCounts) === JSON.stringify(directTrend.map((row) => ({ month: String(row.month), count: Number(row.count) })));
  comparisons.push({ question: trendQuestion, direct_months: directTrend.length, app_months: appTrendCounts.length, ok: trendOk });
  if (!trendOk) throw new Error(`Trend count validation failed: ${trendQuestion}`);

  const lastSixQuestion = "What did 2 bedroom flats go for lately?";
  const lastSixResult = await ask(lastSixQuestion);
  const [directLastSix] = await withDuckDb((db) => rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price FROM ${source}
    WHERE property_type='apartment' AND rooms='2' AND ${lastSix}`));
  const lastSixOk = lastSixResult.summary?.count === Number(directLastSix?.count) && lastSixResult.summary?.medianPrice === Math.round(Number(directLastSix?.median_price));
  comparisons.push({ question: lastSixQuestion, expected_count: directLastSix?.count, app_count: lastSixResult.summary?.count, ok: lastSixOk });
  if (!lastSixOk) throw new Error(`Last-six-month validation failed: ${lastSixQuestion}`);

  const mixedQuestion = "Compare JLT and JVC 1-bed prices";
  const mixedResult = await ask(mixedQuestion);
  const directMixed = await withDuckDb((db) => rows(db, `SELECT place, count(*) AS count, median(price_aed) AS median_price FROM (
      SELECT CASE WHEN master_project='DMCC Master Community' THEN 'JLT' WHEN area_name_en='Al Barsha South Fourth' THEN 'JVC (Al Barsha South Fourth)' END AS place, price_aed
      FROM ${source} WHERE rooms='1' AND (master_project='DMCC Master Community' OR area_name_en='Al Barsha South Fourth')
    ) WHERE place IS NOT NULL GROUP BY place ORDER BY place`));
  const directMixedMap = new Map(directMixed.map((row) => [String(row.place), { count: Number(row.count), median: Math.round(Number(row.median_price)) }]));
  const mixedOk = mixedResult.areas.length === 2 && mixedResult.areas.every((area) => area.count === directMixedMap.get(area.area)?.count && area.medianPrice === directMixedMap.get(area.area)?.median);
  comparisons.push({ question: mixedQuestion, expected_count: directMixed.reduce((sum, row) => sum + Number(row.count), 0), app_count: mixedResult.summary?.count, ok: mixedOk });
  if (!mixedOk) throw new Error(`Mixed-place validation failed: ${mixedQuestion}`);

  const allAreasQuestion = "Median apartment price in all areas this year";
  const allAreasResult = await ask(allAreasQuestion);
  const [directAllAreas] = await withDuckDb((db) => rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price FROM ${source}
    WHERE property_type='apartment' AND ${thisYear}`));
  const allAreasCount = Number(directAllAreas?.count);
  const allAreasOk = allAreasCount > 20_000 && allAreasResult.summary?.count === allAreasCount && allAreasResult.summary?.medianPrice === Math.round(Number(directAllAreas?.median_price));
  comparisons.push({ question: allAreasQuestion, expected_count: allAreasCount, app_count: allAreasResult.summary?.count, ok: allAreasOk });
  if (!allAreasOk) throw new Error(`All-areas validation failed: ${allAreasQuestion}`);

  // Yearly history: compare the app's figures with a direct query over the full import.
  const { DATA_INFO } = await import("../server/dataMode");
  let historyChecked = "no yearly history (run npm run data:history)";
  if (DATA_INFO.historyFrom) {
    const historySource = counted(historyFile);
    const yearlyCases = [
      { question: "JVC 1-bed ready apartments price year by year", where: "area_name_en='Al Barsha South Fourth' AND rooms='1' AND property_type='apartment' AND registration='ready'" },
      { question: "JLT off-plan prices year by year", where: "master_project='DMCC Master Community' AND registration='off-plan'" },
      { question: "Dubai ready villa prices year by year", where: "property_type='villa' AND registration='ready'" },
    ];
    for (const testCase of yearlyCases) {
      const result = await ask(testCase.question);
      const direct = await withDuckDb((db) => rows(db, `SELECT substr(instance_date, 1, 4) AS year, count(*) AS count, median(price_aed) AS median_price
        FROM ${historySource} WHERE ${testCase.where} GROUP BY 1`));
      const directByYear = new Map(direct.map((row) => [String(row.year), row]));
      const points = result.history?.lines[0]?.points ?? [];
      const ok = points.length > 1 && points.every((point) => {
        const row = directByYear.get(point.year);
        const count = Number(row?.count ?? 0);
        return point.count === count && point.value === (count < 10 ? null : Math.round(Number(row?.median_price)));
      });
      comparisons.push({ question: testCase.question, expected_count: direct.reduce((sum, row) => sum + Number(row.count), 0), app_count: points.reduce((sum, point) => sum + point.count, 0), ok });
      if (!ok) throw new Error(`Yearly history validation failed: ${testCase.question}`);
    }
    // Buildings: by building name, by project, and a villa project, which has no building names.
    const buildingCases = [
      { question: "2-bed apartments in Princess Tower", where: "lower(building_name)='princess tower' AND area_name_en='Marsa Dubai' AND rooms='2' AND property_type='apartment'" },
      // Its towers have no project in the records, so this counts them by their own names (server/projectGroups.ts).
      ...PROJECT_GROUPS.map((group) => ({ question: askableBuilding(buildingKey(group.name, group.area), group.name, areaDisplay(group.area)) ?? group.name, where: `area_name_en=${sqlString(group.area)} AND lower(building_name) IN (${group.buildings.map(sqlString).join(", ")})` })),
      { question: "Ready studios in Sobha Hartland Greens Phase III 2", where: "lower(building_name)='sobha hartland greens - phase iii - 2' AND rooms='studio' AND registration='ready'" },
      { question: "Azizi Venice 14 studio", where: "lower(project_name)='azizi venice 14' AND rooms='studio'" },
      { question: "DAMAC Islands 2 Cuba villas", where: "project_name ILIKE 'DAMAC ISLANDS 2 - CUBA' AND property_type='villa'" },
    ];
    for (const testCase of buildingCases) {
      const result = await ask(testCase.question);
      const [direct] = await withDuckDb((db) => rows(db, `SELECT count(*) AS count, median(price_aed) AS median_price, median(price_per_sqft) AS median_psf
        FROM ${historySource} WHERE ${testCase.where} AND ${wholeRange}`));
      const ok = Number(direct?.count) > 0 && result.summary?.count === Number(direct?.count)
        && result.summary.medianPrice === Math.round(Number(direct?.median_price)) && result.summary.medianPricePerSqft === Math.round(Number(direct?.median_psf));
      comparisons.push({ question: testCase.question, expected_count: direct?.count, app_count: result.summary?.count, ok });
      if (!ok) throw new Error(`Building validation failed: ${testCase.question}`);
    }
    // The part of the history that overlaps the monthly data must hold the same sales.
    const [overlap] = await withDuckDb((db) => rows(db, `SELECT (SELECT count(*) FROM ${source}) AS monthly, (SELECT count(*) FROM ${historySource} WHERE ${wholeRange}) AS yearly`));
    if (Number(overlap?.monthly) !== Number(overlap?.yearly)) throw new Error("The yearly history and the monthly data don't cover the same sales. Run npm run data:update.");
    historyChecked = `3 yearly histories and 4 buildings, with ${recentUnusual.length} unusually low prices left out`;
  }
  // Rents: the app's figures against the raw contract files, with the filters written out again here.
  let rentsChecked = "no rents (run npm run data:rents)";
  if (DATA_INFO.rents) {
    const glob = newestRentGlob(resolve("data/raw"), await readdir(resolve("data/raw")));
    if (!glob) throw new Error("The rent contract files are missing from data/raw/.");
    const { windowFrom, windowTo } = DATA_INFO.rents;
    const inWindow = `s BETWEEN DATE '${windowFrom}-01' AND last_day(DATE '${windowTo}-01')`;
    const flat = "t IN ('Flat', 'Studio')";
    const cases = [
      { question: "Rent for 1-bed apartments in JVC", homes: `area = 'Al Barsha South Fourth' AND ${flat} AND beds ILIKE '1bed%'`, period: inWindow },
      { question: "Rent for 2-bed apartments in JLT", homes: `master = 'DMCC Master Community' AND ${flat} AND beds ILIKE '2 bed%'`, period: inWindow },
      { question: "Rent for 3-bed villas in Arabian Ranches 3 in 2025", homes: "master = 'Arabian Ranches 3' AND t IN ('Villa', 'Complex Villas') AND beds ILIKE '3 bed%'", period: "year(s) = 2025" },
      { question: "Rent for 1-bed apartments in City Walk", homes: `master = 'City Walk' AND ${flat} AND beds ILIKE '1bed%'`, period: inWindow },
      { question: "Rent for studio apartments in Al Karama", homes: `area = 'Al Karama' AND ${flat} AND beds ILIKE 'studio'`, period: inWindow },
      { question: "Rent for 1-bed apartments in Princess Tower", homes: `project ILIKE 'princess tower' AND area = 'Marsa Dubai' AND ${flat} AND beds ILIKE '1bed%'`, period: inWindow },
    ];
    const direct = await withDuckDb(async (db) => {
      await db.run(`CREATE TEMP TABLE r AS SELECT trim(area_name_en) AS area, trim(master_project_en) AS master, trim(project_name_en) AS project, trim(ejari_property_type_en) AS t, trim(ejari_property_sub_type_en) AS beds,
          contract_reg_type_en AS kind, contract_start_date::DATE AS s, annual_amount::DOUBLE AS rent
        FROM read_csv(${sqlString(glob)}, header=true, all_varchar=true, null_padding=true)
        WHERE property_usage_en = 'Residential' AND ejari_bus_property_type_en <> 'Virtual Unit' AND no_of_prop = '1'
          AND contract_end_date::DATE - contract_start_date::DATE + 1 BETWEEN 350 AND 380 AND annual_amount::DOUBLE BETWEEN 10000 AND 5000000`);
      return Promise.all(cases.map(async ({ homes, period }) => Object.fromEntries((await rows(db, `SELECT kind, count(*) AS count, median(rent) AS rent FROM r WHERE ${homes} AND ${period} GROUP BY 1`)).map((row) => [String(row.kind), row]))));
    });
    for (const [i, { question }] of cases.entries()) {
      const row = (await ask(question)).rent?.rows[0];
      const ok = Boolean(row) && ([["New", row!.new], ["Renew", row!.renewed]] as const).every(([kind, app]) => {
        const count = Number(direct[i]![kind]?.count ?? 0);
        return app.count === count && app.rent === (count < 10 ? null : Math.round(Number(direct[i]![kind]!.rent)));
      });
      comparisons.push({ question, expected_count: direct[i]!.New?.count, app_count: row?.new.count, ok });
      if (!ok) throw new Error(`Rent validation failed: ${question}`);
    }
    // A yield is the raw rent divided by the ready-sale price over the same months.
    const yieldQuestion = "Rental yield for 1-bed apartments in JVC";
    const [ready] = await withDuckDb((db) => rows(db, `SELECT count(*) AS count, median(price_aed) AS price FROM ${counted(historyFile)}
      WHERE area_name_en='Al Barsha South Fourth' AND property_type='apartment' AND rooms='1' AND registration='ready' AND ${between(windowFrom, windowTo)}`));
    const yieldRow = (await ask(yieldQuestion)).rent?.rows[0];
    const expectedYield = Math.round((Number(direct[0]!.New!.rent) / Number(ready?.price)) * 1000) / 10;
    const yieldOk = yieldRow?.yield === expectedYield && yieldRow.sales.count === Number(ready?.count);
    comparisons.push({ question: yieldQuestion, expected_count: ready?.count, app_count: yieldRow?.sales.count, ok: yieldOk });
    if (!yieldOk) throw new Error(`Yield validation failed: expected ${expectedYield}%, the app says ${yieldRow?.yield}%.`);
    const imported = JSON.parse(await readFile(resolve("data/processed/rents.parquet.meta.json"), "utf8")) as { total: number; kept: number; dropped: Record<string, number> };
    if (imported.kept + Object.values(imported.dropped).reduce((sum, count) => sum + count, 0) !== imported.total) throw new Error("The rent import doesn't account for every row.");
    rentsChecked = "5 rents and 1 yield against the raw contract files";
  }
  // Price changes on the map: the rule in server/priceChange.ts, written out again in SQL.
  const { loadPriceChanges, MAX_SIZE_GAP, MIN_PROJECT_SALES } = await import("../server/priceChange");
  const changes = await loadPriceChanges();
  const yearly = counted(historyFile);
  for (const { place, where, home } of [
    { place: "area:Al Barsha South Fourth", where: "area_name_en='Al Barsha South Fourth'", home: ["apartment", "1"] },
    { place: "area:Business Bay", where: "area_name_en='Business Bay'", home: ["apartment", "2"] },
    { place: "community:JLT", where: "master_project='DMCC Master Community'", home: ["apartment", "studio"] },
    { place: "area:Al Yufrah 1", where: "area_name_en='Al Yufrah 1'", home: ["villa", "3"] },
  ] as const) {
    const side = (name: string, from: string, to: string) => `${name} AS (SELECT registration, lower(trim(project_name)) AS project, count(*) AS n, median(price_per_sqft) AS psf, median(size_sqft) AS size
      FROM ${yearly} WHERE ${where} AND property_type='${home[0]}' AND rooms='${home[1]}' AND ${between(from, to)} AND trim(project_name) NOT IN ('', '-') AND project_name NOT ILIKE 'unspecified%' GROUP BY 1, 2 HAVING count(*) >= ${MIN_PROJECT_SALES})`;
    const [direct] = await withDuckDb((db) => rows(db, `WITH ${side("a", earliest, latest)}, ${side("b", addMonths(earliest, -12), addMonths(earliest, -1))}
      SELECT sum(a.n)::INT AS sales, sum(b.n)::INT AS before, sum(least(a.n, b.n) * (a.psf / b.psf - 1)) / sum(least(a.n, b.n)) * 100 AS change
      FROM a JOIN b USING (registration, project) WHERE greatest(a.size, b.size) / least(a.size, b.size) <= ${1 + MAX_SIZE_GAP}`));
    const found = changes[place]?.[home.join(":")];
    const ok = found?.sales === Number(direct?.sales) && found.before === Number(direct?.before) && Math.abs(found.change - Number(direct?.change)) <= 0.051;
    comparisons.push({ question: `Price change, ${home.join(" ")}, ${place}`, expected_count: direct?.sales, app_count: found?.sales, ok });
    if (!ok) throw new Error(`Price change validation failed for ${place}: ${JSON.stringify(found)}, SQL says ${JSON.stringify(direct)}. Run npm run data:history.`);
  }
  // The page that ranks areas: every official area's figure for every home, ready and off-plan apart, counted again in SQL for each period.
  const { loadStatusChanges, MIN_YEAR_SALES, PERIODS } = await import("../server/priceChange");
  const onePeriod = (name: string, from: string, to: string) => `${name} AS (SELECT area_name_en AS area, property_type AS type, rooms, registration, lower(trim(project_name)) AS project, count(*) AS n, median(price_per_sqft) AS psf, median(size_sqft) AS size
    FROM ${yearly} WHERE ${between(from, to)} AND trim(project_name) NOT IN ('', '-') AND project_name NOT ILIKE 'unspecified%' GROUP BY ALL HAVING count(*) >= ${MIN_PROJECT_SALES})`;
  for (const months of PERIODS) {
    const byStatus = await loadStatusChanges(months);
    const direct = await withDuckDb((db) => rows(db, `WITH ${onePeriod("a", addMonths(latest, 1 - months), latest)}, ${onePeriod("b", addMonths(latest, 1 - 2 * months), addMonths(latest, -months))}
      SELECT area, type, rooms, registration, count(*)::INT AS projects, sum(a.n)::INT AS sales, sum(b.n)::INT AS before, (sum(least(a.n, b.n) * (a.psf / b.psf - 1)) / sum(least(a.n, b.n)) * 100)::DOUBLE AS change
      FROM a JOIN b USING (area, type, rooms, registration, project) WHERE greatest(a.size, b.size) / least(a.size, b.size) <= ${1 + MAX_SIZE_GAP} GROUP BY ALL HAVING sum(a.n) >= ${MIN_YEAR_SALES} AND sum(b.n) >= ${MIN_YEAR_SALES}`));
    const inSql = new Map(direct.map((row) => [`area:${row.area}|${row.type}:${row.rooms}|${row.registration}`, row]));
    const ranked = Object.entries(byStatus).filter(([place]) => place.startsWith("area:")).flatMap(([place, homes]) => Object.entries(homes).flatMap(([home, found]) => Object.entries(found).map(([status, figure]) => ({ key: `${place}|${home}|${status}`, figure }))));
    const wrongChanges = ranked.filter(({ key, figure }) => { const row = inSql.get(key); return !row || figure.sales !== Number(row.sales) || figure.before !== Number(row.before) || figure.projects !== Number(row.projects) || Math.abs(figure.change - Number(row.change)) > 0.051; });
    if (!ranked.length || wrongChanges.length) throw new Error(`Price ranking validation failed: ${JSON.stringify(wrongChanges.slice(0, 3))}. Run npm run data:history.`);
    console.log(`Price ranking: ${ranked.length} changes over ${months} months of ready or off-plan homes match the records.`);
  }
  // Off-plan history on the Find page: the rule in server/offPlanHistory.ts, written out again in SQL.
  const { HANDOVER_SALE, loadOffPlanHistory, MIN_HALF, MIN_OFF_PLAN, MIN_PROJECTS, MIN_SIDE, MIN_WAIT } = await import("../server/offPlanHistory");
  const offPlanHistory = loadOffPlanHistory();
  const handovers = await withDuckDb((db) => rows(db, `WITH s AS (SELECT lower(trim(project_name)) AS project, rooms, registration, instance_date::DATE AS d, size_sqft, price_per_sqft AS psf, year(instance_date::DATE) * 2 + (month(instance_date::DATE) > 6)::INT AS half
        FROM ${yearly} WHERE property_type='apartment' AND trim(project_name) NOT IN ('', '-') AND project_name NOT ILIKE 'unspecified%'),
      cell AS (SELECT project, rooms, half, median(psf) AS psf FROM s WHERE registration='ready' GROUP BY ALL HAVING count(*) >= ${MIN_HALF}),
      step AS (SELECT b.half, median(b.psf / a.psf) AS step FROM cell a JOIN cell b ON a.project=b.project AND a.rooms=b.rooms AND b.half=a.half+1 GROUP BY 1),
      level AS (SELECT half, exp(sum(ln(step)) OVER (ORDER BY half)) AS level FROM step UNION ALL SELECT min(half) - 1, 1 FROM step),
      launched AS (SELECT project, min(d) AS launch FROM s WHERE registration='off-plan' GROUP BY 1 HAVING count(*) >= ${MIN_OFF_PLAN} AND min(d) >= '2015-03-01'),
      handed AS (SELECT project, launch, d AS handover FROM s JOIN launched USING (project) WHERE registration='ready' AND d > launch QUALIFY row_number() OVER (PARTITION BY project ORDER BY d) = ${HANDOVER_SALE}),
      bought AS (SELECT project, rooms, median(psf) AS psf, median(size_sqft) AS size, median(level) AS level FROM s JOIN handed USING (project) JOIN level USING (half) WHERE registration='off-plan' AND d < launch + INTERVAL 12 MONTH AND d < handover - INTERVAL ${MIN_WAIT} MONTH GROUP BY ALL HAVING count(*) >= ${MIN_SIDE}),
      after AS (SELECT project, rooms, year(handover) AS year, median(psf) AS psf, median(size_sqft) AS size, median(level) AS level FROM s JOIN handed USING (project) JOIN level USING (half) WHERE registration='ready' AND d >= handover AND d < handover + INTERVAL 12 MONTH GROUP BY ALL HAVING count(*) >= ${MIN_SIDE})
    SELECT year::INT AS year, count(DISTINCT project)::INT AS projects, count(*)::INT AS cases, (median(after.psf / bought.psf - 1) * 100)::DOUBLE AS change, (median(after.level / bought.level - 1) * 100)::DOUBLE AS ready, (avg((after.psf < bought.psf)::INT) * 100)::DOUBLE AS lower
      FROM bought JOIN after USING (project, rooms) WHERE greatest(after.size, bought.size) / least(after.size, bought.size) <= ${1 + MAX_SIZE_GAP} GROUP BY 1 HAVING count(DISTINCT project) >= ${MIN_PROJECTS} ORDER BY 1`));
  const near = (a: number, b: unknown) => Math.abs(a - Number(b)) <= 1;
  if (offPlanHistory?.years.length !== handovers.length || !offPlanHistory.years.every((year, i) => { const row = handovers[i]!; return year.year === Number(row.year) && Math.abs(year.cases - Number(row.cases)) <= 1 && near(year.projects, row.projects) && near(year.change, row.change) && near(year.ready, row.ready) && near(year.lower, row.lower); })) {
    throw new Error(`Off-plan history validation failed: ${JSON.stringify(offPlanHistory?.years)}, SQL says ${JSON.stringify(handovers)}. Run npm run data:history.`);
  }
  // Homes on the way: the rule in server/homesOnTheWay.ts, written out again in SQL from the raw register, for every official area.
  const { FINISHED_AFTER, loadHomesOnTheWay, MIN_ON_THE_WAY, QUIET_MONTHS } = await import("../server/homesOnTheWay");
  const waiting = Object.entries(loadHomesOnTheWay()).filter(([place]) => place.startsWith("area:"));
  const rentsFile = file.replace("sales.parquet", "rents.parquet");
  const rawNames = await readdir(resolve("data/raw"));
  const register = newestProjectsFile(resolve("data/raw"), rawNames);
  const official = register ? `SELECT lower(trim(t.project_name_en)) AS project, any_value(p.project_status) AS status FROM read_csv(${sqlString(newestExportGlob(resolve("data/raw"), rawNames))}, all_varchar=true, header=true) t
        LEFT JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) p ON p.project_number::DOUBLE = t.project_number::DOUBLE WHERE t.trans_group_en='Sales' AND t.project_number <> '' GROUP BY 1 HAVING min(t.project_number) = max(t.project_number) AND any_value(p.project_status) IS NOT NULL` : "SELECT '' AS project, '' AS status";
  const unfinished = await withDuckDb((db) => rows(db, `WITH official AS (${official}), s AS (SELECT lower(trim(project_name)) AS project, area_name_en AS area, registration, instance_date AS d FROM read_parquet(${sqlString(historyFile)}) WHERE trim(project_name) NOT IN ('', '-') AND lower(trim(project_name)) <> 'n/a' AND project_name NOT ILIKE 'unspecified%'),
      sold AS (SELECT project, min(d) AS launch, max(d) AS latest FROM s WHERE registration='off-plan' GROUP BY 1),
      ready AS (SELECT project FROM s JOIN sold USING (project) WHERE registration='ready' AND d > launch GROUP BY 1 HAVING count(*) >= ${FINISHED_AFTER})
      ${existsSync(rentsFile) ? `, let AS (SELECT lower(trim(r.project)) AS project FROM read_parquet(${sqlString(rentsFile)}) r JOIN sold ON sold.project = lower(trim(r.project)) WHERE r.start_date > launch GROUP BY 1 HAVING count(*) >= ${FINISHED_AFTER})` : ", let AS (SELECT '' AS project)"}
    SELECT 'area:' || area AS place, count(*)::INT AS sales, count(DISTINCT project)::INT AS projects FROM s JOIN sold USING (project)
      WHERE registration='off-plan' AND latest >= '${addMonths(latest, 1 - QUIET_MONTHS)}-01' AND (project IN (SELECT project FROM official WHERE status IN ('ACTIVE', 'NOT_STARTED', 'PENDING', 'CONDITIONAL_ACTIVATING'))
        OR (project NOT IN (SELECT project FROM official) AND project NOT IN (SELECT project FROM ready) AND project NOT IN (SELECT project FROM let))) GROUP BY 1 HAVING count(*) >= ${MIN_ON_THE_WAY}`));
  const wrong = unfinished.filter((row) => { const own = waiting.find(([place]) => place === row.place)?.[1]; return own?.sales !== Number(row.sales) || own.projects !== Number(row.projects); });
  if (waiting.length !== unfinished.length || wrong.length) throw new Error(`Homes on the way validation failed: ${waiting.length} areas, SQL says ${unfinished.length}. Different: ${JSON.stringify(wrong.slice(0, 3))}. Run npm run data:rents.`);
  // Upcoming completions on the market page: every year, for apartments and villas apart, from the raw register.
  const { loadCompletions } = await import("../server/homesOnTheWay");
  const completions = loadCompletions();
  if (register) {
    const counted = await withDuckDb((db) => rows(db, `WITH official AS (${official}), dates AS (SELECT lower(trim(t.project_name_en)) AS project, any_value(p.project_end_date)[1:10] AS ends FROM read_csv(${sqlString(newestExportGlob(resolve("data/raw"), rawNames))}, all_varchar=true, header=true) t
          JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) p ON p.project_number::DOUBLE = t.project_number::DOUBLE WHERE t.trans_group_en='Sales' GROUP BY 1),
        s AS (SELECT lower(trim(project_name)) AS project, property_type, instance_date AS d FROM read_parquet(${sqlString(historyFile)}) WHERE registration='off-plan'),
        active AS (SELECT project FROM s GROUP BY 1 HAVING max(d) >= '${addMonths(latest, 1 - QUIET_MONTHS)}-01')
      SELECT CASE WHEN property_type='apartment' THEN 'apartments' ELSE 'villas' END AS kind, CASE WHEN ends < '${register.exportedOn}' THEN 'past' ELSE ends[1:4] END AS year, count(*)::INT AS sales, count(DISTINCT project)::INT AS projects
      FROM s JOIN official USING (project) JOIN active USING (project) JOIN dates USING (project) WHERE status IN ('ACTIVE', 'NOT_STARTED', 'PENDING', 'CONDITIONAL_ACTIVATING') AND ends IS NOT NULL AND ends <> '' GROUP BY 1, 2`));
    const own = (["apartments", "villas"] as const).flatMap((kind) => (completions?.[kind].planned.ends ?? []).filter(({ year }) => year !== "none").map(({ year, sales }) => ({ kind, year: String(year), sales, projects: completions![kind].projectEnds.find((item) => item.year === year)?.sales })));
    const wrongYears = own.filter((year) => { const row = counted.find((item) => item.kind === year.kind && item.year === year.year); return Number(row?.sales) !== year.sales || Number(row?.projects) !== year.projects; });
    if (own.length === 0 || own.length !== counted.length || wrongYears.length) throw new Error(`Upcoming completions differ: ${own.length} years, SQL says ${counted.length}. Different: ${JSON.stringify(wrongYears.slice(0, 3))}. Run npm run data:rents.`);
  }
  // Construction progress on building pages: read again from the raw register, for names that need no tidying.
  const { loadOfficialProjects } = await import("../server/officialProjects");
  const officialProjects = loadOfficialProjects();
  let progressChecked = 0;
  if (register) {
    const raw = await withDuckDb((db) => rows(db, `SELECT lower(trim(t.project_name_en)) || '|' || t.area_name_en AS key, any_value(p.project_status) AS status, floor(any_value(p.percent_completed)::DOUBLE)::INT AS progress, any_value(p.project_end_date)[1:7] AS planned
        FROM read_csv(${sqlString(newestExportGlob(resolve("data/raw"), rawNames))}, all_varchar=true, header=true) t JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) p ON p.project_number::DOUBLE = t.project_number::DOUBLE
        WHERE t.trans_group_en='Sales' AND t.project_number <> '' AND regexp_full_match(lower(trim(t.project_name_en)), '[a-z0-9]+( [a-z0-9]+)*') AND NOT regexp_matches(lower(t.project_name_en), '^the |residences|apartments|towers') GROUP BY 1 HAVING count(DISTINCT p.project_number) = 1`));
    for (const row of raw) {
      const own = officialProjects?.projects[String(row.key)];
      if (!own) continue;
      progressChecked++;
      if (own.state === "finished" ? row.status !== "FINISHED" : row.status === "FINISHED" || own.progress !== (row.progress === null ? null : Number(row.progress)) || own.planned !== (row.planned || null)) throw new Error(`Construction progress differs for ${row.key}: ${JSON.stringify(own)}, the register says ${JSON.stringify(row)}. Run npm run data:rents.`);
    }
    if (progressChecked < 500) throw new Error(`Only ${progressChecked} projects could be checked against the register. Run npm run data:rents.`);
  }
  // Service charges: added up again from the raw list. Every figure must be within the budgets of a project or building it can belong to.
  const { loadServiceCharges } = await import("../server/serviceCharges");
  const charges = loadServiceCharges();
  const chargesFile = newestChargesFile(resolve("data/raw"), rawNames);
  let chargesChecked = 0, earlierChecked = 0;
  if (chargesFile) {
    const budgets = await withDuckDb((db) => rows(db, `SELECT regexp_replace(lower(trim(any_value(property_group_name_en))), '^the ', '') AS name, any_value(project_id)::INT AS project, budget_year::INT AS year, sum(service_cost::DECIMAL(18, 4))::DOUBLE AS rate FROM read_csv(${sqlString(chargesFile.path)}, all_varchar=true, header=true)
        WHERE usage_name_en='Residential' AND trim(service_category_name_en) NOT IN ('Parking', 'Income', 'Meter Installation') GROUP BY property_group_id, budget_year`));
    const projectIds = new Map((await withDuckDb((db) => rows(db, `SELECT lower(trim(name)) || '|' || t.area_name_en AS key, min(p.project_id::DOUBLE)::INT AS id FROM (SELECT *, unnest([project_name_en, building_name_en]) AS name FROM read_csv(${sqlString(newestExportGlob(resolve("data/raw"), rawNames))}, all_varchar=true, header=true)) t
        JOIN read_csv(${sqlString(register!.path)}, all_varchar=true, header=true) p ON p.project_number::DOUBLE = t.project_number::DOUBLE WHERE t.trans_group_en='Sales' AND t.project_number <> '' AND name <> '' GROUP BY 1 HAVING count(DISTINCT p.project_id) = 1`))).map((row) => [String(row.key).replace(/^the /, ""), Number(row.id)]));
    const known = new Map<string, number[]>();
    const add = (id: string, rate: number) => known.set(id, [...(known.get(id) ?? []), rate]);
    for (const row of budgets) { add(`${row.name}|${row.year}`, Number(row.rate)); add(`${row.project}|${row.year}`, Number(row.rate)); }
    for (const [key, own] of Object.entries(charges?.buildings ?? {})) {
      // The project's own budgets first: another building can have the same name. The years before are checked the same way.
      for (const { year, rate } of [own, ...(own.earlier ?? [])]) {
        const rates = known.get(`${projectIds.get(key)}|${year}`) ?? known.get(`${key.slice(0, key.lastIndexOf("|"))}|${year}`);
        if (!rates) continue;
        if (year === own.year) chargesChecked++; else earlierChecked++;
        if (rate < Math.min(...rates) - 0.0051 || rate > Math.max(...rates) + 0.0051) throw new Error(`The service charge of ${year} differs for ${key}: ${JSON.stringify(own)}, the list says ${rates.join(", ")}. Run npm run data:rents.`);
      }
    }
    if (chargesChecked < 300) throw new Error(`Only ${chargesChecked} service charges could be checked against the list. Run npm run data:rents.`);
  }
  // The number of homes on building pages: counted again by project name, and checked against sales.
  const { loadBuildingHomes } = await import("../server/buildingHomes");
  const { totalHomes } = await import("../server/homeCounts");
  const { unitsTable } = await import("./buildingHomes");
  const [unitFiles, buildingFile] = [newestUnitsGlob(resolve("data/raw"), rawNames), newestBuildingsFile(resolve("data/raw"), rawNames)];
  let homesChecked = 0;
  let areasChecked = 0;
  if (unitFiles && buildingFile && register) {
    // Without staff housing, and without homes in finished projects that were never registered though others there were.
    const columns = "area_name_en AS area, property_id, property_sub_type_en AS kind, rooms_en, try_cast(project_id AS DOUBLE)::BIGINT AS id, try_cast(is_registered AS DOUBLE) AS registered";
    const built = `every AS (SELECT ${columns} FROM ${unitsTable(unitFiles.path)} UNION ALL SELECT ${columns} FROM read_csv(${sqlString(buildingFile.path)}, all_varchar=true, header=true) WHERE property_sub_type_en='Villa'),
        built AS (SELECT * FROM (SELECT e.*, r.project_status AS status, r.project_number::DOUBLE::INT AS number, r.completion_date AS finished, max(coalesce(registered, 1)) OVER (PARTITION BY id) AS any_registered FROM every e LEFT JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) r ON r.project_id::DOUBLE::BIGINT = id)
          WHERE kind IN ('Flat', 'Villa') AND rooms_en IS DISTINCT FROM 'Single Room' AND NOT (coalesce(registered, 1) = 0 AND (status IS NULL OR (status = 'FINISHED' AND any_registered = 1))))`;
    const { loadAreaHomes } = await import("../server/areaHomes");
    const areaCounts = loadAreaHomes()?.places ?? {};
    for (const row of await withDuckDb((db) => rows(db, `WITH ${built} SELECT area, count(*) FILTER (WHERE status IS NULL OR status = 'FINISHED')::INT AS now, count(*) FILTER (WHERE status IN ('ACTIVE', 'NOT_STARTED', 'PENDING', 'CONDITIONAL_ACTIVATING'))::INT AS unfinished FROM built GROUP BY 1`))) {
      const own = areaCounts[`area:${row.area}`];
      const [now, building] = [own?.now, own?.building].map((counts) => (counts ?? []).reduce((sum, count) => sum + count, 0)) as [number, number];
      // Quiet projects are left out of the homes being built, so there can only be fewer.
      if (now !== Number(row.now) || building > Number(row.unfinished)) throw new Error(`The homes differ for ${row.area}: ${now} now and ${building} being built, the raw files say ${row.now} and at most ${row.unfinished}. Run npm run data:rents.`);
      areasChecked++;
    }
    if (areasChecked < 100) throw new Error(`Only ${areasChecked} areas' homes could be checked. Run npm run data:rents.`);
    const recounted = new Map((await withDuckDb((db) => rows(db, `WITH named AS (SELECT DISTINCT regexp_replace(lower(trim(t.project_name_en)), '^the ', '') || '|' || t.area_name_en AS key, p.project_id::DOUBLE::BIGINT AS id FROM read_csv(${sqlString(newestExportGlob(resolve("data/raw"), rawNames))}, all_varchar=true, header=true) t
          JOIN read_csv(${sqlString(register.path)}, all_varchar=true, header=true) p ON p.project_number::DOUBLE = t.project_number::DOUBLE WHERE t.trans_group_en='Sales' AND t.project_number <> '' AND t.project_name_en <> ''),
        ${built},
        u AS (SELECT id, count(DISTINCT property_id) AS homes, count(DISTINCT property_id) FILTER (WHERE rooms_en='1 B/R') AS one FROM built WHERE kind='Flat' GROUP BY 1),
        v AS (SELECT id, count(DISTINCT property_id) AS homes FROM built WHERE kind='Villa' GROUP BY 1)
      SELECT key, any_value(coalesce(u.homes, 0) + coalesce(v.homes, 0))::INT AS homes, any_value(coalesce(u.one, 0))::INT AS one FROM named LEFT JOIN u USING (id) LEFT JOIN v USING (id) GROUP BY key HAVING count(DISTINCT id) = 1`))).map((row) => [String(row.key), row]));
    for (const [key, own] of Object.entries(loadBuildingHomes()?.buildings ?? {})) {
      const row = recounted.get(key);
      if (!row) continue;
      homesChecked++;
      if (Number(row.homes) !== totalHomes(own) || Number(row.one) !== own.apartments[1]) throw new Error(`The number of homes differs for ${key}: ${JSON.stringify(own)}, the raw files say ${JSON.stringify(row)}. Run npm run data:rents.`);
    }
    if (homesChecked < 1000) throw new Error(`Only ${homesChecked} home counts could be checked. Run npm run data:rents.`);
  }
  // The market page: every month counted again from the raw export, pairing each sale with its own mortgage.
  const { loadMarket } = await import("../server/market");
  const { HOME_LOANS } = await import("./market");
  const figures = loadMarket();
  const market = figures ? [...figures.apartments.map((month) => ({ ...month, kind: "apartment" })), ...figures.villas.map((month) => ({ ...month, kind: "villa" }))] : [];
  const rawSales = newestExportGlob(resolve("data/raw"), await readdir(resolve("data/raw")));
  const pairing = `WITH raw AS (SELECT transaction_id AS id, trans_group_en AS kind, procedure_name_en AS step, concat_ws('|', instance_date, area_name_en, try_cast(procedure_area AS DOUBLE), coalesce(project_name_en, ''), coalesce(building_name_en, '')) AS home
        FROM read_csv(${sqlString(rawSales)}, header=true, all_varchar=true, null_padding=true)),
      sold AS (SELECT h.*, home, row_number() OVER (PARTITION BY home, registration ORDER BY id) AS turn FROM read_parquet(${sqlString(historyFile)}) h JOIN raw ON id = transaction_id AND kind = 'Sales'),
      lent AS (SELECT home, row_number() OVER (PARTITION BY home ORDER BY id) AS turn, true AS loan FROM raw WHERE kind = 'Mortgages' AND step IN (${HOME_LOANS.map(sqlString).join(", ")}))`;
  const paired = await withDuckDb((db) => rows(db, `${pairing}
    SELECT property_type AS kind, substr(instance_date, 1, 7) AS month, count(*)::INT AS sales, count(*) FILTER (WHERE registration='off-plan')::INT AS off_plan, count(*) FILTER (WHERE registration='ready' AND loan)::INT AS mortgaged FROM sold LEFT JOIN lent USING (home, turn) GROUP BY 1, 2 ORDER BY 1, 2`));
  // These counts include the unusually low prices that the page leaves out: a few in any month.
  const off = paired.filter((row, i) => { const own = market[i]; const slack = Number(row.sales) * 0.02 + 2; return !own || own.month !== row.month || own.kind !== row.kind || own.sales > Number(row.sales) || Number(row.sales) - own.sales > slack || Math.abs(Number(row.off_plan) - own.offPlan) > slack || Math.abs(Number(row.mortgaged) - own.mortgaged) > slack; });
  if (!market.length || market.length !== paired.length || off.length) throw new Error(`Market validation failed: ${market.length} months, SQL says ${paired.length}. Different: ${JSON.stringify(off.slice(0, 3))}. Run npm run data:market.`);
  // The last 12 months' mortgages by price and by area, counted the same way.
  const { loadAreaMortgages } = await import("../server/mortgages");
  const { MIN_READY_SALES, PRICE_BANDS } = await import("../server/thresholds");
  const areaMortgages = loadAreaMortgages();
  if (!areaMortgages) throw new Error("data/processed/areaMortgages.json is missing. Run npm run data:market.");
  const since = addMonths(market.at(-1)!.month, -11);
  const leftOut = ["", ...JSON.parse(await readFile(resolve("data/processed/unusual.json"), "utf8")) as string[]].map(sqlString).join(", ");
  const recount = (by: string) => withDuckDb((db) => rows(db, `${pairing} SELECT property_type = 'apartment' AS flat, ${by} AS part, count(*)::INT AS ready, count(*) FILTER (WHERE loan)::INT AS mortgaged FROM sold LEFT JOIN lent USING (home, turn) WHERE registration = 'ready' AND substr(instance_date, 1, 7) >= '${since}' AND transaction_id NOT IN (${leftOut}) GROUP BY 1, 2`));
  const [byPrice, byArea] = await Promise.all([recount(`CASE ${PRICE_BANDS.slice(1).map((end, i) => `WHEN price_aed < ${end} THEN ${i}`).join(" ")} ELSE ${PRICE_BANDS.length - 1} END`), recount("area_name_en")]);
  // The sales must match exactly. Which of two equal homes got the only loan can differ, so a loan or two may move.
  const agrees = (own: { ready: number; mortgaged: number } | null | undefined, row: Record<string, unknown>) => (own ? Number(row.ready) === own.ready && Math.abs(Number(row.mortgaged) - own.mortgaged) <= 2 : Number(row.ready) < MIN_READY_SALES);
  const kindOf = (row: Record<string, unknown>) => (row.flat ? "apartments" : "villas");
  const wrongShares = [...byPrice.filter((row) => !agrees(figures!.bands[kindOf(row)][Number(row.part)], row)), ...byArea.filter((row) => !agrees(areaMortgages.places[`area:${row.part}`]?.[kindOf(row)], row))];
  if (!byArea.length || wrongShares.length) throw new Error(`Mortgage validation failed. Different: ${JSON.stringify(wrongShares.slice(0, 3))}. Run npm run data:market.`);
  // All sales of the same 12 months by price, off-plan and ready apart.
  const { ranges } = figures!;
  const byRange = await withDuckDb((db) => rows(db, `SELECT property_type = 'apartment' AS flat, CASE ${PRICE_BANDS.slice(1).map((end, i) => `WHEN price_aed < ${end} THEN ${i}`).join(" ")} ELSE ${PRICE_BANDS.length - 1} END AS part, count(*) FILTER (WHERE registration = 'off-plan')::INT AS off_plan, count(*) FILTER (WHERE registration = 'ready')::INT AS ready
    FROM read_parquet(${sqlString(historyFile)}) WHERE substr(instance_date, 1, 7) >= '${since}' AND transaction_id NOT IN (${leftOut}) GROUP BY 1, 2`));
  const wrongRanges = byRange.filter((row) => { const own = ranges?.[kindOf(row)][Number(row.part)]; return !own || own.offPlan !== Number(row.off_plan) || own.ready !== Number(row.ready); });
  const inRanges = ranges ? [...ranges.apartments, ...ranges.villas].reduce((sum, row) => sum + row.offPlan + row.ready, 0) : 0;
  if (!byRange.length || wrongRanges.length || inRanges !== market.filter((row) => row.month >= since).reduce((sum, row) => sum + row.sales, 0)) throw new Error(`Price range validation failed. Different: ${JSON.stringify(wrongRanges.slice(0, 3))}. Run npm run data:market.`);
  console.log(`Price ranges: ${inRanges} sales of the last 12 months match the records.`);
  console.log(`Mortgage shares: ${byPrice.length} price bands and ${Object.keys(areaMortgages.places).length} places match the raw files.`);
  console.log(`Market page: ${market.length / 2} months of apartments and of villas match the raw files.`);
  // The unusually low prices of every year, not just the last 12 months.
  const { findUnusualSales } = await import("../server/unusual");
  const { from: recentFrom } = JSON.parse(await readFile(resolve("data/processed/sales.parquet.meta.json"), "utf8")) as { from: string };
  const everySince2015 = await withDuckDb((db) => rows(db, `SELECT * REPLACE (price_aed::DOUBLE AS price_aed, price_per_sqft::DOUBLE AS price_per_sqft, size_sqft::DOUBLE AS size_sqft) FROM read_parquet(${sqlString(historyFile)})`)) as unknown as Parameters<typeof findUnusualSales>[0];
  const tooLow = [...findUnusualSales(everySince2015, recentFrom)];
  // The monthly reports: every area and project they name, counted again in SQL.
  const { asOf, months: reports } = JSON.parse(await readFile(resolve("data/processed/reports.json"), "utf8")) as SavedReports;
  const reportCounts = await withDuckDb((db) => rows(db, `SELECT substr(instance_date, 1, 7) AS month, area_name_en AS area, coalesce(lower(trim(project_name)), '') AS project, count(*)::INT AS sales, count(*) FILTER (WHERE registration = 'off-plan')::INT AS off_plan
    FROM read_parquet(${sqlString(historyFile)}) WHERE transaction_id NOT IN (${["", ...tooLow].map(sqlString).join(", ")}) GROUP BY ALL`));
  const tally = (month: string, area: string | null, project?: string, field: "sales" | "off_plan" = "sales") => reportCounts.reduce((sum, row) => (String(row.month).startsWith(month) && (area === null || row.area === area) && (project === undefined || row.project === project.toLowerCase()) ? sum + Number(row[field]) : sum), 0);
  const top = (month: string, key: (row: Record<string, unknown>) => string, named = false) => {
    const counts = new Map<string, number>();
    for (const row of reportCounts) if (String(row.month).startsWith(month) && !(named && /^(?:|-|n\/a|unspecified.*)$/.test(String(row.project)))) counts.set(key(row), (counts.get(key(row)) ?? 0) + Number(row.sales));
    return [...counts.values()].sort((a, b) => b - a);
  };
  for (const report of reports) {
    const { month } = report;
    const last = addMonths(month, -1), year = month.slice(0, 4), yearBefore = String(Number(year) - 1);
    const total = market.filter((row) => row.month === month).reduce((sum, row) => sum + row.sales, 0);
    const same = (own: number[], counted: number[]) => own.join() === counted.slice(0, own.length).join();
    const wrong = [
      tally(month, null) !== total && "sales",
      [...report.busiest, ...report.more, ...report.fewer].some((row) => row.sales !== tally(month, row.area) || row.before !== tally(last, row.area)) && "areas",
      [...report.more, ...report.fewer].some(({ area, cause }) => cause && (cause.sales !== tally(month, area, cause.project) || cause.before !== tally(last, area, cause.project))) && "projects behind a change",
      report.projects.some((row) => row.sales !== tally(month, row.area, row.project) || row.offPlan !== tally(month, row.area, row.project, "off_plan")) && "projects",
      !same(report.busiest.map((row) => row.sales), top(month, (row) => String(row.area))) && "order of areas",
      !same(report.projects.map((row) => row.sales), top(month, (row) => `${row.project}|${row.area}`, true)) && "order of projects",
      (month.endsWith("-12") !== Boolean(report.year) || (report.year ?? []).some((row) => row.sales !== tally(year, row.area) || row.before !== tally(yearBefore, row.area))) && "year",
    ].filter(Boolean);
    if (wrong.length) throw new Error(`The report on ${month} differs from the records: ${wrong.join(", ")}. Run npm run data:market.`);
  }
  const newest = reports.at(-1);
  if (!newest || newest.month !== market.at(-1)!.month || !rawSales.includes(asOf) || JSON.stringify(newest.prices) !== JSON.stringify(figures!.prices)) throw new Error("The newest report doesn't go with the market page. Run npm run data:market.");
  console.log(`Monthly reports: ${reports.length} months match the records.`);
  // The price trend: with its own figures taken away, no quarter may be left above or below the homes' usual prices.
  const priceQuarters = Object.entries(figures!.prices).flatMap(([homes, list]) => list.map((item) => ({ homes, ...item })));
  const leftOver = await withDuckDb((db) => rows(db, `WITH trend(kind, quarter, change, sales) AS (VALUES ${priceQuarters.map((item) => `(${sqlString(item.homes)}, ${sqlString(item.quarter)}, ${item.change}::DOUBLE, ${item.sales})`).join(", ")}),
      cells AS (SELECT CASE property_type WHEN 'apartment' THEN 'apartments' ELSE 'villas' END AS kind, area_name_en AS area, lower(trim(project_name)) AS project, rooms, year(instance_date::DATE) || '-' || quarter(instance_date::DATE) AS quarter, ln(median(price_per_sqft)) AS price, count(*) AS n
        FROM read_parquet(${sqlString(historyFile)}) WHERE registration = 'ready' AND instance_date >= '2020-01-01' AND lower(trim(project_name)) NOT IN ('', '-', 'n/a') AND lower(trim(project_name)) NOT LIKE 'unspecified%'
          AND transaction_id NOT IN (${["", ...tooLow].map(sqlString).join(", ")}) GROUP BY ALL),
      flat AS (SELECT cells.*, price - ln(1 + change / 100) AS rest, sales FROM cells JOIN trend USING (kind, quarter)),
      gaps AS (SELECT *, rest - sum(n * rest) OVER (PARTITION BY kind, area, project, rooms) / sum(n) OVER (PARTITION BY kind, area, project, rooms) AS gap FROM flat)
    SELECT kind, quarter, sum(n * gap) / sum(n) AS gap, sum(n)::INT AS n, any_value(sales) AS sales FROM gaps GROUP BY 1, 2 ORDER BY 1, 2`));
  // The page's figures are rounded to 0.1%.
  const wrongQuarters = leftOver.filter((row) => Math.abs(Number(row.gap)) > 0.001 || Number(row.n) !== Number(row.sales));
  if (leftOver.length !== priceQuarters.length || !leftOver.length || wrongQuarters.length) throw new Error(`Price trend validation failed: ${leftOver.length} of ${priceQuarters.length} quarters found. Different: ${JSON.stringify(wrongQuarters.slice(0, 3))}. Run npm run data:market.`);
  console.log(`Price trend: ${leftOver.length} quarters fit the sales, with at most ${(Math.max(...leftOver.map((row) => Math.abs(Number(row.gap)))) * 100).toFixed(2)}% left over.`);
  // The area finder with a minimum price: every area, home and price range, counted again in SQL.
  const { findData, findPrices } = await import("../server/findArea");
  const { getAreaPages } = await import("../server/areaPages");
  const { COMMUNITIES } = await import("../server/communities");
  const { slugFor } = await import("../server/slug");
  const { ANY_VILLA, figuresBetween, salesBetween, unpackPrices } = await import("../server/buildingFitRows");
  const RANGES = [[500_000, 1_000_000], [1_000_000, 2_000_000], [2_000_000, 3_000_000], [5_000_000, 10_000_000], [10_000_000, 15_000_000]] as const;
  const inList = (values: string[]) => ["", ...values].map(sqlString).join(", ");
  const ranged = await withDuckDb((db) => rows(db, `WITH s AS (SELECT * FROM ${counted(file)}),
      placed AS (SELECT 'area:' || area_name_en AS place, * FROM s ${COMMUNITIES.map((item) => `UNION ALL SELECT ${sqlString(`community:${item.name}`)}, * FROM s WHERE (master_project IN (${inList(item.values)}) AND master_project <> '') OR (project_name IN (${inList(item.projects ?? [])}) AND project_name <> '')`).join(" ")}),
      homes AS (SELECT place, property_type || '-' || rooms AS home, registration, price_aed FROM placed UNION ALL SELECT place, '${ANY_VILLA}', registration, price_aed FROM placed WHERE property_type = 'villa'),
      ranges(low, high) AS (VALUES ${RANGES.map(([low, high]) => `(${low}, ${high})`).join(", ")})
    SELECT place, home, registration, low, count(*)::INT AS total, count(*) FILTER (WHERE price_aed BETWEEN low AND high)::INT AS n,
      median(price_aed) FILTER (WHERE price_aed BETWEEN low AND high) AS mid, quantile_cont(price_aed, 0.25) FILTER (WHERE price_aed BETWEEN low AND high) AS q1, quantile_cont(price_aed, 0.75) FILTER (WHERE price_aed BETWEEN low AND high) AS q3
    FROM homes, ranges GROUP BY ALL HAVING count(*) >= 20`));
  const slugs = new Map((await getAreaPages()).map((page) => [`${page.kind}:${page.place}`, page.slug]));
  const { find: found } = await findData("en"), exact = await findPrices();
  const expected = new Map(ranged.map((row) => [`${slugs.get(String(row.place)) ?? slugFor(String(row.place).replace(/^\w+:/, ""))}|${row.home}|${row.registration}|${row.low}`, row]));
  let recounted = 0;
  for (const area of found) for (const home of area.homes) for (const [index, registration] of (["ready", "off-plan"] as const).entries()) {
    const side = index ? home.offPlan : home.ready, packed = exact[area.slug]?.[home.id]?.[index];
    if (Boolean(side) !== Boolean(packed)) throw new Error(`Finder validation failed: ${area.name}, ${home.id}, ${registration} has prices or figures, not both.`);
    if (!side || !packed) continue;
    for (const [low, high] of RANGES) {
      const row = expected.get(`${area.slug}|${home.id}|${registration}|${low}`);
      const own = unpackPrices(packed), n = salesBetween(own, low, high), range = figuresBetween(own, low, high);
      const same = (value: number, sql: unknown) => Math.abs(value - Number(sql)) <= 0.5;
      if (Number(row?.total) !== side.count || Number(row?.n) !== n || (range && !(same(range.median, row?.mid) && same(range.low, row?.q1) && same(range.high, row?.q3)))) throw new Error(`Finder validation failed: ${area.name}, ${home.id}, ${registration}, from ${low}: ${JSON.stringify({ total: side.count, n, range })}, SQL says ${JSON.stringify(row)}.`);
      recounted++;
    }
  }
  // The all-villas row on area pages, and how many of those villas are in no other row.
  const allVillas = await withDuckDb((db) => rows(db, `WITH s AS (SELECT * FROM ${counted(file)} WHERE property_type = 'villa'),
      placed AS (SELECT 'area:' || area_name_en AS place, * FROM s ${COMMUNITIES.map((item) => `UNION ALL SELECT ${sqlString(`community:${item.name}`)}, * FROM s WHERE (master_project IN (${inList(item.values)}) AND master_project <> '') OR (project_name IN (${inList(item.projects ?? [])}) AND project_name <> '')`).join(" ")}),
      sized AS (SELECT place, rooms, count(*) AS n FROM placed GROUP BY ALL)
    SELECT place, count(*)::INT AS n, median(price_aed) FILTER (WHERE registration = 'ready') AS ready, quantile_cont(price_aed, 0.25) FILTER (WHERE registration = 'ready') AS q1, quantile_cont(price_aed, 0.75) FILTER (WHERE registration = 'ready') AS q3,
      count(*) FILTER (WHERE rooms = 'unknown' OR (SELECT n FROM sized WHERE sized.place = placed.place AND sized.rooms = placed.rooms) < 10)::INT AS left_out
    FROM placed GROUP BY place HAVING count(*) >= 10`));
  const villaRows = new Map(allVillas.map((row) => [String(row.place), row]));
  const villaPages = (await getAreaPages()).filter((page) => page.villas);
  for (const { kind, place, name, villas, villasLeftOut } of villaPages) {
    const row = villaRows.get(`${kind}:${place}`), range = villas!.ranges.ready?.price;
    const near = (value: number | null | undefined, sql: unknown) => value == null || Math.abs(value - Number(sql)) <= 0.5;
    if (Number(row?.n) !== villas!.all.count || Number(row?.left_out) !== villasLeftOut || !near(villas!.ready.median, row?.ready) || !near(range?.[0], row?.q1) || !near(range?.[1], row?.q3)) throw new Error(`All-villas validation failed: ${name}: ${JSON.stringify({ villas, villasLeftOut })}, SQL says ${JSON.stringify(row)}.`);
  }
  console.log(`Area pages: the villas of ${villaPages.length} places match SQL, ${villaPages.filter((page) => page.villasLeftOut >= 10).length} of them with a row for all villas.`);
  if (!recounted) throw new Error("Finder validation failed: nothing to count.");
  console.log(`Area finder: ${recounted.toLocaleString("en")} counts in price ranges match SQL, with their medians and middle halves.`);
  console.table(comparisons);
  console.log("DLD validation passed: schema, integrity and 12 direct-query comparisons, including unknown-bedroom villas, trend counts, last 6 months, mixed places and an all-areas median over 20,000 rows. Also checked: 4 price changes, " + handovers.length + " handover years, homes on the way in " + unfinished.length + " areas, upcoming completions by year, construction progress of " + progressChecked + " projects, service charges of " + chargesChecked + " buildings and " + earlierChecked + " earlier budgets, homes in " + homesChecked + " buildings, " + historyChecked + ", and " + rentsChecked + ".");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

