// Text for the yearly figures, shared by the chart and the share card.

import type { AskResult } from "./api";
import { aed, dirhams, num } from "./format";
import { t } from "./language";

type History = NonNullable<AskResult["history"]>;

export function historyTitle({ measure, metric }: Pick<History, "measure" | "metric">): string {
  const [isCount, isPsf] = [metric === "count", metric === "median_price_per_sqft"];
  if (measure === "yield") return t("Gross rental yield by year");
  if (measure === "rent") return isCount ? t("Number of rent contracts by year") : isPsf ? t("Median yearly rent per sq ft, by year") : t("Median yearly rent, by year");
  return isCount ? t("Number of sales by year") : isPsf ? t("Median price per sq ft by year") : t("Median sale price by year");
}

export function historyValue({ measure, metric }: Pick<History, "measure" | "metric">, value: number): string {
  if (measure === "yield") return `${value.toFixed(1)}%`;
  return metric === "count" ? num(value) : metric === "median_price_per_sqft" || measure === "rent" ? dirhams(value) : aed(value);
}
