// The part of Dubai the area map shows, and where a place lies on it.
// North is up. One map unit is about 57 metres.

export const FRAME = { west: 54.93, east: 55.5, south: 24.83, north: 25.375 };
const KM_PER_LAT = 110.77;
const KM_PER_LON = 111.32 * Math.cos((25.1 * Math.PI) / 180);

export const MAP_WIDTH = 1000;
const UNITS_PER_KM = MAP_WIDTH / ((FRAME.east - FRAME.west) * KM_PER_LON);
export const MAP_HEIGHT = Math.round((FRAME.north - FRAME.south) * KM_PER_LAT * UNITS_PER_KM);

export type Point = [x: number, y: number];

export const toMap = (lat: number, lon: number): Point => [(lon - FRAME.west) * KM_PER_LON * UNITS_PER_KM, (FRAME.north - lat) * KM_PER_LAT * UNITS_PER_KM];
export const onMap = (lat: number, lon: number): boolean => lat > FRAME.south && lat < FRAME.north && lon > FRAME.west && lon < FRAME.east;

/** How much of the map an area page shows around its area. */
export const SPOT_VIEW = { width: 640, height: 400 };
/** The background picture of that map (data/mapPictures.ts). It reaches past the frame, so a place at the edge can still be in the middle. */
export const PICTURE = { x: -SPOT_VIEW.width / 2, y: -SPOT_VIEW.height / 2, width: MAP_WIDTH + SPOT_VIEW.width, height: MAP_HEIGHT + SPOT_VIEW.height };
