// Text for the rent check, shared by the page and the share card.

import type { AskResult } from "./api";
import { t } from "./language";
import { verdictFor } from "./priceCheck";

export type RentCheckResult = NonNullable<AskResult["rentCheck"]>;
export type RentGroup = RentCheckResult["main"];

export const rentVerdict = (group: RentGroup): string => verdictFor(group.lowerPct);
export const lowerRents = (group: RentGroup): string => t(group.kind === "new" ? "{percent}% of new rents were lower" : "{percent}% of renewed rents were lower", { percent: group.lowerPct });
