import { ConciergeBell } from "lucide-react";
import type { BuildingPage } from "../../../server/buildingPages";
import { CHARGES_SOURCE_URL } from "../dataSource";
import { dateShort, dirhams, dirhamsExact } from "../format";
import { t } from "../language";

export const SOURCE_LINK = "font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400";
/** A round size, so a reader can scale it to their own home. */
export const EXAMPLE_SIZE = 1000;

/** What owners pay a year to run the building. */
export function ServiceChargeCard({ service }: { service: NonNullable<BuildingPage["service"]> }) {
  const { rate, year, asOf } = service;
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="service-heading">
      <h2 id="service-heading" className="flex items-center gap-2 section-title"><ConciergeBell className="size-4 text-ink-500" aria-hidden />{t("Service charge")}</h2>
      <div className="mt-3 grid gap-5 sm:grid-cols-2 sm:gap-10">
        <div>
          <p className="text-xs font-medium text-ink-400">{t("Per sq ft a year, {year}", { year })}</p>
          <p className="mt-1 key-figure">{dirhamsExact(rate)}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-ink-400">{t("For a home of 1,000 sq ft")}</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink-100">{t("{amount} a year", { amount: dirhams(rate * EXAMPLE_SIZE) })}</p>
        </div>
      </div>
      <p className="mt-4 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">{t("The owner pays this for running and maintaining the building. It's the approved yearly budget from the Dubai Land Department's")} <a href={CHARGES_SOURCE_URL} target="_blank" rel="noopener" className={SOURCE_LINK}>{t("list of service charges")}</a> {t("of {date}. Parking can cost extra. Ask the seller for the latest bill.", { date: dateShort(asOf) })}</p>
    </section>
  );
}
