import { CornerDownRight } from "lucide-react";
import { t } from "../language";
import { keepAmounts } from "../format";
import { AskLink } from "./AskLink";

export function Examples({ examples, onPick }: { examples: string[]; onPick: (q: string) => void }) {
  if (examples.length === 0) return null;
  return (
    <div className="mt-5">
      <p className="mb-3 text-[11px] font-semibold tracking-[0.18em] text-ink-500 uppercase">{t("Try asking")}</p>
      <ul className="flex flex-wrap gap-2">
        {examples.map((q, i) => (
          // Phones show two different kinds of question.
          <li key={q} className={i % 2 ? "max-sm:hidden" : ""}>
            <AskLink
              question={q}
              onAsk={onPick}
              className="focus-ring group inline-flex items-center gap-1.5 rounded-full border border-line/10 bg-line/[0.03] px-3.5 py-1.5 text-start text-sm text-ink-300 backdrop-blur transition hover:border-gulf-400/40 hover:bg-gulf-400/[0.06] hover:text-gulf-300"
            >
              <CornerDownRight className="size-3.5 shrink-0 text-ink-500 transition rtl:-scale-x-100 group-hover:text-gulf-300" aria-hidden />
              {keepAmounts(q)}
            </AskLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
