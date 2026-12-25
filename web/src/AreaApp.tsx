// The area pages, the list of areas and the map. On the live site the figures are already
// in the page (data/cfPages.tsx). Locally they come from the API.

import { useEffect, useState } from "react";
import type { AreaMap } from "../../server/areaMap";
import type { AreaListRow, AreaPage } from "../../server/areaPages";
import { readJson, type PageMeta } from "./api";
import { metaFor } from "./areaMeta";
import type { AreaRoute } from "./areaRoute";
import { AreaMapView } from "./components/AreaMapView";
import { AreaListView } from "./components/AreaListView";
import { AreaShell, AreaView, Crumbs } from "./components/AreaView";
import { ErrorState } from "./components/States";

export type AreaData = { meta: PageMeta } & ({ page: AreaPage } | { rows: AreaListRow[] } | { map: AreaMap });

/** The figures written into the page, if there are any. */
export function embeddedAreaData(): AreaData | null {
  const text = document.getElementById("area-data")?.textContent;
  return text ? JSON.parse(text) as AreaData : null;
}

export function AreaContent({ data }: { data: AreaData }) {
  if ("map" in data) return <AreaMapView map={data.map} meta={data.meta} />;
  return "page" in data ? <AreaView page={data.page} meta={data.meta} /> : <AreaListView rows={data.rows} meta={data.meta} />;
}

export default function AreaApp({ route, initial }: { route: AreaRoute; initial: AreaData | null }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) return;
    fetch(`/api/areas${route.slug ? `/${route.slug}` : ""}?lang=${route.language}`).then((response) => readJson<AreaData>(response)).then(setData).catch((reason: Error) => setError(reason.message));
  }, [initial, route]);

  useEffect(() => {
    if (data) document.title = metaFor(data).title;
  }, [data]);

  if (data) return <AreaContent data={data} />;
  return <AreaShell slug={route.slug} meta={null}><Crumbs />{error ? <ErrorState message={error} /> : <div className="card h-96 animate-pulse bg-line/[0.03]" />}</AreaShell>;
}
