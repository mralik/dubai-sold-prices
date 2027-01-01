import { ChevronDown } from "lucide-react";
import { num, salesCount } from "../format";
import { t } from "../language";

/** Places with too few sales in a price range for a usual price: only how many, and a link to them. */
export function FewSales({ title, open, rows }: { title: string; open: boolean; rows: { slug: string; name: string; /** Null when no list has just these sales. */ href: string | null; within: number; count: number }[] }) {
  return (
    <details key={String(open)} open={open} className="group card mt-4 px-5 py-4 text-sm text-ink-300 sm:px-6">
      <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-3 rounded font-semibold text-ink-200 [&::-webkit-details-marker]:hidden">{title}<ChevronDown className="size-4 shrink-0 text-ink-500 transition group-open:rotate-180" aria-hidden /></summary>
      <p className="mt-2 text-xs text-ink-400">{t("Too few for a usual price. Open one to see its sales.")}</p>
      <ul className="mt-2 divide-y divide-line/[0.06]">
        {rows.map((row) => (
          <li key={row.slug} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            {row.href ? <a href={row.href} className="focus-ring tap rounded font-semibold text-gulf-300 hover:text-gulf-400"><bdi>{row.name}</bdi></a> : <bdi className="text-ink-200">{row.name}</bdi>}
            <span className="text-ink-400 tabular-nums">{t("{part} of {sales}", { part: num(row.within), sales: salesCount(row.count) })}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
