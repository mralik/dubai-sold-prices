// What the office and shop pages add from the other official lists: approved service charges, and off-plan
// sales in projects that aren't finished yet. The rules are those of the homes (serviceCharges.ts and
// homesOnTheWay.ts), with the budgets and sales of each kind. data/homesOnTheWay.ts writes the file.

import { COMMERCIAL_KINDS, type CommercialKind, type CommercialSale } from "./commercial";
import { buildCompletions, buildHomesOnTheWay, projectInArea, type CityCompletions, type HomesOnTheWay, type ProjectRegister } from "./homesOnTheWay";
import type { ServiceCharges } from "./serviceCharges";

/** What the list of service charges calls each kind. */
export const CHARGE_USAGE = { office: "Offices", shop: "Retail" } as const satisfies Record<CommercialKind, string>;
/** Fewer unfinished projects than this don't describe an area. */
export const MIN_WAITING_PROJECTS = 3;

/** data/processed/commercialExtras.json */
export interface CommercialExtras {
  /** The last month of the sales it was made with. */
  to: string;
  /** Null without a list of charges. */
  charges: Record<CommercialKind, ServiceCharges | null>;
  waiting: Record<CommercialKind, HomesOnTheWay>;
  /** All of Dubai. Null without a project register. */
  completions: Record<CommercialKind, CityCompletions | null>;
}

export function buildCommercialExtras(sales: CommercialSale[], { to, register, charges }: { to: string; /** By name and area (projectInArea). */ register: ProjectRegister | null; charges: CommercialExtras["charges"] }): CommercialExtras {
  const result: CommercialExtras = { to, charges, waiting: { office: {}, shop: {} }, completions: { office: null, shop: null } };
  for (const kind of COMMERCIAL_KINDS) {
    // Every recent project is in the register. One that isn't, such as Polaris from 2009, has probably stopped.
    const own = sales.filter((sale) => sale.kind === kind && !sale.leftOut && register?.projects.has(projectInArea(sale)));
    result.waiting[kind] = Object.fromEntries(Object.entries(buildHomesOnTheWay(own, new Map(), to, () => null, register, projectInArea)).filter(([, { projects }]) => projects >= MIN_WAITING_PROJECTS));
    // That function splits homes by kind. Here everything is one kind, so only its total is used.
    result.completions[kind] = buildCompletions(own.map((sale) => ({ ...sale, property_type: "apartment" as const })), new Map(), to, register, projectInArea)?.all ?? null;
  }
  return result;
}
