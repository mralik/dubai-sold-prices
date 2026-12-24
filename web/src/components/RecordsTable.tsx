import { Receipt, TriangleAlert } from "lucide-react";
import type { AskResult } from "../api";
import { aed, dateShort, num, roomsLabel } from "../format";

type Sale = AskResult["records"][number];

function Tag({ children, warn = false }: { children: string; warn?: boolean }) {
  return (
    <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${warn ? "border-gold-400/40 bg-gold-400/10 text-gold-200" : "border-line/10 bg-line/[0.03] text-ink-400"}`}>{children}</span>
  );
}

/** Sales as cards on phones and as a table on larger screens. */
function Sales({ sales, notCounted = false }: { sales: Sale[]; notCounted?: boolean }) {
  return (
    <>
      {/* Phones: one compact card per sale */}
      <ul className="mt-4 divide-y divide-line/[0.05] border-t border-line/[0.06] sm:hidden">
        {sales.map((r) => (
          <li key={r.transaction_id} className="flex items-start justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-ink-100">{r.area_name_en}</p>
              <p className="mt-0.5 text-xs text-ink-400">
                <span className="capitalize">{r.property_type}</span> · {roomsLabel(r.rooms)} · {num(r.size_sqft)} sq ft
              </p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-ink-500">
                {dateShort(r.instance_date)}
                {r.registration === "off-plan" && <Tag>Off-plan</Tag>}
                {notCounted && <Tag warn>Not counted</Tag>}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-semibold text-gold-200 tabular-nums">{aed(r.price_aed)}</p>
              <p className="text-xs text-ink-500 tabular-nums">{num(r.price_per_sqft)}/sq ft</p>
            </div>
          </li>
        ))}
      </ul>

      {/* Larger screens: full table */}
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-y border-line/[0.06] bg-line/[0.02] text-xs text-ink-400">
            <tr>
              <th scope="col" className="px-5 py-2.5 font-medium sm:px-7">Date</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Area · project</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Size (sq ft)</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Price</th>
              <th scope="col" className="px-5 py-2.5 text-right font-medium sm:px-7">Per sq ft</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/[0.05]">
            {sales.map((r) => (
              <tr key={r.transaction_id}>
                <td className="px-5 py-3 whitespace-nowrap text-ink-400 tabular-nums sm:px-7">{dateShort(r.instance_date)}</td>
                <td className="px-3 py-3">
                  <span className="font-medium text-ink-100">{r.area_name_en}</span>
                  <span className="block text-xs text-ink-500">{r.project_name}</span>
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-ink-300">
                  <span className="capitalize">{r.property_type}</span> · {roomsLabel(r.rooms)}
                  {r.registration === "off-plan" && <span className="ml-2"><Tag>Off-plan</Tag></span>}
                  {notCounted && <span className="ml-2"><Tag warn>Not counted</Tag></span>}
                </td>
                <td className="px-3 py-3 text-right text-ink-300 tabular-nums">{num(r.size_sqft)}</td>
                <td className="px-3 py-3 text-right font-semibold text-gold-200 tabular-nums">{aed(r.price_aed)}</td>
                <td className="px-5 py-3 text-right text-ink-300 tabular-nums sm:px-7">{num(r.price_per_sqft)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function RecordsTable({ result }: { result: AskResult }) {
  const total = result.summary?.count ?? 0;
  const { records, unusual } = result;
  return (
    <section className="card overflow-hidden" aria-label="Sales behind this answer">
      {records.length > 0 && <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 sm:px-7">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-100">
          <Receipt className="size-4 text-ink-500" aria-hidden />
          Sales behind this answer
        </h2>
        <p className="text-xs text-ink-400">Latest {records.length} of {num(total)}</p>
      </div>}
      {records.length > 0 && <Sales sales={records} />}

      {unusual && (
        <div className={records.length > 0 ? "border-t border-line/[0.06]" : ""}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 sm:px-7">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-100">
              <TriangleAlert className="size-4 text-gold-300" aria-hidden />
              Unusually low prices, not counted
            </h3>
            <p className="text-xs text-ink-400">Latest {unusual.records.length} of {num(unusual.count)}</p>
          </div>
          <p className="px-5 pt-2 text-xs leading-relaxed text-ink-400 sm:px-7">
            Registered far below similar homes in the same building. The data doesn't say why, so they're left out of every figure above.
          </p>
          <Sales sales={unusual.records} notCounted />
        </div>
      )}
    </section>
  );
}
