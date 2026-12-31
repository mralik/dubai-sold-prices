import { KeyRound } from "lucide-react";
import { Fragment } from "react";
import type { AskResult } from "../api";
import { RENT_SOURCE_URL, isDldData } from "../dataSource";
import { aed, contractsCount, dirhams, num, salesCount } from "../format";
import { t } from "../language";
import { yieldAfterCharges, type ChargeFor } from "../../../server/yields";

type RentRow = NonNullable<AskResult["rent"]>["rows"][number];

const GAP_LABEL: Record<NonNullable<RentRow["gap"]>, string> = {
  few_contracts: "Too few new contracts",
  few_sales: "Too few ready sales",
  different_homes: "Homes too different",
  citywide: "",
};

const money = (value: number | null) => (value === null ? "–" : dirhams(value).replace(/ /g, "\u00a0"));

function Amount({ value, count }: { value: number | null; count: number }) {
  return (
    <>
      <span className="block whitespace-nowrap text-ink-100">{money(value)}</span>
      <span className="block text-xs text-ink-500">{contractsCount(count)}</span>
    </>
  );
}

/** Under the gross yield, when the building's service charge is known. */
function AfterCharges({ row, service }: { row: RentRow; service: ChargeFor | null }) {
  const after = yieldAfterCharges(row, service);
  return after === null ? null : <span className="block text-xs text-ink-300">{t("{percent}% after service charges", { percent: after.toFixed(1) })}</span>;
}

const yieldText = (row: RentRow) => (row.yield === null ? <span className="text-xs text-ink-500">{t(GAP_LABEL[row.gap!])}</span> : <span className="font-display text-base font-bold text-gold-200">{row.yield.toFixed(1)}%</span>);

