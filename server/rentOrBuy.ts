// The prices and rents the rent-or-buy calculator starts from: homes where both are known.

import { pageMeta } from "./areaData";
import { arabicHomes } from "./arabic/homes";
import { getAreaPages } from "./areaPages";
import { getBuildingPages } from "./buildingPages";
import { MAX_SIZE_RATIO, MIN_SIZE_RATIO, type RentRow } from "./rents";

export interface RentBuyHome {
  /** "apartment-1" */
  id: string;
  type: string;
  home: string;
  /** Median of ready sales, and how many. */
  price: number;
  sales: number;
  /** Median yearly rent on new contracts, and how many. */
  rent: number;
  contracts: number;
  size: number;
  /** The area the rent is for, when the building has too few contracts of its own. */
  rentArea: string | null;
  /** The building's approved service charge, per sq ft a year. Null when it isn't known, and for areas. */
  service: { rate: number; year: number } | null;
}
export interface RentBuyPlace { /** "area:jvc" or "building:princess-tower" */ id: string; name: string; within: string | null; homes: RentBuyHome[] }

const homeId = (row: Pick<RentRow, "type" | "rooms">) => `${row.type}-${row.rooms}`;

/** A row with a yield has enough sales and contracts, of homes alike enough to compare. */
function fromRow(row: RentRow): RentBuyHome[] {
  if (row.yield === null || !row.new.rent || !row.new.psf || !row.sales.price) return [];
  return [{ id: homeId(row), type: row.type, home: row.home, price: row.sales.price, sales: row.sales.count, rent: row.new.rent, contracts: row.new.count, size: Math.round(row.new.rent / row.new.psf / 10) * 10, rentArea: null, service: null }];
}

interface Named extends Omit<RentBuyPlace, "name" | "within"> { name: string; arabicName: string; within: string | null; arabicWithin: string | null; arabicRentArea: string | null }

async function build(): Promise<Named[]> {
  const [areas, buildings] = await Promise.all([getAreaPages(), getBuildingPages()]);
  const areaHomes = new Map(areas.map((page) => [page.slug, (page.rent?.rows ?? []).flatMap(fromRow)]));
  const places: Named[] = areas.map((page) => ({ id: `area:${page.slug}`, name: page.name, arabicName: page.arabicName, within: page.fullName, arabicWithin: null, arabicRentArea: null, homes: areaHomes.get(page.slug)! }));
  for (const page of buildings) {
    const own = (page.rent?.rows ?? []).flatMap(fromRow);
    // Without its own rents, the area's stand in, if homes there cost about the same.
    const borrowed = page.homes.flatMap((home) => {
      const id = homeId(home);
      const area = page.areaPage && areaHomes.get(page.areaPage.slug)?.find((item) => item.id === id);
      const price = home.ready.median;
      if (!area || price === null || own.some((item) => item.id === id)) return [];
      const ratio = price / area.price;
      return ratio >= MIN_SIZE_RATIO && ratio <= MAX_SIZE_RATIO ? [{ ...area, price, sales: home.ready.count, rentArea: page.areaName }] : [];
    });
    places.push({ id: `building:${page.slug}`, name: page.name, arabicName: page.arabicName, within: page.areaName, arabicWithin: page.arabicAreaName, arabicRentArea: page.arabicAreaName, homes: [...own, ...borrowed].map((home) => ({ ...home, service: page.service?.type === home.type ? { rate: page.service.rate, year: page.service.year } : null })) });
  }
  return places.filter((place) => place.homes.length > 0).map((place) => ({ ...place, homes: [...place.homes].sort((a, b) => b.sales - a.sales) }));
}

let built: Promise<Named[]> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker. */
const getPlaces = () => (built ??= build().catch((err: unknown) => {
  built = null;
  throw err;
}));

/** The home the calculator opens with for a place, or null when it doesn't know the place. */
export const rentBuyHome = async (id: string): Promise<string | null> => (await getPlaces()).find((place) => place.id === id)?.homes[0]?.id ?? null;

export async function rentBuyData(language: "en" | "ar") {
  const arabic = language === "ar";
  const calculator: RentBuyPlace[] = (await getPlaces()).map(({ id, name, arabicName, within, arabicWithin, arabicRentArea, homes }) => ({
    id, name: arabic ? arabicName : name, within: arabic ? arabicWithin : within,
    homes: arabic ? homes.map((home) => ({ ...home, home: arabicHomes(home.home, false) ?? home.home, rentArea: home.rentArea && arabicRentArea })) : homes,
  }));
  return { meta: await pageMeta(), calculator };
}
