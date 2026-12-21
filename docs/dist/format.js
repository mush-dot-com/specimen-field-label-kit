import { countGraphemes } from "./geo.js";
export const FORMAT_RULESET_VERSION = "0.2.0";
const CARDINAL_SHORT_EN = {
    north: "N",
    south: "S",
    east: "E",
    west: "W",
    northeast: "NE",
    northwest: "NW",
    southeast: "SE",
    southwest: "SW",
};
const KNOWN_ADMIN_SUFFIX_RE = /\s+(Pref\.|Prefecture|City|Town|Village|Ward|County|District|Province|Prov\.)$/i;
function stripAdminSuffix(value) {
    const next = value.replace(KNOWN_ADMIN_SUFFIX_RE, "").trim();
    if (next.length > 0 && next !== value) {
        return { result: next, stripped: true };
    }
    return { result: value, stripped: false };
}
function formatFeatureName(record, profile, language, options, changes, ruleIds, warnings) {
    if (language === "ja") {
        const jaName = record.featureNameJa ?? record.featureName;
        if (!jaName)
            return null;
        // Never strip kanji suffixes like "山" uniformly.
        return jaName;
    }
    const baseName = record.featureName;
    if (!baseName)
        return null;
    if (profile === "detailed") {
        return baseName;
    }
    // 0. Locale proper-name protection takes priority over structural abbreviation
    const catalog = options.localeRuleCatalog;
    const enabledPolicies = options.enabledLocalePolicies ?? [];
    if (catalog) {
        const protectedRule = catalog.isProtectedProperElement(record.countryCode, baseName);
        if (protectedRule) {
            ruleIds.push("locale_protect_full");
            warnings.push(`locale_protected_full:${protectedRule.countryCode}`);
            return baseName;
        }
        const blockedRule = catalog.getBlockedCollisionRule(record.countryCode, baseName);
        if (blockedRule) {
            warnings.push(`locale_blocked_collision:${blockedRule.countryCode}:${blockedRule.candidate}`);
        }
    }
    // 1. Registered short form always takes highest priority (never double-abbreviate)
    if (record.registeredShortName && record.registeredShortName.trim().length > 0) {
        const shortName = record.registeredShortName.trim();
        if (shortName !== baseName) {
            changes.push({
                field: "featureName",
                from: baseName,
                to: shortName,
                ruleId: "registered_short_name",
                reason: "Used registered short variant for confirmed feature",
            });
            ruleIds.push("registered_short_name");
        }
        return shortName;
    }
    // Guard: do not re-abbreviate already abbreviated forms like "Mt. Fuji" or "St. ..."
    if (/^(Mt|St)\.\s+/i.test(baseName)) {
        return baseName;
    }
    // 1b. Opt-in country+type-specific locale rule (e.g., MY Bukit -> Bkt., VN Núi -> N., MX Cerro -> C.)
    if (catalog && enabledPolicies.length > 0) {
        const localeMatch = catalog.findFeatureGenericAbbreviation(record.countryCode, baseName, record.featureType, enabledPolicies);
        if (localeMatch) {
            changes.push({
                field: "featureName",
                from: localeMatch.from,
                to: localeMatch.to,
                ruleId: `locale_${localeMatch.rule.scopePolicy}`,
                reason: `Applied ${localeMatch.rule.countryCode} rule (${localeMatch.rule.scopePolicy})`,
            });
            ruleIds.push(`locale_${localeMatch.rule.scopePolicy}`);
            return localeMatch.to;
        }
    }
    // 2. Structural abbreviation strictly scoped to confirmed featureType
    if (record.featureType === "mountain") {
        const replaced = baseName.replace(/^Mount\s+(?=\S)/, "Mt. ");
        if (replaced !== baseName) {
            changes.push({
                field: "featureName",
                from: baseName,
                to: replaced,
                ruleId: "mountain_mount_to_mt",
                reason: "Abbreviated leading 'Mount ' only for confirmed mountain featureType",
            });
            ruleIds.push("mountain_mount_to_mt");
            return replaced;
        }
    }
    // River / Island abbreviations are disabled by default unless explicitly opted in
    if (record.featureType === "river" && options.allowRiverAbbreviation) {
        const replaced = baseName.replace(/\s+River$/, " R.");
        if (replaced !== baseName) {
            changes.push({
                field: "featureName",
                from: baseName,
                to: replaced,
                ruleId: "river_opt_in_abbr",
                reason: "Abbreviated trailing 'River' with explicit opt-in profile option",
            });
            ruleIds.push("river_opt_in_abbr");
            return replaced;
        }
    }
    if (record.featureType === "island" && options.allowIslandAbbreviation) {
        const replaced = baseName.replace(/\s+Island$/, " Is.");
        if (replaced !== baseName) {
            changes.push({
                field: "featureName",
                from: baseName,
                to: replaced,
                ruleId: "island_opt_in_abbr",
                reason: "Abbreviated trailing 'Island' with explicit opt-in profile option",
            });
            ruleIds.push("island_opt_in_abbr");
            return replaced;
        }
    }
    return baseName;
}
function formatSiteNote(record, profile, language, changes, ruleIds) {
    if (language === "ja") {
        return record.siteNoteJa ?? record.siteNote ?? null;
    }
    const note = record.siteNote;
    if (!note)
        return null;
    if (profile === "compact" && record.confirmedCardinal) {
        const cardinal = record.confirmedCardinal;
        const shortDir = CARDINAL_SHORT_EN[cardinal];
        // Replace only a leading standalone word matching the CONFIRMED cardinal direction
        const re = new RegExp(`^${cardinal}\\b`, "i");
        if (re.test(note)) {
            const shortened = note.replace(re, shortDir);
            if (shortened !== note) {
                changes.push({
                    field: "siteNote",
                    from: note,
                    to: shortened,
                    ruleId: "confirmed_cardinal_abbr",
                    reason: `Abbreviated confirmed cardinal direction "${cardinal}" -> "${shortDir}"`,
                });
                ruleIds.push("confirmed_cardinal_abbr");
                return shortened;
            }
        }
    }
    return note;
}
/**
 * Formats a structured locality record into a display string for insect labels.
 * - Never mutates the input record or verbatimText.
 * - Never silently truncates when over budget.
 * - Protects country (unless explicitly omitted), disambiguating admin hierarchy,
 *   finest confirmed locality name, and meaning-changing notes.
 */
