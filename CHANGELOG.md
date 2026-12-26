# Changelog

## 0.2.1

- Include the linked quickstart example in the package and test README links.

All notable changes to `specimen-field-label-kit` are documented in this file.

## [0.2.0] - 2026-12-21

### Added
- `DatasetSourceKind` (`"synthetic" | "authoritative" | "user_supplied"`), optional `manifest.sourceKind`, and `GeoDataset` type (`SyntheticGeoDataset` retained as a backwards-compatible alias).
- `convertGeoJsonFeatureToAdminBoundary(feature, meta)` for converting single-ring GeoJSON `Polygon` features (`[lon, lat]` order) into `AdminBoundaryRecord`. Explicitly throws `DatasetValidationError` on polygons with holes (`coordinates.length > 1`), `MultiPolygon`, non-`Polygon` geometries, unclosed rings, or invalid coordinates.
- `PublicShareGranularity` (`"country_only" | "admin1" | "admin2" | "all"`) and `formatOptions` on `PublicShareOptions`.
- Section 4 (local real-boundary verification table, all `未確認`) in `MANUAL-VERIFICATION-CHECKLIST.md`.
- `.github/workflows/ci.yml` for Windows/Linux Node 20/22 checks and `package.json` `files` allowlist + `engines`.

### Changed (Breaking / Safety Defaults)
- **`FORMAT_RULESET_VERSION` bumped to `0.2.0`.**
- **`printReady` tightened**: Now `true` only when `record.confirmed === true` AND every specified budget (`maxGraphemes`, `maxWidthMm`) is valid and passes. If `maxWidthMm` is specified without `measureWidthMm`, or `measureWidthMm` returns a non-finite or negative value, `printReady` is `false`, `fit` is `"unmeasured"`, and warning `"invalid_or_missing_width_measurement"` is emitted.
- **`createPublicSharePayload` defaults hardened**: `hideNaturalFeature` and `hideSiteNote` now default to `true`. The sanitized record is rebuilt strictly from allowlisted fields (never copying `verbatimText` or coordinates) and re-formatted while preserving original `language`, `omitCountryForDomestic`, and optional `formatOptions` (including locale rule catalogs). Adds `"preview_required_before_public_share"` warning.
- Demo `#share-hide-feature` and `#share-hide-note` checkboxes are now checked by default and pass active format/locale options into public-share preview generation.

### Fixed
- Prevents silent fallback to outer rings on polygons with holes and prevents printing unmeasured/invalid-width labels when `maxWidthMm` is requested.

## [0.1.0] - 2026-12-21
- Initial modular release consuming `field-gps-quality`, `specimen-locale-rules-data`, and `specimen-natural-places-data`.
