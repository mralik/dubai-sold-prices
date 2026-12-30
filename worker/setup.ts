// Runs before the app's modules load (it's the Worker's first import).
// Workers have no file system, so the data metadata is bundled and handed over here.

import arabicNames from "./generated/arabicNames.json";
import budget from "./generated/budget.json";
import buildingFits from "./generated/buildingFits.json";
import buildingPages from "./generated/buildingPages.json";
import buildings from "./generated/buildings.json";
import communityAreas from "./generated/communityAreas.json";
import metadata from "./generated/metadata.json";
import unusual from "./generated/unusual.json";

(globalThis as { __DLD_METADATA__?: unknown }).__DLD_METADATA__ = metadata;
(globalThis as { __BUDGET_TABLE__?: unknown }).__BUDGET_TABLE__ = budget;
(globalThis as { __BUILDING_FITS__?: unknown }).__BUILDING_FITS__ = buildingFits;
(globalThis as { __COMMUNITY_AREAS__?: unknown }).__COMMUNITY_AREAS__ = communityAreas;
(globalThis as { __BUILDING_INDEX__?: unknown }).__BUILDING_INDEX__ = buildings;
(globalThis as { __BUILDING_PAGES__?: unknown }).__BUILDING_PAGES__ = buildingPages;
(globalThis as { __UNUSUAL_SALES__?: unknown }).__UNUSUAL_SALES__ = unusual;
(globalThis as { __ARABIC_NAMES__?: unknown }).__ARABIC_NAMES__ = arabicNames;
process.env.DATA_MODE = "dld";
// Keep within Cloudflare's free plan (see server/ask.ts).
process.env.FREE_PLAN_LIMITS = "1";
// The public demo always uses the free built-in reader.
delete process.env.ANTHROPIC_API_KEY;
