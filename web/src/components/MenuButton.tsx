import { ArrowLeftRight, Bookmark, BriefcaseBusiness, Building2, Database, Map, MapPin, Menu, Scale, ReceiptText, Search, SearchCheck, TrendingUp, X } from "lucide-react";
import { useEffect, useRef, useState, type FocusEvent } from "react";
import type { PageMeta } from "../api";
import { areaPath, buildingPath, commercialPath, comparePath, findPath, mapPath, marketPath, rentBuyPath, savedPath } from "../areaRoute";
import { monthMedium } from "../format";
import { t, useLanguage, type Language } from "../language";
import { hasPopover, isPopoverOpen } from "../popover";
import { salesPath } from "../sales";
import { homePath } from "../shareLink";

const groups = (language: Language) => [
  { title: t("Explore"), links: [
    { icon: Search, label: t("Ask a property question"), href: `${homePath(language)}#question` },
    { icon: MapPin, label: t("Prices by area"), href: areaPath(null, language) },
    { icon: Building2, label: t("Prices by building"), href: buildingPath(null, language) },
    { icon: Map, label: t("Price map"), href: mapPath(language) },
    { icon: BriefcaseBusiness, label: t("Offices and shops"), href: commercialPath(null, language) },
    { icon: TrendingUp, label: t("Market trends"), href: marketPath(language) },
    { icon: ReceiptText, label: t("Sales records"), href: salesPath(language) },
  ] },
  { title: t("Tools"), links: [
    { icon: SearchCheck, label: t("Find by budget"), href: findPath(language) },
    { icon: ArrowLeftRight, label: t("Compare areas or buildings"), href: comparePath(language) },
    { icon: Scale, label: t("Rent or buy?"), href: rentBuyPath(language) },
    { icon: Bookmark, label: t("Saved places"), href: savedPath(language) },
  ] },
];

/** The menu link for a page. /areas/jvc belongs to /areas, but /areas/map has its own. */
export function activeLink(path: string, hrefs: string[]): string | null {
  const here = path.replace(/(.)\/$/, "$1");
  const inside = hrefs.filter((href) => {
    const [page] = href.split("#");
    return here === page || (!href.includes("#") && here.startsWith(`${page}/`));
  });
  return inside.sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * The site's main links, for phones. Wider screens have HeaderNav.
 * The browser opens and closes it (a popover), so it also works before the page's code has loaded.
 * It closes on a tap outside or Escape by itself. Its look and movement are in index.css.
 * Older browsers have no popovers, so there the button and the second effect do the same work.
 */
export function MenuButton({ meta }: { meta: PageMeta | null }) {
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (isPopoverOpen(menu.current)) menu.current!.hidePopover();
    else if (!hasPopover()) setOpen(false);
  };
  useEffect(() => {
    // The browser can bring the page back from memory with the menu still open.
    window.addEventListener("pagehide", close);
    // The button goes away on a wide screen, and the menu shouldn't be back when the screen is narrow again.
    const wide = window.matchMedia("(min-width: 48rem)");
    wide.addEventListener("change", close);
    return () => {
      window.removeEventListener("pagehide", close);
      wide.removeEventListener("change", close);
    };
  }, []);
  useEffect(() => {
    if (!open || hasPopover()) return;
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const leave = (event: FocusEvent) => {
    const next = event.relatedTarget;
    if (next && next !== button.current && !menu.current?.contains(next)) close();
  };
  const sections = groups(language);
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  const active = activeLink(path, sections.flatMap(({ links }) => links.map(({ href }) => href)));
  const Icon = open ? X : Menu;
  return (
    <div className="md:hidden">
      <button ref={button} type="button" popoverTarget="main-menu" onClick={() => { if (!hasPopover()) setOpen(!open); }} aria-expanded={open} aria-controls="main-menu" aria-label={t("Menu")}
        className="focus-ring tap grid size-9 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.03] text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300">
        <Icon className="size-4" aria-hidden />
      </button>
      <nav ref={menu} id="main-menu" popover="auto" data-open={open || undefined} aria-label={t("Menu")} onToggle={(event) => setOpen(event.newState === "open")} onBlur={leave}
        className="main-menu overflow-y-auto overscroll-contain rounded-b-2xl border border-t-0 border-line/10 bg-night-900 px-3 pt-3 pb-4 text-ink-200 shadow-xl">
        {sections.map(({ title, links }, i) => (
          <section key={title} aria-labelledby={`menu-${i}`} className={i > 0 ? "mt-3 border-t border-line/[0.06] pt-3" : ""}>
            <h2 id={`menu-${i}`} className="px-3 pb-1 text-[11px] font-semibold tracking-[0.14em] text-ink-500 uppercase">{title}</h2>
            <ul>
              {links.map(({ icon: LinkIcon, label, href }) => (
                <li key={href}>
                  <a href={href} onClick={close} aria-current={href !== active ? undefined : href.split("#")[0] === path ? "page" : "true"}
                    className={`focus-ring flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-base font-semibold ${href === active ? "bg-gulf-400/10 text-gulf-300" : "text-ink-200 hover:bg-line/[0.05] hover:text-gulf-300"}`}>
                    <LinkIcon className="size-5 shrink-0 text-gulf-300" aria-hidden />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {meta && (
          <p className="mt-3 flex items-center gap-3 border-t border-line/[0.06] px-3 pt-4 text-xs text-ink-400">
            <Database className="mx-0.5 size-4 shrink-0 text-ink-500" aria-hidden />
            {meta.sampleData ? t("Sample data") : `${t("DLD data")} · ${meta.dataFrom === meta.dataTo ? "" : `${monthMedium(meta.dataFrom)} – `}${monthMedium(meta.dataTo)}`}
          </p>
        )}
      </nav>
    </div>
  );
}
