import { compareCodePoint } from "./geo.js";
import type { FeatureType, LocalityCandidateRef } from "./types.js";

export type NaturalPlaceAddonRecord = Readonly<{
  geonamesId: string;
  name: string;
  asciiSearchName: string;
  featureClass: string;
  featureCode: string;
  countryCode: string;
  admin1CodeUpstream: string;
  admin2CodeUpstream: string;
  admin3CodeUpstream: string;
  admin4CodeUpstream: string;
  upstreamModified: string;
}>;

export type NaturalCoverageRecord = Readonly<{
  countryCode: string;
  featureCode: string;
  upstreamNewPool: number;
  added: number;
  remainingNotIncluded: number;
}>;

export type ParseNaturalPlacesOptions = Readonly<{
  countryCodes?: readonly string[];
  maxRows?: number;
}>;

export type NaturalSearchFilter = Readonly<{
  countryCode?: string;
  featureCode?: string;
  limit?: number;
}>;

export type NaturalPlaceIndex = Readonly<{
  searchByName: (
    query: string,
    filter?: NaturalSearchFilter,
  ) => readonly LocalityCandidateRef[];
  getCoverage: (
    countryCode: string,
    featureCode?: string,
  ) => readonly NaturalCoverageRecord[];
  getStats: () => Readonly<{
    totalRecords: number;
    distinctCountryCodes: number;
    distinctFeatureCodes: number;
    coverageRows: number;
  }>;
}>;

function normalizeKey(text: string): string {
  return text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function mapFeatureType(featureClass: string, featureCode: string): FeatureType {
  if (
    featureCode === "MT" ||
    featureCode === "MTS" ||
    featureCode === "PK" ||
    featureCode === "HLL" ||
    featureCode === "HLLS" ||
    featureCode === "PASS" ||
    featureCode === "RDGE" ||
    featureCode === "VLC"
  ) {
    return "mountain";
  }
  if (
    featureClass === "H" &&
    (featureCode === "STM" || featureCode === "STMS" || featureCode === "STMI" || featureCode === "STMB")
  ) {
    return "river";
  }
  if (featureCode === "ISL" || featureCode === "ISLS" || featureCode === "ATOL") {
    return "island";
  }
  return "locality";
}

export function parseNaturalPlacesTsv(
  text: string,
  options: ParseNaturalPlacesOptions = {},
): readonly NaturalPlaceAddonRecord[] {
  const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = cleaned.split(/\r?\n/);
  const countrySet =
    options.countryCodes && options.countryCodes.length > 0
      ? new Set(options.countryCodes.map((c) => c.trim().toUpperCase()))
      : null;
  const maxRows = options.maxRows;

  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.length > 0) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const records: NaturalPlaceAddonRecord[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (maxRows !== undefined && records.length >= maxRows) break;
    const line = lines[i]!;
    if (line.length === 0) continue;
    const cols = line.split("\t");
    const countryCode = (cols[5] ?? "").trim().toUpperCase();
    if (countrySet && !countrySet.has(countryCode)) continue;

    records.push({
      geonamesId: cols[0] ?? "",
      name: cols[1] ?? "",
      asciiSearchName: cols[2] ?? "",
      featureClass: cols[3] ?? "",
      featureCode: cols[4] ?? "",
      countryCode,
      admin1CodeUpstream: cols[6] ?? "",
      admin2CodeUpstream: cols[7] ?? "",
      admin3CodeUpstream: cols[8] ?? "",
      admin4CodeUpstream: cols[9] ?? "",
      upstreamModified: cols[10] ?? "",
    });
  }
  return records;
}

export function parseNaturalCoverageTsv(text: string): readonly NaturalCoverageRecord[] {
  const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = cleaned.split(/\r?\n/);
  let headerIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.length > 0) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const records: NaturalCoverageRecord[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.length === 0) continue;
    const cols = line.split("\t");
    records.push({
      countryCode: (cols[0] ?? "").trim().toUpperCase(),
      featureCode: (cols[1] ?? "").trim().toUpperCase(),
      upstreamNewPool: Number(cols[2] ?? 0),
      added: Number(cols[3] ?? 0),
      remainingNotIncluded: Number(cols[4] ?? 0),
    });
  }
  return records;
}

