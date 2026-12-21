export type {
  CaptureClock,
  CaptureSession,
  CaptureState,
  CaptureStatus,
  FieldMeasurement,
  GeoObservation,
  GeolocationCoordsLike,
  GeolocationLike,
  GeolocationPositionErrorLike,
  GeolocationPositionLike,
  GeolocationWatchOptions,
  MeasurementSource,
  QualityConfig,
  QualityEvaluation,
  QualityStatus,
} from "field-gps-quality";
import type { FieldMeasurement, MeasurementSource } from "field-gps-quality";

export type FeatureType =
  | "mountain"
  | "river"
  | "island"
  | "locality"
  | "municipality"
  | "other";

/** [lon, lat] coordinate pair (GeoJSON order) */
export type LonLat = readonly [number, number];

export type DatasetSourceKind = "synthetic" | "authoritative" | "user_supplied";

export type DatasetManifest = Readonly<{
  schemaVersion: string;
  datasetId: string;
  dataVersion: string;
  sourceDescription: string;
  redistributionTerms: string;
  sourceKind?: DatasetSourceKind;
}>;

export type AdminBoundaryRecord = Readonly<{
  recordId: string;
  adminId: string;
  countryCode: string;
  countryName: string;
  countryNameJa: string;
  admin1: string;
  admin1Ja: string;
  admin2: string;
  admin2Ja: string;
  ring: readonly LonLat[];
}>;

export type NaturalFeatureGeometry =
  | Readonly<{
      kind: "point";
      lat: number;
      lon: number;
      searchRadiusM: number;
    }>
  | Readonly<{
      kind: "polygon";
      ring: readonly LonLat[];
    }>;

export type NaturalFeatureRecord = Readonly<{
  recordId: string;
  placeId: string;
  name: string;
  nameJa?: string;
  registeredShortName?: string;
  featureType: FeatureType;
  countryCode: string;
  adminPath: readonly string[];
  geometry: NaturalFeatureGeometry;
}>;

export type GeoDataset = Readonly<{
  manifest: DatasetManifest;
  adminBoundaries: readonly AdminBoundaryRecord[];
  naturalFeatures: readonly NaturalFeatureRecord[];
}>;

/** Backwards-compatible alias for GeoDataset. */
export type SyntheticGeoDataset = GeoDataset;

export type GeoJsonAdminMeta = Readonly<{
  recordId: string;
  adminId: string;
  countryCode: string;
  countryName: string;
  countryNameJa: string;
  admin1: string;
  admin1Ja: string;
  admin2: string;
  admin2Ja: string;
}>;

export type SourceRef = Readonly<{
  datasetId: string;
  dataVersion: string;
  recordId: string;
}>;

/**
 * Interoperability contract compatible with specimen-locality-kit candidates.
 */
export type LocalityCandidateRef = Readonly<{
  placeId: string;
  name: string;
  countryCode: string;
  adminPath: readonly string[];
  featureType: FeatureType;
  source: SourceRef;
}>;

export type CandidateBasis = "within_area" | "nearby_point" | "manual";

export type AdminCandidate = Readonly<{
  adminId: string;
  countryCode: string;
  countryName: string;
  countryNameJa: string;
  admin1: string;
  admin1Ja: string;
  admin2: string;
  admin2Ja: string;
  basis: "within_area" | "boundary_crossing";
  distanceToBoundaryM: number;
  reasonCodes: readonly string[];
  source: SourceRef;
}>;

export type NaturalPlaceCandidate = LocalityCandidateRef &
  Readonly<{
    nameJa?: string;
    registeredShortName?: string;
    basis: CandidateBasis;
    distanceM: number;
    reasonCodes: readonly string[];
  }>;

export type AdminResolutionStatus =
  | "matched"
  | "needs_review"
  | "out_of_coverage";

export type ResolveResult = Readonly<{
  measurement: FieldMeasurement;
  adminStatus: AdminResolutionStatus;
  adminCandidates: readonly AdminCandidate[];
  naturalCandidates: readonly NaturalPlaceCandidate[];
  warnings: readonly string[];
  dataVersion: string;
}>;

export type ResolveOptions = Readonly<{
  expectedCountryCode?: string;
  expectedCountryText?: string;
}>;

export type LocalityResolver = Readonly<{
  resolve: (measurement: FieldMeasurement, options?: ResolveOptions) => ResolveResult;
}>;

