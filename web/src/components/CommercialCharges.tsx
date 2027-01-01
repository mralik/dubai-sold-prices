import { ConciergeBell } from "lucide-react";
import { useState } from "react";
import type { CommercialKind } from "../../../server/commercial";
import type { CommercialCharges } from "../../../server/commercialPages";
import { CHARGES_SOURCE_URL } from "../dataSource";
import { dateShort, dirhams, dirhamsExact, num, salesCount } from "../format";
import { isArabic, t } from "../language";
import { CHANGED_NOTE, EXAMPLE_SIZE, SOURCE_LINK } from "./ServiceChargeCard";

/** The list starts with these. */
const FIRST = 8;

/** The approved yearly service charge of each building with ready sales here, where the list has one clear figure. */
export function CommercialChargesCard({ charges, kind }: { charges: CommercialCharges; kind: CommercialKind }) {
  const [all, setAll] = useState(false);
  const { rows, buildings, asOf } = charges;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="charges-heading">
      <h2 id="charges-heading" className="flex items-center gap-2 section-title"><ConciergeBell className="size-4 text-ink-500" aria-hidden />{t("Service charges")}</h2>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-300">{kind === "office" ? t("What an office owner pays a year, per sq ft.") : t("What a shop owner pays a year, per sq ft.")} {t("Only buildings with one clear approved figure are listed: {count} of the {total} with ready sales here.", { count: num(rows.length), total: num(buildings) })}</p>
      <ul className="mt-3 grid sm:grid-cols-2 sm:gap-x-10">
        {shown.map(({ slug, name, sales, rate, year, earlier, changed }) => (
          <li key={slug} className="border-t border-line/[0.06] py-3">
            <p className="flex items-baseline justify-between gap-4 text-ink-100"><span className="min-w-0 font-medium"><bdi>{name}</bdi></span><span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{dirhamsExact(rate)}</span></p>
            <p className="mt-0.5 flex flex-wrap justify-between gap-x-4 text-xs leading-relaxed text-ink-500 tabular-nums"><span>{t("Ready")}: {salesCount(sales)} · {t("Budget for {year}", { year })}</span><span>{t("{amount} for {size} sq ft", { amount: dirhams(rate * EXAMPLE_SIZE), size: num(EXAMPLE_SIZE) })}</span></p>
            {earlier && <p className="text-xs leading-relaxed text-ink-500 tabular-nums">{earlier.map((before) => `${before.year}: ${dirhamsExact(before.rate)}`.replace(/ /g, "\u00a0")).join(" · ")}{changed && ` · ${t("cost items changed in {years}", { years: changed.join(isArabic() ? "، " : ", ") })}`}</p>}
          </li>
        ))}
      </ul>
      {rows.length > FIRST && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-1 rounded py-2 text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: rows.length })}</button>}
      {shown.some(({ earlier }) => earlier) && <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-400">{t("Earlier budgets are shown where the last three years can be compared.")} {shown.some(({ changed }) => changed) && t(CHANGED_NOTE)}</p>}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("The owner pays this for running and maintaining the building. It's the approved yearly budget from the Dubai Land Department's")} <a href={CHARGES_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("list of service charges")}</a> {t("of {date}. Parking can cost extra. Ask the seller for the latest bill.", { date: dateShort(asOf) })}</p>
    </section>
  );
}
