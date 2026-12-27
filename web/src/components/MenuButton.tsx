import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { areaPath, buildingPath, comparePath, findPath, mapPath, marketPath, rentBuyPath } from "../areaRoute";
import { t, useLanguage } from "../language";

/** The site's main links, for screens too narrow to show them all in the header. */
export function MenuButton() {
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } };
    // The browser can bring the page back from memory with the menu still open.
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("pagehide", close);
    };
  }, [open]);
  const links = [
    [t("Find areas"), findPath(language)], [t("Areas"), areaPath(null, language)], [t("Buildings"), buildingPath(null, language)],
    [t("Map"), mapPath(language)], [t("Market"), marketPath(language)], [t("Compare"), comparePath(language)], [t("Rent or buy"), rentBuyPath(language)],
  ] as const;
  const Icon = open ? X : Menu;
  return (
    // The Arabic links are wider, so some of them wait for more room (see Header).
    <div ref={box} className={language === "ar" ? "xl:hidden" : "lg:hidden"}>
      <button ref={button} type="button" aria-expanded={open} aria-controls="main-menu" aria-label={t("Menu")} onClick={() => setOpen(!open)}
        className="focus-ring tap grid size-9 shrink-0 place-items-center rounded-full border border-line/10 bg-line/[0.03] text-ink-300 transition hover:border-gulf-400/40 hover:text-gulf-300">
        <Icon className="size-4" aria-hidden />
      </button>
      <nav id="main-menu" aria-label={t("Menu")} hidden={!open} className="absolute inset-x-0 top-full border-b border-line/10 bg-night-900 shadow-xl">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-1 px-2 py-3 sm:grid-cols-3 sm:px-4">
          {links.map(([label, href]) => <li key={href}><a href={href} onClick={() => setOpen(false)} className="focus-ring block rounded-xl px-3 py-3 text-base font-semibold text-ink-200 hover:bg-line/[0.05] hover:text-gulf-300">{label}</a></li>)}
        </ul>
      </nav>
    </div>
  );
}
