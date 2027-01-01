import { Search } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { COMMERCIAL_KINDS, type CommercialKind } from "../../../server/commercial";
import { findPath } from "../areaRoute";
import { kindName, withAreas } from "../commercial";
import { parseBudget } from "../findArea";
import { commercialFindHash } from "../findCommercial";
import { getLanguage, t } from "../language";
import { readExactSize } from "../priceCheck";
import { NO_CHOICE, type SalesChoice } from "../sales";
import { Amount, Select } from "./SalesView";

const nothing = () => undefined;

/** Opens the page that finds areas with these choices, at the results. */
export function CommercialBudget() {
  const [kind, setKind] = useState<CommercialKind>("office");
  const [status, setStatus] = useState<SalesChoice["status"]>("ready");
  const [priceTo, setPriceTo] = useState<number | null>(null);
  const [sizeFrom, setSizeFrom] = useState<number | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Enter also leaves the box (Amount), which is when an amount is checked. The form is sent after that.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    setTimeout(() => form.current?.requestSubmit(), 0);
  };
  return (
    <form ref={form} noValidate className="card px-5 py-5 sm:px-7" aria-labelledby="budget-heading" onKeyDown={onKeyDown}
      // The boxes themselves say whether an amount can be read. Without one, the list would open for any price.
      onSubmit={(event) => { event.preventDefault(); if (!event.currentTarget.querySelector("[aria-invalid=true]")) window.location.assign(withAreas(findPath(getLanguage()) + commercialFindHash({ kind, order: "choice", choice: { ...NO_CHOICE, status, priceTo, sizeFrom } }))); }}>
      <h2 id="budget-heading" className="flex items-center gap-2 section-title"><Search className="size-4 text-ink-500" aria-hidden />{t("Which areas fit your budget?")}</h2>
      <p className="mt-1 text-sm text-ink-400">{t("See where similar offices or shops have sold, and for how much.")}</p>
      <div className="mt-4 grid grid-cols-2 items-start gap-4 max-[359px]:flex max-[359px]:flex-col max-[359px]:items-stretch lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
        <Select label={t("Type")} value={kind} onChange={setKind} options={COMMERCIAL_KINDS.map((key) => ({ key, label: kindName(key) }))} />
        <Select label={t("Ready or off-plan")} value={status} onChange={setStatus} options={[{ key: "ready", label: t("Ready") }, { key: "off-plan", label: t("Off-plan") }, { key: "any", label: t("Both") }]} />
        <Amount label={t("Highest price (AED)")} value={priceTo} placeholder={t("Any")} read={parseBudget} error={t("Enter an amount, such as {example}.", { example: "1,200,000" })} onChange={setPriceTo} onLeave={nothing} onWrong={nothing} />
        <Amount label={t("Smallest size (sq ft)")} value={sizeFrom} placeholder={t("Any")} read={readExactSize} error={t("Enter a size, such as {example}.", { example: "1,050" })} onChange={setSizeFrom} onLeave={nothing} onWrong={nothing} />
        <button type="submit" className="focus-ring col-span-full inline-flex h-11 items-center justify-center rounded-xl border border-gulf-400/40 bg-gulf-400/10 px-5 text-sm font-semibold whitespace-nowrap text-gulf-300 hover:bg-gulf-400/20 lg:col-span-1 lg:mt-7">{t("See matching areas")}</button>
      </div>
    </form>
  );
}
