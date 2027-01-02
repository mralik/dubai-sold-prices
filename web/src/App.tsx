import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { answerTitle } from "./report";
import { withBuilding, withSize } from "./priceCheck";
import { Plus } from "lucide-react";
import { askQuestion, getMeta, setReadyAnswers, type AskResult, type Meta } from "./api";
import { Header } from "./components/Header";
import { SearchBox } from "./components/SearchBox";
import { Examples } from "./components/Examples";
import { AnswerFilters } from "./components/AnswerFilters";
import { AnswerCard } from "./components/AnswerCard";
import { BusiestCard } from "./components/BusiestCard";
import { BudgetCard } from "./components/BudgetCard";
import { AreaPageLink, BrowseAreas } from "./components/BrowseAreas";
import { PriceCheckCard } from "./components/PriceCheckCard";
import { RentCheckCard } from "./components/RentCheckCard";
import { RentCard } from "./components/RentCard";
import { SideBySide } from "./components/SideBySide";
import { StatTiles } from "./components/StatTiles";
import { Interpretation } from "./components/Interpretation";
import { allSalesHref } from "./sales";
import { RecordsTable } from "./components/RecordsTable";
import { AgentReport } from "./components/AgentReport";
import { ShareAnswer } from "./components/ShareAnswer";
import { HomeTools } from "./components/HomeTools";
import { BusinessCard } from "./components/BusinessCard";
import { HowItWorks } from "./components/HowItWorks";
import { aboutDataPath, askPath } from "./areaRoute";
import { Footer } from "./components/Footer";
import { LoadingState, ErrorState, UnsupportedState } from "./components/States";
import { SnapshotSkeleton } from "./components/SnapshotSkeleton";
import { SkipLink } from "./components/SkipLink";
import { StaleDataNotice } from "./components/StaleDataNotice";
import { areasCount, monthEnd, monthShort, salesCount } from "./format";
import type { HomeData } from "./homeData";
import { lazyPart } from "./lazyPart";
import { hasArabic, homeTitle, isArabic, setLanguage, t, useLanguage, type Language } from "./language";
import type { Filters } from "../../server/filters";
import { answerPath, answerUrl, dataVersionsDiffer, readAnswerSearch, readFilterSearch, readPriceStart, homePath } from "./shareLink";

const TrendChart = lazy(() => import("./components/TrendChart").then((module) => ({ default: module.TrendChart })));
const HistoryChart = lazy(() => import("./components/HistoryChart").then((module) => ({ default: module.HistoryChart })));
const HomeMap = lazyPart(() => import("./components/HomeMap"));
const HomeSnapshot = lazyPart(() => import("./components/HomeSnapshot"));

/** Loads everything a ready-made home page shows, so the app can take its place without a flicker. */
export const preloadHome = () => Promise.all([
  HomeMap.preload(),
  HomeSnapshot.preload(),
  import("./components/HomeSnapshot").then((module) => module.preloadSnapshot()),
]);

function ChartSkeleton() {
  return <div className="card h-80 animate-pulse bg-line/[0.03]" aria-label={t("Loading chart")} />;
}

/** Keeps the map's place while it loads, so nothing jumps. */
const MAP_SPACE = <div className="card aspect-[1/1.21] animate-pulse bg-line/[0.03]" aria-hidden />;

/** Empty while the ready-made pages are written. */
const addressSearch = (): string => (typeof window === "undefined" ? "" : window.location.search);


interface Props {
  /** From a ready-made page. Without it the figures are fetched. */
  home?: HomeData | null;
  /** What the visitor typed before this code had loaded, and whether they're still in the box. */
  typed?: string;
  typing?: boolean;
}

