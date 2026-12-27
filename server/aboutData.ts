// The About the data page (web/src/components/AboutDataView.tsx). Its dates and counts are the ones every page has.

import { pageMeta } from "./areaData";

export const aboutData = async () => ({ meta: await pageMeta(), aboutData: true as const });
