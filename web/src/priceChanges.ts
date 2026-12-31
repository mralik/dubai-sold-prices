// What the page of yearly price changes shows. The figures come from server/changeRanking.ts.

import type { ChangePlace, ChangeRanking } from "../../server/changeRanking";
import type { Status, StatusChange } from "../../server/priceChange";

export interface ChangeChoice { /** Such as "apartment:1". */ home: string; status: Status }

/** #home=villa-3&status=off-plan. Anything else opens ready 1-bed apartments. */
export function readChangeChoice(hash: string, homes: ChangeRanking["homes"]): ChangeChoice {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const asked = params.get("home")?.replace("-", ":");
  return { home: (homes.find((home) => home.key === asked) ?? homes.find((home) => home.key === "apartment:1") ?? homes[0])?.key ?? "", status: params.get("status") === "off-plan" ? "off-plan" : "ready" };
}

export const changeHash = ({ home, status }: ChangeChoice): string => {
  const parts = [home !== "apartment:1" && `home=${home.replace(":", "-")}`, status === "off-plan" && "status=off-plan"].filter(Boolean);
  return parts.length ? `#${parts.join("&")}` : "";
};

export interface RankedPlace { place: ChangePlace; change: StatusChange }

/** The places with a figure for this home and status, highest first. */
export const rankChanges = (places: ChangePlace[], { home, status }: ChangeChoice): RankedPlace[] =>
  places.flatMap((place) => { const change = place.homes[home]?.[status]; return change ? [{ place, change }] : []; })
    .sort((a, b) => b.change.change - a.change.change || b.change.sales - a.change.sales);

/** Within this many percent, a price is about the same, as on the map. */
export const SAME = 2;
export const countChanges = (rows: RankedPlace[]) => ({
  up: rows.filter(({ change }) => change.change >= SAME).length,
  down: rows.filter(({ change }) => change.change <= -SAME).length,
  same: rows.filter(({ change }) => Math.abs(change.change) < SAME).length,
});
