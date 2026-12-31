import { ArrowLeftRight, Bookmark, BriefcaseBusiness, Building2, ChevronDown, Columns2, Map, MapPin, Scale, SearchCheck, Tag, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { areaPath, buildingPath, commercialPath, compareBuildingsPath, comparePath, findPath, mapPath, marketPath, rentBuyPath, savedPath } from "../areaRoute";
import { t, useLanguage } from "../language";
import { salesPath } from "../sales";
import { homePath } from "../shareLink";
import { activeLink } from "./MenuButton";

type Item = [label: string, href: string];
/** A link in a group, with its icon and a line on what it is for. */
type GroupItem = { icon: LucideIcon; label: string; about: string; href: string };
const TOP = "focus-ring relative flex h-16 cursor-pointer items-center gap-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors hover:text-gulf-300";
/** The current page, or the group it's in, has a thin line on the header's edge. */
const top = (active: boolean) => `${TOP} ${active ? "text-ink-100 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-gulf-300" : "text-ink-300"}`;

/** A group of links that opens on a click. It's the browser's own <details>, so it works before the page's code has loaded. */
function Group({ title, items, active, last = false }: { title: string; items: GroupItem[]; active: string | null; /** Its list opens towards the middle of the page. */ last?: boolean }) {
  const group = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = () => { if (group.current) group.current.open = false; };
    const outside = (event: PointerEvent) => { if (!group.current?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !group.current?.open) return;
      close();
      group.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    // The browser can bring the page back from memory with the group still open.
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("pagehide", close);
    };
  }, []);
  return (
    <details ref={group} name="header" className="group relative" onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
      <summary className={`${top(items.some(({ href }) => href === active))} list-none [&::-webkit-details-marker]:hidden`}>
        {title}<ChevronDown className="size-3.5 text-ink-500 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className={`nav-panel absolute ${last ? "end-0" : "start-0"} top-[calc(100%+0.5rem)] max-h-[calc(100dvh-5.5rem)] w-[20.5rem] overflow-y-auto overscroll-contain rounded-2xl border border-line/10 bg-night-850 p-2 shadow-lg shadow-black/15`}>
        {items.map(({ icon: Icon, label, about, href }) => (
          <li key={href}>
            <a href={href} aria-current={href === active ? "page" : undefined} onClick={() => { if (group.current) group.current.open = false; }}
              className={`focus-ring group/link flex items-start gap-3 rounded-xl p-2.5 transition-colors focus-visible:ring-inset focus-visible:ring-offset-0 ${href === active ? "bg-gulf-400/10" : "hover:bg-gulf-400/[0.07]"}`}>
              <Icon className="mt-0.5 size-5 shrink-0 text-gulf-300" aria-hidden />
              <span className="min-w-0">
                <span className={`block text-sm leading-6 font-semibold ${href === active ? "text-gulf-300" : "text-ink-100"}`}>{label}</span>
                {" "}
                <span className="block text-xs leading-5 text-ink-400">{about}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The main links on tablets and computers. Phones have MenuButton. */
export function HeaderNav() {
  const language = useLanguage();
  const explore: GroupItem[] = [
    { icon: MapPin, label: t("Prices by area"), about: t("Sales, rents and yields in each area"), href: areaPath(null, language) },
    { icon: Building2, label: t("Prices by building"), about: t("Look up a tower or project"), href: buildingPath(null, language) },
    { icon: Map, label: t("Price map"), about: t("See prices, rents and yields across Dubai"), href: mapPath(language) },
    { icon: BriefcaseBusiness, label: t("Offices and shops"), about: t("What commercial units sold for"), href: commercialPath(null, language) },
  ];
  const tools: GroupItem[] = [
    { icon: Tag, label: t("Check a price"), about: t("Compare an asking price with past sales"), href: `${homePath(language)}#question` },
    { icon: SearchCheck, label: t("Find by budget"), about: t("See where your budget fits"), href: findPath(language) },
    { icon: ArrowLeftRight, label: t("Compare areas"), about: t("Up to four, side by side"), href: comparePath(language) },
    { icon: Columns2, label: t("Compare buildings"), about: t("Prices, rents and yields together"), href: compareBuildingsPath(language) },
    { icon: Scale, label: t("Rent or buy?"), about: t("What each would cost you over time"), href: rentBuyPath(language) },
    { icon: Bookmark, label: t("Saved places"), about: t("The areas and buildings you saved"), href: savedPath(language) },
  ];
  const pages: Item[] = [[t("Market"), marketPath(language)], [t("Sales records"), salesPath(language)]];
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  // The home page is where a price is checked, but it isn't one of the tools.
  const active = activeLink(path, [...[...explore, ...tools.slice(1)].map(({ href }) => href), ...pages.map(([, href]) => href)]);
  return (
    <nav aria-label={t("Main pages")} className="flex items-center max-md:hidden">
      <Group title={t("Explore")} items={explore} active={active} />
      {pages.map(([label, href]) => <a key={href} href={href} aria-current={href === active ? "page" : undefined} className={top(href === active)}>{label}</a>)}
      <Group title={t("Tools")} items={tools} active={active} last />
    </nav>
  );
}
