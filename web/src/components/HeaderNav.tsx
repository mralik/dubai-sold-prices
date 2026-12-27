import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { areaPath, buildingPath, compareBuildingsPath, comparePath, findPath, mapPath, marketPath, rentBuyPath } from "../areaRoute";
import { t, useLanguage } from "../language";
import { salesPath } from "../sales";
import { homePath } from "../shareLink";
import { activeLink } from "./MenuButton";

type Item = [label: string, href: string];
const TOP = "focus-ring relative flex h-16 cursor-pointer items-center gap-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors hover:text-gulf-300";
/** The current page, or the group it's in, has a thin line on the header's edge. */
const top = (active: boolean) => `${TOP} ${active ? "text-ink-100 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-gulf-300" : "text-ink-300"}`;

/** A group of links that opens on a click. It's the browser's own <details>, so it works before the page's code has loaded. */
function Group({ title, items, active, last = false }: { title: string; items: Item[]; active: string | null; /** Its list opens towards the middle of the page. */ last?: boolean }) {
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
      <summary className={`${top(items.some(([, href]) => href === active))} list-none [&::-webkit-details-marker]:hidden`}>
        {title}<ChevronDown className="size-3.5 text-ink-500 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className={`absolute ${last ? "end-0" : "start-0"} top-[calc(100%-0.25rem)] w-60 rounded-2xl border border-line/10 bg-night-850 p-2 shadow-xl`}>
        {items.map(([label, href]) => (
          <li key={href}>
            <a href={href} aria-current={href === active ? "page" : undefined} onClick={() => { if (group.current) group.current.open = false; }}
              className={`focus-ring block rounded-lg px-3 py-2.5 text-sm font-medium ${href === active ? "bg-gulf-400/10 text-gulf-300" : "text-ink-300 hover:bg-line/[0.04] hover:text-ink-100"}`}>{label}</a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The main links on tablets and computers. Phones have MenuButton. */
export function HeaderNav() {
  const language = useLanguage();
  const explore: Item[] = [[t("Prices by area"), areaPath(null, language)], [t("Prices by building"), buildingPath(null, language)], [t("Price map"), mapPath(language)]];
  const tools: Item[] = [[t("Check a price"), `${homePath(language)}#question`], [t("Find areas by budget"), findPath(language)], [t("Compare areas"), comparePath(language)], [t("Compare buildings"), compareBuildingsPath(language)], [t("Rent or buy?"), rentBuyPath(language)]];
  const pages: Item[] = [[t("Market"), marketPath(language)], [t("Sales records"), salesPath(language)]];
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  // The home page is where a price is checked, but it isn't one of the tools.
  const active = activeLink(path, [...explore, ...tools.slice(1), ...pages].map(([, href]) => href));
  return (
    <nav aria-label={t("Main pages")} className="flex items-center max-md:hidden">
      <Group title={t("Explore")} items={explore} active={active} />
      {pages.map(([label, href]) => <a key={href} href={href} aria-current={href === active ? "page" : undefined} className={top(href === active)}>{label}</a>)}
      <Group title={t("Tools")} items={tools} active={active} last />
    </nav>
  );
}
