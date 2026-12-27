import type { ReactNode } from "react";
import type { PageMeta } from "../api";
import { dateShort, monthLong } from "../format";
import { DLD_SOURCE_URL, NOT_AFFILIATED_LINE } from "../dataSource";
import { Logo } from "./Header";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, findPath, mapPath, marketPath, rentBuyPath } from "../areaRoute";
import { ARABIC_NAME } from "../arabic";
import { getLanguage, isArabic, t } from "../language";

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

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400"
    >
      {children}
    </a>
  );
}

export function Footer({ meta }: { meta: PageMeta | null }) {
  return (
    <footer className="relative border-t border-line/[0.06] bg-night-950/80 py-10 text-sm text-ink-400">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 sm:flex-row sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <Logo />
          <div>
            <p className="font-display font-bold text-ink-100">{t("Dubai Sold Prices")}</p>
            {isArabic()
              ? <p className="mt-1 text-xs text-ink-500" lang="en" dir="ltr">Dubai Sold Prices</p>
              : <p className="font-arabic text-xs text-ink-500" lang="ar" dir="rtl">{ARABIC_NAME}</p>}
          </div>
        </div>
        <div className="max-w-xl space-y-2 text-xs leading-relaxed">
          {meta?.sampleData ? (
            <p><strong className="font-semibold text-ink-300">{t("Demo with sample data.")}</strong> {t("All figures are synthetic and for illustration only; the sample runs to {month}.", { month: monthLong(meta.dataTo) })}</p>
          ) : (
            <>
              <p><strong className="font-semibold text-ink-300">{t(meta?.dataSourceLabel ?? "DLD data")}.</strong> {meta && [
                meta.historyFrom
                  ? t("Coverage {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo), year: meta.historyFrom })
                  : t("Coverage {from}–{to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) }),
                t("Latest included transaction {date}.", { date: dateShort(meta.latestTransactionDate) }),
                meta.rents ? t("Rents cover {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.rents.windowFrom), to: monthLong(meta.rents.windowTo), year: meta.rents.from }) : "",
              ].filter(Boolean).join(" ")}</p>
              <p><SourceCredit /></p>
            </>
          )}
          {!meta?.sampleData && <p>{t("Page visits are counted by Cloudflare, without cookies. Your questions and the numbers you type aren't part of the count.")}</p>}
          <p>{t("For information only, not a valuation, financial advice or investment advice.")}</p>
          <p>
            © {new Date().getFullYear()} {t("Built by")} <FooterLink href="https://thealik.com"><bdi>Ali Kalantari</bdi></FooterLink> ·{" "}
            <a href={areaPath(null, getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Prices by area")}</a> ·{" "}
            <a href={buildingPath(null, getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Prices by building")}</a> ·{" "}
            <a href={mapPath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Map")}</a> ·{" "}
            <a href={marketPath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Market")}</a> ·{" "}
            <a href={findPath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Find areas")}</a> ·{" "}
            <a href={comparePath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Compare areas")}</a> ·{" "}
            <a href={compareBuildingsPath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Compare buildings")}</a> ·{" "}
            <a href={rentBuyPath(getLanguage())} className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 transition-colors hover:text-gold-400">{t("Rent or buy")}</a> ·{" "}
            <FooterLink href="https://thealik.com/work/dubai-sold-prices/">{t("Case study")}</FooterLink> ·{" "}
            <FooterLink href="https://github.com/mralik/dubai-sold-prices">{t("Source code")}</FooterLink>
          </p>
        </div>
      </div>
    </footer>
  );
}
