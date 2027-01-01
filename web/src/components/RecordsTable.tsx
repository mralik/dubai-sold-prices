import { useState } from "react";
import { ChevronRight, Receipt, TriangleAlert } from "lucide-react";
import { withinLabel } from "../budget";
import type { AskResult } from "../api";
import { buildingPath } from "../areaRoute";
import { dateShort, dirhams, num, roomsLabel, typeLabel } from "../format";
import { getLanguage, t } from "../language";
import { closestFirst } from "../priceCheck";
import { SIZE_STEP } from "../../../server/sizeBand";

type Sale = AskResult["records"][number];

function Tag({ children, warn = false }: { children: string; warn?: boolean }) {
  return (
    <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${warn ? "border-gold-400/40 bg-gold-400/10 text-gold-200" : "border-line/10 bg-line/[0.03] text-ink-400"}`}>{children}</span>
  );
}

/** False for a sale registered without a project name. */
const hasProject = (sale: Sale) => !/^(?:Unspecified|مشروع غير محدد$)/.test(sale.project_name);

function Project({ sale }: { sale: Sale }) {
  const name = <bdi>{sale.project_name}</bdi>;
  return sale.page ? <a href={buildingPath(sale.page, getLanguage())} className="focus-ring rounded text-gulf-300 hover:text-gulf-400">{name}</a> : name;
}

/** Phones start with this many, because each sale is a card there. */
const PHONE_FIRST = 8;

/** Sales as cards on phones and as a table on larger screens. */
function Sales({ sales, all, onAll, notCounted = false }: { sales: Sale[]; /** Whether phones show all of them. */ all: boolean; onAll: () => void; notCounted?: boolean }) {
  return (
    <>
      {/* Phones: one compact card per sale */}
      <ul className="mt-4 divide-y divide-line/[0.05] border-t border-line/[0.06] sm:hidden">
        {(all ? sales : sales.slice(0, PHONE_FIRST)).map((r) => (
          <li key={r.transaction_id} className="flex items-start justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="font-medium text-ink-100">{hasProject(r) ? <Project sale={r} /> : r.area_name_en}</p>
              <p className="mt-0.5 text-xs text-ink-400">{hasProject(r) ? r.area_name_en : t("No project name")} · {r.registration === "off-plan" ? t("Off-plan") : t("Ready")}</p>
              <p className="mt-0.5 text-xs text-ink-400">
                {typeLabel(r.property_type)} · {roomsLabel(r.rooms)} · {num(r.size_sqft)} {t("sq ft")}
              </p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-500">
                {dateShort(r.instance_date)}
                {notCounted && <Tag warn>{t("Not counted")}</Tag>}
              </p>
            </div>
            <div className="shrink-0 text-end">
              <p className="font-semibold text-gold-200 tabular-nums">{dirhams(r.price_aed)}</p>
              <p className="text-xs text-ink-500 tabular-nums">{num(r.price_per_sqft)}/{t("sq ft")}</p>
            </div>
          </li>
        ))}
      </ul>
      {!all && sales.length > PHONE_FIRST && (
        <button type="button" onClick={onAll} className="focus-ring block min-h-12 w-full border-t border-line/[0.06] px-5 text-sm font-semibold text-gulf-300 sm:hidden">{t("Show {count} more", { count: num(sales.length - PHONE_FIRST) })}</button>
      )}

      {/* Larger screens: full table */}
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px] text-start text-sm">
          <thead className="border-y border-line/[0.06] bg-line/[0.02] text-xs text-ink-400">
            <tr>
              <th scope="col" className="px-5 py-2.5 font-medium sm:px-7">{t("Date")}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t("Area · project")}</th>
              <th scope="col" className="px-3 py-2.5 font-medium">{t("Type")}</th>
              <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Size (sq ft)")}</th>
              <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Price")}</th>
              <th scope="col" className="px-5 py-2.5 text-end font-medium sm:px-7">{t("Per sq ft")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/[0.05]">
            {sales.map((r) => (
              <tr key={r.transaction_id}>
                <td className="px-5 py-3 whitespace-nowrap text-ink-400 tabular-nums sm:px-7">{dateShort(r.instance_date)}</td>
                <td className="px-3 py-3">
                  <span className="font-medium text-ink-100">{r.area_name_en}</span>
                  <span className="block text-xs text-ink-500">{hasProject(r) ? <Project sale={r} /> : t("No project name")}</span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-ink-300">
                  {typeLabel(r.property_type)} · {roomsLabel(r.rooms)}
                  {r.registration === "off-plan" && <span className="ms-2"><Tag>{t("Off-plan")}</Tag></span>}
                  {notCounted && <span className="ms-2"><Tag warn>{t("Not counted")}</Tag></span>}
                </td>
                <td className="px-3 py-3 text-end text-ink-300 tabular-nums">{num(r.size_sqft)}</td>
                <td className="px-3 py-3 text-end font-semibold whitespace-nowrap text-gold-200 tabular-nums">{dirhams(r.price_aed)}</td>
                <td className="px-5 py-3 text-end text-ink-300 tabular-nums sm:px-7">{num(r.price_per_sqft)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** How many of the sales are listed, which is fewer on phones at first. */
function Shown({ listed, all, total, closest = false }: { listed: number; all: boolean; total: number; /** Closest in size first, not newest first. */ closest?: boolean }) {
  const text = (shown: number) => t(closest ? "{shown} of {total}: sizes within {step}% first, newest first" : "Latest {shown} of {total}", { shown, total: num(total), step: SIZE_STEP * 100 });
  return <p className="text-xs text-ink-400"><span className="sm:hidden">{text(all ? listed : Math.min(listed, PHONE_FIRST))}</span><span className="hidden sm:inline">{text(listed)}</span></p>;
}

export function RecordsTable({ result, allHref = null }: { result: AskResult; /** The same sales on the page that lists every one. */ allHref?: string | null }) {
  // With a price limit, only the sales within it are listed.
  const total = result.budget ? result.budget.rows.reduce((sum, row) => sum + row.within, 0) : result.summary?.count ?? 0;
  const title = result.budget ? withinLabel(result.budget) : t("Sales behind this answer");
  const { records, unusual } = result;
  // Kept for one answer: another one starts short again.
  const [opened, setOpened] = useState<{ sales?: AskResult; unusual?: AskResult }>({});
  const [all, allUnusual] = [opened.sales === result, opened.unusual === result];
  return (
    <section className="card overflow-hidden" aria-label={title}>
      {records.length > 0 && <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 sm:px-7">
        <h2 className="flex items-center gap-2 section-title">
          <Receipt className="size-4 text-ink-500" aria-hidden />
          {title}
        </h2>
        <Shown listed={records.length} all={all} total={total} closest={closestFirst(result)} />
      </div>}
      {records.length > 0 && <Sales sales={records} all={all} onAll={() => setOpened((now) => ({ ...now, sales: result }))} />}
      {allHref && total > records.length && (
        <a href={allHref} className="focus-ring flex items-center justify-between gap-3 border-t border-line/[0.06] px-5 py-4 text-sm font-semibold text-gulf-300 hover:bg-gulf-400/[0.04] sm:px-7">
          {t("View all matching sales ({count})", { count: num(total) })}<ChevronRight className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
        </a>
      )}

      {unusual && (
        <div className={records.length > 0 ? "border-t border-line/[0.06]" : ""}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 sm:px-7">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-100">
              <TriangleAlert className="size-4 text-gold-300" aria-hidden />
              {t("Unusually low prices, not counted")}
            </h3>
            <Shown listed={unusual.records.length} all={allUnusual} total={unusual.count} />
          </div>
          <p className="px-5 pt-2 text-xs leading-relaxed text-ink-400 sm:px-7">
            {t("Registered far below similar homes in the same building or project. Some look like a sale of only a share in a home. The data doesn't say why, so they're left out of every figure above.")}
          </p>
          <Sales sales={unusual.records} all={allUnusual} onAll={() => setOpened((now) => ({ ...now, unusual: result }))} notCounted />
        </div>
      )}
    </section>
  );
}
