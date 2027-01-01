// What each office and shop page needs: its figures, and the coverage shown in the header and footer.

import { existsSync, readFileSync } from "node:fs";
import { pageMeta } from "./areaData";
import { getAreaPages } from "./areaPages";
import { COMMERCIAL_KINDS, KIND_SLUGS, kindOf, type CommercialFile, type CommercialKind, type KindSlug } from "./commercial";
import type { CommercialExtras } from "./commercialExtras";
import { ALL_AREAS, arabicCommercialArea, arabicCommercialOverview, buildCommercial, type Commercial, type CommercialAreaRow } from "./commercialPages";
import { sampleCommercial, sampleExtras } from "./commercialSample";
import { DATA_INFO } from "./dataMode";
import type { SalesFile } from "./saleRows";

type Language = "en" | "ar";

function load(): CommercialFile {
  if (DATA_INFO.sampleData) return sampleCommercial();
  const file = new URL("../data/processed/commercial.json", import.meta.url);
  if (!existsSync(file)) throw new Error("data/processed/commercial.json is missing. Run npm run data:commercial.");
  const data = JSON.parse(readFileSync(file, "utf8")) as CommercialFile;
  if (data.from !== DATA_INFO.from || data.to !== DATA_INFO.to) throw new Error(`The office and shop sales cover ${data.from} to ${data.to}, but the homes cover ${DATA_INFO.from} to ${DATA_INFO.to}. Run npm run data:commercial.`);
  return data;
}

/** Without the file there are simply no charges or unfinished projects. One made with other months would be wrong. */
function loadExtras(): CommercialExtras | null {
  if (DATA_INFO.sampleData) return sampleExtras();
  const file = new URL("../data/processed/commercialExtras.json", import.meta.url);
  if (!existsSync(file)) return null;
  const data = JSON.parse(readFileSync(file, "utf8")) as CommercialExtras;
  if (data.to !== DATA_INFO.to) throw new Error(`The service charges and projects of offices and shops were made with sales up to ${data.to}, not ${DATA_INFO.to}. Run npm run data:rents.`);
  return data;
}

let built: Promise<Commercial> | null = null;
/** Built once, then kept. Not for the Cloudflare Worker: it reads a file. */
export const getCommercial = (): Promise<Commercial> => (built ??= getAreaPages().then((pages) =>
  buildCommercial(load(), new Map(pages.map(({ kind, place, slug, name, arabicName, fullName }) => [`${kind}:${place}`, { slug, name, arabicName, fullName }])), loadExtras())).catch((err: unknown) => {
  built = null;
  throw err;
}));

/** One kind on the first page: a few figures and its busiest areas. */
export interface CommercialSummary { kind: CommercialKind; sales: number; offPlan: number; value: number; readyPsf: number | null; offPlanPsf: number | null; readyPrice: number | null; pages: number; areas: Pick<CommercialAreaRow, "slug" | "name" | "arabicName" | "sales">[] }
/** The areas on the first page, for each kind. */
const MAX_AREAS = 6;

/** /commercial */
export async function commercialData(language: Language) {
  const { overview, pages, period } = await getCommercial();
  const summaries = COMMERCIAL_KINDS.map((kind): CommercialSummary => {
    const figures = language === "ar" ? arabicCommercialOverview(overview[kind]) : overview[kind];
    return {
      kind, sales: figures.sales, offPlan: figures.offPlan.count, value: figures.value, readyPsf: figures.ready.psf?.median ?? null, offPlanPsf: figures.offPlan.psf?.median ?? null, readyPrice: figures.ready.price?.median ?? null, pages: pages[kind].length,
      areas: figures.areas.filter(({ slug }) => slug).slice(0, MAX_AREAS).map(({ slug, name, arabicName, sales }) => ({ slug, name, arabicName, sales })),
    };
  });
  return { meta: await pageMeta(), commercialHome: { period, summaries } };
}

/** /commercial/offices, or an area's page inside it. Null when there's no such page. */
export async function commercialKindData(kindSlug: string, slug: string | null, language: Language) {
  const kind = kindOf(kindSlug);
  if (!kind) return null;
  const { overview, pages } = await getCommercial();
  if (slug === null) return { meta: await pageMeta(), commercialKind: language === "ar" ? arabicCommercialOverview(overview[kind]) : overview[kind] };
  const page = pages[kind].find((item) => item.slug === slug);
  return page ? { meta: await pageMeta(), commercialArea: language === "ar" ? arabicCommercialArea(page) : page } : null;
}

/** The addresses below /commercial that have a page: "offices", "offices/business-bay". */
export async function commercialSlugs(): Promise<string[]> {
  const { pages } = await getCommercial();
  return COMMERCIAL_KINDS.flatMap((kind) => [KIND_SLUGS[kind], ...pages[kind].map((page) => `${KIND_SLUGS[kind]}/${page.slug}`)]);
}

/** The file of one place, read by the page of sales: "commercial-offices-business-bay". */
export const recordName = (kind: KindSlug, place: string): string => `commercial-${kind}-${place}`;

/** Every file of sales, by name. */
export async function commercialRecords(): Promise<Map<string, SalesFile>> {
  const { files } = await getCommercial();
  return new Map(COMMERCIAL_KINDS.flatMap((kind) => [...files[kind]].map(([place, file]) => [recordName(KIND_SLUGS[kind], place), file] as const)));
}

/** For a page of homes: whether the same place has pages of offices and shops. */
export async function commercialPagesAt(key: string): Promise<KindSlug[]> {
  const { pages } = await getCommercial();
  return COMMERCIAL_KINDS.filter((kind) => pages[kind].some((page) => page.key === key)).map((kind) => KIND_SLUGS[kind]);
}

export { ALL_AREAS };
