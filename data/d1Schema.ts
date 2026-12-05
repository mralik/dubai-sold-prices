// The D1 table, shared by the full export, the monthly change script and tests.

// Stored sorted by area and date (WITHOUT ROWID with that primary key), so a
// question about one area reads only that area's rows. This needs no extra
// index, and on D1's free plan every index adds one more write per row.
export const SCHEMA = `CREATE TABLE IF NOT EXISTS sales (
  transaction_id TEXT NOT NULL,
  instance_date  TEXT NOT NULL,
  area_name_en   TEXT NOT NULL,
  master_project TEXT NOT NULL,
  project_name   TEXT NOT NULL,
  property_type  TEXT NOT NULL,
  rooms          TEXT NOT NULL,
  registration   TEXT NOT NULL,
  size_sqft      REAL NOT NULL,
  price_aed      INTEGER NOT NULL,
  price_per_sqft REAL NOT NULL,
  PRIMARY KEY (area_name_en, instance_date, transaction_id)
) WITHOUT ROWID;
`;