export type CardinalDirection =
  | "north"
  | "south"
  | "east"
  | "west"
  | "northeast"
  | "northwest"
  | "southeast"
  | "southwest";

export type AdminFieldKey = "country" | "admin1" | "admin2" | "admin3";

export type ConfirmedLocalityRecord = Readonly<{
  confirmed: boolean;
  countryCode: string;
  countryName: string;
  countryNameJa?: string;
  admin1?: string;
  admin1Ja?: string;
  admin2?: string;
  admin2Ja?: string;
  admin3?: string;
  admin3Ja?: string;
  featureName?: string;
  featureNameJa?: string;
  registeredShortName?: string;
  featureType: FeatureType;
  confirmedCardinal?: CardinalDirection;
  siteNote?: string;
  siteNoteJa?: string;
  verbatimText?: string;
  disambiguationRequired?: boolean;
  disambiguatingAdminKeys?: readonly AdminFieldKey[];
  source: SourceRef;
}>;

export type FormatProfile = "detailed" | "standard" | "compact";

export type FitStatus = "fits" | "over_budget" | "unmeasured";

export type LabelMeasureFn = (text: string) => number;

export type FormatLocalityOptions = Readonly<{
  language?: "en" | "ja";
  omitCountryForDomestic?: boolean;
  maxGraphemes?: number;
  maxWidthMm?: number;
  measureWidthMm?: LabelMeasureFn;
  allowRiverAbbreviation?: boolean;
  allowIslandAbbreviation?: boolean;
  localeRuleCatalog?: import("./locale-rules.js").LocaleRuleCatalog;
  enabledLocalePolicies?: readonly import("./locale-rules.js").LocaleRulePolicy[];
}>;

export type FormatChange = Readonly<{
  field: string;
  from: string;
  to: string;
  ruleId: string;
  reason: string;
}>;

export type FormatLocalityResult = Readonly<{
  profile: FormatProfile;
  language: "en" | "ja";
  rulesetVersion: string;
  text: string;
  graphemeCount: number;
  measuredWidthMm: number | null;
  ruleIds: readonly string[];
  changes: readonly FormatChange[];
  omittedFields: readonly string[];
  warnings: readonly string[];
  suggestions: readonly string[];
  fit: FitStatus;
  printReady: boolean;
}>;

export type LabelVariants = Readonly<{
  detailed: FormatLocalityResult;
  standard: FormatLocalityResult;
  compact: FormatLocalityResult;
}>;

export type PrintLabelPayload = Readonly<{
  kind: "print_label";
  text: string;
  profile: FormatProfile;
  language: "en" | "ja";
  rulesetVersion: string;
  fit: FitStatus;
  printReady: boolean;
  warnings: readonly string[];
  source: SourceRef;
}>;

export type PublicShareGranularity = "country_only" | "admin1" | "admin2" | "all";

export type PublicShareOptions = Readonly<{
  hideNaturalFeature?: boolean;
  hideSiteNote?: boolean;
  granularity?: PublicShareGranularity;
  formatOptions?: FormatLocalityOptions;
}>;

export type PublicSharePayload = Readonly<{
  kind: "public_share";
  text: string;
  redactedFields: readonly string[];
  coordinatesIncluded: false;
  warnings: readonly string[];
  source: SourceRef;
}>;

export type LedgerExportBundle = Readonly<{
  measurement: FieldMeasurement | null;
  placeCandidates: ResolveResult | null;
  confirmedLocality: ConfirmedLocalityRecord;
  labelVariants: LabelVariants;
}>;

export type LedgerExportOptions = Readonly<{
  includeCoordinates?: boolean;
}>;

export type LedgerExportPayload = Readonly<{
  schemaVersion: "0.1.0";
  coordinatesIncluded: boolean;
  measurement: Readonly<{
    lat?: number;
    lon?: number;
    accuracyM: number;
    measuredAt: string;
    source: MeasurementSource;
  }> | null;
  placeCandidates: ResolveResult | null;
  confirmedLocality: ConfirmedLocalityRecord;
  labelVariants: LabelVariants;
}>;

export class DatasetValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid geo dataset: ${issues.join("; ")}`);
    this.name = "DatasetValidationError";
    this.issues = Object.freeze([...issues]);
  }
}
