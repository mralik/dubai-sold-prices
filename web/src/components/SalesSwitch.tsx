import type { ReactNode } from "react";
import { COMMERCIAL_KINDS, type CommercialKind } from "../../../server/commercial";
import { commercialSalesPath, kindName } from "../commercial";
import { getLanguage, t } from "../language";
import { salesPath, type SalesChoice } from "../sales";

/** Homes, offices or shops: the same list for each. Links, so that Back and a new tab work. The area and the filters go along; a building, a kind of home and bedrooms can't. */
export function SalesSwitch({ at, choice }: { at: "home" | CommercialKind; choice: SalesChoice }) {
  const language = getLanguage();
  const along: SalesChoice = { ...choice, building: null, type: "any", beds: "any", page: 1, unusual: false };
  const items: ["home" | CommercialKind, string, (choice: SalesChoice) => string][] = [
    ["home", t("Homes"), (next) => salesPath(language, next)],
    ...COMMERCIAL_KINDS.map((kind): [CommercialKind, string, (choice: SalesChoice) => string] => [kind, kindName(kind), (next) => commercialSalesPath(language, kind, next)]),
  ];
  return (
    <nav aria-label={t("Homes, offices or shops")}>
      <ul className="flex w-full rounded-full border border-line/10 bg-line/[0.03] p-1 sm:inline-flex sm:w-auto">
        {items.map(([key, label, path]) => (
          <li key={key} className="flex-auto">
            <a href={path(key === at ? choice : along)} aria-current={key === at ? "page" : undefined}
              className={`focus-ring tap block rounded-full border px-3 py-1.5 text-center text-sm whitespace-nowrap transition sm:px-6 ${key === at ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-transparent text-ink-300 hover:text-gulf-300"}`}>{label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** In place of the list, when the area chosen for one kind has no sales of another. */
export function NoSalesHere({ message, children }: { message: string; children: ReactNode }) {
  return (
    <section className="card px-5 py-8 sm:px-7">
      <p role="status" className="text-base font-semibold text-ink-100">{message}</p>
      <p className="mt-3 text-sm font-semibold text-gulf-300">{children}</p>
    </section>
  );
}
