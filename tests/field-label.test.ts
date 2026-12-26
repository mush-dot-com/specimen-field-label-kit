import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import {
  convertGeoJsonFeatureToAdminBoundary,
  countGraphemes,
  createLedgerJsonExport,
  createLocalGeoResolver,
  createLocaleRuleCatalog,
  createLocationCaptureSession,
  createPrintLabelPayload,
  createPublicSharePayload,
  DatasetValidationError,
  evaluateFixQuality,
  formatAllLocalityVariants,
  formatLocality,
  haversineDistanceM,
  parseLocaleRulesTsv,
  type ConfirmedLocalityRecord,
  type GeoDataset,
  type GeoObservation,
  type GeolocationLike,
  type GeolocationPositionLike,
  type GeolocationPositionErrorLike,
  type SyntheticGeoDataset,
} from "../src/index.js";
import {
  ALREADY_ABBREVIATED_FUJI_FIXTURE,
  FUJI_EXPECTED_TEXT,
  FUJI_NOTATION_FIXTURE,
  MOUNT_KIRI_DISAMBIGUATED_FIXTURE,
  PROPER_NOUN_NORTH_FIXTURE,
  RIVER_DEFAULT_FIXTURE,
} from "./expectations.js";

const fixturePath = resolve(process.cwd(), "fixtures/synthetic-geo-dataset.json");
const geoDataset = JSON.parse(readFileSync(fixturePath, "utf8")) as SyntheticGeoDataset;

const BASE_TIME = Date.parse("2026-12-21T08:00:00.000Z");

