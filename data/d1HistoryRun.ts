import { writeBuildingSql } from "./d1Buildings";
import { writeHistorySql } from "./d1History";

console.log(`Wrote data/d1/2-history.sql for ${writeHistorySql()} places.`);
console.log(`Wrote data/d1/3-buildings.sql with ${writeBuildingSql().toLocaleString("en-US")} rows. Replacing them in D1 writes about twice that.`);
