// Text for the rent check, shared by the page and the share card.

import type { AskResult } from "./api";
import { t } from "./language";

export type RentCheckResult = NonNullable<AskResult["rentCheck"]>;
export type RentGroup = RentCheckResult["main"];

export const rentVerdict = (rent: number, { p25, p75 }: RentGroup): string => (rent > p75 ? t("Higher than usual") : rent < p25 ? t("Lower than usual") : t("In the usual range"));
export const lowerRents = (group: RentGroup): string => t(group.kind === "new" ? "{percent}% of new rents were lower" : "{percent}% of renewed rents were lower", { percent: group.lowerPct });
