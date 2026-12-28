// Source credit required by the data.dubai Open Data License:
// name the originator, link to the original data (clause 3.2.1), and don't
// suggest the app is linked to DLD or the Dubai Government (clause 3.2.2).

import { t } from "./language";

export const DLD_SOURCE_LINE = "Source: Dubai Land Department, via data.dubai (Open Data License)";
export const DLD_SOURCE_URL = "https://data.dubai/en/l/470061";
export const RENT_SOURCE_URL = "https://data.dubai/en/l/468586";
/** The project register: whether a project is finished, its progress and planned end date. */
export const PROJECT_SOURCE_URL = "https://data.dubai/en/l/467654";
/** Approved service charges, building by building. */
export const CHARGES_SOURCE_URL = "https://data.dubai/en/l/466633";
/** Every registered unit, for the number of homes. */
export const UNITS_SOURCE_URL = "https://data.dubai/en/l/470193";
/** Every registered building. Villas are here, not in the units. */
export const BUILDINGS_SOURCE_URL = "https://data.dubai/en/l/459613";
export const NOT_AFFILIATED_LINE = "Not affiliated with or endorsed by Dubai Land Department.";

/** True when the figures come from the real DLD data, not the synthetic sample. */
export const isDldData = (attribution: string | null | undefined): boolean =>
  Boolean(attribution?.startsWith("Source: Dubai Land Department"));

/** Plain-text credit lines, for places that can't hold a link (images, WhatsApp). */
export function sourceTextLines(attribution: string | null | undefined, urls: string[] = [DLD_SOURCE_URL]): string[] {
  if (isDldData(attribution)) return [t(DLD_SOURCE_LINE), ...urls, t(NOT_AFFILIATED_LINE)];
  return attribution ? [t(attribution)] : [];
}
