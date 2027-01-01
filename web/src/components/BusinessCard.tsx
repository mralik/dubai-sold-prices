import { ArrowUpRight } from "lucide-react";
import { t } from "../language";

/** An invitation to agencies, on the home, market and About the data pages. */
export function BusinessCard() {
  return (
    <section className="print:hidden card flex flex-col gap-5 px-5 py-6 sm:px-7 md:flex-row md:items-center md:justify-between md:gap-10" aria-labelledby="business-heading">
      <div>
        <h2 id="business-heading" className="section-title">{t("Need property insights for your business?")}</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-300">{t("I build custom dashboards, market reports and data integrations for Dubai real estate agencies and proptech companies.")}</p>
      </div>
      <p className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3 text-sm font-semibold">
        <a href="https://thealik.com/#contact" target="_blank" rel="noopener" className="focus-ring tap inline-flex items-center gap-1.5 min-h-11 rounded-xl bg-gold-400 px-5 text-on-accent transition hover:brightness-110">{t("Discuss a project")}<ArrowUpRight className="size-3.5 opacity-80 rtl:-scale-x-100" aria-hidden /></a>
        <a href="https://thealik.com/work/dubai-sold-prices/" target="_blank" rel="noopener" className="focus-ring tap inline-flex items-center gap-1 rounded text-ink-300 hover:text-gulf-300">{t("View case study")}<ArrowUpRight className="size-3.5 opacity-60 rtl:-scale-x-100" aria-hidden /></a>
      </p>
    </section>
  );
}
