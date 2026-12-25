import type { CSSProperties } from "react";
import type { AreaSummary } from "../../../server/aggregate";
import { LOW_SAMPLE_WARNING } from "../../../server/thresholds";
import type { AskResult } from "../api";
import { aed, dirhams, num, perSqft, salesCount } from "../format";
import { isArabic, t } from "../language";
import { APP_NAME, CARD_COLORS, cardFilters, cardPeriod, cardPlaceName, cardPlaces, cardSourceLines, comparisonCallout, showLowSample, trendSeries, type CardColors } from "../shareCard";
import { budgetPrice, fitText, shareOf } from "../budget";
import { askedPrice, cheaperShare, checkFigure, checkVerdict } from "../priceCheck";
import { PriceDial } from "./PriceDial";
import { Skyline } from "./Skyline";

const DISPLAY_FONT = '"Plus Jakarta Sans", Inter, "IBM Plex Sans Arabic", sans-serif';

export type CardVariant = "square" | "story";

function Star({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path d="M32 8l5.2 14.8L52 28l-14.8 5.2L32 48l-5.2-14.8L12 28l14.8-5.2z" fill="none" stroke={color} strokeWidth="1.6" />
    </svg>
  );
}

function Trend({ series, colors, height, labels }: { series: { key: string; values: (number | null)[] }[]; colors: CardColors; height: number; labels: string[] }) {
  const width = 920;
  const palette = [colors.gold, colors.gulf];
  const flat = series.flatMap((item) => item.values.filter((value): value is number => value !== null));
  if (flat.length < 2) return null;
  const legend = series.map((item, index) => item.key === "value" ? "" : (labels[index] ?? item.key)).filter(Boolean);
  const min = Math.min(...flat);
  const max = Math.max(...flat);
  const span = max - min || 1;
  return (
    <div>
      {legend.length > 1 && (
        <div style={{ display: "flex", gap: 20, marginBottom: 8 }}>
          {legend.map((name, index) => (
            <span key={name} style={{ display: "inline-flex", alignItems: "center", gap: 8, color: palette[index % palette.length], fontSize: 18, fontWeight: 700 }}>{name}</span>
          ))}
        </div>
      )}
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t("Trend over the selected months")}>
      {series.map((item, seriesIndex) => {
        const parts: string[][] = [];
        let current: string[] = [];
        item.values.forEach((value, index) => {
          if (value === null) {
            if (current.length) parts.push(current);
            current = [];
            return;
          }
          const x = item.values.length === 1 ? width / 2 : (index / (item.values.length - 1)) * (width - 8) + 4;
          const y = height - 16 - ((value - min) / span) * (height - 28);
          current.push(`${x},${y}`);
        });
        if (current.length) parts.push(current);
        const color = palette[seriesIndex % palette.length]!;
        return (
          <g key={item.key}>
            {parts.filter((part) => part.length >= 2).map((part) => (
              <polyline key={part.join("|")} fill="none" stroke={color} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" points={part.join(" ")} />
            ))}
          </g>
        );
      })}
    </svg>
    </div>
  );
}

function Stat({ label, value, colors, align = "start" }: { label: string; value: string; colors: CardColors; align?: "start" | "end" }) {
  return (
    <div style={{ textAlign: align }}>
      <p style={{ margin: 0, fontSize: 18, letterSpacing: "0.16em", textTransform: "uppercase", color: colors.muted }}>{label}</p>
      <p style={{ margin: "8px 0 0", fontSize: 32, fontWeight: 700, color: colors.ink, fontFamily: DISPLAY_FONT }}>{value}</p>
    </div>
  );
}

function middleHalf(area: Pick<AreaSummary, "priceP25" | "priceP75" | "psfP25" | "psfP75">, metric: AskResult["plan"]["metric"]): string {
  if (metric === "median_price_per_sqft") {
    if (area.psfP25 === null || area.psfP75 === null) return "–";
    return `${dirhams(area.psfP25)} – ${perSqft(area.psfP75)}`;
  }
  if (area.priceP25 === null || area.priceP75 === null) return "–";
  return `${aed(area.priceP25)} – ${aed(area.priceP75)}`;
}

