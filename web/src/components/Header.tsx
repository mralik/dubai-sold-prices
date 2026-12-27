import { Building2, Database, Moon, Sun } from "lucide-react";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, comparePath, findPath, mapPath, marketPath, rentBuyPath } from "../areaRoute";
import { salesPath } from "../sales";
import { useTheme } from "../theme";
import { monthMedium } from "../format";
import { MenuButton } from "./MenuButton";
import { rememberLanguage, t, useLanguage, type Language } from "../language";

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const label = theme === "dark" ? t("Switch to light theme") : t("Switch to dark theme");
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="focus-ring tap grid size-9 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.03] text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300"
    >
      <Sun className={`absolute size-4 transition duration-300 ${theme === "dark" ? "scale-100 rotate-0 opacity-100" : "scale-50 -rotate-90 opacity-0"}`} aria-hidden />
      <Moon className={`absolute size-4 transition duration-300 ${theme === "light" ? "scale-100 rotate-0 opacity-100" : "scale-50 rotate-90 opacity-0"}`} aria-hidden />
    </button>
  );
}

/** Named in the language it switches to, so the people who need it can read it. */
function LanguageToggle({ onChange, href }: { onChange?: (next: Language) => void; href?: string }) {
  const next: Language = useLanguage() === "ar" ? "en" : "ar";
  const className = "focus-ring tap inline-flex h-9 shrink-0 items-center rounded-full border border-line/10 bg-line/[0.03] px-3 text-sm font-semibold text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300";
  const name = next === "ar" ? "العربية" : "English";
  // An area page has its own address in each language.
  if (href) return <a href={href} lang={next} hrefLang={next} onClick={() => rememberLanguage(next)} className={className}>{name}</a>;
  return <button type="button" lang={next} onClick={() => onChange?.(next)} className={className}>{name}</button>;
}

export function Logo() {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl border border-line/10 bg-line/[0.04] text-ink-300">
      <Building2 className="size-5" />
    </span>
  );
}

export function Header({ meta, onLanguage, languageHref, homeHref = "/" }: { meta: PageMeta | null; onLanguage?: (next: Language) => void; languageHref?: string; homeHref?: string }) {
  const language = useLanguage();
  const month = monthMedium;
  const dataPeriod = meta ? (meta.dataFrom === meta.dataTo ? month(meta.dataTo) : `${month(meta.dataFrom)} – ${month(meta.dataTo)}`) : "";
  return (
    <header className="sticky top-0 z-30 border-b border-line/[0.06] bg-night-900/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href={homeHref} className="focus-ring tap flex min-w-0 items-center gap-2 rounded-xl sm:gap-3">
          <Logo />
          {/* On a narrow phone the name takes two lines. The Arabic one would need three, so there only the logo shows. */}
          <span className={`block min-w-0 leading-tight ${language === "ar" ? "max-[359px]:sr-only" : ""}`}>
            <span className="block font-display text-[13px] leading-[1.15] font-bold text-ink-100 min-[400px]:text-[15px] min-[400px]:leading-tight min-[400px]:whitespace-nowrap">{t("Dubai Sold Prices")}</span>
            <span className="hidden text-[11px] tracking-wide text-ink-400 sm:block">{t("Dubai sales evidence")}</span>
          </span>
        </a>
        <div className="flex shrink-0 items-center gap-2 text-xs">
          <a href={findPath(language)} className="focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 lg:block">{t("Find")}</a>
          <a href={areaPath(null, language)} className="focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 md:block">{t("Areas")}</a>
          {/* The Arabic links are wider, so some wait for more room. Until then they're in the menu. */}
          <a href={buildingPath(null, language)} className={`focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 ${language === "ar" ? "xl:block" : "lg:block"}`}>{t("Buildings")}</a>
          <a href={mapPath(language)} className="focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 md:block">{t("Map")}</a>
          <a href={marketPath(language)} className={`focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 ${language === "ar" ? "xl:block" : "lg:block"}`}>{t("Market")}</a>
          <a href={salesPath(language)} className="focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 xl:block">{t("Sales")}</a>
          <a href={comparePath(language)} className="focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-300 hover:text-gulf-300 lg:block">{t("Compare")}</a>
          <a href={rentBuyPath(language)} className={`focus-ring hidden rounded-lg px-2 py-1.5 text-sm font-semibold whitespace-nowrap text-ink-300 hover:text-gulf-300 ${language === "ar" ? "xl:block" : "lg:block"}`}>{t("Rent or buy")}</a>
          {meta && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/10 bg-line/[0.03] px-3 max-sm:hidden py-1.5 whitespace-nowrap text-ink-300">
              <Database className="size-3.5 text-ink-500" aria-hidden />
              {meta.sampleData ? t("Sample data") : <span title={`${t("DLD data")} · ${dataPeriod}`}>{t("To {month}", { month: month(meta.dataTo) })}</span>}
            </span>
          )}
          {meta?.planner === "claude" && (
            <span className="hidden items-center gap-1.5 rounded-full border border-gulf-400/40 bg-gulf-400/10 px-3 py-1.5 font-medium whitespace-nowrap text-gulf-300 sm:inline-flex" title={t("Questions are read by {model}", { model: meta.model ?? "Claude" })}>
              <span className="size-1.5 rounded-full bg-gulf-400" />Claude
            </span>
          )}
          <LanguageToggle onChange={onLanguage} href={languageHref} />
          <ThemeToggle />
          <MenuButton meta={meta} />
        </div>
      </div>
    </header>
  );
}
