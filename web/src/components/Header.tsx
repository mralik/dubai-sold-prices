import { Moon, Sun } from "lucide-react";
import type { MouseEvent } from "react";
import type { PageMeta } from "../api";
import { useTheme } from "../theme";
import { LOGO } from "../logo";
import { HeaderNav } from "./HeaderNav";
import { MenuButton } from "./MenuButton";
import { inOtherLanguage, rememberLanguage, t, useLanguage, type Language } from "../language";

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

/**
 * Named in the language it switches to, so the people who need it can read it.
 * Always a real link, so search engines can follow it and it works before the page's code has loaded.
 */
function LanguageToggle({ onChange, href }: { onChange?: (next: Language) => void; href: string }) {
  const next: Language = useLanguage() === "ar" ? "en" : "ar";
  const className = "focus-ring tap inline-flex h-9 shrink-0 items-center rounded-full border border-line/10 bg-line/[0.03] px-3 text-sm font-semibold text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300";
  const name = next === "ar" ? "العربية" : "English";
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    rememberLanguage(next);
    // The browser follows the address the link has after this.
    event.currentTarget.setAttribute("href", inOtherLanguage(href, window.location.hash));
    // A click that opens a new tab is left to the browser.
    if (!onChange || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChange(next);
  };
  return <a href={href} lang={next} hrefLang={next} onClick={click} className={className}>{name}</a>;
}

export function Logo() {
  return (
    <svg viewBox="4 2 40 42" className="size-9 shrink-0" aria-hidden>
      <path d={LOGO.arch} className="fill-ink-100" />
      <path d={LOGO.tower} className="fill-gold-400" />
    </svg>
  );
}

export function Header({ meta, onLanguage, languageHref, homeHref = "/" }: { meta: PageMeta | null; /** Switches without leaving the page. Without it, the link is followed. */ onLanguage?: (next: Language) => void; /** This page in the other language. */ languageHref: string; homeHref?: string }) {
  const language = useLanguage();
  return (
    <header className="sticky top-0 z-30 border-b border-line/[0.06] bg-night-900/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href={homeHref} className="focus-ring tap flex min-w-0 items-center gap-2 rounded-xl sm:gap-3">
          <Logo />
          {/* On a narrow phone the name takes two lines. The Arabic one would need three, so there only the logo shows. */}
          <span className={`block min-w-0 leading-tight ${language === "ar" ? "max-[359px]:sr-only" : ""}`}>
            <span className="block font-display text-[13px] leading-[1.15] font-bold text-ink-100 min-[400px]:text-[15px] min-[400px]:leading-tight min-[400px]:whitespace-nowrap lg:text-[17px]">{t("Sold in Dubai")}</span>
          </span>
        </a>
        <div className="flex shrink-0 items-center gap-2 text-xs md:gap-3 print:hidden">
          <HeaderNav />
          {meta?.sampleData && <span className="rounded-full border border-line/10 bg-line/[0.03] px-3 py-1.5 whitespace-nowrap text-ink-300 max-sm:hidden">{t("Sample data")}</span>}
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