export default function App({ home = null, typed = "", typing = false }: Props) {
  const language = useLanguage();
  const [meta, setMeta] = useState<Meta | null>(home?.meta ?? null);
  const openedFromLink = useRef({ question: readAnswerSearch(addressSearch()).question, filters: readFilterSearch(addressSearch()) });
  const [question, setQuestion] = useState(typed);
  const [result, setResult] = useState<AskResult | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  // A link to an answer starts by loading it, not with the home page.
  const [loading, setLoading] = useState(openedFromLink.current.question.length >= 3);
  /** A filter was changed: the last answer stays on the page until the new one arrives. */
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkData, setLinkData] = useState<string | null>(() => readAnswerSearch(addressSearch()).data);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const keepPlace = useRef(false);

  useEffect(() => {
    // Before the effect below that opens a link.
    if (home) setReadyAnswers(home.meta);
    else getMeta().then(setMeta).catch((e: Error) => setError(e.message));
  }, [home]);

  useEffect(() => {
    if (!typing) return;
    const box = document.getElementById("question") as HTMLInputElement | null;
    box?.focus({ preventScroll: true });
    box?.setSelectionRange(box.value.length, box.value.length);
  }, [typing]);

  // Bring the answer into view when a new one arrives.
  useEffect(() => {
    if (!result || loading) return;
    if (keepPlace.current) { keepPlace.current = false; return; }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resultsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [result, loading]);

  const submit = useCallback(async (q: string, source: "link" | "user" | "language" | "filter" = "user", changes: Filters = {}) => {
    const text = q.trim();
    if (text.length < 3) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (source === "user" || source === "filter") {
      setLinkData(null);
      // An Arabic question gets an Arabic page.
      if (source === "user" && hasArabic(text)) setLanguage("ar");
    }
    setQuestion(text);
    setFilters(changes);
    setLoading(source !== "filter");
    setRefreshing(source === "filter");
    setError(null);
    try {
      const res = await askQuestion(text, changes, controller.signal);
      keepPlace.current = source === "filter";
      setResult(res);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const otherLanguage: Language = language === "ar" ? "en" : "ar";
  const languageHref = result && meta ? answerPath(result.question, meta.dataTo, otherLanguage, filters) : askPath(null, otherLanguage);
  const changeLanguage = (next: Language) => {
    // The home page in the other language has its own title, description and figures, so it's opened.
    // It takes this one's place in the history: going back to "/" would show the language chosen last.
    if (!result && !loading && !question.trim()) return window.location.replace(languageHref);
    // An answer, or a question being typed, stays on the page.
    // The answer's own wording comes from the server, so it's asked again in the new language.
    setLanguage(next);
    if (result || loading) void submit(result?.question ?? question, "language", filters);
    else window.history.replaceState(null, "", homePath(isArabic() ? "ar" : "en"));
  };

  useEffect(() => {
    const { question: questionFromLink, filters: linkFilters } = openedFromLink.current;
    if (questionFromLink.length < 3) return;
    if (hasArabic(questionFromLink) && !new URLSearchParams(window.location.search).has("lang")) setLanguage("ar", false);
    void submit(questionFromLink, "link", linkFilters);
  }, [submit]);

  useEffect(() => {
    if (!result || !meta || loading || refreshing || dataVersionsDiffer(linkData, meta.dataTo)) return;
    const next = answerPath(result.question, meta.dataTo, language, filters);
    if (`${window.location.pathname}${window.location.search}` !== next) {
      window.history.replaceState(null, "", next);
    }
  }, [result, meta, loading, refreshing, filters, linkData, language]);

  // An answer's tab is named after it, so several open ones can be told apart.
  useEffect(() => { document.title = result ? answerTitle(result) : homeTitle(); }, [result, language]);

  const compactHero = Boolean(result) || loading;
  const ready = Boolean(meta || loading || result || error);
  const spots = (meta?.areaPages ?? []).filter((area) => area.spot);
  const onQuestionChange = (value: string) => {
    setQuestion(value);
    if (!value.trim()) {
      abortRef.current?.abort();
      setResult(null);
      setFilters({});
      setRefreshing(false);
      setError(null);
      setLoading(false);
      setLinkData(null);
      window.history.replaceState(null, "", homePath(isArabic() ? "ar" : "en"));
    }
  };
  /** Puts a price question in the search box, with the price selected, ready to change. */
  const startPriceCheck = (text = t("Is AED 1.2M fair for a 1-bed apartment in JVC?")) => {
    onQuestionChange(text);
    requestAnimationFrame(() => {
      const box = document.getElementById("question") as HTMLInputElement | null;
      const amount = /\d[\d.]*(?:[MK]| مليون| ألف)?/.exec(text);
      box?.focus();
      if (amount) box?.setSelectionRange(amount.index, amount.index + amount[0].length);
    });
  };
  // An area page's "Check an asking price" link brings its question here, to put in a price.
  // The box can't take the cursor before it shows.
  useEffect(() => {
    if (!ready) return;
    const text = readPriceStart(window.location.hash);
    if (!text) return;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    startPriceCheck(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const newQuestion = () => {
    abortRef.current?.abort();
    setQuestion("");
    setResult(null);
    setFilters({});
    setRefreshing(false);
    setError(null);
    setLinkData(null);
    window.history.replaceState(null, "", homePath(isArabic() ? "ar" : "en"));
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const staleData = result && meta && dataVersionsDiffer(linkData, meta.dataTo) ? linkData : null;
  const shareHref = result && meta ? answerUrl(window.location.origin, result.question, meta.dataTo, language, filters) : "";
  const searchBadge = meta?.planner === "claude" ? t("AI property search") : t("Property search");

  return (
    <div className="backdrop min-h-dvh overflow-x-clip">
      <SkipLink />
      <Header meta={meta} homeHref={homePath(isArabic() ? "ar" : "en")} languageHref={languageHref} onLanguage={changeLanguage} />

      {!compactHero && (
        <section id="main" tabIndex={-1} className="relative z-10 outline-none">
          <div className="pattern pointer-events-none absolute inset-0 opacity-[0.035]" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl gap-x-6 gap-y-6 px-4 pt-9 sm:px-6 sm:pt-14 md:grid-cols-[minmax(0,1fr)_19rem] lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-x-10">
            <div className="min-w-0">
              <h1 className="max-w-3xl text-3xl leading-[1.05] font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl xl:text-[3.5rem]">
                {t("What did Dubai homes")} <span className="text-gold-300">{t("actually sell for?")}</span>
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300 sm:text-lg">{t("See what homes sold and rented for. Ask a question, or explore the map.")}</p>
              <p data-free="" className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-300">
                <span className="font-semibold text-ink-100">{t("Free, no account")}</span><span aria-hidden>·</span>
                <a href={aboutDataPath(language)} className="focus-ring rounded underline decoration-line/30 underline-offset-2 hover:text-ink-100">{t("Dubai Land Department data")}</a>
              </p>
              <div className={`mt-7 ${ready ? "" : "invisible"}`}>
                <SearchBox value={question} onChange={onQuestionChange} onSubmit={(value) => void submit(value)} loading={loading} />
                <Examples examples={((language === "ar" ? meta?.arabicExamples : null) ?? meta?.examples ?? []).slice(0, 4)} onPick={(q) => void submit(q)} />
                {meta && (
                  <div className="mt-7 text-ink-400">
                    <p className="flex flex-wrap gap-x-8 gap-y-1 font-display text-lg font-bold text-ink-100 tabular-nums sm:text-xl">
                      <span>{salesCount(meta.totalSales)}</span><span>{areasCount(meta.areaPages?.length ?? meta.areas.length)}</span>
                    </p>
                    <p className="mt-1 text-sm">{monthShort(meta.dataFrom)} – {monthShort(meta.dataTo)} · {t("Updated monthly")}</p>
                    <p className="mt-0.5 text-sm">{t("Sales up to {date}", { date: monthEnd(meta.dataTo) })}</p>
                  </div>
                )}
              </div>
            </div>
            <div className={`md:col-span-2 md:row-start-2 ${ready ? "" : "invisible"}`}><HomeTools onCheckPrice={() => startPriceCheck()} /></div>
            {(!meta || spots.length > 0) && (
              <div className={`sm:max-w-md md:col-start-2 md:row-start-1 md:max-w-none ${ready ? "" : "invisible md:visible"}`}>
                <Suspense fallback={MAP_SPACE}>{meta ? <HomeMap areas={spots} /> : MAP_SPACE}</Suspense>
              </div>
            )}
          </div>
        </section>
      )}

      {compactHero && (
        <section className="relative z-10">
          <div className="pattern pointer-events-none absolute inset-0 opacity-[0.035]" aria-hidden />
          <div className="relative mx-auto max-w-4xl px-4 pt-6 pb-8 text-center sm:px-6 sm:pt-8 sm:pb-10">
            <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-line/10 bg-line/[0.03] px-3.5 py-1.5 text-xs font-medium text-ink-300 backdrop-blur">
              <span className="relative inline-flex size-2 rounded-full bg-gulf-400" />
              {searchBadge} · {t("Dubai, UAE")}
            </p>
            <div className="mx-auto mt-3 flex max-w-3xl items-center justify-center gap-3">
              <h1 className="text-2xl leading-[1.05] font-extrabold tracking-tight text-balance text-ink-100 sm:text-3xl">
                {t("Dubai property")} <span className="text-gold-300">{t("evidence")}</span>
              </h1>
              <button type="button" onClick={newQuestion} className="print:hidden focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line/10 bg-night-850/70 px-3 py-2 text-xs font-semibold text-gulf-300 hover:border-gulf-400/35 hover:bg-gulf-400/[0.06]">
                <Plus className="size-3.5" aria-hidden /> {t("New question")}
              </button>
            </div>
            <div className="mx-auto mt-5 max-w-3xl">
              <SearchBox value={question} onChange={onQuestionChange} onSubmit={(value) => void submit(value)} loading={loading} />
            </div>
          </div>
        </section>
      )}

      <main id={compactHero ? "main" : undefined} tabIndex={-1} className={`relative mx-auto min-h-dvh scroll-mt-20 outline-none px-4 pb-20 sm:px-6 ${compactHero ? "max-w-5xl" : "max-w-6xl"} ${ready ? "" : "invisible"}`}>
        {/* On the home page this loads right away, but shows once the part above it is complete, so nothing jumps. */}
        <div ref={resultsRef} aria-live="polite" aria-busy={loading} className="mt-6 flex scroll-mt-24 flex-col gap-5">
          {!loading && !result && !error && (
            <div className="order-2">
              <Suspense fallback={<SnapshotSkeleton />}>
                <HomeSnapshot initial={home} onAsk={(q) => void submit(q)} />
              </Suspense>
            </div>
          )}
          {!compactHero && <div className="order-1"><BrowseAreas areas={meta?.areaPages ?? []} /></div>}
          {loading && <LoadingState />}
          {!loading && error && <div className="order-3"><ErrorState message={error} onRetry={question ? () => void submit(question, "language", filters) : undefined} /></div>}
          {!loading && !error && result && (
            <div className={`flex flex-col gap-5 *:transition-opacity ${refreshing ? "*:not-data-filters:opacity-50" : ""}`}>
            {result.unsupported ? (
              <UnsupportedState result={result} areas={meta?.areaPages ?? []} onPick={(q) => void submit(q)} />
            ) : (
              <>
                {staleData && <StaleDataNotice dataVersion={staleData} onLatest={() => meta && setLinkData(meta.dataTo)} />}
                <AnswerCard result={result} salesTo={meta?.dataTo} />
                <ShareAnswer result={result} shareHref={shareHref} busy={refreshing} />
                {/* Under the answer on phones, where it would fill the first screen. Above it on larger screens. */}
                <AnswerFilters result={result} filters={filters} busy={refreshing} onChange={(changes) => void submit(result.question, "filter", changes)} />
                <PriceCheckCard result={result} onSize={(size) => void submit(withSize(result.question, size), "user", filters)} onBuilding={(name) => void submit(withBuilding(result.question, name), "user", filters)} />
                <RentCheckCard result={result} />
                <BusiestCard result={result} onAsk={(q) => void submit(q)} />
                <BudgetCard result={result} onAsk={(q) => void submit(q)} />
                {/* A new question, or another filter, starts with an empty note. */}
                <AgentReport key={result.question} result={result} shareHref={shareHref} filters={JSON.stringify(filters)} busy={refreshing} />
                {result.summary && result.summary.count > 0 && (result.areas.length > 1 ? <SideBySide result={result} /> : !result.priceCheck && <StatTiles result={result} />)}
                <RentCard result={result} />
                <AreaPageLink result={result} areas={meta?.areaPages ?? []} />
                <Interpretation result={result} />
                {result.summary && result.summary.count > 0 && result.series.length >= 2 && (
                  <Suspense fallback={<ChartSkeleton />}><TrendChart result={result} /></Suspense>
                )}
                {result.history && <Suspense fallback={<ChartSkeleton />}><HistoryChart result={result} /></Suspense>}
                {(result.records.length > 0 || result.unusual) && <RecordsTable result={result} allHref={allSalesHref(result, meta)} />}
              </>
            )}
            </div>
          )}
          {!loading && !result && !error && <div className="order-3"><HowItWorks meta={meta} /><div className="mt-10"><BusinessCard /></div></div>}
        </div>
      </main>

      <Footer meta={meta} />
    </div>
  );
}
