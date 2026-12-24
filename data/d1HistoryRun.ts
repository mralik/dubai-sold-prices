import { writeBuildingSql } from "./d1Buildings";
import { writeHistorySql } from "./d1History";
import { writeRentSql } from "./d1Rents";

console.log(`Wrote data/d1/2-history.sql for ${writeHistorySql()} places.`);
console.log(`Wrote data/d1/3-buildings.sql with ${writeBuildingSql().toLocaleString("en-US")} rows. Replacing them in D1 writes about twice that.`);
const rentRows = writeRentSql();
console.log(rentRows === null ? "No rent figures found, so data/d1/4-rents.sql was not written." : `Wrote data/d1/4-rents.sql with ${rentRows.toLocaleString("en-US")} rows. Replacing them in D1 writes about twice that.`);
