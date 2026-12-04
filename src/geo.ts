// A point on the map as [longitude, latitude], the order MapLibre and GeoJSON use.
export type LngLat = [number, number];

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

// Straight-line distance over the Earth's surface (the haversine formula).
export function distanceInMeters(from: LngLat, to: LngLat): number {
  const latitudeChange = toRadians(to[1] - from[1]);
  const longitudeChange = toRadians(to[0] - from[0]);
  const a =
    Math.sin(latitudeChange / 2) ** 2 +
    Math.cos(toRadians(from[1])) * Math.cos(toRadians(to[1])) * Math.sin(longitudeChange / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a));
}

const COMPASS_WORDS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

// A compass direction in words.
export function compassWord(bearingDegrees: number): string {
  return COMPASS_WORDS[Math.round(((bearingDegrees % 360) + 360) / 45) % 8];
}

// The point reached by going `meters` from `from` in the compass direction `bearingDegrees` (0 is north, 90 is east).
// Steps in the game are short, so treating the ground as flat is accurate enough.
export function pointInDirection(from: LngLat, bearingDegrees: number, meters: number): LngLat {
  const bearing = toRadians(bearingDegrees);
  const metersPerDegreeLatitude = (Math.PI / 180) * EARTH_RADIUS_METERS;
  const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos(toRadians(from[1]));
  return [
    from[0] + (meters * Math.sin(bearing)) / metersPerDegreeLongitude,
    from[1] + (meters * Math.cos(bearing)) / metersPerDegreeLatitude,
  ];
}