function PlaceColumn({ area, colors, metric }: { area: AreaSummary; colors: CardColors; metric: AskResult["plan"]["metric"] }) {
  const psf = metric === "median_price_per_sqft";
  return (
    <div style={{ minWidth: 0 }}>
      <p style={{ margin: 0, fontSize: 40, fontWeight: 800, lineHeight: 1.05, color: colors.ink, fontFamily: DISPLAY_FONT }}>{cardPlaceName(area.area)}</p>
      <p data-median-price={psf ? area.medianPricePerSqft ?? "" : area.medianPrice ?? ""} style={{ margin: "18px 0 0", whiteSpace: "nowrap", fontSize: isArabic() ? (psf ? 40 : 46) : 64, fontWeight: 800, letterSpacing: "-0.04em", color: colors.ink, fontFamily: DISPLAY_FONT }}>{psf ? perSqft(area.medianPricePerSqft) : aed(area.medianPrice)}</p>
      <p style={{ margin: "16px 0 0", fontSize: 15, letterSpacing: "0.14em", textTransform: "uppercase", color: colors.muted }}>{t("Middle half")}</p>
      <p style={{ margin: "4px 0 0", fontSize: 20, color: colors.ink, whiteSpace: "nowrap" }}>{middleHalf(area, metric)}</p>
      <p data-sales-count={area.count} style={{ margin: "6px 0 0", fontSize: 20, color: colors.soft }}>{salesCount(area.count)}</p>
    </div>
  );
}

/** The asking-price dial, in place of the median. */
function PriceCheckBlock({ check, story, colors }: { check: NonNullable<AskResult["priceCheck"]>; story: boolean; colors: CardColors }) {
  return (
    <div style={{ marginTop: story ? 72 : 36, display: "flex", flexDirection: story ? "column" : "row", alignItems: "center", gap: story ? 56 : 48 }}>
      <div style={{ width: story ? 760 : 430, flexShrink: 0 }}>
        <PriceDial percent={check.main.lowerPct} label={cheaperShare(check)} colors={{ usual: colors.gulf, outside: colors.dial, needle: colors.ink }} />
        <div dir="ltr" style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 20, color: colors.muted }}><span>{t("Lower")}</span><span>{t("Higher")}</span></div>
      </div>
      <div style={{ width: story ? "100%" : undefined, flex: story ? undefined : 1, minWidth: 0, textAlign: story ? "center" : "start" }}>
        <p style={{ margin: 0, fontSize: 18, letterSpacing: "0.16em", textTransform: "uppercase", color: colors.gold }}>{t("Asking price")}</p>
        <p data-asking-price={check.price} style={{ margin: "10px 0 0", whiteSpace: "nowrap", fontSize: story ? 104 : askedPrice(check).length > 11 ? 50 : 70, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1, fontFamily: DISPLAY_FONT }}>{askedPrice(check)}</p>
        <p style={{ margin: "22px 0 0", fontSize: story ? 46 : 36, fontWeight: 700, fontFamily: DISPLAY_FONT }}>{checkVerdict(check)}</p>
        <p style={{ margin: "8px 0 0", fontSize: story ? 32 : 26, lineHeight: 1.35, color: colors.soft }}>{cheaperShare(check)}</p>
        <p style={{ margin: "14px 0 0", fontSize: story ? 28 : 22, lineHeight: 1.35, color: colors.muted }}>{t("Median {value}, from {sales}", { value: checkFigure(check, check.main.median), sales: salesCount(check.main.count) })}</p>
      </div>
    </div>
  );
}

