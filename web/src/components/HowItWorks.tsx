import { ArrowUpRight, MessageSquareText, SearchCheck, Table2 } from "lucide-react";
import type { Meta } from "../api";
import { aboutDataPath } from "../areaRoute";
import { getLanguage, t } from "../language";

const STEPS = [
  { icon: MessageSquareText, title: "Ask your question", text: "Name an area or building, a kind of home, or a price you've been quoted." },
  { icon: SearchCheck, title: "We find the matching deals", text: "Your question is matched with registered sales and rent contracts for the same kind of home." },
  { icon: Table2, title: "See the evidence", text: "You get the usual price, how it has changed, and the sales behind the answer." },
];

export function HowItWorks(_props: { meta: Meta | null }) {
  return (
    <section aria-labelledby="how-heading" className="pt-6">
      <h2 id="how-heading" className="text-center text-[11px] font-semibold tracking-[0.18em] text-ink-500 uppercase">{t("How it works")}</h2>
      <p className="mt-2 text-center font-display text-2xl font-bold text-ink-100 sm:text-3xl">{t("Evidence you can check, not just trust")}</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <div key={title} className="card relative px-5 py-6">
            <span className="absolute top-5 end-5 font-display text-4xl font-extrabold text-line/[0.05]">0{i + 1}</span>
            <Icon className="size-5 text-gulf-300" aria-hidden />
            <h3 className="mt-4 font-semibold text-ink-100">{t(title)}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-400">{t(text)}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-semibold text-ink-300">
        <a href={aboutDataPath(getLanguage())} className="focus-ring tap rounded hover:text-gulf-300">{t("About the data")}</a>
        <a href="https://thealik.com/work/dubai-sold-prices/" target="_blank" rel="noopener" className="focus-ring tap inline-flex items-center gap-1 rounded hover:text-gulf-300">{t("How it was built")}<ArrowUpRight className="size-3.5 opacity-60 rtl:-scale-x-100" aria-hidden /></a>
      </p>
    </section>
  );
}
