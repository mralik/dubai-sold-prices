import { ArrowLeftRight, Building2, MapPin, ReceiptText, Scale, SearchCheck, Tag, type LucideIcon } from "lucide-react";
import { areaPath, buildingPath, comparePath, findPath, rentBuyPath } from "../areaRoute";
import { salesPath } from "../sales";
import { t, useLanguage } from "../language";

const CARD = "card focus-ring group flex h-full w-full items-center gap-2.5 px-3 py-3 text-start transition hover:border-gulf-400/40 hover:bg-gulf-400/[0.04] sm:flex-col sm:items-start sm:gap-0 sm:px-5 sm:py-4";

function Tool({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-gulf-400/30 bg-gulf-400/10 text-gulf-300"><Icon className="size-[18px]" aria-hidden /></span>
      <span className="text-sm leading-snug font-semibold text-ink-100 group-hover:text-gulf-300 sm:mt-3 sm:text-base">{title}</span>
      <span className="mt-1 hidden text-sm leading-relaxed text-ink-400 sm:block">{text}</span>
    </>
  );
}

/** The site's main tools, for visitors who'd rather not start with a question. */
export function HomeTools({ onCheckPrice }: { onCheckPrice: () => void }) {
  const language = useLanguage();
  return (
    <nav aria-label={t("Where to start")}>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        <li><a href={findPath(language)} className={CARD}><Tool icon={SearchCheck} title={t("Find areas")} text={t("Say what you want and your budget, and see what fits.")} /></a></li>
        <li><a href="#question" onClick={(event) => { event.preventDefault(); onCheckPrice(); }} className={CARD}><Tool icon={Tag} title={t("Check a price")} text={t("See how an asking price or rent compares with past deals.")} /></a></li>
        <li><a href={rentBuyPath(language)} className={CARD}><Tool icon={Scale} title={t("Rent or buy?")} text={t("Compare what each would cost you over the years.")} /></a></li>
        <li><a href={comparePath(language)} className={CARD}><Tool icon={ArrowLeftRight} title={t("Compare areas or buildings")} text={t("Up to four side by side, for the same kind of home.")} /></a></li>
        <li><a href={areaPath(null, language)} className={CARD}><Tool icon={MapPin} title={t("Prices by area")} text={t("Prices, rents and yields for each area.")} /></a></li>
        <li><a href={buildingPath(null, language)} className={CARD}><Tool icon={Building2} title={t("Prices by building")} text={t("Typical prices and latest sales in busy buildings.")} /></a></li>
        <li className="col-span-full"><a href={salesPath(language)} className={CARD}><Tool icon={ReceiptText} title={t("Sales records")} text={t("Every sale one by one, with filters for building, price, size and date.")} /></a></li>
      </ul>
    </nav>
  );
}
