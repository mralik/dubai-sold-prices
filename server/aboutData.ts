// The About the data page (web/src/components/AboutDataView.tsx). Its dates and counts are the ones every page has.

import { pageMeta } from "./areaData";
import { getCommercial } from "./commercialData";

export const aboutData = async () => {
  const { office, shop } = (await getCommercial()).overview;
  return { meta: await pageMeta(), aboutData: { offices: office.sales, shops: shop.sales } };
};

/** The privacy policy and the terms (web/src/components/LegalViews.tsx). */
export const legalData = async (legal: "privacy" | "terms") => ({ meta: await pageMeta(), legal });