export function formatLocality(record, profile, options = {}) {
    const language = options.language ?? "en";
    const changes = [];
    const ruleIds = [];
    const omittedFields = [];
    const warnings = [];
    const suggestions = [];
    if (!record.confirmed) {
        warnings.push("unconfirmed_locality");
    }
    // Country handling
    const omitCountry = Boolean(options.omitCountryForDomestic);
    let countryPart = null;
    if (omitCountry) {
        omittedFields.push("country");
        changes.push({
            field: "country",
            from: language === "ja" ? (record.countryNameJa ?? record.countryName) : record.countryName,
            to: "",
            ruleId: "omit_country_domestic_opt_in",
            reason: "Country omitted by explicit user domestic-label opt-in",
        });
        ruleIds.push("omit_country_domestic_opt_in");
    }
    else if (language === "ja") {
        countryPart = record.countryNameJa ?? record.countryName;
    }
    else if (profile === "compact") {
        countryPart = record.countryCode.toUpperCase();
        if (countryPart !== record.countryName) {
            changes.push({
                field: "country",
                from: record.countryName,
                to: countryPart,
                ruleId: "country_iso_code",
                reason: "Used ISO country code for compact profile",
            });
            ruleIds.push("country_iso_code");
        }
    }
    else {
        countryPart = record.countryName;
    }
    // Admin hierarchy handling (never silently drop disambiguating levels)
    const protectedAdminKeys = new Set(record.disambiguatingAdminKeys ?? []);
    const catalog = options.localeRuleCatalog;
    const enabledPolicies = options.enabledLocalePolicies ?? [];
    let postalCodeUsedOnAdmin = false;
    const adminParts = [];
    const adminEntries = [
        { key: "admin1", en: record.admin1, ja: record.admin1Ja },
        { key: "admin2", en: record.admin2, ja: record.admin2Ja },
        { key: "admin3", en: record.admin3, ja: record.admin3Ja },
    ];
    for (const entry of adminEntries) {
        const raw = language === "ja" ? (entry.ja ?? entry.en) : entry.en;
        if (!raw)
            continue;
        if (catalog && language === "en" && profile !== "detailed") {
            const historicBlocked = catalog.getHistoricBlockedAdminRule(record.countryCode, raw);
            if (historicBlocked) {
                warnings.push(`locale_historic_admin_preserved:${historicBlocked.countryCode}`);
                adminParts.push(raw);
                continue;
            }
            const localeAdminMatch = catalog.findAdminAbbreviation(record.countryCode, raw, enabledPolicies);
            if (localeAdminMatch) {
                changes.push({
                    field: entry.key,
                    from: localeAdminMatch.from,
                    to: localeAdminMatch.to,
                    ruleId: `locale_${localeAdminMatch.rule.scopePolicy}`,
                    reason: `Applied ${localeAdminMatch.rule.countryCode} admin rule (${localeAdminMatch.rule.scopePolicy})`,
                });
                ruleIds.push(`locale_${localeAdminMatch.rule.scopePolicy}`);
                if (localeAdminMatch.rule.scopePolicy === "postal_opt_in") {
                    postalCodeUsedOnAdmin = true;
                }
                adminParts.push(localeAdminMatch.to);
                continue;
            }
        }
        // Always retain provided admin fields unless explicitly allowed; protect disambiguating ones.
        if (language === "en" && profile === "compact") {
            const { result, stripped } = stripAdminSuffix(raw);
            if (stripped) {
                changes.push({
                    field: entry.key,
                    from: raw,
                    to: result,
                    ruleId: "strip_known_admin_suffix",
                    reason: "Removed known administrative suffix while keeping core name",
                });
                if (!ruleIds.includes("strip_known_admin_suffix")) {
                    ruleIds.push("strip_known_admin_suffix");
                }
            }
            adminParts.push(result);
        }
        else {
            adminParts.push(raw);
        }
        void protectedAdminKeys;
    }
    // Force country context retention when postal_opt_in is used on admin (e.g., US "CA" vs Canada)
    if (postalCodeUsedOnAdmin && omitCountry) {
        warnings.push("postal_code_requires_country_context");
        const idx = omittedFields.indexOf("country");
        if (idx !== -1)
            omittedFields.splice(idx, 1);
        countryPart = record.countryCode.toUpperCase();
    }
    const featurePart = formatFeatureName(record, profile, language, options, changes, ruleIds, warnings);
    const notePart = formatSiteNote(record, profile, language, changes, ruleIds);
    let text;
    if (language === "ja") {
        const parts = [countryPart, ...adminParts, featurePart, notePart].filter((p) => Boolean(p && p.length > 0));
        text = parts.join(" ");
    }
    else if (profile === "compact" && countryPart !== null) {
        const rest = [...adminParts, featurePart, notePart].filter((p) => Boolean(p && p.length > 0));
        text = rest.length > 0 ? `${countryPart}: ${rest.join(", ")}` : countryPart;
    }
    else {
        const parts = [countryPart, ...adminParts, featurePart, notePart].filter((p) => Boolean(p && p.length > 0));
        text = parts.join(", ");
    }
    const graphemeCount = countGraphemes(text);
    let measuredWidthMm = null;
    let fit = "unmeasured";
    let overBudget = false;
    let widthConstraintValid = true;
    let graphemeConstraintValid = true;
    if (options.maxWidthMm !== undefined) {
        if (!Number.isFinite(options.maxWidthMm) || options.maxWidthMm <= 0) {
            widthConstraintValid = false;
            warnings.push("invalid_or_missing_width_measurement");
        }
        else if (!options.measureWidthMm) {
            widthConstraintValid = false;
            warnings.push("invalid_or_missing_width_measurement");
            warnings.push("physical_width_unmeasured");
        }
        else {
            const rawWidth = options.measureWidthMm(text);
            if (typeof rawWidth !== "number" || !Number.isFinite(rawWidth) || rawWidth < 0) {
                widthConstraintValid = false;
                warnings.push("invalid_or_missing_width_measurement");
                warnings.push("physical_width_unmeasured");
            }
            else {
                measuredWidthMm = rawWidth;
                if (rawWidth > options.maxWidthMm) {
                    overBudget = true;
                    warnings.push("over_physical_width");
                    suggestions.push(profile !== "compact"
                        ? "Try the compact profile, wrap onto multiple lines, or use wider label stock instead of truncating."
                        : "Use a multi-line layout or wider label stock instead of truncating.");
                }
                else {
                    fit = "fits";
                }
            }
        }
    }
    else if (options.measureWidthMm) {
        const rawWidth = options.measureWidthMm(text);
        if (typeof rawWidth === "number" && Number.isFinite(rawWidth) && rawWidth >= 0) {
            measuredWidthMm = rawWidth;
        }
        else {
            warnings.push("invalid_or_missing_width_measurement");
            warnings.push("physical_width_unmeasured");
        }
    }
    else {
        warnings.push("physical_width_unmeasured");
    }
    if (options.maxGraphemes !== undefined) {
        if (!Number.isFinite(options.maxGraphemes) || options.maxGraphemes < 1) {
            graphemeConstraintValid = false;
            warnings.push("invalid_grapheme_budget");
        }
        else if (graphemeCount > options.maxGraphemes) {
            overBudget = true;
            warnings.push("over_grapheme_budget");
            suggestions.push(profile !== "compact"
                ? "Try the compact profile, wrap onto multiple lines, or use a wider label."
                : "Wrap onto multiple lines or use a wider label instead of truncating.");
        }
    }
    if (overBudget) {
        fit = "over_budget";
    }
    else if (!widthConstraintValid) {
        fit = "unmeasured";
    }
    if (changes.length === 0) {
        ruleIds.push("no_shortening_applied");
    }
    const printReady = record.confirmed && !overBudget && widthConstraintValid && graphemeConstraintValid;
    return Object.freeze({
        profile,
        language,
        rulesetVersion: FORMAT_RULESET_VERSION,
        text,
        graphemeCount,
        measuredWidthMm,
        ruleIds: Object.freeze(ruleIds),
        changes: Object.freeze(changes.map((c) => Object.freeze(c))),
        omittedFields: Object.freeze(omittedFields),
        warnings: Object.freeze(warnings),
        suggestions: Object.freeze(suggestions),
        fit,
        printReady,
    });
}
export function formatAllLocalityVariants(record, options = {}) {
    return Object.freeze({
        detailed: formatLocality(record, "detailed", options),
        standard: formatLocality(record, "standard", options),
        compact: formatLocality(record, "compact", options),
    });
}
