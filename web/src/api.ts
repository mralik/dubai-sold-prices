import type { AskResult } from "../../server/ask";
import { hasFilters, type Filters } from "../../server/filters";
import { passHumanCheck, setHumanCheckKey } from "./humanCheck";
import { getLanguage, isArabic, t } from "./language";

export type { AskResult };

export interface Meta {
  areas: string[];
  dataFrom: string;
  dataTo: string;
  /** First year of the yearly price history, if there is one. */
  historyFrom?: string | null;
  /** Months covered by the rent contracts, if there are any. */
  rents?: { from: string; windowFrom: string; windowTo: string } | null;
  latestTransactionDate: string;
  dataSourceLabel: string;
  dataAttribution: string;
  totalSales: number;
  /** The site's usual reader. A single answer can also be "assisted": see PlannerMode in server/ask.ts. */
  planner: "claude" | "demo";
  model: string | null;
  examples: string[];
  /** The same questions in Arabic. */
  arabicExamples?: string[];
  sampleData: boolean;
  /** The area pages, most sales first. `places` are the areas and communities each one covers. */
  areaPages?: { slug: string; name: string; arabicName: string; wellKnown: boolean; places: string[]; /** Its point on the home page's small map, with the sales and median price per sq ft of 1-bed apartments. */ spot?: { x: number; y: number; sales: number; psf: number } | null }[];
  /** Cloudflare Turnstile site key, when the server asks visitors to prove they're human. */
  turnstileSiteKey?: string | null;
}

/** What the header and footer show. */
export type PageMeta = Omit<Meta, "areas" | "examples" | "arabicExamples" | "areaPages">;

export async function readJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(t(data?.error ?? "The server didn't respond. Is the API running?"));
  return data;
}

export interface SnapshotPlace {
  name: string;
  subtitle: string | null;
  officialName: string;
  kind: "area" | "community";
  sales: number;
  medianPrice: number | null;
  sparkline: number[];
  question: string;
}

export interface SnapshotChange {
  name: string;
  subtitle: string | null;
  officialName: string;
  kind: "area" | "community";
  changePct: number;
  recentMedianPsf: number;
  priorMedianPsf: number;
  recentSales: number;
  priorSales: number;
  segmentsUsed: number;
  coveragePct: number;
  propertyType: string;
  rooms: string;
  registration: string;
  question: string;
}

export interface SnapshotLaunch {
  name: string;
  detail: string;
  sales: number;
  question: string;
  propertyType: string;
  rooms: string;
  registration: string;
}

export interface Snapshot {
  sampleData: boolean;
  month: string;
  monthLabel: string;
  sparklineMonths: string[];
  periods: { latest: { from: string; to: string }; recent: { from: string; to: string }; prior: { from: string; to: string } };
  busiest: SnapshotPlace[];
  rising: SnapshotChange[];
  falling: SnapshotChange[];
  launches: SnapshotLaunch[];
  registration: {
    offPlan: number;
    ready: number;
    offPlanShare: number;
    readyShare: number;
    offPlanQuestion: string;
    readyQuestion: string;
  };
}

export const getMeta = () =>
  fetch("/api/meta").then((r) => readJson<Meta>(r)).then((meta) => {
    setHumanCheckKey(meta.turnstileSiteKey);
    return meta;
  });

export const getSnapshot = (signal?: AbortSignal) => fetch(isArabic() ? "/api/snapshot?lang=ar" : "/api/snapshot", { signal }).then((r) => readJson<Snapshot>(r));

export async function askQuestion(question: string, filters: Filters = {}, signal?: AbortSignal): Promise<AskResult> {
  const post = () =>
    fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, language: getLanguage(), ...(hasFilters(filters) ? { filters } : {}) }),
      signal,
    });
  let response = await post();
  // The public demo asks for a quick human check before the first question.
  if (response.status === 401) {
    const data = (await response.clone().json().catch(() => null)) as { needsHumanCheck?: boolean } | null;
    if (data?.needsHumanCheck) {
      await passHumanCheck();
      response = await post();
    }
  }
  return readJson<AskResult>(response);
}
