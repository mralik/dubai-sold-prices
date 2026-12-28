// The yield once a building's service charge is paid. Repairs, empty months, other fees and
// tax still aren't in it, so it's never called a net yield.

import type { ServiceCharge } from "../../server/serviceCharges";
import type { RentRow } from "../../server/rents";

export type ChargeFor = ServiceCharge & { /** The kind of home the charge is for. */ type: string };

/** In percent. Null without a gross yield, or when the charge is for another kind of home. */
export function yieldAfterCharges(row: Pick<RentRow, "type" | "yield" | "new" | "sales">, service: ChargeFor | null | undefined): number | null {
  const { rent, psf } = row.new;
  if (!service || service.type !== row.type || row.yield === null || !rent || !psf || !row.sales.price) return null;
  // Rent per sq ft gives the size of the homes rented, so the charge is for the same homes as the rent.
  return (rent - (rent / psf) * service.rate) / row.sales.price * 100;
}
