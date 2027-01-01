// Made-up office and shop sales for the sample site and the tests. Nothing here is real.

import { buildCommercialExtras, type CommercialExtras } from "./commercialExtras";
import { COMMERCIAL_KINDS, packCommercial, unpackCommercial, type CommercialFile, type CommercialKind, type CommercialSale } from "./commercial";
import { buildingKey } from "./buildings";
import { findLeftOut } from "./commercialLeftOut";
import { projectInArea } from "./homesOnTheWay";
import { DATA_END, DATA_START, monthsBetween, rng } from "./sampleData";

/** The areas are those of the sample homes. Sales a month of each kind, and the made-up price per sq ft. The last area is too quiet for a page. */
const PLACES = [
  { area: "Business Bay", master: "Business Bay", office: 5, shop: 1.5, psf: 2000 },
  { area: "Jumeirah Lake Towers", master: "Jumeirah Lake Towers", office: 3, shop: 1, psf: 1700 },
  { area: "Jumeirah Village Circle", master: "Jumeirah Village Circle", office: 1.5, shop: 2, psf: 1800 },
  { area: "Al Barsha", master: "Al Barsha", office: 0.4, shop: 0.4, psf: 1000 },
];
const SIZES: Record<CommercialKind, [number, number]> = { office: [450, 2600], shop: [350, 2200] };

export function sampleCommercial(seed = 11): CommercialFile {
  const rand = rng(seed);
  const sales: Omit<CommercialSale, "leftOut">[] = [];
  monthsBetween(DATA_START, DATA_END).forEach((month, monthIndex) => {
    for (const place of PLACES) for (const kind of COMMERCIAL_KINDS) {
      for (let count = Math.floor(place[kind] + rand()); count > 0; count--) {
        const offPlan = rand() < 0.4, tower = 1 + Math.floor(rand() * 4), [small, large] = SIZES[kind];
        const size = Math.round(small + rand() * (large - small));
        const psf = place.psf * 1.008 ** monthIndex * (offPlan ? 1.3 : 1) * (kind === "shop" ? 1.2 : 1) * (0.8 + rand() * 0.4);
        const price = Math.round((psf * size) / 1000) * 1000;
        const name = `Sample ${place.area.split(" ").at(-1)} ${kind === "office" ? "Office Tower" : "Plaza"} ${offPlan ? tower + 4 : tower}`;
        sales.push({
          transaction_id: `C-${String(sales.length + 1).padStart(5, "0")}`, instance_date: `${month}-${String(1 + Math.floor(rand() * 28)).padStart(2, "0")}`, kind,
          area_name_en: place.area, master_project: place.master, project_name: name, building_name: name, registration: offPlan ? "off-plan" : "ready",
          size_sqft: size, price_aed: price, price_per_sqft: Math.round((price / size) * 100) / 100,
        });
      }
    }
  });
  // One sale of a small part of an office, so the sample also shows what isn't counted.
  sales.push({ ...sales.find((sale) => sale.kind === "office")!, transaction_id: "C-PART", size_sqft: 60, price_aed: 120_000, price_per_sqft: 2000 });
  const leftOut = findLeftOut(sales, DATA_START);
  return packCommercial({ from: DATA_START, to: DATA_END, historyFrom: DATA_START.slice(0, 4), arabic: {}, sales: sales.map((sale) => ({ ...sale, leftOut: leftOut.get(sale.transaction_id) ?? null })) });
}

/** Made-up charges for two of every three finished buildings, and a made-up register of the others. */
export function sampleExtras(): CommercialExtras {
  const sales = unpackCommercial(sampleCommercial());
  const projects = (kind: CommercialKind, registration: CommercialSale["registration"]) => [...new Map(sales.filter((sale) => sale.kind === kind && sale.registration === registration).map((sale) => [sale.project_name, sale])).values()].sort((a, b) => a.project_name.localeCompare(b.project_name));
  const charges = (kind: CommercialKind) => ({ asOf: `${DATA_END}-15`, buildings: Object.fromEntries(projects(kind, "ready").flatMap((sale, i) => (i % 3 === 2 ? [] : [[buildingKey(sale.project_name, sale.area_name_en), { rate: 14 + (i % 7) * 1.5, year: Number(DATA_END.slice(0, 4)),
    ...(i % 3 ? {} : { earlier: [1, 2, 3].map((back) => ({ year: Number(DATA_END.slice(0, 4)) - back, rate: 14 + (i % 7) * 1.5 - back / 4 })), changed: [Number(DATA_END.slice(0, 4))] }) }]]))) });
  const waiting = COMMERCIAL_KINDS.flatMap((kind) => projects(kind, "off-plan"));
  const register = { asOf: `${DATA_END}-15`, projects: new Map(waiting.map((sale, i) => [projectInArea(sale), { state: "building" as const, progress: (i * 17) % 90, planned: `${Number(DATA_END.slice(0, 4)) + (i % 4)}-09-30` }])) };
  return buildCommercialExtras(sales, { to: DATA_END, register, charges: { office: charges("office"), shop: charges("shop") } });
}
