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
