import { MIN_HOMES } from "../../../server/homeCounts";
import { Calculator, ChevronDown, CircleHelp, Database, EyeOff, LockKeyhole, MessageSquareText, type LucideIcon, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import type { PageMeta } from "../api";
import { aboutDataPath, marketPath, privacyPath, termsPath } from "../areaRoute";
import { BUILDINGS_SOURCE_URL, CHARGES_SOURCE_URL, DLD_SOURCE_URL, NOT_AFFILIATED_LINE, PROJECT_SOURCE_URL, RENT_SOURCE_URL, UNITS_SOURCE_URL } from "../dataSource";
import { dateShort, monthLong, num, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { BusinessCard } from "./BusinessCard";
import { AreaShell, Crumbs } from "./AreaView";
import { SectionNav } from "./SectionNav";

export const LINK = "focus-ring rounded font-semibold text-gulf-300 underline decoration-gulf-300/40 underline-offset-2 hover:text-gulf-400";

export function Part({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-32 px-5 py-6 sm:px-7" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="flex items-center gap-2.5 font-display text-xl font-bold text-ink-100"><Icon className="size-5 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

export function List({ items }: { items: ReactNode[] }) {
  return <ul className="mt-4 max-w-3xl list-disc space-y-2.5 ps-5 leading-relaxed text-ink-300">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>;
}

/** A word this site uses, and what it means here. */
function Terms({ items }: { items: [term: string, meaning: string][] }) {
  return (
    <dl className="mt-4 divide-y divide-line/[0.07]">
      {items.map(([term, meaning]) => (
        <div key={term} className="grid gap-1 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[12rem_1fr] sm:gap-6">
          <dt className="font-semibold text-ink-100">{term}</dt>
          <dd className="leading-relaxed text-ink-300">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Questions that open to show their answers. They work without JavaScript, and a browser's own search finds the answers. */
function Faq({ items }: { items: [question: string, answer: ReactNode][] }) {
  return (
    <div className="mt-3 divide-y divide-line/[0.07]">
      {items.map(([question, answer]) => (
        <details key={question} className="group">
          <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded py-3 font-semibold text-ink-100 hover:text-gulf-300 [&::-webkit-details-marker]:hidden">
            {question}<ChevronDown className="size-4 shrink-0 text-ink-500 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="max-w-3xl pb-4 leading-relaxed text-ink-300">{answer}</p>
        </details>
      ))}
    </div>
  );
}

/** Where the figures come from, how they're worked out, what they can't show, and what happens to a visitor's details. */
export function AboutDataView({ meta, commercial }: { meta: PageMeta; commercial: { offices: number; shops: number } }) {
  const language = getLanguage();
  return (
    <AreaShell path={aboutDataPath} meta={meta}>
      <Crumbs section="about-data" />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("About the data")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Where the figures come from, how they're worked out, and what they can't tell you.")}</p>
      </div>
      <SectionNav items={[["sources", t("Sources")], ["figures", t("How figures are worked out")], ["limits", t("Limits")], ["search", t("How search works")], ["faq", t("Common questions")], ["privacy", t("Privacy")], ["creator", t("Who made this")]]} />

      <Part id="sources" icon={Database} title={t("Sources")}>
        {meta.sampleData
          ? <p className="mt-4 leading-relaxed text-ink-300">{t("All figures are synthetic and for illustration only; the sample runs to {month}.", { month: monthLong(meta.dataTo) })}</p>
          : <List items={[
            <>{t("Sales and rents are official records of the Dubai Land Department, published on data.dubai under its Open Data License.")}{" "}<a href={DLD_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Sales records")}</a> · <a href={RENT_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Rent contracts")}</a> · <a href={PROJECT_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Project register")}</a> · <a href={CHARGES_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Service charges")}</a> · <a href={UNITS_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Registered units")}</a> · <a href={BUILDINGS_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Registered buildings")}</a></>,
            <>{t("Coverage {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo), year: meta.historyFrom ?? "" })} {t("That's {sales} of homes, the latest on {date}.", { sales: salesCount(meta.totalSales), date: dateShort(meta.latestTransactionDate) })} {t("The office and shop pages count {offices} office sales and {shops} shop sales in the same months.", { offices: num(commercial.offices), shops: num(commercial.shops) })}</>,
            ...(meta.rents ? [t("Rents cover {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.rents.windowFrom), to: monthLong(meta.rents.windowTo), year: meta.rents.from })] : []),
            t("New records are added about once a month, after they're published. Counts for recent months may still rise as late registrations arrive."),
            t("Homes are apartments, villas and townhouses. Offices and shops have pages of their own and are never mixed with homes. Land, whole buildings and hotels aren't included."),
            t(NOT_AFFILIATED_LINE),
          ]} />}
      </Part>

      <Part id="figures" icon={Calculator} title={t("How figures are worked out")}>
        <Terms items={[
          [t("Median"), t("The middle price: half of the homes sold for more and half for less. A few very expensive homes don't move it, as they would an average.")],
          [t("Usual range"), t("The middle half of sales. A quarter sold for less than this and a quarter for more.")],
          [t("Number of sales"), t("A median needs at least 10 sales on the area, building, map and sales pages. An answer based on fewer says so.")],
          [t("Off-plan and ready"), t("Compared apart wherever both have enough sales, because off-plan homes often cost more per sq ft.")],
          [t("Gross yield"), t("A year's median rent on new contracts, divided by the median price of ready homes. It's before service charges, empty months, fees and tax.")],
          [t("Service charge"), t("What an owner pays a year to run and maintain the building. It's the approved budget per sq ft, without parking, and only shown when a building has one clear figure.")],
          [t("Sales per 100 homes"), t("Sales of ready homes in the last 12 months for every 100 homes in the building, or for every 100 apartments in an area. Only shown for buildings of {homes} or more homes without villas, and for areas with enough apartments, finished at least two years ago.", { homes: MIN_HOMES })],
          [t("Yield after service charges"), t("The gross yield once the building's approved service charge is taken off the rent. Repairs, empty months, other fees and tax still aren't counted. Only shown for buildings with an official charge.")],
          [t("Price change"), t("On the map and the market page, each project is compared only with itself. Yearly medians on other pages cover whatever sold that year, so part of a change can come from different homes selling.")],
          [t("Mortgage share"), t("An estimate. A ready home counts when a mortgage was registered the same day for a home of the same size in the same building or project.")],
        ]} />
        <p className="mt-5 text-sm text-ink-400"><a href={marketPath(language)} className={LINK}>{t("See the whole market")}</a></p>
      </Part>

      <Part id="limits" icon={EyeOff} title={t("Limits")}>
        <List items={[
          t("The records don't show the floor, view, condition or furniture, and these can change a price a lot."),
          t("These are registered prices, not asking prices, and they're in the past. Nothing here is a forecast."),
          t("About 1 sale in 650 was registered far below similar homes in the same building or project. Some look like a sale of only a share in a home, such as 5% of its size and price. The records don't say why, so these are left out of every figure and listed separately."),
          t("Office and shop pages don't show rents or yields. Most registered office rents are for virtual offices and shared desks. Some shop rent contracts cover several units at once, and rents per sq ft in one area often differ by more than double. Sales of small parts of a unit, or far below others in the same building, are listed but not counted."),
          t("Not included: sales registered below AED 100 or above AED 20,000 per sq ft, and the few apartments recorded without a number of bedrooms, such as penthouses."),
          t("Some sales have no project name or number of bedrooms, so they count for an area but not for a building or a kind of home."),
          t("For information only, not a valuation, financial advice or investment advice."),
        ]} />
      </Part>

      <Part id="search" icon={MessageSquareText} title={t("How search works")}>
        <List items={[
          t("Your question is turned into a plan: an area, a home, a period and what to measure. Every answer shows how it was read."),
          t("Code works out every figure from the records. AI never writes a number."),
          t("If a question isn't clear, an AI model may help to read it. The answer says so when it did."),
        ]} />
      </Part>

      <Part id="faq" icon={CircleHelp} title={t("Common questions")}>
        <Faq items={[
          [t("Is Sold in Dubai free to use?"), t("Yes. There's no charge, no account and no advertising.")],
          [t("Is this site part of the Dubai Land Department?"), t("No. It's an independent site that uses the department's open data. The department hasn't checked or endorsed it.")],
          [t("Are these selling prices or advertised prices?"), t("Selling prices: what was registered for each sale. Asking prices in adverts aren't used.")],
          [t("How often is the data updated?"), t("About once a month, after new records are published.")],
          [t("Why can't I find my building or home?"), t("It may have had too few sales, or be registered under a project name you don't expect. Some records have no project name at all.")],
          [t("How far can I trust a price check?"), t("It compares a price with registered sales of similar homes. It can't see the floor, view or condition, so use it as a starting point, not a valuation.")],
          [t("What's the difference between off-plan and ready?"), t("An off-plan home is sold before it's finished. A ready home is already built.")],
          [t("How is rental yield worked out?"), t("A year's median rent on new contracts, divided by the median price of ready homes. It's before service charges, empty months, fees and tax.")],
          [t("How is the mortgage share estimated?"), t("An estimate. A ready home counts when a mortgage was registered the same day for a home of the same size in the same building or project.")],
          [t("Does AI make up any of the prices?"), t("Code works out every figure from the records. AI never writes a number.")],
          [t("Can I share a report with a client?"), t("Yes. An answer can be printed, saved as a PDF or sent on WhatsApp. Please keep the source line and the date of the data.")],
          [t("Is my question private?"), <>{t("This site keeps no search history. But the link to an answer contains your question, so anyone you send it to can read it. Leave out names, phone numbers and other personal details.")} <a href={privacyPath(language)} className={LINK}>{t("Privacy policy")}</a></>],
          [t("How do I report a mistake?"), <>{t("Send the page's address and what looks wrong.")} <a href="https://thealik.com/#contact" target="_blank" rel="noopener" className={LINK}>{t("Contact")}</a></>],
        ]} />
      </Part>

      <Part id="privacy" icon={LockKeyhole} title={t("Privacy")}>
        <p className="mt-4 max-w-3xl leading-relaxed text-ink-300">{t("No accounts, no advertising, and no search history kept by this site.")} <a href={privacyPath(language)} className={LINK}>{t("Privacy policy")}</a> · <a href={termsPath(language)} className={LINK}>{t("Terms of use")}</a></p>
      </Part>

      <Part id="creator" icon={UserRound} title={t("Who made this")}>
        <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          <img src="/ali-kalantari.jpg" alt="" width={112} height={112} loading="lazy" decoding="async" className="size-24 shrink-0 rounded-2xl object-cover sm:size-28" />
          <div className="max-w-2xl">
            <p className="font-display text-lg font-bold text-ink-100">{t("Ali Kalantari")}</p>
            <p className="mt-0.5 text-sm text-ink-400">{t("Senior software engineer and tech lead, Dubai")}</p>
            <p className="mt-3 leading-relaxed text-ink-300">{t("Sold in Dubai is an independent project by Ali, who has worked in software for more than 11 years. It turns open government records into answers anyone can check, and it has no homes to sell.")}</p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {[[t("Website"), "https://thealik.com"], [t("Case study"), "https://thealik.com/work/dubai-sold-prices/"], [t("LinkedIn"), "https://www.linkedin.com/in/thealik"], [t("Source code"), "https://github.com/mralik/dubai-sold-prices"]].map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener" className={LINK}>{label}</a>)}
            </p>
          </div>
        </div>
      </Part>
      <BusinessCard />
    </AreaShell>
  );
}
