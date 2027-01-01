import { ArrowRight, Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { hasArabic } from "../../../server/arabic/letters";
import { searchable, suggest, unpackSuggestions, withPlace, type PackedSuggestions, type Searchable, type Suggestion } from "../../../server/suggestionRows";
import { t, useLanguage } from "../language";
import { homePath } from "../shareLink";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  loading: boolean;
}

let placesFile: Promise<Searchable[]> | null = null;
/** Read once, when someone uses the box. A failed read can be tried again. */
function loadPlaces(): Promise<Searchable[]> {
  placesFile ??= fetch("/suggestions.json").then((response) => {
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<PackedSuggestions>;
  }).then((packed) => searchable(unpackSuggestions(packed)));
  placesFile.catch(() => { placesFile = null; });
  return placesFile;
}

/** One place in the list: its name, then what tells it apart from others. */
function Place({ item, arabic }: { item: Suggestion; /** Names are in the script being typed. */ arabic: boolean }) {
  const pick = ([english, inArabic]: [string, string]) => (arabic ? inArabic : english);
  const { known, part, within } = item;
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ink-100"><bdi>{pick([item.name, item.arabicName])}</bdi>{known && <span className="text-ink-400"> · <bdi>{pick(known)}</bdi></span>}</span>
        {(part || within) && <span className="block truncate text-xs text-ink-500">{part && <><bdi>{pick(part)}</bdi>{within && " · "}</>}{within && <bdi>{pick(within)}</bdi>}</span>}
      </span>
      <span className="shrink-0 text-xs text-ink-500">{item.kind === "area" ? t("Area") : t("Building")}</span>
    </>
  );
}

/** `initialPlaces` and `startOpen` are for tests. */
export function SearchBox({ value, onChange, onSubmit, loading, initialPlaces = null, startOpen = false }: Props & { initialPlaces?: Searchable[] | null; startOpen?: boolean }) {
  const language = useLanguage();
  const [places, setPlaces] = useState(initialPlaces);
  const [open, setOpen] = useState(startOpen);
  const [active, setActive] = useState(-1);
  const found = useMemo(() => (open && places ? suggest(places, value) : null), [open, places, value]);
  const items = found?.items ?? [];
  // Without the file the box works as before, only without the list.
  const load = () => { if (!places) loadPlaces().then(setPlaces, () => {}); };
  const close = () => { setOpen(false); setActive(-1); };
  const pick = (item: Suggestion) => {
    const next = withPlace(value, found!.from, item);
    onChange(next.text);
    close();
    if (next.complete) onSubmit(next.text);
  };
  const inputRef = useRef<HTMLInputElement>(null);
  // From the fullest to the shortest. The box shows the first that fits, so none is cut off.
  const hints = [t("Search prices, rents, areas or buildings, e.g. 2-bed in JVC"), t("Search prices, rents or areas, e.g. 2-bed in JVC"), t("Search homes, e.g. 2-bed in JVC"), t("e.g. 2-bed in JVC")];
  const [fits, setFits] = useState(hints.length - 1);
  const all = hints.join("\n");

  useEffect(() => {
    const input = inputRef.current;
    const pen = document.createElement("canvas").getContext("2d");
    if (!input || !pen) return;
    const measure = () => {
      const style = getComputedStyle(input);
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const first = all.split("\n").findIndex((hint) => pen.measureText(hint).width <= room);
      setFits(first === -1 ? all.split("\n").length - 1 : first);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(input);
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [all]);

  // Press "/" anywhere to jump to the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form
      role="search"
      // The address and the box's name let a question be sent before the page's code has loaded.
      action={homePath(language)}
      onSubmit={(e) => {
        e.preventDefault();
        close();
        if (value.trim().length < 3) inputRef.current?.focus();
        else onSubmit(value);
      }}
      className="relative flex items-center print:hidden rounded-2xl border border-line/15 bg-night-850 p-2 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition focus-within:border-gulf-400 focus-within:ring-3 focus-within:ring-gulf-400/20"
    >
      <label htmlFor="question" className="sr-only">{t("Ask about Dubai property prices and rents")}</label>
      <Search className="ms-3 size-5 shrink-0 text-ink-500" aria-hidden />
      <input
        ref={inputRef}
        id="question"
        name="q"
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={items.length > 0}
        aria-controls="question-places"
        aria-activedescendant={items[active] ? `question-place-${active}` : undefined}
        onFocus={load}
        onBlur={close}
        onChange={(e) => { load(); onChange(e.target.value); setOpen(true); setActive(-1); }}
        onKeyDown={(e) => {
          // Enter that finishes a word in a keyboard with its own list isn't meant for this one.
          if (e.nativeEvent.isComposing || items.length === 0) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            // One step past either end is the text typed, with nothing picked.
            setActive((at) => (e.key === "ArrowDown" ? (at + 1 >= items.length ? -1 : at + 1) : at < 0 ? items.length - 1 : at - 1));
          } else if (e.key === "Enter" && items[active]) { e.preventDefault(); pick(items[active]!); }
          else if (e.key === "Escape") { e.preventDefault(); close(); }
        }}
        maxLength={300}
        autoComplete="off"
        dir={value ? "auto" : undefined}
        placeholder={hints[fits]}
        className="min-w-0 flex-1 scroll-mt-32 bg-transparent px-3 py-3.5 text-base text-ink-100 placeholder:text-ink-500 focus:outline-none sm:text-lg"
      />
      <kbd className="me-2 hidden rounded-md border border-line/10 px-1.5 py-0.5 text-[11px] text-ink-500 md:inline">/</kbd>
      <button
        type="submit"
        disabled={loading}
        className="focus-ring inline-flex shrink-0 items-center gap-2 rounded-xl bg-gold-400 px-4 py-3 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:px-6"
      >
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />}
        <span className="hidden sm:inline">{loading ? t("Checking") : t("Search")}</span>
        <span className="sr-only sm:hidden">{loading ? t("Checking") : t("Search")}</span>
      </button>
      {items.length > 0 && (
        <ul id="question-places" role="listbox" aria-label={t("Matching places")} className="absolute inset-x-0 top-full z-20 mt-2 max-h-[min(26rem,55dvh)] overflow-y-auto rounded-2xl border border-line/15 bg-night-850 py-1.5 text-start shadow-xl">
          {items.map((item, index) => (
            // A press must not take the cursor out of the box, or the list would close first.
            <li key={`${item.kind}|${item.ask}`} id={`question-place-${index}`} role="option" aria-selected={index === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(item)} onMouseEnter={() => setActive(index)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 px-5 py-2 text-sm ${index === active ? "bg-gulf-400/10" : ""}`}>
              <Place item={item} arabic={hasArabic(value)} />
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