/** The first areas of a budget list, in place of the median. */
function BudgetBlock({ budget, story, colors }: { budget: NonNullable<AskResult["budget"]>; story: boolean; colors: CardColors }) {
  const rows = budget.rows.slice(0, story ? 6 : 3);
  return (
    <div style={{ marginTop: story ? 56 : 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 24, fontSize: 18, color: colors.muted }}>
        <span>{t("Sales within the budget")}</span><span>{t("Usual price")}</span>
      </div>
      {rows.map((row) => (
        <div key={row.name} data-budget-row="" style={{ marginTop: story ? 40 : 15 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 24 }}>
            <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: story ? 38 : 30, lineHeight: 1.3, fontWeight: 700, fontFamily: DISPLAY_FONT }}>{row.name}</span>
            <span style={{ flexShrink: 0, whiteSpace: "nowrap", fontSize: story ? 34 : 28, fontWeight: 700, fontFamily: DISPLAY_FONT }}>{aed(row.median)}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 6 }}>
            <div style={{ flex: 1, height: story ? 14 : 10, borderRadius: 8, overflow: "hidden", background: colors.dial }}><div style={{ width: `${row.pct}%`, height: "100%", borderRadius: 8, background: colors.gulf }} /></div>
            <span style={{ flexShrink: 0, width: story ? 470 : 400, textAlign: "end", whiteSpace: "nowrap", fontSize: story ? 26 : 22, color: colors.soft }}><bdi dir="ltr">{shareOf(row)}</bdi> · {fitText(row)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function PriceCard({ result, variant, colors = CARD_COLORS.light }: { result: AskResult; variant: CardVariant; colors?: CardColors }) {
  const story = variant === "story";
  const height = story ? 1920 : 1080;
  const summary = result.summary;
  const list = result.budget?.scope === "city" ? result.budget : null;
  const places = list ? [t("Up to {price}", { price: budgetPrice(list.budget) })] : cardPlaces(result);
  const comparing = result.areas.length === 2;
  const callout = comparing ? comparisonCallout(result) : null;
  const series = trendSeries(result);
  const sources = cardSourceLines(result);
  const placeSize = Math.min(story ? 104 : 84, places.join(" ").length > 28 ? 56 : 92);
  const shell: CSSProperties = {
    width: 1080,
    height,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    position: "relative",
    overflow: "hidden",
    background: colors.bg,
    color: colors.ink,
    fontFamily: 'Inter, "IBM Plex Sans Arabic", sans-serif',
  };

  return (
    <article style={shell} data-card-variant={variant} dir={isArabic() ? "rtl" : "ltr"} lang={isArabic() ? "ar" : "en"} aria-label={t("Shareable price card")}>
      <div aria-hidden style={{ position: "absolute", inset: 0, background: `radial-gradient(700px 420px at 100% 0%, ${colors.gold}22, transparent 60%), radial-gradient(640px 420px at 0% 80%, ${colors.gulf}1f, transparent 62%)` }} />
      <div aria-hidden style={{ position: "absolute", top: story ? 80 : 36, insetInlineEnd: 48, opacity: 0.22 }}><Star size={story ? 220 : 160} color={colors.gold} /></div>
      <div aria-hidden style={{ position: "absolute", bottom: story ? 280 : 210, insetInlineStart: 36, opacity: 0.1 }}><Star size={72} color={colors.gulf} /></div>

      <div style={{ position: "relative", zIndex: 1, flex: 1, minHeight: 0, overflow: "hidden", padding: story ? "96px 76px 0" : "64px 76px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 24 }}>
          <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 12, fontSize: 20, letterSpacing: "0.2em", fontWeight: 700, color: colors.gold }}>
            <Star size={22} color={colors.gold} />
            {t(APP_NAME).toUpperCase()}
          </p>
          <p style={{ margin: 0, fontSize: 26, color: colors.muted }}>{cardPeriod(result)}</p>
        </div>

        <h1 style={{ margin: story ? "72px 0 0" : "40px 0 0", maxWidth: 900, fontSize: placeSize, lineHeight: 0.98, fontWeight: 800, letterSpacing: "-0.035em", fontFamily: DISPLAY_FONT }}>
          {places.join("  ·  ")}
        </h1>
        <p style={{ margin: "18px 0 0", fontSize: 28, color: colors.gulf }}>{cardFilters(result)}</p>
        <div style={{ marginTop: story ? 48 : 32, height: 1, background: colors.line }} />

        {result.priceCheck ? (
          <>
            <PriceCheckBlock check={result.priceCheck} story={story} colors={colors} />
            <p style={{ margin: story ? "56px 0 0" : "26px 0 0", fontSize: story ? 24 : 20, color: colors.muted, textAlign: story ? "center" : "start" }}>{t("Compared with past sales. Not a valuation.")}</p>
          </>
        ) : list ? (
          <>
            <BudgetBlock budget={list} story={story} colors={colors} />
            <p style={{ margin: story ? "52px 0 0" : "24px 0 0", fontSize: story ? 24 : 20, color: colors.muted }}>{t("Past sales in Dubai, not homes for sale now.")}</p>
          </>
        ) : comparing ? (
          <div style={{ marginTop: story ? 64 : 36 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 28, alignItems: "center" }}>
              <PlaceColumn area={result.areas[0]!} colors={colors} metric={result.plan.metric} />
              <div style={{ textAlign: "center", minWidth: 180 }}>
                <p style={{ margin: 0, fontSize: 18, letterSpacing: "0.16em", textTransform: "uppercase", color: colors.muted }}>{t("Difference")}</p>
                <p dir="ltr" style={{ margin: "8px 0 0", fontSize: 72, fontWeight: 800, letterSpacing: "-0.04em", color: colors.gold, fontFamily: DISPLAY_FONT }}>{callout?.pctLabel || "–"}</p>
              </div>
              <PlaceColumn area={result.areas[1]!} colors={colors} metric={result.plan.metric} />
            </div>
            {callout && <p style={{ margin: "28px 0 0", fontSize: 26, lineHeight: 1.35, color: colors.soft }}>{callout.sentence}</p>}
          </div>
        ) : (
          <div style={{ marginTop: story ? 72 : 36 }}>
            <p style={{ margin: 0, fontSize: 18, letterSpacing: "0.18em", textTransform: "uppercase", color: colors.gold }}>{result.plan.metric === "median_price_per_sqft" ? t("Median price per sq ft") : t("Median sale price")}</p>
            <p data-median-price={result.plan.metric === "median_price_per_sqft" ? summary?.medianPricePerSqft ?? "" : summary?.medianPrice ?? ""} style={{ margin: "12px 0 0", fontSize: story ? (isArabic() ? 116 : 148) : isArabic() ? 100 : 112, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 0.95, fontFamily: DISPLAY_FONT }}>{result.plan.metric === "median_price_per_sqft" ? perSqft(summary?.medianPricePerSqft) : aed(summary?.medianPrice)}</p>
            <div style={{ marginTop: story ? 56 : 36, display: "flex", justifyContent: "space-between", gap: 32 }}>
              <Stat label={t("Middle half")} value={summary ? middleHalf(summary, result.plan.metric) : "–"} colors={colors} />
              <Stat label={t("Sales")} value={num(summary?.count)} colors={colors} align="end" />
            </div>
            {summary && <span data-sales-count={summary.count} style={{ display: "none" }}>{num(summary.count)}</span>}
            {result.registrationSplit && (
              <div style={{ marginTop: story ? 36 : 28 }}>
                <p data-split-line="off-plan" style={{ margin: 0, fontSize: 28, lineHeight: 1.35, color: colors.ink }}>{result.registrationSplit.offPlan.line}</p>
                <p data-split-line="ready" style={{ margin: "8px 0 0", fontSize: 28, lineHeight: 1.35, color: colors.ink }}>{result.registrationSplit.ready.line}</p>
              </div>
            )}
          </div>
        )}

        {/* A square comparison card has no room left for the chart, so only the story card shows it. */}
        {series.length > 0 && !result.priceCheck && (story || !comparing) && (
          <div style={{ marginTop: story ? 64 : 28 }}>
            <Trend series={series} colors={colors} height={story ? 220 : 108} labels={places} />
          </div>
        )}

        {showLowSample(result) && (
          <p style={{ margin: story ? "36px 0 0" : "20px 0 0", padding: "14px 18px", borderRadius: 16, background: colors.noteBg, color: colors.soft, fontSize: 22, lineHeight: 1.35 }}>{t(LOW_SAMPLE_WARNING)}</p>
        )}
      </div>

      <div aria-hidden style={{ position: "relative", zIndex: 1, flexShrink: 0, height: story ? 220 : 132, marginTop: -8, opacity: 0.55 }}>
        <Skyline idPrefix={`card-${variant}`} style={{ width: "100%", height: "100%" }} colors={{ top: colors.skyTop, bottom: colors.skyBottom, edge: colors.skyEdge, light: colors.skyLight, glow: colors.skyGlow }} />
      </div>

      <footer style={{ position: "relative", zIndex: 1, flexShrink: 0, padding: "22px 76px 28px", background: colors.bgDeep }}>
        <p style={{ margin: 0, fontSize: 24, fontWeight: 700, fontFamily: DISPLAY_FONT }}>{t(APP_NAME)}</p>
        {sources.map((line) => (
          <p key={line} data-source-line="" style={{ margin: "10px 0 0", fontSize: 20, lineHeight: 1.4, color: colors.soft }}>{line}</p>
        ))}
      </footer>
    </article>
  );
}
