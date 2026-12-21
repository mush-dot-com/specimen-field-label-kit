import { haversineDistanceM, shortestLonDelta } from "field-gps-quality";
import type { LonLat } from "./types.js";

export { haversineDistanceM, shortestLonDelta };

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Deterministic locale-independent Unicode code point comparison.
 */
export function compareCodePoint(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i)!;
    const cb = b.codePointAt(j)!;
    if (ca !== cb) {
      return ca < cb ? -1 : 1;
    }
    i += ca > 0xffff ? 2 : 1;
    j += cb > 0xffff ? 2 : 1;
  }
  if (i < a.length) return 1;
  if (j < b.length) return -1;
  return 0;
}

/**
 * Ray-casting point-in-polygon check for synthetic WGS84 rings ([lon, lat]).
 * Handles longitude unwrapping around the query point to stay short-side safe.
 */
export function isPointInPolygon(
  lat: number,
  lon: number,
  ring: readonly LonLat[],
): boolean {
  if (ring.length < 4) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring[i]!;
    const pj = ring[j]!;
    const xi = shortestLonDelta(lon, pi[0]);
    const yi = pi[1];
    const xj = shortestLonDelta(lon, pj[0]);
    const yj = pj[1];

    const intersects =
      yi > lat !== yj > lat &&
      0 < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function pointToSegmentDistanceM(
  lat: number,
  lon: number,
  a: LonLat,
  b: LonLat,
): number {
  const cosLat = Math.cos(lat * DEG_TO_RAD);
  const ax = shortestLonDelta(lon, a[0]) * DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const ay = (a[1] - lat) * DEG_TO_RAD * EARTH_RADIUS_M;
  const bx = shortestLonDelta(lon, b[0]) * DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const by = (b[1] - lat) * DEG_TO_RAD * EARTH_RADIUS_M;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return haversineDistanceM(lat, lon, a[1], a[0]);
  }
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const closestX = ax + t * dx;
  const closestY = ay + t * dy;
  return Math.hypot(closestX, closestY);
}

export function distanceToPolygonBoundaryM(
  lat: number,
  lon: number,
  ring: readonly LonLat[],
): number {
  if (ring.length < 2) return Number.POSITIVE_INFINITY;
  let minDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ring.length - 1; i++) {
    const d = pointToSegmentDistanceM(lat, lon, ring[i]!, ring[i + 1]!);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

type SegmenterLike = {
  segment: (input: string) => Iterable<unknown>;
};

const graphemeSegmenter: SegmenterLike | null = (() => {
  const intlObj = globalThis.Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: "grapheme" },
    ) => SegmenterLike;
  };
  if (typeof intlObj?.Segmenter === "function") {
    return new intlObj.Segmenter("und", { granularity: "grapheme" });
  }
  return null;
})();

/**
 * Counts user-perceived grapheme clusters instead of UTF-16 code units.
 */
export function countGraphemes(text: string): number {
  if (text.length === 0) return 0;
  if (graphemeSegmenter) {
    let count = 0;
    for (const _ of graphemeSegmenter.segment(text)) {
      count += 1;
    }
    return count;
  }
  return Array.from(text).length;
}
