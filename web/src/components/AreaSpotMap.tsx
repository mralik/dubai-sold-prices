import { PICTURE, SPOT_VIEW } from "../../../server/mapFrame";
import type { AreaSpot } from "../../../server/areaSpot";
import { mapPath } from "../areaRoute";
import { chartText, getLanguage, t } from "../language";

const { width, height } = SPOT_VIEW;

/** A small map of where the area lies in Dubai. It opens the full map. */
export function AreaSpotMap({ spot, name }: { spot: AreaSpot; name: string }) {
  const [left, top] = [spot.x - width / 2, spot.y - height / 2];
  // The background is one picture for all areas, so the browser downloads it once. A percentage places it by the part left over.
  const background = {
    backgroundSize: `${(PICTURE.width / width) * 100}% ${(PICTURE.height / height) * 100}%`,
    backgroundPosition: `${((left - PICTURE.x) / (PICTURE.width - width)) * 100}% ${((top - PICTURE.y) / (PICTURE.height - height)) * 100}%`,
  };
  return (
    <div className="group relative h-36 w-full shrink-0 overflow-hidden rounded-2xl border border-line/10 md:h-auto md:w-72 md:self-start lg:w-88">
      {/* On phones the map is a strip across its middle. */}
      <div className="area-spot aspect-[16/10] w-full max-md:absolute max-md:top-1/2 max-md:-translate-y-1/2" style={background}>
        <svg viewBox={`0 0 ${width} ${height}`} className="block size-full" direction="ltr" aria-hidden>
          <g fontSize={19} fontWeight={500} fill="var(--ink-400)" stroke="var(--map-land)" strokeWidth={5} strokeLinejoin="round" paintOrder="stroke">
            {spot.near.map((place) => (
              <g key={place.name}>
                <circle cx={place.x - left} cy={place.y - top} r={4.5} fill="var(--ink-500)" stroke="none" />
                <text x={place.x - left} y={place.y - top - 12} textAnchor="middle">{chartText(place.name)}</text>
              </g>
            ))}
          </g>
          <circle cx={width / 2} cy={height / 2} r={32} fill="var(--gulf-400)" opacity={0.18} />
          <circle cx={width / 2} cy={height / 2} r={12} fill="var(--gulf-300)" stroke="var(--map-land)" strokeWidth={4} />
          <text x={width / 2} y={height / 2 - 22} textAnchor="middle" fontSize={23} fontWeight={700} fill="var(--ink-100)" stroke="var(--map-land)" strokeWidth={5} strokeLinejoin="round" paintOrder="stroke">{chartText(name)}</text>
        </svg>
      </div>
      {/* The link covers the whole map. */}
      <a href={mapPath(getLanguage())} className="focus-ring absolute inset-0 rounded-2xl"><span className="sr-only">{t("{place} on the map of Dubai. Open the price map", { place: name })}</span></a>
      <p className="absolute end-0 bottom-0 rounded-ss-lg bg-night-850/85 px-2 py-0.5 text-[10px] text-ink-400" dir="ltr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" lang="en" className="focus-ring rounded hover:text-gulf-300">OpenStreetMap</a></p>
    </div>
  );
}
