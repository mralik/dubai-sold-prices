import { Calculator, Database, EyeOff, LockKeyhole, MessageSquareText, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { PageMeta } from "../api";
import { aboutDataPath, marketPath } from "../areaRoute";
import { DLD_SOURCE_URL, NOT_AFFILIATED_LINE, RENT_SOURCE_URL } from "../dataSource";
import { dateShort, monthLong, salesCount } from "../format";
import { getLanguage, t } from "../language";
import { AreaShell, Crumbs } from "./AreaView";
import { SectionNav } from "./SectionNav";

const LINK = "focus-ring rounded font-semibold text-gulf-300 underline decoration-gulf-300/40 underline-offset-2 hover:text-gulf-400";

function Part({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-32 px-5 py-6 sm:px-7" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="flex items-center gap-2.5 font-display text-xl font-bold text-ink-100"><Icon className="size-5 shrink-0 text-ink-500" aria-hidden />{title}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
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

/** Where the figures come from, how they're worked out, what they can't show, and what happens to a visitor's details. */
export function AboutDataView({ meta }: { meta: PageMeta }) {
  const language = getLanguage();
  return (
    <AreaShell path={aboutDataPath} meta={meta}>
      <Crumbs section="about-data" />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("About the data")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{t("Where the figures come from, how they're worked out, and what they can't tell you.")}</p>
      </div>
      <SectionNav items={[["sources", t("Sources")], ["figures", t("How figures are worked out")], ["limits", t("Limits")], ["questions", t("Questions")], ["privacy", t("Privacy")]]} />

      <Part id="sources" icon={Database} title={t("Sources")}>
        {meta.sampleData
          ? <p className="mt-4 leading-relaxed text-ink-300">{t("All figures are synthetic and for illustration only; the sample runs to {month}.", { month: monthLong(meta.dataTo) })}</p>
          : <List items={[
            <>{t("Sales and rents are official records of the Dubai Land Department, published on data.dubai under its Open Data License.")}{" "}<a href={DLD_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Sales records")}</a> · <a href={RENT_SOURCE_URL} target="_blank" rel="noopener" className={LINK}>{t("Rent contracts")}</a></>,
            <>{t("Coverage {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo), year: meta.historyFrom ?? "" })} {t("That's {sales}, the latest on {date}.", { sales: salesCount(meta.totalSales), date: dateShort(meta.latestTransactionDate) })}</>,
            ...(meta.rents ? [t("Rents cover {from}–{to}, with yearly figures since {year}.", { from: monthLong(meta.rents.windowFrom), to: monthLong(meta.rents.windowTo), year: meta.rents.from })] : []),
            t("New records are added about once a month, after they're published. Counts for recent months may still rise as late registrations arrive."),
            t("Homes are apartments, villas and townhouses. Land, offices and shops aren't included."),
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
          [t("Price change"), t("On the map and the market page, each project is compared only with itself. Yearly medians on other pages cover whatever sold that year, so part of a change can come from different homes selling.")],
          [t("Mortgage share"), t("An estimate. A ready home counts when a mortgage was registered the same day for a home of the same size in the same building or project.")],
        ]} />
        <p className="mt-5 text-sm text-ink-400"><a href={marketPath(language)} className={LINK}>{t("See the whole market")}</a></p>
      </Part>

      <Part id="limits" icon={EyeOff} title={t("Limits")}>
        <List items={[
          t("The records don't show the floor, view, condition or furniture, and these can change a price a lot."),
          t("These are registered prices, not asking prices, and they're in the past. Nothing here is a forecast."),
          t("About 1 sale in 1,200 was registered far below similar homes in the same building. The records don't say why, so these are left out of every figure and listed separately."),
          t("Some sales have no project name or number of bedrooms, so they count for an area but not for a building or a kind of home."),
          t("For information only, not a valuation, financial advice or investment advice."),
        ]} />
      </Part>

      <Part id="questions" icon={MessageSquareText} title={t("Questions")}>
        <List items={[
          t("Your question is turned into a plan: an area, a home, a period and what to measure. Every answer shows how it was read."),
          t("Code works out every figure from the records. AI never writes a number."),
          t("If a question isn't clear, an AI model may help to read it. The answer says so when it did."),
        ]} />
      </Part>

      <Part id="privacy" icon={LockKeyhole} title={t("Privacy")}>
        <List items={[
          t("There are no accounts and no advertising."),
          t("Page visits are counted by Cloudflare, without cookies. Your questions and the numbers you type aren't part of the count."),
          t("A question is sent to this site to be answered. The answer may be kept for up to a day, so that asking again is quick. The site's own logs don't include your words."),
          t("If AI helps to read a question, Cloudflare runs the model. Place names this site knows are taken out first."),
          t("The human check before a first question is Cloudflare's. After it, one cookie remembers for 12 hours that you passed."),
          t("Your language, your theme and the name you add to a client report stay in your browser. So do the numbers in the rent-or-buy calculator."),
        ]} />
        <p className="mt-5 leading-relaxed text-ink-300">{t("Found a mistake, or have a question?")}{" "}<a href="https://thealik.com/#contact" target="_blank" rel="noopener" className={LINK}>{t("Contact")}</a></p>
      </Part>
    </AreaShell>
  );
}
