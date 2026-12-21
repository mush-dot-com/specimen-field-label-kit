import { compareCodePoint, distanceToPolygonBoundaryM, haversineDistanceM, isPointInPolygon, } from "./geo.js";
import { DatasetValidationError, } from "./types.js";
const VALID_SOURCE_KINDS = new Set(["synthetic", "authoritative", "user_supplied"]);
function isValidLonLat(pt) {
    return (Array.isArray(pt) &&
        pt.length === 2 &&
        typeof pt[0] === "number" &&
        Number.isFinite(pt[0]) &&
        pt[0] >= -180 &&
        pt[0] <= 180 &&
        typeof pt[1] === "number" &&
        Number.isFinite(pt[1]) &&
        pt[1] >= -90 &&
        pt[1] <= 90);
}
function isValidRing(ring) {
    if (!Array.isArray(ring) || ring.length < 4)
        return false;
    return ring.every(isValidLonLat);
}
function isClosedRing(ring) {
    if (ring.length < 4)
        return false;
    const first = ring[0];
    const last = ring[ring.length - 1];
    return first[0] === last[0] && first[1] === last[1];
}
/**
 * Converts a single-ring GeoJSON Polygon Feature (coordinates in [lon, lat] order)
 * into an AdminBoundaryRecord. Explicitly rejects MultiPolygon, non-Polygon geometries,
 * polygons with holes (coordinates.length > 1), unclosed rings, and out-of-range coordinates.
 */
