import type { ReactNode } from "react";
import { aed, num, salesCount } from "../format";
import { t } from "../language";

export interface PlaceFigures {
  sales: number;
  /** The home sold most, or the one the place was saved for. */
  home: string | null;
  /** Its median prices. Null with fewer than 10 sales. */
  ready: number | null;
  offPlan: number | null;
  /** Of ready homes. */
  yield: number | null;
  /** The sales behind each price, on the list of saved places. The other lists have only the total. */
  readySales?: number;
  offPlanSales?: number;
}

const PRICES = "md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7rem_7rem]";
const LIST = "md:grid-cols-[minmax(0,1.4fr)_6.5rem_minmax(0,1fr)_7rem_7rem_1rem]";
/** The columns of a list, on wide screens. Without `wide` there are no titles above them: the sales are under the name, and each price has its label. */
export const placeGrid = (wide = true): string => `grid grid-cols-2 items-center gap-x-4 gap-y-1 ${wide ? LIST : PRICES}`;

export function PlaceTitles() {
  return (
    <div className={`${placeGrid()} pb-2 text-xs text-ink-500 max-md:hidden`} aria-hidden>
      <span>{t("Place")}</span><span>{t("Total sales")}</span><span>{t("Home sold most")}</span><span>{t("Ready")}</span><span>{t("Off-plan")}</span>
    </div>
  );
}

function Price({ label, titled, value, sales, children }: { label: string; /** The label is above the column on wide screens. */ titled: boolean; value: number | null; sales?: number; children?: ReactNode }) {
  return (
    <span className="min-w-[calc(50%-0.5rem)] md:min-w-0 md:self-start">
      <span className={`block text-xs text-ink-500 ${titled ? "md:sr-only" : ""}`}>{label}</span>
      <span className="block font-semibold whitespace-nowrap text-ink-100 tabular-nums">{value === null ? "–" : aed(value)}</span>
      {value !== null && sales !== undefined && <span className="block text-xs text-ink-500 tabular-nums">{salesCount(sales)}</span>}
      {children}
    </span>
  );
}

/** One area or building in a list. Ready and off-plan prices are apart, and the yield is under the ready price it's worked out from. */
export function PlaceCells({ name, detail, row, wide = true }: { name: ReactNode; detail: ReactNode; row: PlaceFigures; wide?: boolean }) {
  const total = <span className={wide ? "md:hidden" : ""}>{detail && " · "}{t("Total sales: {count}", { count: num(row.sales) })}</span>;
  return (
    <>
      <span className="col-span-2 min-w-0 md:col-span-1"><span className="block font-medium text-ink-100">{name}</span><span className="block text-xs text-ink-500">{detail}{total}</span></span>
      {wide && <span className="text-sm text-ink-300 tabular-nums max-md:hidden">{salesCount(row.sales)}</span>}
      {row.home !== null && <span className="col-span-2 min-w-0 text-sm text-ink-300 first-letter:uppercase md:col-span-1">{row.home}</span>}
      {row.home === null || (row.ready === null && row.offPlan === null)
        ? <span className={`col-span-2 text-xs text-ink-500 ${row.home === null ? "md:col-span-3" : ""}`}>{t("Too few similar sales for a median")}</span>
        : <>
          {/* On phones the second price goes under the first when both don't fit, as in Arabic. */}
          <span className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 md:contents">
            <Price label={t("Ready")} titled={wide} value={row.ready} sales={row.readySales}>{row.yield !== null && <span data-yield="" className="block text-xs text-ink-300 tabular-nums">{t("Yield")} {row.yield.toFixed(1)}%</span>}</Price>
            <Price label={t("Off-plan")} titled={wide} value={row.offPlan} sales={row.offPlanSales} />
          </span>
        </>}
    </>
  );
}

/** What the prices and yields in a list are. */
export const placeNote = (saved = false): string => `${saved ? t("Prices are medians for the home you searched for when you saved the place, or else the one sold most there. Ready and off-plan sales are apart. A dash means fewer than 10 sales.") : t("Prices are medians for the home sold most, with ready and off-plan sales apart. A dash means fewer than 10 sales.")} ${t("Yield is the gross rental yield of ready homes, before charges, empty months, fees and tax.")}`;
