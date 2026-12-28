import { ArrowRight, Loader2, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, useLanguage } from "../language";
import { homePath } from "../shareLink";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  loading: boolean;
}

export function SearchBox({ value, onChange, onSubmit, loading }: Props) {
  const language = useLanguage();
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
        if (value.trim().length < 3) inputRef.current?.focus();
        else onSubmit(value);
      }}
      className="relative flex items-center rounded-2xl border border-line/15 bg-night-850 p-2 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition focus-within:border-gulf-400 focus-within:ring-3 focus-within:ring-gulf-400/20"
    >
      <label htmlFor="question" className="sr-only">{t("Ask about Dubai property sales")}</label>
      <Search className="ms-3 size-5 shrink-0 text-ink-500" aria-hidden />
      <input
        ref={inputRef}
        id="question"
        name="q"
        value={value}
        onChange={(e) => onChange(e.target.value)}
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
    </form>
  );
}