describe("Specimen Field Label Kit v0.1 acceptance tests (F01-F10)", () => {
  it("F01: selects actual best-accuracy observation among 3 fresh stationary good fixes without averaging", () => {
    const observations: GeoObservation[] = [
      {
        lat: 35.05001,
        lon: 138.05001,
        accuracyM: 12,
        measuredAtMs: BASE_TIME - 6000,
        source: "browser_geolocation",
      },
      {
        lat: 35.05005,
        lon: 138.05004,
        accuracyM: 6,
        measuredAtMs: BASE_TIME - 4000,
        source: "browser_geolocation",
      },
      {
        lat: 35.05009,
        lon: 138.05007,
        accuracyM: 6,
        measuredAtMs: BASE_TIME - 1000,
        source: "browser_geolocation",
      },
    ];

    const result = evaluateFixQuality(observations, BASE_TIME);
    assert.equal(result.status, "good");
    assert.ok(result.selectedMeasurement);
    // Accuracy tie (6m vs 6m) selects the newer actual observation verbatim (NOT averaged)
    assert.equal(result.selectedMeasurement.lat, 35.05009);
    assert.equal(result.selectedMeasurement.lon, 138.05007);
    assert.equal(result.selectedMeasurement.accuracyM, 6);
    assert.equal(result.selectedMeasurement.measuredAt, new Date(BASE_TIME - 1000).toISOString());
    assert.equal(result.selectedMeasurement.source, "browser_geolocation");
    assert.ok(result.maxSpreadM !== null && result.maxSpreadM <= 30);

    // Antimeridian short-side distance check
    const crossDist = haversineDistanceM(0, 179.9999, 0, -179.9999);
    assert.ok(crossDist < 30, `Expected antimeridian distance < 30m, got ${crossDist}`);
  });

  it("F02: rejects stale, future, NaN, out-of-range, low-accuracy, and moving observations", () => {
    // Stale (>15s) -> never good, never transcribed
    const staleRes = evaluateFixQuality(
      [
        { lat: 35.05, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME - 16_000, source: "synthetic" },
        { lat: 35.05, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME - 17_000, source: "synthetic" },
        { lat: 35.05, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME - 18_000, source: "synthetic" },
      ],
      BASE_TIME,
    );
    assert.equal(staleRes.status, "stale");
    assert.equal(staleRes.selectedMeasurement, null);
    assert.equal(staleRes.fallbackCandidate, null);

    // Future timestamp / NaN / accuracy <= 0 / out-of-range
    const invalidRes = evaluateFixQuality(
      [
        { lat: 35.05, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME + 5000, source: "synthetic" },
        { lat: Number.NaN, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME - 1000, source: "synthetic" },
        { lat: 95, lon: 138.05, accuracyM: 5, measuredAtMs: BASE_TIME - 2000, source: "synthetic" },
        { lat: 35.05, lon: 138.05, accuracyM: 0, measuredAtMs: BASE_TIME - 3000, source: "synthetic" },
      ],
      BASE_TIME,
    );
    assert.equal(invalidRes.status, "invalid");
    assert.equal(invalidRes.selectedMeasurement, null);
    assert.equal(invalidRes.fallbackCandidate, null);

    // Low accuracy (fresh, accuracy > 20m) -> NOT good, offered only as explicit low_accuracy fallback
    const weakRes = evaluateFixQuality(
      [
        { lat: 35.05, lon: 138.05, accuracyM: 45, measuredAtMs: BASE_TIME - 2000, source: "synthetic" },
      ],
      BASE_TIME,
    );
    assert.equal(weakRes.status, "low_accuracy");
    assert.equal(weakRes.selectedMeasurement, null);
    assert.ok(weakRes.fallbackCandidate);
    assert.equal(weakRes.fallbackCandidate.accuracyM, 45);

    // Moving (>30m spread across 3 fresh good samples) -> unstable
    const movingRes = evaluateFixQuality(
      [
        { lat: 35.05, lon: 138.05, accuracyM: 8, measuredAtMs: BASE_TIME - 3000, source: "synthetic" },
        { lat: 35.0503, lon: 138.05, accuracyM: 8, measuredAtMs: BASE_TIME - 2000, source: "synthetic" },
        { lat: 35.0506, lon: 138.05, accuracyM: 8, measuredAtMs: BASE_TIME - 1000, source: "synthetic" },
      ],
      BASE_TIME,
    );
    assert.equal(movingRes.status, "unstable");
    assert.equal(movingRes.selectedMeasurement, null);
    assert.ok(movingRes.maxSpreadM !== null && movingRes.maxSpreadM > 30);
  });

  it("F03: handles permission denied, early stop, timeout, and offline local resolution", () => {
    let clearedIds: number[] = [];
    let watchErrorCb: ((err: GeolocationPositionErrorLike) => void) | null = null;
    let watchSuccessCb: ((pos: GeolocationPositionLike) => void) | null = null;
    let nextWatchId = 1;
    let capturedTimeoutCb: (() => void) | null = null;

    const fakeGeo: GeolocationLike = {
      watchPosition: (onSuccess, onError, opts) => {
        assert.equal(opts?.enableHighAccuracy, true);
        assert.equal(opts?.maximumAge, 0);
        watchSuccessCb = onSuccess;
        watchErrorCb = onError ?? null;
        return nextWatchId++;
      },
      clearWatch: (id) => {
        clearedIds.push(id);
      },
    };

    // 1. Permission denied stops watching and still allows manual formatting
    const states: string[] = [];
    const deniedSession = createLocationCaptureSession({
      geolocation: fakeGeo,
      clock: {
        now: () => BASE_TIME,
        setTimeout: (cb) => {
          capturedTimeoutCb = cb;
          return 1;
        },
        clearTimeout: () => {},
      },
      onChange: (s) => states.push(s.status),
    });
    deniedSession.start();
    watchErrorCb!({ code: 1, message: "User denied Geolocation" });
    assert.equal(deniedSession.getState().status, "permission_denied");
    assert.equal(deniedSession.getState().watching, false);
    assert.deepEqual(clearedIds, [1]);

    // Manual entry formatting still works even after permission denial
    const manualRecord: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "JP",
      countryName: "Japan",
      countryNameJa: "日本",
      admin1: "Kurokawa Pref.",
      admin1Ja: "黒川県",
      featureName: "Manual Site",
      featureType: "locality",
      source: { datasetId: "manual", dataVersion: "user", recordId: "manual-1" },
    };
    assert.equal(formatLocality(manualRecord, "standard").text, "Japan, Kurokawa Pref., Manual Site");

    // 2. Early stop() / dispose() calls clearWatch
    clearedIds = [];
    const stopSession = createLocationCaptureSession({
      geolocation: fakeGeo,
      clock: {
        now: () => BASE_TIME,
        setTimeout: () => 2,
        clearTimeout: () => {},
      },
    });
    stopSession.start();
    assert.equal(stopSession.getState().watching, true);
    stopSession.stop();
    assert.equal(stopSession.getState().watching, false);
    assert.equal(stopSession.getState().status, "stopped");
    assert.deepEqual(clearedIds, [2]);

    // 3. Timeout stops watching automatically
    clearedIds = [];
    let timeoutFn: (() => void) | null = null;
    const timeoutSession = createLocationCaptureSession({
      geolocation: fakeGeo,
      clock: {
        now: () => BASE_TIME,
        setTimeout: (cb) => {
          timeoutFn = cb;
          return 3;
        },
        clearTimeout: () => {},
      },
    });
    timeoutSession.start();
    watchSuccessCb!({
      coords: { latitude: 35.05, longitude: 138.05, accuracy: 10 },
      timestamp: BASE_TIME,
    });
    timeoutFn!();
    assert.equal(timeoutSession.getState().watching, false);
    assert.equal(timeoutSession.getState().status, "timeout");
    assert.deepEqual(clearedIds, [3]);

    // Local synthetic resolver requires no network
    const resolver = createLocalGeoResolver(geoDataset);
    const localRes = resolver.resolve({
      lat: 35.05,
      lon: 138.05,
      accuracyM: 10,
      measuredAt: new Date(BASE_TIME).toISOString(),
      source: "synthetic",
    });
    assert.equal(localRes.adminStatus, "matched");
    assert.equal(localRes.adminCandidates[0]?.adminId, "syn:admin:kurokawa-aoba");
    assert.ok(capturedTimeoutCb);
  });

  it("F04: distinguishes boundary crossing, overlap, coverage gap, within-area, and nearby summit point", () => {
    const resolver = createLocalGeoResolver(geoDataset);
    const measuredAt = new Date(BASE_TIME).toISOString();

    // Boundary crossing at lon 138.10 with accuracy 20m
    const crossing = resolver.resolve({
      lat: 35.05,
      lon: 138.1,
      accuracyM: 20,
      measuredAt,
      source: "synthetic",
    });
    assert.equal(crossing.adminStatus, "needs_review");
    assert.ok(crossing.warnings.includes("boundary_crossing"));
    assert.equal(crossing.adminCandidates.length, 2);

    // Boundary overlap inside Sakai Ward & Aoba City
    const overlap = resolver.resolve({
      lat: 35.09,
      lon: 138.02,
      accuracyM: 10,
      measuredAt,
      source: "synthetic",
    });
    assert.equal(overlap.adminStatus, "needs_review");
    assert.ok(overlap.warnings.includes("boundary_overlap"));
    assert.equal(overlap.adminCandidates.length, 2);

    // Gap between lon 138.20 and 138.25 -> out_of_coverage (NO nearest backfill)
    const gap = resolver.resolve({
      lat: 35.05,
      lon: 138.225,
      accuracyM: 10,
      measuredAt,
      source: "synthetic",
    });
    assert.equal(gap.adminStatus, "out_of_coverage");
    assert.equal(gap.adminCandidates.length, 0);
    assert.ok(gap.warnings.includes("out_of_coverage"));

    // Nearby summit point -> basis: nearby_point, NOT auto-confirmed, summit_not_inferred warning
    const nearSummit = resolver.resolve({
      lat: 35.052,
      lon: 138.05,
      accuracyM: 10,
      measuredAt,
      source: "synthetic",
    });
    const aoba = nearSummit.naturalCandidates.find((c) => c.placeId === "syn:place:mt-aoba");
    assert.ok(aoba);
    assert.equal(aoba.basis, "nearby_point");
    assert.ok(aoba.reasonCodes.includes("nearby_point_not_proof_of_presence"));
    assert.ok(aoba.reasonCodes.includes("summit_not_inferred"));

    // Polygon natural feature -> basis: within_area
    const withinArea = resolver.resolve({
      lat: 35.03,
      lon: 138.03,
      accuracyM: 10,
      measuredAt,
      source: "synthetic",
    });
    const ridge = withinArea.naturalCandidates.find((c) => c.placeId === "syn:place:kiri-ridge");
    assert.ok(ridge);
    assert.equal(ridge.basis, "within_area");

    // Country mismatch warning when hint contradicts resolved country
    const mismatch = resolver.resolve(
      { lat: 35.05, lon: 138.05, accuracyM: 10, measuredAt, source: "synthetic" },
      { expectedCountryCode: "FR" },
    );
    assert.ok(mismatch.warnings.includes("country_conflict"));
  });

  it("F05: formats Mount Fuji variants per spec, avoids double abbreviation and protects proper nouns/rivers/kanji", () => {
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "detailed").text,
      FUJI_EXPECTED_TEXT.detailed,
    );
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "standard").text,
      FUJI_EXPECTED_TEXT.standard,
    );
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "compact").text,
      FUJI_EXPECTED_TEXT.compact,
    );
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "standard", { language: "ja" }).text,
      FUJI_EXPECTED_TEXT.jaStandard,
    );
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "compact", { language: "ja", omitCountryForDomestic: true }).text,
      FUJI_EXPECTED_TEXT.jaDomestic,
    );
    assert.equal(
      formatLocality(FUJI_NOTATION_FIXTURE, "standard", { language: "ja" }).text.includes("富士山"),
      true,
    );

    // Already "Mt. Fuji" -> never produces "Mt. Mt. Fuji"
    const alreadyMt = formatLocality(ALREADY_ABBREVIATED_FUJI_FIXTURE, "compact");
    assert.equal(alreadyMt.text.includes("Mt. Mt."), false);
    assert.equal(alreadyMt.text, "JP: Shizuoka, Mt. Fuji, N trailhead");

    // Proper noun "North Ridge" -> "North" untouched
    const properNorth = formatLocality(PROPER_NOUN_NORTH_FIXTURE, "compact");
    assert.equal(properNorth.text.includes("North Ridge"), true);

    // River "Kiri River" -> NOT abbreviated by default
    const riverCompact = formatLocality(RIVER_DEFAULT_FIXTURE, "compact");
    assert.equal(riverCompact.text.includes("Kiri River"), true);

    // Unconfirmed record cannot be marked printReady
    const unconfirmed = formatLocality({ ...FUJI_NOTATION_FIXTURE, confirmed: false }, "standard");
    assert.equal(unconfirmed.printReady, false);
    assert.ok(unconfirmed.warnings.includes("unconfirmed_locality"));
  });

  it("F06: preserves disambiguating admin hierarchy and meaning-changing note for same-name mountains", () => {
    const compact = formatLocality(MOUNT_KIRI_DISAMBIGUATED_FIXTURE, "compact", {
      maxGraphemes: 20,
    });
    assert.equal(compact.text.includes("Kurokawa"), true);
    assert.equal(compact.text.includes("Minami"), true);
    assert.equal(compact.text.includes("N trailhead"), true);
    assert.equal(compact.omittedFields.includes("admin1"), false);
    assert.equal(compact.omittedFields.includes("admin2"), false);
    assert.equal(compact.omittedFields.includes("siteNote"), false);
  });

  it("F07: never silently truncates; reports unmeasured and over_budget with grapheme length", () => {
    const unmeasured = formatLocality(FUJI_NOTATION_FIXTURE, "detailed");
    assert.equal(unmeasured.fit, "unmeasured");
    assert.ok(unmeasured.warnings.includes("physical_width_unmeasured"));

    const overGraphemes = formatLocality(FUJI_NOTATION_FIXTURE, "detailed", {
      maxGraphemes: 20,
    });
    assert.equal(overGraphemes.text, FUJI_EXPECTED_TEXT.detailed);
    assert.equal(overGraphemes.fit, "over_budget");
    assert.ok(overGraphemes.warnings.includes("over_grapheme_budget"));
    assert.ok(overGraphemes.suggestions.length > 0);

    // Custom measure function injection
    const fitsMeasured = formatLocality(FUJI_NOTATION_FIXTURE, "compact", {
      maxWidthMm: 20,
      measureWidthMm: (t) => t.length * 0.5,
    });
    assert.equal(fitsMeasured.fit, "fits");

    const overMeasured = formatLocality(FUJI_NOTATION_FIXTURE, "detailed", {
      maxWidthMm: 20,
      measureWidthMm: (t) => t.length * 0.8,
    });
    assert.equal(overMeasured.fit, "over_budget");
    assert.ok(overMeasured.warnings.includes("over_physical_width"));

    // Grapheme count vs UTF-16 code units (surrogate pair + combining mark)
    assert.equal(countGraphemes("🪲"), 1);
    assert.equal("🪲".length, 2);
    assert.equal(countGraphemes("e\u0301"), 1);
  });

  it("F08: preserves verbatim whitespace and separates measurement, candidates, confirmation, and label variants", () => {
    const record: ConfirmedLocalityRecord = {
      ...FUJI_NOTATION_FIXTURE,
      verbatimText: "  富士山 ",
    };
    const variants = formatAllLocalityVariants(record);
    assert.equal(variants.standard.text, FUJI_EXPECTED_TEXT.standard);

    const exportWithoutCoords = createLedgerJsonExport({
      measurement: null,
      placeCandidates: null,
      confirmedLocality: record,
      labelVariants: variants,
    });
    assert.equal(exportWithoutCoords.confirmedLocality.verbatimText, "  富士山 ");
    assert.equal("measurement" in exportWithoutCoords, true);
    assert.equal("placeCandidates" in exportWithoutCoords, true);
    assert.equal("confirmedLocality" in exportWithoutCoords, true);
    assert.equal("labelVariants" in exportWithoutCoords, true);

    // Absent verbatimText stays undefined (never backfilled with generated text)
    const noVerbatimRecord: ConfirmedLocalityRecord = {
      ...FUJI_NOTATION_FIXTURE,
      verbatimText: undefined,
    };
    const noVerbatimExport = createLedgerJsonExport({
      measurement: null,
      placeCandidates: null,
      confirmedLocality: noVerbatimRecord,
      labelVariants: formatAllLocalityVariants(noVerbatimRecord),
    });
    assert.equal(noVerbatimExport.confirmedLocality.verbatimText, undefined);
  });

  it("F09: omits coordinates from print/share by default and gates coordinates in ledger JSON", () => {
    const measurement = {
      lat: 35.05,
      lon: 138.05,
      accuracyM: 8,
      measuredAt: new Date(BASE_TIME).toISOString(),
      source: "synthetic" as const,
    };
    const formatted = formatLocality(FUJI_NOTATION_FIXTURE, "standard");

    // Print payload never contains coordinates
    const printPayload = createPrintLabelPayload(FUJI_NOTATION_FIXTURE, formatted);
    assert.equal(JSON.stringify(printPayload).includes("35.05"), false);
    assert.equal(JSON.stringify(printPayload).includes("138.05"), false);

    // Public share can hide natural feature and site note independently
    const shareMasked = createPublicSharePayload(FUJI_NOTATION_FIXTURE, formatted, {
      hideNaturalFeature: true,
      hideSiteNote: true,
    });
    assert.equal(JSON.stringify(shareMasked).includes("35.05"), false);
    assert.equal(shareMasked.text.includes("Fuji"), false);
    assert.equal(shareMasked.text.includes("trailhead"), false);
    assert.equal(shareMasked.text.includes("Shizuoka"), true);

    // Ledger JSON omits coordinates by default
    const ledgerDefault = createLedgerJsonExport({
      measurement,
      placeCandidates: null,
      confirmedLocality: FUJI_NOTATION_FIXTURE,
      labelVariants: formatAllLocalityVariants(FUJI_NOTATION_FIXTURE),
    });
    assert.equal(ledgerDefault.coordinatesIncluded, false);
    assert.equal(JSON.stringify(ledgerDefault).includes("35.05"), false);

    // Ledger JSON includes coordinates ONLY when explicitly requested
    const ledgerWithCoords = createLedgerJsonExport(
      {
        measurement,
        placeCandidates: null,
        confirmedLocality: FUJI_NOTATION_FIXTURE,
        labelVariants: formatAllLocalityVariants(FUJI_NOTATION_FIXTURE),
      },
      { includeCoordinates: true },
    );
    assert.equal(ledgerWithCoords.coordinatesIncluded, true);
    assert.equal(ledgerWithCoords.measurement?.lat, 35.05);
    assert.equal(ledgerWithCoords.measurement?.lon, 138.05);
  });

  it("F10: compiled public entry and shuffled fixture order yield identical results", async () => {
    const resolverA = createLocalGeoResolver(geoDataset);
    const shuffledDataset: SyntheticGeoDataset = {
      manifest: { ...geoDataset.manifest },
      adminBoundaries: [...geoDataset.adminBoundaries].reverse(),
      naturalFeatures: [...geoDataset.naturalFeatures].reverse(),
    };

    const distUrl = pathToFileURL(resolve(process.cwd(), "dist/index.js")).href;
    const distMod = (await import(distUrl)) as {
      createLocalGeoResolver: typeof createLocalGeoResolver;
      formatAllLocalityVariants: typeof formatAllLocalityVariants;
    };
    const resolverB = distMod.createLocalGeoResolver(shuffledDataset);

    const probe = {
      lat: 35.05,
      lon: 138.1,
      accuracyM: 20,
      measuredAt: new Date(BASE_TIME).toISOString(),
      source: "synthetic" as const,
    };

    assert.deepEqual(resolverB.resolve(probe), resolverA.resolve(probe));
    assert.deepEqual(
      distMod.formatAllLocalityVariants(FUJI_NOTATION_FIXTURE),
      formatAllLocalityVariants(FUJI_NOTATION_FIXTURE),
    );
  });
});

