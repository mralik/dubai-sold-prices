// The small map on the home page: a picture of 1-bed prices across Dubai that opens the full map.
// It loads on its own, because the coastline is the largest part.

import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { MAP_HEIGHT, MAP_WIDTH } from "../../../server/mapFrame";
import shapes from "../../../server/mapShapes.json";
import type { Meta } from "../api";
import { mapPath } from "../areaRoute";
import { chartText, t, useLanguage } from "../language";
import { BANDS, bandOf, fitLabels, limitsFor, radiusFor, spread } from "../mapLayout";

/** Laid out at this width, then scaled to the screen. */
const WIDTH = 400;
const SCALE = WIDTH / MAP_WIDTH;
const HEIGHT = Math.round(MAP_HEIGHT * SCALE);
const LABELS = 9;
const FONT = 11;

export default function HomeMap({ areas }: { areas: NonNullable<Meta["areaPages"]> }) {
  const language = useLanguage();
  const { dots, labels, limits } = useMemo(() => {
    const placed = areas.flatMap(({ spot, slug, name, arabicName, wellKnown }) => (spot ? [{ ...spot, slug, name: language === "ar" ? arabicName : name, known: wellKnown }] : []));
    const most = Math.max(...placed.map((place) => place.sales));
    const sized = placed.map((place) => ({ ...place, x: place.x * SCALE, y: place.y * SCALE, r: radiusFor(place.sales, most, 17) * 0.9 })).sort((a, b) => b.r - a.r);
    const dots = spread(sized, 12);
    // Arabic letters are narrower, so an Arabic name needs less room than its length suggests.
    return { dots, limits: limitsFor(placed.map((place) => place.psf), "readyPsf"), labels: fitLabels(language === "ar" ? dots.map((dot) => ({ ...dot, name: dot.name.slice(0, Math.ceil(dot.name.length * 0.78)) })) : dots, WIDTH, HEIGHT, FONT, LABELS) };
  }, [areas, language]);

  return (
    <section className="card group relative overflow-hidden transition hover:border-gulf-400/40" aria-labelledby="home-map-heading">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full" style={{ background: "var(--map-sea)" }} direction="ltr" aria-hidden>
        <g transform={`scale(${SCALE})`}>
          <path d={shapes.land} fillRule="evenodd" fill="var(--map-land)" stroke="var(--map-coast)" strokeWidth={2} />
          <path d={shapes.roads} fill="none" stroke="var(--map-road)" strokeWidth={3} strokeLinejoin="round" />
        </g>
        {dots.map((dot) => <circle key={dot.slug} cx={dot.x} cy={dot.y} r={dot.r} fill={`var(--map-${bandOf(dot.psf, limits)})`} stroke="var(--map-land)" strokeWidth={1.2} />)}
        <g fontSize={FONT} fontWeight={600} fill="var(--ink-100)" stroke="var(--map-land)" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">
          {labels.map((label) => <text key={dots[label.index]!.slug} x={label.x} y={label.y} textAnchor={label.anchor} dominantBaseline="central">{chartText(dots[label.index]!.name)}</text>)}
        </g>
      </svg>
      <p className="absolute end-0 top-0 z-10 rounded-es-lg bg-night-850/85 px-2 py-1 text-[10px] text-ink-400" dir="ltr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" lang="en" className="focus-ring rounded underline decoration-gold-400/40 underline-offset-2 hover:text-gold-400">OpenStreetMap contributors</a></p>
      <div className="flex items-center justify-between gap-3 border-t border-line/[0.06] px-4 py-3">
        <div className="min-w-0">
          <h2 id="home-map-heading" className="text-sm font-semibold text-ink-100">{t("Ready 1-bed price per sq ft across Dubai")}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-400">
            {t("Lower")}{Array.from({ length: BANDS }, (_, i) => <span key={i} className="size-2.5 shrink-0 rounded-full" style={{ background: `var(--map-${i + 1})` }} aria-hidden />)}{t("Higher")}
          </p>
        </div>
        {/* The link covers the whole card. */}
        <a href={mapPath(language)} className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-lg text-sm font-semibold text-gulf-300 after:absolute after:inset-0 group-hover:text-gulf-400">{t("Open the map")}<ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden /></a>
      </div>
    </section>
  );
}
