import { ArrowUpRight } from "lucide-react";
import type { PageMeta } from "../api";
import { monthLong, salesCount } from "../format";
import { DLD_SOURCE_URL, NOT_AFFILIATED_LINE } from "../dataSource";
import { Logo } from "./Header";
import { aboutDataPath, areaPath, buildingPath, commercialPath, compareBuildingsPath, comparePath, findPath, mapPath, marketPath, privacyPath, rentBuyPath, savedPath, termsPath } from "../areaRoute";
import { ARABIC_NAME } from "../arabic";
import { getLanguage, isArabic, t } from "../language";
import { salesPath } from "../sales";
import { homePath } from "../shareLink";

/** Source credit with a link to the original data, as the data.dubai licence asks. */
export function SourceCredit({ href = DLD_SOURCE_URL, linkClassName = "font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400" }: { href?: string; linkClassName?: string }) {
  return (
    <>
      {t("Source: Dubai Land Department, via")}{" "}
      <a href={href} target="_blank" rel="noopener" className={linkClassName}>data.dubai</a>{" "}
      {t("(Open Data License).")} {t(NOT_AFFILIATED_LINE)}
    </>
  );
}

type Item = [label: string, href: string, outside?: boolean];
const LINK = "focus-ring rounded transition-colors hover:text-gold-300";

/** The link's label. An arrow marks one that leaves the site. */
function Go({ item: [label, href, outside = false], className = LINK }: { item: Item; className?: string }) {
  return outside
    ? <a href={href} target="_blank" rel="noopener" className={`${className} inline-flex items-center gap-1`}><bdi>{label}</bdi><ArrowUpRight className="size-3.5 opacity-60 rtl:-scale-x-100" aria-hidden /></a>
    : <a href={href} className={className}>{label}</a>;
}

/** Navy in both themes (see .site-footer in index.css). */
export function Footer({ meta }: { meta: PageMeta | null }) {
  const language = getLanguage();
  const groups: { title: string; items: Item[] }[] = [
    { title: t("Explore"), items: [[t("Areas"), areaPath(null, language)], [t("Buildings"), buildingPath(null, language)], [t("Map"), mapPath(language)], [t("Offices and shops"), commercialPath(null, language)], [t("Market"), marketPath(language)], [t("Sales records"), salesPath(language)]] },
    { title: t("Tools"), items: [[t("Check a price"), `${homePath(language)}#question`], [t("Find by budget"), findPath(language)], [t("Compare areas"), comparePath(language)], [t("Compare buildings"), compareBuildingsPath(language)], [t("Rent or buy"), rentBuyPath(language)], [t("Saved places"), savedPath(language)]] },
    { title: t("About"), items: [[t("About the data"), aboutDataPath(language)], [t("Common questions"), aboutDataPath(language, "faq")], [t("Who made this"), aboutDataPath(language, "creator")], [t("Contact"), "https://thealik.com/#contact", true], [t("Case study"), "https://thealik.com/work/dubai-sold-prices/", true], [t("Source code"), "https://github.com/mralik/dubai-sold-prices", true]] },
  ];
  return (
    <footer className="site-footer relative text-sm text-ink-400">
      <div className="mx-auto max-w-6xl px-4 pt-12 pb-8 sm:px-6 sm:pt-16">
        <div className="print:hidden grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.7fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-start gap-3">
              <Logo />
              <div>
                <p className="font-display font-bold text-ink-100">{t("Sold in Dubai")}</p>
                {isArabic()
                  ? <p className="mt-1 text-xs text-ink-500" lang="en" dir="ltr">Sold in Dubai</p>
                  : <p className="font-arabic text-xs text-ink-500" lang="ar" dir="rtl">{ARABIC_NAME}</p>}
              </div>
            </div>
            <p className="mt-5 max-w-xs leading-relaxed text-ink-300">{t("What Dubai homes, offices and shops really sold for, from official records.")}</p>
            {meta && !meta.sampleData && <p className="mt-3 text-xs leading-relaxed">{t("Data to {month}", { month: monthLong(meta.dataTo) })} · {t("{sales} of homes", { sales: salesCount(meta.totalSales) })}</p>}
          </div>
          {groups.map(({ title, items }, i) => (
            // On phones the third group has a row of its own, so its links share the two columns.
            <nav key={title} aria-label={title} className={i === 2 ? "max-md:col-span-2" : ""}>
              <h2 className="text-xs font-semibold tracking-[0.12em] text-gold-300 uppercase rtl:tracking-normal">{title}</h2>
              <ul className={`mt-3 text-ink-300 ${i === 2 ? "max-md:grid max-md:grid-cols-2 max-md:gap-x-6" : ""}`}>{items.map((item) => <li key={item[0]}><Go item={item} className={`${LINK} py-[7px] ${item[2] ? "" : "inline-block"}`} /></li>)}</ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 space-y-1.5 border-t border-line/10 pt-6 text-xs leading-relaxed">
          {meta?.sampleData
            ? <p><strong className="font-semibold text-ink-300">{t("Demo with sample data.")}</strong> {t("All figures are synthetic and for illustration only; the sample runs to {month}.", { month: monthLong(meta.dataTo) })}</p>
            : <p><SourceCredit linkClassName="focus-ring rounded font-medium text-ink-300 underline decoration-line/30 underline-offset-2 transition-colors hover:text-gold-300" /></p>}
          <p>{t("For information only, not a valuation, financial advice or investment advice.")}</p>
        </div>

        <div className="print:hidden mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line/10 pt-6 text-xs">
          <p>© {new Date().getFullYear()} {t("Sold in Dubai")}</p>
          <p className="flex gap-5"><Go item={[t("Privacy policy"), privacyPath(language)]} className={`${LINK} tap`} /><Go item={[t("Terms of use"), termsPath(language)]} className={`${LINK} tap`} /></p>
          <p>{t("Built in Dubai by")} <Go item={["thealik.com", "https://thealik.com", true]} className={`${LINK} font-semibold text-ink-100`} /></p>
        </div>
      </div>
    </footer>
  );
}