describe("Specimen Field Label Kit v0.2 OSS readiness tests", () => {
  it("FLD-1: converts single-ring GeoJSON Polygon (lon->lat) and rejects holes, MultiPolygon, unclosed rings, and bad coords", () => {
    const meta = {
      recordId: "gj-1",
      adminId: "syn:gj:sample",
      countryCode: "jp",
      countryName: "Japan",
      countryNameJa: "日本",
      admin1: "Aoba Pref.",
      admin1Ja: "青葉県",
      admin2: "Midori City",
      admin2Ja: "緑市",
    };

    // Valid single-ring Polygon in [lon, lat] order
    const boundary = convertGeoJsonFeatureToAdminBoundary(
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [139.0, 35.0],
              [139.2, 35.0],
              [139.2, 35.2],
              [139.0, 35.2],
              [139.0, 35.0],
            ],
          ],
        },
      },
      meta,
    );
    assert.equal(boundary.countryCode, "JP");
    assert.equal(boundary.ring.length, 5);

    const ds: GeoDataset = {
      manifest: {
        schemaVersion: "0.2.0",
        datasetId: "user-boundary-demo",
        dataVersion: "1.0.0",
        sourceDescription: "Synthetic single-ring GeoJSON conversion test",
        redistributionTerms: "Synthetic test fixture",
        sourceKind: "user_supplied",
      },
      adminBoundaries: [boundary],
      naturalFeatures: [],
    };
    const resolver = createLocalGeoResolver(ds);
    // Point inside [lon=139.1, lat=35.1]
    const inside = resolver.resolve({
      lat: 35.1,
      lon: 139.1,
      accuracyM: 10,
      measuredAt: new Date(BASE_TIME).toISOString(),
      source: "synthetic",
    });
    assert.equal(inside.adminStatus, "matched");
    assert.equal(inside.adminCandidates[0]?.adminId, "syn:gj:sample");

    // Polygon with hole MUST throw (never silently keep only outer ring)
    assert.throws(
      () =>
        convertGeoJsonFeatureToAdminBoundary(
          {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [139.0, 35.0],
                  [139.5, 35.0],
                  [139.5, 35.5],
                  [139.0, 35.5],
                  [139.0, 35.0],
                ],
                [
                  [139.1, 35.1],
                  [139.2, 35.1],
                  [139.2, 35.2],
                  [139.1, 35.2],
                  [139.1, 35.1],
                ],
              ],
            },
          },
          meta,
        ),
      DatasetValidationError,
    );

    // MultiPolygon MUST throw
    assert.throws(
      () =>
        convertGeoJsonFeatureToAdminBoundary(
          {
            type: "Feature",
            geometry: {
              type: "MultiPolygon",
              coordinates: [
                [
                  [
                    [139.0, 35.0],
                    [139.2, 35.0],
                    [139.2, 35.2],
                    [139.0, 35.0],
                  ],
                ],
              ],
            },
          },
          meta,
        ),
      DatasetValidationError,
    );

    // Non-Polygon (Point) MUST throw
    assert.throws(
      () =>
        convertGeoJsonFeatureToAdminBoundary(
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [139.1, 35.1] },
          },
          meta,
        ),
      DatasetValidationError,
    );

    // Unclosed ring MUST throw
    assert.throws(
      () =>
        convertGeoJsonFeatureToAdminBoundary(
          {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [139.0, 35.0],
                  [139.2, 35.0],
                  [139.2, 35.2],
                  [139.0, 35.2],
                ],
              ],
            },
          },
          meta,
        ),
      DatasetValidationError,
    );

    // Out-of-range coordinate (swapped lat/lon) MUST throw
    assert.throws(
      () =>
        convertGeoJsonFeatureToAdminBoundary(
          {
            type: "Feature",
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [35.0, 139.0],
                  [35.2, 139.0],
                  [35.2, 139.2],
                  [35.0, 139.0],
                ],
              ],
            },
          },
          meta,
        ),
      DatasetValidationError,
    );

    // Duplicate natural mountain names emit duplicate_feature_name warning
    const dupDataset: GeoDataset = {
      manifest: { ...ds.manifest, datasetId: "dup-mtn-test", sourceKind: "synthetic" },
      adminBoundaries: [boundary],
      naturalFeatures: [
        {
          recordId: "m1",
          placeId: "syn:mtn:1",
          name: "Mount Kiri",
          featureType: "mountain",
          countryCode: "JP",
          adminPath: ["Aoba Pref."],
          geometry: { kind: "point", lat: 35.1, lon: 139.1, searchRadiusM: 500 },
        },
        {
          recordId: "m2",
          placeId: "syn:mtn:2",
          name: "Mount Kiri",
          featureType: "mountain",
          countryCode: "JP",
          adminPath: ["Kuro Pref."],
          geometry: { kind: "point", lat: 35.1005, lon: 139.1005, searchRadiusM: 500 },
        },
      ],
    };
    const dupRes = createLocalGeoResolver(dupDataset).resolve({
      lat: 35.1,
      lon: 139.1,
      accuracyM: 10,
      measuredAt: new Date(BASE_TIME).toISOString(),
      source: "synthetic",
    });
    assert.equal(dupRes.naturalCandidates.length, 2);
    assert.ok(dupRes.warnings.includes("duplicate_feature_name"));
  });

  it("FLD-3: enforces strict printReady checks for confirmed status, grapheme budgets, and width measurements", () => {
    // No constraints + confirmed -> printReady: true
    const okNoBudget = formatLocality(FUJI_NOTATION_FIXTURE, "compact");
    assert.equal(okNoBudget.printReady, true);
    assert.equal(okNoBudget.fit, "unmeasured");

    // Unconfirmed -> printReady: false even with passing budget
    const unconfirmed = formatLocality({ ...FUJI_NOTATION_FIXTURE, confirmed: false }, "compact", {
      maxWidthMm: 20,
      measureWidthMm: () => 12,
    });
    assert.equal(unconfirmed.printReady, false);

    // Valid width within budget -> fits & printReady: true
    const fitsWidth = formatLocality(FUJI_NOTATION_FIXTURE, "compact", {
      maxWidthMm: 20,
      measureWidthMm: () => 18.5,
    });
    assert.equal(fitsWidth.fit, "fits");
    assert.equal(fitsWidth.printReady, true);

    // Over width -> over_budget & printReady: false (no truncation)
    const overWidth = formatLocality(FUJI_NOTATION_FIXTURE, "detailed", {
      maxWidthMm: 20,
      measureWidthMm: () => 25,
    });
    assert.equal(overWidth.fit, "over_budget");
    assert.equal(overWidth.printReady, false);
    assert.equal(overWidth.text, FUJI_EXPECTED_TEXT.detailed);
    assert.ok(overWidth.suggestions.some((s) => s.includes("compact")));

    // Over grapheme budget -> over_budget & printReady: false
    const overGraphemes = formatLocality(FUJI_NOTATION_FIXTURE, "detailed", {
      maxGraphemes: 15,
    });
    assert.equal(overGraphemes.fit, "over_budget");
    assert.equal(overGraphemes.printReady, false);

    // maxWidthMm specified without measureWidthMm -> printReady: false, unmeasured
    const missingMeasure = formatLocality(FUJI_NOTATION_FIXTURE, "compact", {
      maxWidthMm: 20,
    });
    assert.equal(missingMeasure.fit, "unmeasured");
    assert.equal(missingMeasure.printReady, false);
    assert.ok(missingMeasure.warnings.includes("invalid_or_missing_width_measurement"));

    // Invalid measureWidthMm returns (NaN, Infinity, negative) -> printReady: false, unmeasured
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      const res = formatLocality(FUJI_NOTATION_FIXTURE, "compact", {
        maxWidthMm: 20,
        measureWidthMm: () => bad,
      });
      assert.equal(res.fit, "unmeasured");
      assert.equal(res.printReady, false);
      assert.equal(res.measuredWidthMm, null);
      assert.ok(res.warnings.includes("invalid_or_missing_width_measurement"));
    }

    // Combining characters counted by grapheme clusters (not UTF-16 length)
    const combiningRecord: ConfirmedLocalityRecord = {
      ...FUJI_NOTATION_FIXTURE,
      featureName: "Cafe\u0301",
      registeredShortName: undefined,
      siteNote: "か\u3099",
    };
    const combRes = formatLocality(combiningRecord, "standard");
    assert.equal(combRes.graphemeCount, countGraphemes(combRes.text));
    assert.ok(combRes.graphemeCount < combRes.text.length);
  });

  it("FLD-4: public share hides natural feature & site note by default, preserves locale options, and never leaks sentinels", () => {
    const SENTINEL_FEATURE = "SECRET_ORCHID_PEAK_991";
    const SENTINEL_NOTE = "SECRET_TRAP_UNDER_MOSS_774";
    const SENTINEL_VERBATIM = "VERBATIM_GPS_35.12345_138.98765";

    const sensitiveRecord: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "CA",
      countryName: "Canada",
      countryNameJa: "カナダ",
      admin1: "British Columbia",
      admin1Ja: "ブリティッシュコロンビア州",
      admin2: "Squamish-Lillooet",
      admin2Ja: "スコーミッシュ",
      featureName: SENTINEL_FEATURE,
      featureNameJa: `${SENTINEL_FEATURE}_JA`,
      registeredShortName: `${SENTINEL_FEATURE}_SHORT`,
      featureType: "mountain",
      confirmedCardinal: "north",
      siteNote: SENTINEL_NOTE,
      siteNoteJa: `${SENTINEL_NOTE}_JA`,
      verbatimText: SENTINEL_VERBATIM,
      source: { datasetId: "syn", dataVersion: "1.0.0", recordId: "rec-sec-1" },
    };

    const rulesTsv = [
      "locale\tcountry_code\tfeature_scope\twritten_form\tcandidate\tscope_policy\tsource_url\tnote",
      "en-CA\tCA\tprovince_or_territory\tBritish Columbia\tB.C.\tprint_opt_in\thttps://example.invalid/ca\ttraditional",
    ].join("\n");
    const catalog = createLocaleRuleCatalog(parseLocaleRulesTsv(rulesTsv));

    const formatOpts = {
      language: "en" as const,
      omitCountryForDomestic: true,
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["print_opt_in" as const],
    };
    const formatted = formatLocality(sensitiveRecord, "compact", formatOpts);
    assert.ok(formatted.text.includes("B.C."));

    // Default options MUST hide natural feature and site note
    const shareDefault = createPublicSharePayload(sensitiveRecord, formatted, {
      formatOptions: formatOpts,
    });
    const shareJson = JSON.stringify(shareDefault);
    assert.equal(shareDefault.coordinatesIncluded, false);
    assert.ok(shareDefault.redactedFields.includes("naturalFeature"));
    assert.ok(shareDefault.redactedFields.includes("siteNote"));
    assert.ok(shareDefault.warnings.includes("preview_required_before_public_share"));
    assert.ok(shareDefault.text.includes("B.C."));
    assert.equal(shareDefault.text.includes("CA:"), false); // omitCountryForDomestic preserved
    assert.equal(shareJson.includes(SENTINEL_FEATURE), false);
    assert.equal(shareJson.includes(SENTINEL_NOTE), false);
    assert.equal(shareJson.includes(SENTINEL_VERBATIM), false);
    assert.equal(shareJson.includes("35.12345"), false);
    assert.equal(shareJson.includes("138.98765"), false);

    // Language preservation check (ja)
    const jaFormatted = formatLocality(sensitiveRecord, "standard", { language: "ja" });
    const jaShare = createPublicSharePayload(sensitiveRecord, jaFormatted);
    assert.ok(jaShare.text.includes("カナダ"));
    assert.equal(JSON.stringify(jaShare).includes(SENTINEL_FEATURE), false);
    assert.equal(JSON.stringify(jaShare).includes(SENTINEL_NOTE), false);

    // Granularity: country_only omits admin1/admin2
    const countryOnly = createPublicSharePayload(sensitiveRecord, formatted, {
      granularity: "country_only",
      formatOptions: { language: "en" },
    });
    assert.equal(countryOnly.text, "CA");
    assert.ok(countryOnly.redactedFields.includes("admin1"));
    assert.ok(countryOnly.redactedFields.includes("admin2"));
  });

  it("issue #1: includes linked quickstart and ensures all relative README links are packaged", () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      files?: string[];
    };
    const patterns = pkg.files ?? [];
    assert.equal(patterns.includes("examples/quickstart.mjs"), true, "package.json files must include examples/quickstart.mjs");
    assert.equal(patterns.includes("examples"), false, "do not broaden package.json files to the whole examples directory");
    assert.equal(existsSync(resolve(process.cwd(), "examples/quickstart.mjs")), true);

    const isPackaged = (relPath: string): boolean => {
      const normalized = relPath.replace(/^\.\//, "");
      if (["LICENSE", "README.md", "package.json"].includes(normalized)) return true;
      return patterns.some((pat) => {
        const clean = pat.replace(/^\.\//, "").replace(/\/$/, "");
        if (clean === normalized) return true;
        if (clean.includes("*")) {
          const escaped = clean.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
          return new RegExp(`^${escaped}$`).test(normalized);
        }
        return normalized.startsWith(`${clean}/`);
      });
    };

    const broken: string[] = [];
    for (const readme of ["README.md", "README.ja.md"]) {
      const full = resolve(process.cwd(), readme);
      if (!existsSync(full)) continue;
      const text = readFileSync(full, "utf8");
      for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
        const rawTarget = (match[1] ?? "").trim();
        if (!rawTarget || /^(?:https?:|mailto:|#)/i.test(rawTarget)) continue;
        const target = rawTarget.split("#")[0] ?? "";
        if (!target) continue;
        if (!existsSync(resolve(process.cwd(), target)) || !isPackaged(target)) {
          broken.push(`${readme} -> ${target}`);
        }
      }
    }
    assert.deepEqual(broken, [], `Unpackaged or missing README link targets: ${broken.join(", ")}`);
  });
});