/** Rents and gross yields by home type and bedrooms. */
export function RentCard({ result, service = null, villasWithoutBedrooms }: { result: Pick<AskResult, "rent" | "dataAttribution"> & Partial<Pick<AskResult, "priceCheck">>; /** The building's own charge, on its page. */ service?: ChargeFor | null; /** On an area's page: the records leave out the bedrooms of some or all villas sold, so sales can't be matched to rents. */ villasWithoutBedrooms?: "some" | "all" }) {
  const rent = result.rent;
  if (!rent || rent.rows.length === 0) return null;
  const places = [...new Set(rent.rows.map((row) => row.place))];
  const showYield = villasWithoutBedrooms !== "all" && rent.rows.some((row) => row.gap !== "citywide");
  const heading = rent.role === "extra" && villasWithoutBedrooms !== "all"
    ? (showYield ? t("Rent and gross yield for similar ready homes") : t("Rent for similar ready homes"))
    : (showYield ? t("Rent and gross yield by home") : t("Rent by home"));
  const head = "py-2 pe-4 text-start font-medium";
  return (
    <section className="card px-5 py-5 sm:px-7" aria-labelledby="rent-heading">
      <h2 id="rent-heading" className="flex items-center gap-2 section-title">
        <KeyRound className="size-4 text-ink-500" aria-hidden />
        {heading}
      </h2>
      <p className="mt-0.5 text-xs text-ink-500">{t("{period}. Median yearly rents on one-year contracts.", { period: rent.period })}</p>

      <table className="mt-4 hidden w-full text-sm tabular-nums sm:table">
        <thead className="text-xs text-ink-500">
          <tr>
            <th scope="col" className={head}>{t("Home")}</th>
            <th scope="col" className={head}>{t("New rent a year")}</th>
            <th scope="col" className={head}>{t("Renewed rent a year")}</th>
            {showYield && <th scope="col" className={head}>{t("Ready sale price")}</th>}
            {showYield && <th scope="col" className="py-2 text-end font-medium">{t("Gross yield")}</th>}
          </tr>
        </thead>
        <tbody>
          {places.map((place) => (
            <Fragment key={place}>
              {places.length > 1 && (
                <tr className="border-t border-line/[0.06]"><th scope="rowgroup" colSpan={5} className="pt-4 pb-1 text-start text-xs font-semibold text-ink-300">{place}</th></tr>
              )}
              {rent.rows.filter((row) => row.place === place).map((row) => (
                <tr key={row.home} className="border-t border-line/[0.06] align-top">
                  <th scope="row" className="py-2.5 pe-4 text-start font-medium text-ink-200">{row.home}</th>
                  <td className="py-2.5 pe-4"><Amount value={row.new.rent} count={row.new.count} /></td>
                  <td className="py-2.5 pe-4"><Amount value={row.renewed.rent} count={row.renewed.count} /></td>
                  {showYield && <td className="py-2.5 pe-4"><span className="block whitespace-nowrap text-ink-100">{aed(row.sales.price)}</span><span className="block text-xs text-ink-500">{salesCount(row.sales.count)}</span></td>}
                  {showYield && <td className="py-2.5 text-end">{yieldText(row)}<AfterCharges row={row} service={service} /></td>}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      <div className="mt-3 sm:hidden">
        {places.map((place) => (
          <div key={place}>
            {places.length > 1 && <h3 className="mt-3 text-xs font-semibold text-ink-300">{place}</h3>}
            <ul>
              {rent.rows.filter((row) => row.place === place).map((row) => (
                <li key={row.home} className="border-t border-line/[0.06] py-3 text-sm tabular-nums">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-ink-200">{row.home}</span>
                    {showYield && <span className="text-end">{yieldText(row)}{row.yield !== null && <span className="ms-1 text-xs text-ink-500">{t("yield")}</span>}<AfterCharges row={row} service={service} /></span>}
                  </div>
                  <p className="mt-1 text-ink-300">{t("New")}: <span className="text-ink-100">{money(row.new.rent)}</span> {t("a year")} <span className="text-xs text-ink-500">· {contractsCount(row.new.count)}</span></p>
                  <p className="text-ink-300">{t("Renewed")}: <span className="text-ink-100">{money(row.renewed.rent)}</span> <span className="text-xs text-ink-500">· {contractsCount(row.renewed.count)}</span></p>
                  {showYield && row.sales.price !== null && <p className="text-ink-300">{t("Ready sale price")}: <span className="text-ink-100">{aed(row.sales.price)}</span> <span className="text-xs text-ink-500">· {salesCount(row.sales.count)}</span></p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {villasWithoutBedrooms === "all" ? <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400">{t("There's no yield: the sale records here give no bedroom count, so sale prices can't be matched to these rents.")}</p>
        : villasWithoutBedrooms === "some" && rent.rows.some((row) => row.type === "villa" && row.gap === "few_sales") && <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400">{t("Villas sold with no bedroom count in the records can't be matched to a rent, so their yields may be missing here.")}</p>}
      {!rent.noted && rent.rows.map(({ place, home, initial, yield: shown }) => initial && (
        <p key={`${place}-${home}`} className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400">
          {t(initial.yield === null
            ? "{home}: {count} of the {total} ready sales are recorded as initial sales. The other homes sold are too different from the homes rented to work out a yield without them."
            : "{home}: {count} of the {total} ready sales are recorded as initial sales. Without them, and with the same rents, the yield would be about {without}% instead of {shown}%.",
          { home: places.length > 1 ? `${home}, ${place}` : home, count: num(initial.count), total: num(initial.total), without: initial.yield?.toFixed(1) ?? "", shown: shown!.toFixed(1) })}
        </p>
      ))}
      {!!result.priceCheck?.sizeSqft && <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-400" data-every-size>{t("These rents, prices and yields cover homes of every size here, not only those close to {size} sq ft.", { size: num(result.priceCheck.sizeSqft) })}</p>}
      <p className="mt-3 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
        {showYield && `${t("Gross yield is the median rent on new contracts divided by the median price of ready sales. It's before service charges, empty months, fees and tax, and it isn't a forecast or advice.")} `}
        {service && rent.rows.some((row) => yieldAfterCharges(row, service) !== null) && `${t("The yield after service charges takes this building's approved charge for {year} off the rent. Repairs, empty months, other fees and tax still aren't counted.", { year: service.year })} `}
        {isDldData(result.dataAttribution) && (
          <>{t("Rents: Dubai Land Department, via")}{" "}
            <a href={RENT_SOURCE_URL} target="_blank" rel="noopener" className="font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400">{t("data.dubai rent contracts")}</a> {t("(Open Data License).")}</>
        )}
      </p>
    </section>
  );
}
