import { ArrowRight, ChevronDown, List, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { AreaMap, MapFigures, MapPlace } from "../../../server/areaMap";
import { MAP_HEIGHT, MAP_WIDTH } from "../../../server/mapFrame";
import type { PageMeta } from "../api";
import { areaPath, mapPath, priceChangesPath } from "../areaRoute";
import { dirhams, monthLong, num, perSqft, salesCount, signedPercent } from "../format";
import { chartText, getLanguage, t } from "../language";
import { bandOf, fitLabels, limitsFor, radiusFor, salesBehind, spread, type MapMetric } from "../mapLayout";
import { AreaShell, Crumbs } from "./AreaView";

const METRICS: { key: MapMetric; label: () => string }[] = [{ key: "readyPsf", label: () => t("Ready price per sq ft") }, { key: "offPlanPsf", label: () => t("Off-plan price per sq ft") }, { key: "rent", label: () => t("Rent") }, { key: "yield", label: () => t("Yield") }, { key: "change", label: () => t("Price change") }];
/** Names that fit in half the width of a phone. */
const SHORT: Record<string, () => string> = {
  readyPsf: () => t("Ready / sq ft"), offPlanPsf: () => t("Off-plan / sq ft"),
  "apartment:studio": () => t("Studio apt."), "apartment:1": () => t("1-bed apt."), "apartment:2": () => t("2-bed apt."), "apartment:3": () => t("3-bed apt."),
  "villa:3": () => t("3-bed villa"), "villa:4": () => t("4-bed villa"),
};
const MAX_ZOOM = 6;
const FIRST_ROWS = 10;
/** A tap this close to a circle, in pixels, counts as a tap on it. */
const REACH = 22;
/** The zoom buttons, which names keep clear of. In pixels. */
const BUTTONS = { left: 0, right: 56, top: 0, bottom: 100 };
/** Room for the page header and the tapped circle's label. In pixels. */
const BELOW_HEADER = 120;
const OSM_LINK = "font-medium text-ink-300 underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400";

const show = (value: number | null, metric: MapMetric): string => (value === null ? "–" : metric === "change" ? signedPercent(value) : metric === "yield" ? `${value.toFixed(1)}%` : metric === "readyPsf" || metric === "offPlanPsf" ? perSqft(value) : dirhams(value));
const short = (value: number, metric: MapMetric): string => (metric === "change" ? signedPercent(value, 0) : metric === "yield" ? `${value}%` : num(value));
/** Rises and falls have two colours that meet in grey. The rest run from light to dark. */
const colour = (band: number, metric: MapMetric): string => `var(--map-${metric === "change" ? "change-" : ""}${band})`;

interface View { x: number; y: number; zoom: number }
const WHOLE: View = { x: 0, y: 0, zoom: 1 };
const within = ({ x, y, zoom }: View): View => ({ zoom, x: Math.min(Math.max(x, 0), MAP_WIDTH - MAP_WIDTH / zoom), y: Math.min(Math.max(y, 0), MAP_HEIGHT - MAP_HEIGHT / zoom) });
/** Zooms while the given map point stays where it is on screen. */
const zoomAt = (view: View, to: number, x: number, y: number): View => {
  const zoom = Math.min(Math.max(to, 1), MAX_ZOOM);
  return within({ zoom, x: x - ((x - view.x) * view.zoom) / zoom, y: y - ((y - view.y) * view.zoom) / zoom });
};

function Choice({ label, options, value, onChange }: { label: string; options: { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return (
    <>
    {/* Phones: a menu, which leaves the room to the map. */}
    <label className="relative block min-w-0 sm:hidden">
      <span className="text-xs font-medium text-ink-400">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="focus-ring mt-1 block min-h-11 w-full cursor-pointer appearance-none truncate rounded-xl border border-line/15 bg-night-850 py-2 ps-2.5 pe-6 text-base text-ink-100">
        {options.map((option) => <option key={option.key} value={option.key}>{SHORT[option.key]?.() ?? option.label}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute end-1.5 bottom-3.5 size-4 text-ink-500" aria-hidden />
    </label>
    <div role="group" aria-label={label} className="hidden flex-wrap gap-2 sm:flex">
      {options.map((option) => (
        <button key={option.key} type="button" aria-pressed={option.key === value} onClick={() => onChange(option.key)}
          className={`focus-ring tap rounded-full border px-3.5 py-1.5 text-sm transition first-letter:uppercase ${option.key === value ? "border-gulf-400/50 bg-gulf-400/15 font-semibold text-gulf-300" : "border-line/10 bg-line/[0.03] text-ink-300 hover:border-gulf-400/40 hover:text-gulf-300"}`}>
          {option.label}
        </button>
      ))}
    </div>
    </>
  );
}

const salesBehindText = (count: number, metric: MapMetric): string =>
  metric === "readyPsf" || metric === "yield" ? t("Ready sales: {count}", { count: num(count) }) : metric === "offPlanPsf" ? t("Off-plan sales: {count}", { count: num(count) }) : salesCount(count);

function Legend({ limits, metric, home }: { limits: number[]; metric: MapMetric; home: string }) {
  const title = metric === "readyPsf" ? t("Ready, AED per sq ft, {home}", { home }) : metric === "offPlanPsf" ? t("Off-plan, AED per sq ft, {home}", { home }) : metric === "rent" ? t("AED a year, {home}", { home }) : metric === "change" ? t("Price change in a year, {home}", { home }) : t("Gross yield, {home}", { home });
  const range = (text: string) => <bdi dir="ltr">{text}</bdi>;
  const rows: [number, ReactNode][] = limits.length === 0 ? [] : [
    [bandOf(-Infinity, limits), t("Under {value}", { value: short(limits[0]!, metric) })],
    ...limits.slice(1).map((limit, i): [number, ReactNode] => [bandOf(limits[i]!, limits), metric === "change" ? t("{from} to {to}", { from: short(limits[i]!, metric), to: short(limit, metric) }) : range(`${short(limits[i]!, metric)}–${short(limit, metric)}`)]),
    [bandOf(limits.at(-1)!, limits), t("{value} or more", { value: short(limits.at(-1)!, metric) })],
  ];
  return (
    <div>
      <h2 className="text-sm font-semibold text-ink-100">{title}</h2>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-ink-300 tabular-nums lg:grid-cols-1">
        {rows.map(([band, text]) => <li key={band} className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ background: colour(band, metric) }} aria-hidden />{text}</li>)}
        <li className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-full border border-dashed border-ink-500" aria-hidden />{t("Too few to show")}</li>
      </ul>
      <p className="mt-2 text-xs leading-relaxed text-ink-500">{metric === "readyPsf" || metric === "yield" ? t("A larger circle means more ready sales of this home.") : metric === "offPlanPsf" ? t("A larger circle means more off-plan sales of this home.") : t("A larger circle means more sales of this home.")}</p>
    </div>
  );
}

function Details({ place, home, metric, changes }: { place: MapPlace | null; home: { key: string; label: string }; metric: MapMetric; changes: boolean }) {
  if (!place) return <p className="text-sm leading-relaxed text-ink-400">{t("Point at a circle, or tap it, to see its figures.")}</p>;
  const figures = place.homes[home.key];
  return (
    <div>
      <h2 className="text-lg font-bold text-ink-100">{place.name}</h2>
      {place.subtitle && <p className="text-xs text-ink-500 first-letter:uppercase">{place.subtitle}</p>}
      <p className="mt-1 text-xs text-ink-400 first-letter:uppercase">{home.label}{figures && <> · {salesBehindText(salesBehind(figures, metric), metric)}</>}</p>
      {figures ? (
        <dl className="mt-3 space-y-1.5 text-sm">
          {([["readyPsf", t("Ready price per sq ft")], ["offPlanPsf", t("Off-plan price per sq ft")], ["rent", t("New rent a year")], ["yield", t("Gross yield")], ...(changes ? [["change", t("Price change in a year")] as const] : [])] as const).map(([key, label]) => (
            <div key={key} className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-400">{label}</dt>
              <dd className={`whitespace-nowrap tabular-nums ${key === metric ? "font-bold text-ink-100" : "text-ink-300"}`}>{show(figures[key], key)}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="mt-3 text-sm text-ink-400">{t("Fewer than 10 sales of this home here.")}</p>}
      {metric === "change" && figures && <p className="mt-3 text-xs leading-relaxed text-ink-500">{figures.compared
        ? <>{t("Compares {now} with {before} a year earlier.", { now: salesCount(figures.compared.sales), before: salesCount(figures.compared.before) })} {t("Projects compared: {count}.", { count: figures.compared.projects })}</>
        : t("Too few similar sales in both years to give a reliable change.")}</p>}
      {place.inside.length > 0 && <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Also counts {places}, shown separately.", { places: place.inside.join(getLanguage() === "ar" ? "، " : ", ") })}</p>}
      {place.near && <p className="mt-3 text-xs leading-relaxed text-ink-500">{t("Placed near the middle of its larger area. Its exact position isn't in OpenStreetMap.")}</p>}
      <a href={areaPath(place.slug, getLanguage())} className="focus-ring mt-4 inline-flex items-center gap-2 rounded-xl bg-gulf-300 px-4 py-2 text-sm font-semibold text-night-850 hover:opacity-90">{t("Open the page")}<ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden /></a>
    </div>
  );
}

export function AreaMapView({ map, meta }: { map: AreaMap; meta: PageMeta | null }) {
  const language = getLanguage();
  const changes = useMemo(() => map.places.some((place) => Object.values(place.homes).some((figures) => figures.change !== null)), [map]);
  const [metric, setMetric] = useState<MapMetric>("readyPsf");
  const [homeKey, setHomeKey] = useState(() => (map.homes.find((home) => home.key === "apartment:1") ?? map.homes[0])?.key ?? "");
  const [view, setView] = useState(WHOLE);
  const [active, setActive] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The ready-made page is drawn before the screen size is known.
  const [width, setWidth] = useState(680);
  const svg = useRef<SVGSVGElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef({ moved: false, mouse: true });
  const details = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth || 680));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const home = map.homes.find((item) => item.key === homeKey) ?? { key: "", label: "" };
  const valueOf = (figures: MapFigures | undefined) => figures?.[metric] ?? null;
  // Circles and the list count the sales behind the figure shown.
  const salesOf = (home: MapFigures | undefined) => salesBehind(home, metric);
  const shown = map.places.flatMap((place) => { const value = valueOf(place.homes[homeKey]); return value === null ? [] : [{ place, value, sales: salesOf(place.homes[homeKey]) }]; }).sort((a, b) => b.value - a.value || b.sales - a.sales);
  const sameAs = (place: MapPlace) => place.homes[homeKey]?.sameAs?.[metric];
  // Every place keeps its circle, but the same records are ranked once.
  const ranked = shown.filter(({ place }) => !sameAs(place));
  const repeats = shown.filter(({ place }) => sameAs(place));
  const limits = limitsFor(shown.map((row) => row.value), metric);

  // Circles and names are laid out in screen pixels, so they keep their size when zoomed.
  const scale = (width / MAP_WIDTH) * view.zoom;
  const { dots, labels } = useMemo(() => {
    const most = Math.max(...map.places.map((place) => salesOf(place.homes[homeKey])));
    const largest = Math.min(26, Math.max(15, width / 26)) * Math.min(1.4, 1 + (view.zoom - 1) * 0.12);
    const sized = map.places.map((place) => ({ place, name: place.name, known: place.known, value: place.homes[homeKey]?.[metric] ?? null, sales: salesOf(place.homes[homeKey]), x: place.x * scale, y: place.y * scale, r: 0 }))
      .map((dot) => ({ ...dot, skip: dot.value === null, r: dot.value === null ? 3.5 : radiusFor(dot.sales, most, largest) }))
      // Large circles first, so small ones are drawn on top and stay reachable.
      .sort((a, b) => b.r - a.r);
    const spreadOut = spread(sized);
    return { dots: spreadOut, labels: fitLabels(spreadOut, MAP_WIDTH * scale, MAP_HEIGHT * scale, 11, Math.round(8 + (width / 60) * view.zoom), view.zoom === 1 ? [BUTTONS] : []) };
  }, [map, homeKey, metric, scale, width, view.zoom]);

  const activeDot = dots.find((dot) => dot.place.slug === active);
  const px = 1 / scale;

  /** The screen point in map units. */
  const mapPoint = (event: { clientX: number; clientY: number }, from = view) => {
    const box = svg.current!.getBoundingClientRect();
    return { x: from.x + ((event.clientX - box.left) / box.width) * (MAP_WIDTH / from.zoom), y: from.y + ((event.clientY - box.top) / box.height) * (MAP_HEIGHT / from.zoom) };
  };
  const nearest = (event: { clientX: number; clientY: number }) => {
    const at = mapPoint(event);
    let best: { slug: string; gap: number } | null = null;
    for (const dot of dots) {
      const off = Math.hypot(dot.x - at.x * scale, dot.y - at.y * scale);
      // Inside a circle, the closest centre wins. Outside, the closest edge.
      const gap = off <= dot.r ? off / dot.r - 1 : off - dot.r;
      if (gap <= REACH && (!best || gap < best.gap)) best = { slug: dot.place.slug, gap };
    }
    return best?.slug ?? null;
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (fingers.current.size === 0) press.current = { moved: false, mouse: event.pointerType === "mouse" };
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) { if (event.pointerType === "mouse") setActive(nearest(event) ?? active); return; }
    const now = { x: event.clientX, y: event.clientY };
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    if (!press.current.moved && !other && Math.hypot(now.x - before.x, now.y - before.y) < 5) return;
    press.current.moved = true;
    if (view.zoom > 1 || other) svg.current?.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, now);
    if (other) {
      const factor = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(Math.hypot(before.x - other.x, before.y - other.y), 1);
      const middle = { clientX: (now.x + other.x) / 2, clientY: (now.y + other.y) / 2 };
      setView((old) => { const at = mapPoint(middle, old); return zoomAt(old, old.zoom * factor, at.x, at.y); });
    } else {
      const perPixel = MAP_WIDTH / svg.current!.clientWidth;
      setView((old) => within({ ...old, x: old.x - ((now.x - before.x) * perPixel) / old.zoom, y: old.y - ((now.y - before.y) * perPixel) / old.zoom }));
    }
  };
  const onPointerEnd = (event: PointerEvent<SVGSVGElement>) => { fingers.current.delete(event.pointerId); };

  /** After a tap, scrolls just enough to show the figures below the map, while the tapped point stays in view. */
  const showDetails = (tapped: number) => requestAnimationFrame(() => {
    const hidden = (details.current?.getBoundingClientRect().bottom ?? 0) + 12 - window.innerHeight;
    const by = Math.min(hidden, tapped - BELOW_HEADER);
    if (by > 0) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  const zoomBy = (factor: number) => setView((old) => zoomAt(old, old.zoom * factor, old.x + MAP_WIDTH / old.zoom / 2, old.y + MAP_HEIGHT / old.zoom / 2));
  const tool = "focus-ring tap grid size-9 place-items-center rounded-lg border border-line/10 bg-night-850 text-ink-300 shadow-sm hover:text-gulf-300 disabled:opacity-40";
  const rows = all ? ranked : ranked.slice(0, FIRST_ROWS);
  const without = map.places.length - shown.length;
  const metricLabel = METRICS.find((item) => item.key === metric)!.label();

  return (
    <AreaShell path={mapPath} meta={meta}>
      <Crumbs name={t("Map")} />
      <div>
        <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-balance text-ink-100 sm:text-5xl">{t("Dubai prices, rents and yields on a map")}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-300">
          {meta ? t("The same kind of home, compared across Dubai. Sales from {from} to {to}.", { from: monthLong(meta.dataFrom), to: monthLong(meta.dataTo) }) : t("The same kind of home, compared across Dubai.")}
        </p>
      </div>
      <div className="grid grid-cols-[1.27fr_1fr] gap-2 sm:block sm:space-y-3">
        <Choice label={t("What to show")} options={METRICS.filter((item) => item.key !== "change" || changes).map((item) => ({ key: item.key, label: item.label() }))} value={metric} onChange={(key) => setMetric(key as MapMetric)} />
        <Choice label={t("Kind of home")} options={map.homes} value={homeKey} onChange={setHomeKey} />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <section className="card relative overflow-hidden" aria-label={t("Map")} dir="ltr">
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.y} ${MAP_WIDTH / view.zoom} ${MAP_HEIGHT / view.zoom}`}
            style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}`, touchAction: view.zoom > 1 ? "none" : "pan-y", background: "var(--map-sea)" }}
            className={`block w-full select-none ${view.zoom > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
            onPointerLeave={(event) => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) onPointerEnd(event); }}
            onDragStart={(event) => event.preventDefault()}
            onClick={(event) => {
              // Enter on a focused circle arrives as a click with no press before it.
              if (event.detail === 0) return;
              const { moved, mouse } = press.current;
              const slug = moved ? null : nearest(event);
              // A mouse has already shown the figures, so a click opens the page. A tap shows them first.
              if (mouse && slug && (event.metaKey || event.ctrlKey || event.shiftKey)) return;
              event.preventDefault();
              if (mouse && slug) window.location.assign(areaPath(slug, language));
              else if (!moved) {
                setActive(slug);
                if (slug) showDetails(event.clientY);
              }
            }}
          >
            <path d={map.shapes.land} fillRule="evenodd" fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={0.8 * px} />
            <path d={map.shapes.roads} fill="none" stroke="var(--map-road)" strokeWidth={1.4 * px} strokeLinejoin="round" />
            {dots.map((dot) => {
              const on = dot.place.slug === active;
              return (
                <a key={dot.place.slug} href={areaPath(dot.place.slug, language)} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setActive(dot.place.slug); }} className="cursor-pointer outline-none"
                  aria-label={`${dot.name}: ${dot.value === null ? t("Too few to show") : `${metricLabel} ${show(dot.value, metric)}`}`}>
                  <circle cx={dot.x * px} cy={dot.y * px} r={dot.r * px}
                    fill={dot.value === null ? "var(--map-land)" : colour(bandOf(dot.value, limits), metric)}
                    stroke={on ? "var(--ink-100)" : dot.value === null ? "var(--ink-500)" : "var(--map-land)"} strokeWidth={(on ? 2.5 : dot.value === null ? 1 : 1.5) * px} strokeDasharray={dot.value === null && !on ? `${2 * px} ${1.5 * px}` : undefined} />
                </a>
              );
            })}
            <g className="pointer-events-none" fontSize={11 * px} fontWeight={600} fill="var(--ink-100)" stroke="var(--map-land)" strokeWidth={3 * px} strokeLinejoin="round" paintOrder="stroke" aria-hidden>
              {labels.filter((label) => dots[label.index] !== activeDot).map((label) => <text key={dots[label.index]!.place.slug} x={label.x * px} y={label.y * px} textAnchor={label.anchor} dominantBaseline="central">{chartText(dots[label.index]!.name)}</text>)}
            </g>
            {activeDot && (() => {
              const text = activeDot.value === null ? activeDot.name : `${activeDot.name} · ${show(activeDot.value, metric)}`;
              const size = 12.5, w = text.length * size * (language === "ar" ? 0.44 : 0.56) + 18, h = 26;
              const x = Math.min(Math.max(activeDot.x - w / 2, view.x * scale + 4), (view.x + MAP_WIDTH / view.zoom) * scale - w - 4);
              const above = activeDot.y - activeDot.r - h - 7;
              const y = above < view.y * scale + 4 ? activeDot.y + activeDot.r + 7 : above;
              return (
                <g className="pointer-events-none" aria-hidden>
                  <rect x={x * px} y={y * px} width={w * px} height={h * px} rx={7 * px} fill="var(--ink-100)" />
                  <text x={(x + w / 2) * px} y={(y + h / 2) * px} fontSize={size * px} fontWeight={600} fill="var(--night-850)" textAnchor="middle" dominantBaseline="central">{chartText(text)}</text>
                </g>
              );
            })()}
          </svg>
          <div className="absolute top-3 left-3 flex flex-col gap-1.5">
            <button type="button" className={tool} onClick={() => zoomBy(1.8)} disabled={view.zoom >= MAX_ZOOM} aria-label={t("Zoom in")} title={t("Zoom in")}><Plus className="size-4" aria-hidden /></button>
            <button type="button" className={tool} onClick={() => zoomBy(1 / 1.8)} disabled={view.zoom <= 1} aria-label={t("Zoom out")} title={t("Zoom out")}><Minus className="size-4" aria-hidden /></button>
            {view.zoom > 1 && <button type="button" className={tool} onClick={() => setView(WHOLE)} aria-label={t("Show the whole map")} title={t("Show the whole map")}><RotateCcw className="size-4" aria-hidden /></button>}
          </div>
          <p className="absolute right-0 bottom-0 rounded-tl-lg bg-night-850/85 px-2 py-1 text-[11px] text-ink-400" dir="auto">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" lang="en" className={OSM_LINK}>OpenStreetMap contributors</a></p>
        </section>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
          <section ref={details} className="card px-5 py-5 lg:min-h-60" aria-label={t("Chosen place")} aria-live="polite"><Details place={activeDot?.place ?? null} home={home} metric={metric} changes={changes} /></section>
          <section className="card px-5 py-5"><Legend limits={limits} metric={metric} home={home.label} /></section>
        </div>
      </div>
      <section className="card px-5 py-5 sm:px-7" aria-labelledby="ranked-heading">
        <h2 id="ranked-heading" className="flex items-center gap-2 section-title"><List className="size-4 text-ink-500" aria-hidden />{t("{metric}, highest first: {home}", { metric: metricLabel, home: home.label })}</h2>
        <ol className="mt-3 divide-y divide-line/[0.06]">
          {rows.map(({ place, value, sales }, i) => (
            <li key={place.slug}>
              <a href={areaPath(place.slug, language)} onMouseEnter={() => setActive(place.slug)} className="focus-ring grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-lg py-2.5 text-sm hover:bg-line/[0.03] sm:grid-cols-[1.75rem_minmax(0,1fr)_10rem_auto]">
                <span className="text-xs text-ink-500 tabular-nums">{i + 1}</span>
                <span className="truncate font-medium text-ink-100">{place.name}</span>
                <span className="hidden text-ink-400 tabular-nums sm:block">{salesBehindText(sales, metric)}</span>
                <span className="font-semibold whitespace-nowrap text-ink-100 tabular-nums">{show(value, metric)}</span>
              </a>
            </li>
          ))}
        </ol>
        {ranked.length > FIRST_ROWS && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring mt-3 rounded text-sm font-semibold text-gulf-300 hover:text-gulf-400">{all ? t("Show fewer") : t("Show all {count}", { count: ranked.length })}</button>}
        <div className="mt-4 space-y-1.5 border-t border-line/[0.06] pt-3 text-xs leading-relaxed text-ink-500">
          <p>{t("Each circle marks roughly where a place is, not its boundary. Circles that would cover each other are moved slightly apart.")}</p>
          <p>{t("Medians, from at least 10 sales or contracts.")} {t("Ready and off-plan prices are kept apart, because off-plan homes often cost more per sq ft. Rent is what new contracts cost a year.")} {t("Yield is the gross rental yield of ready homes, before charges, empty months, fees and tax.")}</p>
          {changes && <p>{t("Price change is in price per sq ft, from the 12 months before to the latest 12. Each project is compared only with itself, ready and off-plan apart, so a change in which buildings sold doesn't count. New launches have no earlier price to compare. Figures that could be off by more than 5 points are left out. It describes past sales and isn't a forecast.")} <a href={priceChangesPath(language)} className={OSM_LINK}>{t("See yearly price changes by area")}</a></p>}
          {repeats.length > 0 && <p>{t("Listed once, as the same records are behind this figure for both places:")} {repeats.map(({ place }, i) => <span key={place.slug}>{i > 0 && " · "}<bdi>{sameAs(place)}</bdi> = <a href={areaPath(place.slug, language)} className={OSM_LINK}><bdi>{place.name}</bdi></a></span>)}</p>}
          {without > 0 && <p>{t("Places with too few to show: {count}.", { count: without })}</p>}
          {map.missing.length > 0 && <p>{t("Not on the map yet:")} {map.missing.map((place, i) => <span key={place.slug}>{i > 0 && " · "}<a href={areaPath(place.slug, language)} className={OSM_LINK}>{place.name}</a></span>)}</p>}
        </div>
      </section>
    </AreaShell>
  );
}
