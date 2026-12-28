// What a shared answer's link says about itself in WhatsApp, Instagram and other apps.
//
// It's worked out from the question alone, with no database reads and no AI, because
// any app or bot can ask for it. So it names what was asked, not the result. It's written
// from the query plan and never repeats the visitor's words, so a link can't be made to say
// something of its own.

import { applyFilters } from "./applyFilters";
import { arabicLabel } from "./arabic/write";
import { readArabic } from "./arabic/read";
import { isUnsure } from "./assist";
import { buildingPageFor } from "./buildingDirectory";
import { decimalCommas } from "./decimals";
import { comparisonUnsupportedReason, demoPlan, filterIntentUnsupportedReason } from "./demoPlanner";
import type { Filters } from "./filters";
import { resolvedPlacesForQuestion } from "./placeLabels";
import { describePlan, periodLabel, validatePlan } from "./plan";
import { clarify } from "./wording";

export interface AnswerPreview {
  title: string;
  description: string;
  /** The page whose preview picture suits the answer, such as "/areas/jvc". */
  page: string | null;
}

const DESCRIPTION = {
  en: "See how it compares with real sales and rents, from Dubai Land Department data. Free, no account.",
  ar: "قارن بصفقات وإيجارات حقيقية من بيانات دائرة الأراضي والأملاك في دبي. مجاني وبدون حساب.",
};
/** Parts that say nothing was chosen. */
const OPEN = new Set(["All property types", "Any size", "Off-plan and ready"]);

/** Null for a question the site's own reader doesn't fully understand. The link then looks like the home page's. */
export async function answerPreview(question: string, language: "en" | "ar", filters: Filters, areas: { slug: string; places: string[] }[]): Promise<AnswerPreview | null> {
  const typed = question.trim().replace(/\s+/g, " ");
  if (typed.length < 3 || typed.length > 300) return null;
  const text = decimalCommas(typed);
  const asked = clarify(readArabic(text)?.english ?? text).text;
  if (comparisonUnsupportedReason(asked)) return null;
  const raw = demoPlan(asked);
  if (raw.status !== "ok" || isUnsure(raw, asked) || filterIntentUnsupportedReason(asked, raw)) return null;
  const { plan } = validatePlan(applyFilters(raw, filters));
  if (plan.status !== "ok") return null;

  const places = resolvedPlacesForQuestion(asked, plan);
  const period = periodLabel(plan.dateFrom, plan.dateTo);
  const usual = demoPlan("apartments in Dubai");
  const parts = describePlan(plan, places.map((place) => place.label));
  const at = parts.indexOf(period);
  const [about, ...rest] = parts.slice(at + 1);
  const shown = [...parts.slice(0, at).filter((part) => !OPEN.has(part)), ...rest, ...(period === periodLabel(usual.dateFrom, usual.dateTo) ? [] : [period])];
  const say = language === "ar" ? arabicLabel : (part: string) => part;

  const named = [...plan.areas.map((name) => `area:${name}`), ...plan.communities.map((name) => `community:${name}`)];
  const building = plan.buildings?.length === 1 && places.length === 1 ? await buildingPageFor(plan.buildings[0]!) : null;
  const area = named.length === 1 && !plan.buildings?.length ? areas.find((item) => item.places.includes(named[0]!)) : undefined;
  return {
    title: `${say(about!)}: ${shown.map(say).join(" · ")}`,
    description: DESCRIPTION[language],
    page: building ? `/buildings/${building.slug}` : area ? `/areas/${area.slug}` : null,
  };
}
