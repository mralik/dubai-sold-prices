import { useEffect, useRef, useState } from "react";
import { t } from "../language";

/** Links to the parts of a long page. They stay below the header while the page scrolls. An edge fades while more links are beyond it. */
export function SectionNav({ items }: { items: (readonly [id: string, label: string] | false)[] }) {
  const shown = items.filter((item) => item !== false);
  const list = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ before: false, after: false });
  const look = () => {
    const el = list.current;
    if (!el) return;
    // In Arabic the list scrolls to negative numbers.
    const moved = Math.abs(el.scrollLeft);
    const next = { before: moved > 4, after: el.scrollWidth - el.clientWidth - moved > 4 };
    setMore((now) => (now.before === next.before && now.after === next.after ? now : next));
  };
  useEffect(() => {
    look();
    const watch = new ResizeObserver(look);
    if (list.current) watch.observe(list.current);
    return () => watch.disconnect();
  }, [shown.length]);
  if (shown.length < 3) return null;
  return (
    <nav aria-label={t("On this page")} className="print:hidden sticky top-16 z-20 -mx-4 border-b border-line/[0.06] bg-night-900/90 backdrop-blur-xl sm:mx-0 sm:rounded-b-xl">
      <ul ref={list} onScroll={look} className={`flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:px-2 ${more.before ? "fade-start" : ""} ${more.after ? "fade-end" : ""}`}>
        {shown.map(([id, label]) => <li key={id} className="shrink-0"><a href={`#${id}`} className="focus-ring tap block rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-ink-300 hover:bg-line/[0.05] hover:text-gulf-300">{label}</a></li>)}
      </ul>
    </nav>
  );
}