/**
 * Pure GeoNames natural place name index (zero coordinates).
 * Distinct geonamesIds with the same name are NEVER merged automatically.
 */
export function createNaturalPlaceIndex(
  records: readonly NaturalPlaceAddonRecord[],
  coverage: readonly NaturalCoverageRecord[] = [],
  dataVersion = "world-names-addon-v2",
): NaturalPlaceIndex {
  const nameIndex = new Map<string, NaturalPlaceAddonRecord[]>();
  const countrySet = new Set<string>();
  const featureCodeSet = new Set<string>();

  const addToIndex = (raw: string, rec: NaturalPlaceAddonRecord): void => {
    const key = normalizeKey(raw);
    if (!key) return;
    let bucket = nameIndex.get(key);
    if (!bucket) {
      bucket = [];
      nameIndex.set(key, bucket);
    }
    bucket.push(rec);
  };

  for (const rec of records) {
    countrySet.add(rec.countryCode);
    featureCodeSet.add(rec.featureCode);
    addToIndex(rec.name, rec);
    if (rec.asciiSearchName && normalizeKey(rec.asciiSearchName) !== normalizeKey(rec.name)) {
      addToIndex(rec.asciiSearchName, rec);
    }
  }

  function searchByName(
    query: string,
    filter: NaturalSearchFilter = {},
  ): readonly LocalityCandidateRef[] {
    const key = normalizeKey(query);
    if (!key) return [];
    const hits = nameIndex.get(key);
    if (!hits || hits.length === 0) return [];

    const countryFilter = filter.countryCode?.trim().toUpperCase() || null;
    const featureFilter = filter.featureCode?.trim().toUpperCase() || null;
    const limit = filter.limit ?? 20;

    // Deduplicate only exact same geonamesId (e.g. if both name & ascii matched)
    const byId = new Map<string, NaturalPlaceAddonRecord>();
    for (const rec of hits) {
      if (countryFilter && rec.countryCode !== countryFilter) continue;
      if (featureFilter && rec.featureCode.toUpperCase() !== featureFilter) continue;
      if (!byId.has(rec.geonamesId)) {
        byId.set(rec.geonamesId, rec);
      }
    }

    const sorted = [...byId.values()].sort((a, b) =>
      compareCodePoint(a.geonamesId, b.geonamesId),
    );

    return sorted.slice(0, limit).map((rec) =>
      Object.freeze({
        placeId: `geonames:${rec.geonamesId}`,
        name: rec.name,
        countryCode: rec.countryCode,
        adminPath: Object.freeze(
          [
            rec.countryCode,
            rec.admin1CodeUpstream,
            rec.admin2CodeUpstream,
            rec.admin3CodeUpstream,
            rec.admin4CodeUpstream,
          ].filter(Boolean),
        ),
        featureType: mapFeatureType(rec.featureClass, rec.featureCode),
        source: Object.freeze({
          datasetId: "geonames-natural-places-addon-v2",
          dataVersion,
          recordId: rec.geonamesId,
        }),
      }),
    );
  }

  function getCoverage(
    countryCode: string,
    featureCode?: string,
  ): readonly NaturalCoverageRecord[] {
    const cc = countryCode.trim().toUpperCase();
    const fc = featureCode?.trim().toUpperCase() ?? null;
    return coverage.filter(
      (c) => c.countryCode === cc && (fc === null || c.featureCode === fc),
    );
  }

  function getStats() {
    return Object.freeze({
      totalRecords: records.length,
      distinctCountryCodes: countrySet.size,
      distinctFeatureCodes: featureCodeSet.size,
      coverageRows: coverage.length,
    });
  }

  return Object.freeze({ searchByName, getCoverage, getStats });
}
