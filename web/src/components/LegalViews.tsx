import { Ban, CircleAlert, Cookie, Copyright, Database, FileText, Link2, Scale, Sparkles, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import type { PageMeta } from "../api";
import { privacyPath, termsPath } from "../areaRoute";
import { DLD_SOURCE_URL, NOT_AFFILIATED_LINE } from "../dataSource";
import { dateShort } from "../format";
import { getLanguage, t, type Language } from "../language";
import { LINK, List, Part } from "./AboutDataView";
import { AreaShell, Crumbs } from "./AreaView";

/** The day the words of each page last changed. */
export const LEGAL_DATES = { privacy: "2027-01-01", terms: "2026-12-28" };
/** Where Cloudflare says what it does with the text sent to its AI models. Read on 30 December 2026. */
const AI_DATA_URL = "https://developers.cloudflare.com/workers-ai/platform/data-usage/";

function LegalPage({ section, path, title, intro, other, meta, children }: { section: "privacy" | "terms"; path: (language: Language) => string; title: string; intro: string; other: ReactNode; meta: PageMeta; children: ReactNode }) {
  return (
    <AreaShell path={path} meta={meta}>
      <Crumbs section={section} />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">{intro}</p>
        <p className="mt-2 text-sm text-ink-400">{t("In effect from {date}", { date: dateShort(LEGAL_DATES[section]) })} · {other}</p>
      </div>
      {children}
      <p className="text-sm text-ink-400">{t("If this page changes, the date at the top changes with it.")}</p>
    </AreaShell>
  );
}

/** What happens to a visitor's details. Each line describes what the code or Cloudflare does: change them together. */
export function PrivacyView({ meta }: { meta: PageMeta }) {
  return (
    <LegalPage section="privacy" path={privacyPath} meta={meta} title={t("Privacy policy")} intro={t("What this site knows about you, why, and for how long.")} other={<a href={termsPath(getLanguage())} className={LINK}>{t("Terms of use")}</a>}>
      <Part id="who" icon={UserRound} title={t("Who runs this site")}>
        <List items={[
          <>{t("Sold in Dubai is an independent site, built and run by")} <bdi>Ali Kalantari</bdi> (<a href="https://thealik.com" target="_blank" rel="noopener" className={LINK}><bdi>thealik.com</bdi></a>).</>,
          t("There are no accounts and no advertising, and your details aren't sold."),
        ]} />
      </Part>

      <Part id="collected" icon={Database} title={t("What is collected, and why")}>
        <List items={[
          <><strong className="font-semibold text-ink-100">{t("Your questions")}.</strong> {t("A question is sent to this site to be answered. The answer may be kept for up to a day, so that asking again is quick. It isn't saved with your name or address.")}</>,
          <><strong className="font-semibold text-ink-100">{t("Technical records")}.</strong> {t("Cloudflare, which hosts the site, handles every visit. Its records of requests to the site's server can include the time, your IP address and your type of browser. The ones this site can see are kept for up to 7 days, to fix faults and stop misuse. They don't include the words of your question.")}</>,
          <><strong className="font-semibold text-ink-100">{t("Visit counts")}.</strong> {t("Page visits are counted by Cloudflare, without cookies. Your questions and the numbers you type aren't part of the count.")}</>,
          <><strong className="font-semibold text-ink-100">{t("Search totals")}.</strong> {t("Each day, the site adds up how many searches got an answer, how many didn't, how many checked a price or rent, and how many client reports were opened. Only these totals are kept: not your words, your address or anything else about you.")}</>,
          <><strong className="font-semibold text-ink-100">{t("The human check")}.</strong> {t("Before a first question, Cloudflare Turnstile checks that you aren't a bot. It uses your IP address and signals from your browser.")}</>,
          <><strong className="font-semibold text-ink-100">{t("Messages you send")}.</strong> {t("If you get in touch, your message and contact details are used only to reply and to follow up on your request. They aren't sold or added to a mailing list. You can ask for them to be deleted.")}</>,
        ]} />
      </Part>

      <Part id="links" icon={Link2} title={t("Links contain your question")}>
        <List items={[
          t("The address of an answer includes the question, so that it can be shared. Anyone with the link can read it, and your browser's history keeps it."),
          t("Please don't type names, phone numbers, ID numbers or other personal details into a question."),
        ]} />
      </Part>

      <Part id="ai" icon={Sparkles} title={t("AI")}>
        <List items={[
          t("Most questions are read by this site's own code. If one isn't clear, an AI model run by Cloudflare may help to read it. Place names this site knows are taken out first."),
          <>{t("Cloudflare's documentation says it doesn't use these questions to train AI models.")} <a href={AI_DATA_URL} target="_blank" rel="noopener" className={LINK}>{t("Source")}</a></>,
        ]} />
      </Part>

      <Part id="browser" icon={Cookie} title={t("Cookies and your browser")}>
        <List items={[
          t("One cookie remembers for 12 hours that you passed the human check. It isn't used to follow you."),
          t("Your language, your theme and the name and agency you add to a client report stay in your browser. So do the numbers in the rent-or-buy calculator. A note to a client isn't saved."),
          t("Your list of saved areas and buildings stays in your browser too. It isn't sent to this site."),
          t("You can remove all of this at any time by clearing this site's data in your browser."),
        ]} />
      </Part>

      <Part id="rights" icon={Scale} title={t("Other countries and your rights")}>
        <List items={[
          t("Cloudflare works from data centres around the world, so your requests may be handled outside the UAE."),
          <>{t("You can ask what is held about you, or ask for it to be corrected or deleted. With no accounts, it may not be possible to tell which records are yours.")} <a href="https://thealik.com/#contact" target="_blank" rel="noopener" className={LINK}>{t("Contact")}</a></>,
          t("Other sites linked from here, such as data.dubai and WhatsApp, have their own policies."),
        ]} />
      </Part>
    </LegalPage>
  );
}

/** The terms of using the site. */
export function TermsView({ meta }: { meta: PageMeta }) {
  return (
    <LegalPage section="terms" path={termsPath} meta={meta} title={t("Terms of use")} intro={t("The rules for using this site, in plain words. By using it, you agree to them.")} other={<a href={privacyPath(getLanguage())} className={LINK}>{t("Privacy policy")}</a>}>
      <Part id="service" icon={UserRound} title={t("The site")}>
        <List items={[
          <>{t("Sold in Dubai is an independent site, built and run by")} <bdi>Ali Kalantari</bdi> (<a href="https://thealik.com" target="_blank" rel="noopener" className={LINK}><bdi>thealik.com</bdi></a>).</>,
          t(NOT_AFFILIATED_LINE),
          t("It's free, and may change, pause or stop at any time."),
        ]} />
      </Part>

      <Part id="information" icon={CircleAlert} title={t("What the figures are, and aren't")}>
        <List items={[
          t("The figures come from official records, which can be late, incomplete or wrong. Mistakes in working them out are possible too."),
          t("For information only, not a valuation, financial advice or investment advice."),
          t("Before you buy, sell, rent or borrow, check with a licensed professional."),
        ]} />
      </Part>

      <Part id="use" icon={FileText} title={t("What you can do")}>
        <List items={[
          t("Use the site for yourself or your work, and share its links and reports. Keep the source line and the date of the data, and don't change the figures."),
          t("Don't suggest that this site or the Dubai Land Department supports you or your listing."),
        ]} />
      </Part>

      <Part id="misuse" icon={Ban} title={t("What isn't allowed")}>
        <List items={[
          t("Don't use programs to ask questions or copy pages in bulk, or get around the human check or the limits. Search engines are welcome."),
          <>{t("If you need the records in bulk, get them from the source:")} <a href={DLD_SOURCE_URL} target="_blank" rel="noopener" className={LINK}><bdi>data.dubai</bdi></a></>,
          t("Don't try to break the site, or use it for anything unlawful."),
        ]} />
      </Part>

      <Part id="ownership" icon={Copyright} title={t("Who owns what")}>
        <List items={[
          t("The records belong to their publisher and come under the data.dubai Open Data License. Its terms apply if you reuse them."),
          <>{t("The site's code is open source under the MIT licence. That licence covers the code, not the records.")} <a href="https://github.com/mralik/dubai-sold-prices" target="_blank" rel="noopener" className={LINK}>{t("Source code")}</a></>,
          t("The Sold in Dubai name and logo belong to this site."),
        ]} />
      </Part>

      <Part id="responsibility" icon={Scale} title={t("Responsibility")}>
        <List items={[
          t("The site is offered as it is, with no promise that it's always available or free of mistakes. As far as the law allows, its owner isn't responsible for losses from relying on it."),
          <>{t("Found a mistake, or have a question?")} <a href="https://thealik.com/#contact" target="_blank" rel="noopener" className={LINK}>{t("Contact")}</a></>,
        ]} />
      </Part>
    </LegalPage>
  );
}
