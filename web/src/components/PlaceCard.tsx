import type { PlaceCardText } from "../placeCard";
import { getLanguage, t } from "../language";
import { CARD_COLORS } from "../shareCard";
import { Skyline } from "./Skyline";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** Styles for the preview picture, which is drawn on a page of its own (data/drawCards.ts). */
export const CARD_CSS = `
* { box-sizing: border-box; margin: 0; }
body { width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; overflow: hidden; }
.card { position: relative; width: ${CARD_WIDTH}px; height: ${CARD_HEIGHT}px; padding: 56px 72px 48px; display: flex; flex-direction: column; overflow: hidden; color: #f7f3ec;
  font-family: "Inter", "IBM Plex Sans Arabic"; font-variant-numeric: tabular-nums; background: radial-gradient(900px 620px at 92% 0%, #12382f 0%, transparent 70%), #070b16; }
.card[dir="rtl"] { font-family: "IBM Plex Sans Arabic", "Inter"; background: radial-gradient(900px 620px at 8% 0%, #12382f 0%, transparent 70%), #070b16; }
.display { font-family: "Plus Jakarta Sans", "IBM Plex Sans Arabic"; }
[dir="rtl"] .display { font-family: "IBM Plex Sans Arabic", "Plus Jakarta Sans"; }
.sky { position: absolute; inset: auto 0 0 0; width: 100%; height: 190px; opacity: 0.4; }
.brand { position: relative; display: flex; align-items: center; gap: 16px; font-size: 27px; font-weight: 700; }
.mark { width: 48px; height: 48px; border-radius: 12px; background: #0f766e; display: grid; place-items: center; }
.site { margin-inline-start: auto; color: #3fd3bd; font: 600 25px "Inter"; }
.title { position: relative; margin-top: 38px; height: 178px; display: flex; flex-direction: column; justify-content: center; }
/* Or a two-line name would squash the line under it. */
.title > * { flex-shrink: 0; }
.name { font-size: 92px; line-height: 1.08; font-weight: 800; letter-spacing: -0.03em; text-wrap: balance; }
[dir="rtl"] .name { font-weight: 700; letter-spacing: 0; line-height: 1.25; }
.under { margin-top: 10px; font-size: 32px; line-height: 42px; font-weight: 500; color: #b7c0d4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.home { position: relative; margin-top: 26px; font-size: 29px; line-height: 36px; font-weight: 600; color: #cbb47b; }
.home::first-letter { text-transform: uppercase; }
.figures { position: relative; margin-top: 14px; display: flex; gap: 20px; }
.figure { flex: 1; padding: 18px 26px 20px; border-radius: 20px; border: 2px solid rgba(255, 255, 255, 0.14); background: rgba(10, 17, 32, 0.88); }
.label { font-size: 23px; line-height: 30px; color: #aab3c8; white-space: nowrap; }
.value { margin-top: 4px; font-size: 50px; line-height: 60px; font-weight: 800; letter-spacing: -0.02em; white-space: nowrap; }
[dir="rtl"] .value { font-weight: 700; letter-spacing: 0; line-height: 66px; margin-top: 0; }
[dir="rtl"] .title { margin-top: 30px; }
[dir="rtl"] .home { margin-top: 20px; }
/* Room for the tails of letters such as ي. */
[dir="rtl"] .under { margin-top: 22px; }
.foot { position: relative; margin-top: auto; font-size: 23px; line-height: 30px; font-weight: 500; color: #c3cbdc; }
`;

export function PlaceCard({ card }: { card: PlaceCardText }) {
  const sky = CARD_COLORS.dark;
  return (
    <div className="card" dir={getLanguage() === "ar" ? "rtl" : "ltr"} lang={getLanguage()}>
      <Skyline className="sky" colors={{ top: sky.skyTop, bottom: sky.skyBottom, edge: sky.skyEdge, light: sky.skyLight, glow: "transparent" }} />
      <div className="brand">
        <span className="mark"><svg width="30" height="30" viewBox="0 0 24 24" fill="#f7f3ec"><path d="M12 2.5 3 9.6V21h6.2v-6.2h5.6V21H21V9.6z" /></svg></span>
        <span className="display">{t("Dubai Sold Prices")}</span>
        <span className="site"><bdi dir="ltr">dubai.thealik.com</bdi></span>
      </div>
      <div className="title">
        <h1 className="name display"><bdi>{card.name}</bdi></h1>
        {card.under && <p className="under"><bdi>{card.under}</bdi></p>}
      </div>
      <p className="home">{card.home}</p>
      <div className="figures">
        {card.figures.map(({ label, value }) => <div key={label} className="figure"><p className="label">{label}</p><p className="value display">{value}</p></div>)}
      </div>
      <p className="foot">{card.sales} · {card.period} · {t("Dubai Land Department records")}</p>
    </div>
  );
}
