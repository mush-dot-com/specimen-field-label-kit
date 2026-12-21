import { formatLocality } from "./format.js";
import type {
  ConfirmedLocalityRecord,
  FormatLocalityResult,
  LedgerExportBundle,
  LedgerExportOptions,
  LedgerExportPayload,
  PrintLabelPayload,
  PublicShareOptions,
  PublicSharePayload,
} from "./types.js";

/**
 * Builds a print-ready copy payload. Coordinates are NEVER included.
 */
export function createPrintLabelPayload(
  record: ConfirmedLocalityRecord,
  formatted: FormatLocalityResult,
): PrintLabelPayload {
  return Object.freeze({
    kind: "print_label",
    text: formatted.text,
    profile: formatted.profile,
    language: formatted.language,
    rulesetVersion: formatted.rulesetVersion,
    fit: formatted.fit,
    printReady: formatted.printReady,
    warnings: formatted.warnings,
    source: record.source,
  });
}

/**
 * Builds a public-share payload using an allowlist-only record with NO coordinates.
 * Defaults to hideNaturalFeature=true and hideSiteNote=true so sensitive site details
 * are omitted unless explicitly enabled. Re-formats using the original language,
 * country-omission flag, and any provided locale rules without leaking masked fields.
 * Free-text fields may still contain sensitive strings that cannot be exhaustively detected;
 * always show a preview to the user before sharing.
 */
export function createPublicSharePayload(
  record: ConfirmedLocalityRecord,
  formatted: FormatLocalityResult,
  options: PublicShareOptions = {},
): PublicSharePayload {
  const hideNaturalFeature = options.hideNaturalFeature ?? true;
  const hideSiteNote = options.hideSiteNote ?? true;
  const granularity = options.granularity ?? "all";
  const redactedFields: string[] = [];

  const includeAdmin1 = granularity !== "country_only";
  const includeAdmin2 = granularity === "admin2" || granularity === "all";
  const includeAdmin3 = granularity === "all";

  if (!includeAdmin1 && (record.admin1 || record.admin1Ja)) redactedFields.push("admin1");
  if (!includeAdmin2 && (record.admin2 || record.admin2Ja)) redactedFields.push("admin2");
  if (!includeAdmin3 && (record.admin3 || record.admin3Ja)) redactedFields.push("admin3");
  if (hideNaturalFeature) redactedFields.push("naturalFeature");
  if (hideSiteNote) redactedFields.push("siteNote");

  const sanitizedSource = Object.freeze({
    datasetId: record.source.datasetId,
    dataVersion: record.source.dataVersion,
    recordId: record.source.recordId,
  });

  // Strictly allowlist permitted fields; NEVER spread record or include verbatimText.
  const sanitizedRecord: ConfirmedLocalityRecord = {
    confirmed: record.confirmed,
    countryCode: record.countryCode,
    countryName: record.countryName,
    ...(record.countryNameJa !== undefined ? { countryNameJa: record.countryNameJa } : {}),
    ...(includeAdmin1 && record.admin1 !== undefined ? { admin1: record.admin1 } : {}),
    ...(includeAdmin1 && record.admin1Ja !== undefined ? { admin1Ja: record.admin1Ja } : {}),
    ...(includeAdmin2 && record.admin2 !== undefined ? { admin2: record.admin2 } : {}),
    ...(includeAdmin2 && record.admin2Ja !== undefined ? { admin2Ja: record.admin2Ja } : {}),
    ...(includeAdmin3 && record.admin3 !== undefined ? { admin3: record.admin3 } : {}),
    ...(includeAdmin3 && record.admin3Ja !== undefined ? { admin3Ja: record.admin3Ja } : {}),
    ...(!hideNaturalFeature && record.featureName !== undefined
      ? { featureName: record.featureName }
      : {}),
    ...(!hideNaturalFeature && record.featureNameJa !== undefined
      ? { featureNameJa: record.featureNameJa }
      : {}),
    ...(!hideNaturalFeature && record.registeredShortName !== undefined
      ? { registeredShortName: record.registeredShortName }
      : {}),
    featureType: record.featureType,
    ...(!hideSiteNote && record.confirmedCardinal !== undefined
      ? { confirmedCardinal: record.confirmedCardinal }
      : {}),
    ...(!hideSiteNote && record.siteNote !== undefined ? { siteNote: record.siteNote } : {}),
    ...(!hideSiteNote && record.siteNoteJa !== undefined
      ? { siteNoteJa: record.siteNoteJa }
      : {}),
    source: sanitizedSource,
  };

  const formatOpts = {
    ...options.formatOptions,
    language: options.formatOptions?.language ?? formatted.language,
    omitCountryForDomestic:
      granularity === "country_only"
        ? false
        : (options.formatOptions?.omitCountryForDomestic ??
          formatted.omittedFields.includes("country")),
  };

  const reformatted = formatLocality(sanitizedRecord, formatted.profile, formatOpts);
  const warnings = [...reformatted.warnings];
  if (!warnings.includes("preview_required_before_public_share")) {
    warnings.push("preview_required_before_public_share");
  }

  return Object.freeze({
    kind: "public_share",
    text: reformatted.text,
    redactedFields: Object.freeze(redactedFields),
    coordinatesIncluded: false,
    warnings: Object.freeze(warnings),
    source: sanitizedSource,
  });
}

/**
 * Builds the 4-section ledger JSON export.
 * Coordinates are OMITTED by default and included ONLY when includeCoordinates: true.
 */
export function createLedgerJsonExport(
  bundle: LedgerExportBundle,
  options: LedgerExportOptions = {},
): LedgerExportPayload {
  const includeCoordinates = Boolean(options.includeCoordinates);
  const measurement = bundle.measurement
    ? Object.freeze({
        ...(includeCoordinates
          ? { lat: bundle.measurement.lat, lon: bundle.measurement.lon }
          : {}),
        accuracyM: bundle.measurement.accuracyM,
        measuredAt: bundle.measurement.measuredAt,
        source: bundle.measurement.source,
      })
    : null;

  return Object.freeze({
    schemaVersion: "0.1.0",
    coordinatesIncluded: includeCoordinates && bundle.measurement !== null,
    measurement,
    placeCandidates: bundle.placeCandidates,
    confirmedLocality: bundle.confirmedLocality,
    labelVariants: bundle.labelVariants,
  });
}