export function convertGeoJsonFeatureToAdminBoundary(feature, meta) {
    const issues = [];
    if (!meta.recordId || meta.recordId.trim().length === 0) {
        issues.push("meta.recordId must be a non-empty string");
    }
    if (!meta.adminId || meta.adminId.trim().length === 0) {
        issues.push("meta.adminId must be a non-empty string");
    }
    if (!meta.countryCode || meta.countryCode.trim().length === 0) {
        issues.push("meta.countryCode must be a non-empty string");
    }
    if (feature === null || typeof feature !== "object" || Array.isArray(feature)) {
        issues.push("feature must be a GeoJSON Feature object");
        throw new DatasetValidationError(issues);
    }
    const f = feature;
    if (f.type !== "Feature") {
        issues.push(`expected GeoJSON type "Feature", got ${String(f.type)}`);
    }
    const geometry = f.geometry;
    if (!geometry || typeof geometry !== "object" || Array.isArray(geometry)) {
        issues.push("feature.geometry must be an object");
        throw new DatasetValidationError(issues);
    }
    if (geometry.type !== "Polygon") {
        issues.push(`unsupported GeoJSON geometry type "${String(geometry.type)}" (only single-ring Polygon is supported)`);
        throw new DatasetValidationError(issues);
    }
    const coords = geometry.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) {
        issues.push("Polygon geometry.coordinates must be a non-empty array of linear rings");
        throw new DatasetValidationError(issues);
    }
    if (coords.length > 1) {
        issues.push(`Polygon with holes is not supported (${coords.length} rings found; refusing to silently drop inner rings)`);
        throw new DatasetValidationError(issues);
    }
    const outerRing = coords[0];
    if (!isValidRing(outerRing)) {
        issues.push("Polygon outer ring must contain at least 4 valid [lon, lat] coordinate pairs");
        throw new DatasetValidationError(issues);
    }
    if (!isClosedRing(outerRing)) {
        issues.push("Polygon outer ring must be closed (first [lon, lat] must equal last [lon, lat])");
    }
    if (issues.length > 0) {
        throw new DatasetValidationError(issues);
    }
    return Object.freeze({
        recordId: meta.recordId,
        adminId: meta.adminId,
        countryCode: meta.countryCode.trim().toUpperCase(),
        countryName: meta.countryName,
        countryNameJa: meta.countryNameJa,
        admin1: meta.admin1,
        admin1Ja: meta.admin1Ja,
        admin2: meta.admin2,
        admin2Ja: meta.admin2Ja,
        ring: Object.freeze(outerRing.map((pt) => Object.freeze([pt[0], pt[1]]))),
    });
}
export function validateGeoDataset(input) {
    const issues = [];
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw new DatasetValidationError(["dataset must be an object"]);
    }
    const obj = input;
    const manifest = obj.manifest;
    if (!manifest || typeof manifest !== "object") {
        issues.push("manifest must be an object");
    }
    else {
        for (const key of [
            "schemaVersion",
            "datasetId",
            "dataVersion",
            "sourceDescription",
            "redistributionTerms",
        ]) {
            if (typeof manifest[key] !== "string" || manifest[key].trim().length === 0) {
                issues.push(`manifest.${key} must be a non-empty string`);
            }
        }
        if (manifest.sourceKind !== undefined &&
            (typeof manifest.sourceKind !== "string" || !VALID_SOURCE_KINDS.has(manifest.sourceKind))) {
            issues.push(`manifest.sourceKind must be one of "synthetic" | "authoritative" | "user_supplied"`);
        }
    }
    if (!Array.isArray(obj.adminBoundaries)) {
        issues.push("adminBoundaries must be an array");
    }
    if (!Array.isArray(obj.naturalFeatures)) {
        issues.push("naturalFeatures must be an array");
    }
    if (issues.length > 0)
        throw new DatasetValidationError(issues);
    const adminIds = new Set();
    const recordIds = new Set();
    for (const [idx, raw] of obj.adminBoundaries.entries()) {
        if (!raw.recordId || recordIds.has(raw.recordId)) {
            issues.push(`adminBoundaries[${idx}]: invalid or duplicate recordId`);
        }
        else {
            recordIds.add(raw.recordId);
        }
        if (!raw.adminId || adminIds.has(raw.adminId)) {
            issues.push(`adminBoundaries[${idx}]: invalid or duplicate adminId`);
        }
        else {
            adminIds.add(raw.adminId);
        }
        if (!isValidRing(raw.ring)) {
            issues.push(`adminBoundaries[${idx}]: invalid polygon ring`);
        }
    }
    const placeIds = new Set();
    for (const [idx, raw] of obj.naturalFeatures.entries()) {
        if (!raw.recordId || recordIds.has(raw.recordId)) {
            issues.push(`naturalFeatures[${idx}]: invalid or duplicate recordId`);
        }
        else {
            recordIds.add(raw.recordId);
        }
        if (!raw.placeId || placeIds.has(raw.placeId)) {
            issues.push(`naturalFeatures[${idx}]: invalid or duplicate placeId`);
        }
        else {
            placeIds.add(raw.placeId);
        }
        if (raw.geometry.kind === "polygon") {
            if (!isValidRing(raw.geometry.ring)) {
                issues.push(`naturalFeatures[${idx}]: invalid polygon ring`);
            }
        }
        else if (raw.geometry.kind === "point") {
            if (!Number.isFinite(raw.geometry.lat) ||
                raw.geometry.lat < -90 ||
                raw.geometry.lat > 90 ||
                !Number.isFinite(raw.geometry.lon) ||
                raw.geometry.lon < -180 ||
                raw.geometry.lon > 180 ||
                !Number.isFinite(raw.geometry.searchRadiusM) ||
                raw.geometry.searchRadiusM <= 0) {
                issues.push(`naturalFeatures[${idx}]: invalid point geometry`);
            }
        }
        else {
            issues.push(`naturalFeatures[${idx}]: unknown geometry kind`);
        }
    }
    if (issues.length > 0)
        throw new DatasetValidationError(issues);
    return input;
}
export function createLocalGeoResolver(dataset) {
    const validated = validateGeoDataset(dataset);
    const { datasetId, dataVersion } = validated.manifest;
    // Detect duplicate natural feature names across the dataset to flag disambiguation
    const nameCounts = new Map();
    for (const feat of validated.naturalFeatures) {
        const key = feat.name.normalize("NFKC").trim().toLowerCase();
        nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
    function resolve(measurement, options = {}) {
        const warnings = [];
        const warningSet = new Set();
        const addWarning = (code) => {
            if (!warningSet.has(code)) {
                warningSet.add(code);
                warnings.push(code);
            }
        };
        const { lat, lon, accuracyM } = measurement;
        const adminCandidates = [];
        const insideAdmins = [];
        for (const boundary of validated.adminBoundaries) {
            const inside = isPointInPolygon(lat, lon, boundary.ring);
            const distToEdge = distanceToPolygonBoundaryM(lat, lon, boundary.ring);
            if (inside) {
                insideAdmins.push(boundary);
            }
            if (inside || distToEdge <= accuracyM) {
                const nearBoundary = distToEdge <= accuracyM;
                const reasons = inside ? ["within_admin_polygon"] : ["within_accuracy_of_boundary"];
                if (nearBoundary) {
                    reasons.push("accuracy_circle_touches_boundary");
                }
                adminCandidates.push(Object.freeze({
                    adminId: boundary.adminId,
                    countryCode: boundary.countryCode,
                    countryName: boundary.countryName,
                    countryNameJa: boundary.countryNameJa,
                    admin1: boundary.admin1,
                    admin1Ja: boundary.admin1Ja,
                    admin2: boundary.admin2,
                    admin2Ja: boundary.admin2Ja,
                    basis: inside && !nearBoundary ? "within_area" : "boundary_crossing",
                    distanceToBoundaryM: distToEdge,
                    reasonCodes: Object.freeze(reasons),
                    source: Object.freeze({ datasetId, dataVersion, recordId: boundary.recordId }),
                }));
            }
        }
        // Deterministic order: within_area first, then shortest distanceToBoundaryM, then adminId
        adminCandidates.sort((a, b) => {
            const basisRank = (x) => (x.basis === "within_area" ? 0 : 1);
            const br = basisRank(a) - basisRank(b);
            if (br !== 0)
                return br;
            if (a.distanceToBoundaryM !== b.distanceToBoundaryM) {
                return a.distanceToBoundaryM - b.distanceToBoundaryM;
            }
            return compareCodePoint(a.adminId, b.adminId);
        });
        let adminStatus;
        if (adminCandidates.length === 0) {
            adminStatus = "out_of_coverage";
            addWarning("out_of_coverage");
        }
        else if (insideAdmins.length > 1) {
            adminStatus = "needs_review";
            addWarning("boundary_overlap");
        }
        else if (adminCandidates.length > 1 || adminCandidates[0].basis === "boundary_crossing") {
            adminStatus = "needs_review";
            addWarning("boundary_crossing");
        }
        else {
            adminStatus = "matched";
        }
        // Check explicit country hint conflicts without replacing resolved data
        if (options.expectedCountryCode && adminCandidates.length > 0) {
            const expected = options.expectedCountryCode.trim().toUpperCase();
            const matchesAny = adminCandidates.some((c) => c.countryCode.toUpperCase() === expected);
            if (!matchesAny) {
                adminStatus = "needs_review";
                addWarning("country_conflict");
            }
        }
        // Natural feature candidates
        const naturalCandidates = [];
        for (const feat of validated.naturalFeatures) {
            const nameKey = feat.name.normalize("NFKC").trim().toLowerCase();
            const isDuplicateName = (nameCounts.get(nameKey) ?? 0) > 1;
            if (feat.geometry.kind === "polygon") {
                const inside = isPointInPolygon(lat, lon, feat.geometry.ring);
                if (!inside)
                    continue;
                const reasons = ["within_feature_area"];
                if (isDuplicateName) {
                    reasons.push("duplicate_feature_name");
                    addWarning("duplicate_feature_name");
                }
                naturalCandidates.push(Object.freeze({
                    placeId: feat.placeId,
                    name: feat.name,
                    ...(feat.nameJa !== undefined ? { nameJa: feat.nameJa } : {}),
                    ...(feat.registeredShortName !== undefined
                        ? { registeredShortName: feat.registeredShortName }
                        : {}),
                    countryCode: feat.countryCode,
                    adminPath: Object.freeze([...feat.adminPath]),
                    featureType: feat.featureType,
                    basis: "within_area",
                    distanceM: 0,
                    reasonCodes: Object.freeze(reasons),
                    source: Object.freeze({ datasetId, dataVersion, recordId: feat.recordId }),
                }));
            }
            else {
                const dist = haversineDistanceM(lat, lon, feat.geometry.lat, feat.geometry.lon);
                if (dist > feat.geometry.searchRadiusM + accuracyM)
                    continue;
                const reasons = ["nearby_point_not_proof_of_presence"];
                if (feat.featureType === "mountain") {
                    reasons.push("summit_not_inferred");
                }
                if (isDuplicateName) {
                    reasons.push("duplicate_feature_name");
                    addWarning("duplicate_feature_name");
                }
                naturalCandidates.push(Object.freeze({
                    placeId: feat.placeId,
                    name: feat.name,
                    ...(feat.nameJa !== undefined ? { nameJa: feat.nameJa } : {}),
                    ...(feat.registeredShortName !== undefined
                        ? { registeredShortName: feat.registeredShortName }
                        : {}),
                    countryCode: feat.countryCode,
                    adminPath: Object.freeze([...feat.adminPath]),
                    featureType: feat.featureType,
                    basis: "nearby_point",
                    distanceM: Math.round(dist * 10) / 10,
                    reasonCodes: Object.freeze(reasons),
                    source: Object.freeze({ datasetId, dataVersion, recordId: feat.recordId }),
                }));
            }
        }
        naturalCandidates.sort((a, b) => {
            const rank = (x) => (x.basis === "within_area" ? 0 : 1);
            const r = rank(a) - rank(b);
            if (r !== 0)
                return r;
            if (a.distanceM !== b.distanceM)
                return a.distanceM - b.distanceM;
            return compareCodePoint(a.placeId, b.placeId);
        });
        if (naturalCandidates.length > 0 && naturalCandidates.some((c) => c.basis === "nearby_point")) {
            addWarning("nearby_candidate_requires_human_confirmation");
        }
        return Object.freeze({
            measurement: Object.freeze({ ...measurement }),
            adminStatus,
            adminCandidates: Object.freeze(adminCandidates),
            naturalCandidates: Object.freeze(naturalCandidates),
            warnings: Object.freeze(warnings),
            dataVersion,
        });
    }
    return Object.freeze({ resolve });
}
