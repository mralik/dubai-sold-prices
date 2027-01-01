import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { COMMERCIAL_KINDS, type CommercialKind } from "../../../server/commercial";
import { commercialSalesPath, kindName } from "../commercial";
import { getLanguage, t } from "../language";
import { salesPath, type SalesChoice } from "../sales";

/**
 * Within the same page, changes the address and tells the page at once. Left to itself, the browser tells it a moment
 * later, and a choice made in between would write the old address over the new one.
 */
function switchHere(event: MouseEvent, href: string) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const next = new URL(href, window.location.href);
  if (next.pathname !== window.location.pathname) return;
  event.preventDefault();
  if (next.href === window.location.href) return;
  window.history.pushState(null, "", next.href);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** Homes, offices or shops. Links, so that Back and a new tab work. */
export function KindSwitch({ at, href }: { at: "home" | CommercialKind; href: (to: "home" | CommercialKind) => string }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const { dataset } = document.documentElement, chosen = dataset.switch;
    dataset.switch = "ready";
    if (!chosen || chosen === "ready") return;
    // Chosen before this code had loaded (index.html). Made now, once the page has read the filters in its address.
    setTimeout(() => {
      const link = nav.current?.querySelector<HTMLElement>(`a[data-kind="${chosen}"]`);
      link?.focus({ preventScroll: true });
      link?.click();
    });
  }, []);
  return (
    <nav ref={nav} aria-label={t("Homes, offices or shops")}>
      <ul className="flex w-full rounded-full border border-line/10 bg-line/[0.03] p-1 sm:inline-flex sm:w-auto">
        {(["home", ...COMMERCIAL_KINDS] as const).map((key) => (
          <li key={key} className="flex-auto">
            <a href={href(key)} data-kind={key} aria-current={key === at ? "page" : undefined} onClick={(event) => switchHere(event, href(key))}
              className={`focus-ring tap block rounded-full border px-3 py-1.5 data-chosen:animate-pulse data-chosen:text-gulf-300 text-center text-sm whitespace-nowrap transition sm:px-6 ${key === at ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-transparent text-ink-300 hover:text-gulf-300"}`}>{key === "home" ? t("Homes") : kindName(key)}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The same list of sales for each. The area and the filters go along; a building, a kind of home and bedrooms can't. */
export function SalesSwitch({ at, choice }: { at: "home" | CommercialKind; choice: SalesChoice }) {
  const language = getLanguage();
  const along: SalesChoice = { ...choice, building: null, type: "any", beds: "any", page: 1, unusual: false };
  return <KindSwitch at={at} href={(to) => { const next = to === at ? choice : along; return to === "home" ? salesPath(language, next) : commercialSalesPath(language, to, next); }} />;
}

/** In place of the list, when the area chosen for one kind has no sales of another. */
export function NoSalesHere({ message, children }: { message: string; children: ReactNode }) {
  return (
    <section className="card px-5 py-8 sm:px-7">
      <p role="status" className="text-base font-semibold text-ink-100">{message}</p>
      <p className="mt-3 text-sm font-semibold text-gulf-300">{children}</p>
    </section>
  );
}
