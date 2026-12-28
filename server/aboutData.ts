// The About the data page (web/src/components/AboutDataView.tsx). Its dates and counts are the ones every page has.

import { pageMeta } from "./areaData";

export const aboutData = async () => ({ meta: await pageMeta(), aboutData: true as const });

/** The privacy policy and the terms (web/src/components/LegalViews.tsx). */
export const legalData = async (legal: "privacy" | "terms") => ({ meta: await pageMeta(), legal });
