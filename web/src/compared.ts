// Which figures a comparison shows: like with like, wherever every side has enough sales.

import type { AskResult } from "./api";
import { t } from "./language";

type Side = AskResult["areas"][number];

/** Labels the figures that join off-plan and ready sales, when each also has its own median. */
export const SPLIT_TOGETHER = "Off-plan and ready together";

/** The sides behind the headline: ready homes only, when the answer leads with them. */
export const leadingSides = (result: AskResult): Side[] => result.comparedSplit?.ready ?? result.areas;

/** The tables to show. A label says which homes each covers, unless the question already chose. */
export function comparedGroups(result: AskResult): { label: string | null; sides: Side[] }[] {
  const split = result.comparedSplit;
  if (!split) return [{ label: null, sides: result.areas }];
  const groups = [
    ...(split.ready ? [{ label: t("Ready"), sides: split.ready }] : []),
    ...(split.offPlan ? [{ label: t("Off-plan"), sides: split.offPlan }] : []),
  ];
  return groups.length === 2 ? groups : [...groups, { label: t(SPLIT_TOGETHER), sides: result.areas }];
}
