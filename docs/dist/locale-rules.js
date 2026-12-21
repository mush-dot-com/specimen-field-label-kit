import { parseLocaleRulesTsv as parseRows, } from "specimen-locale-rules-data";
const ADMIN_SCOPES = new Set([
    "province_or_territory",
    "state_or_district",
    "province",
    "administrative_generic",
]);
const GENERIC_FEATURE_SCOPES = new Set(["typed_generic", "mountain_generic"]);
const BLOCKED_OR_HISTORIC_POLICIES = new Set([
    "blocked_collision",
    "historic_standard_review",
    "historical_search_only",
]);
function normalizeKey(text) {
    return text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function matchesLeadingWord(text, term) {
    const re = new RegExp(`^${escapeRegex(term)}(?=\\s|$)`, "i");
    return re.test(text.trim());
}
function matchesWholeOrElement(text, term) {
    const re = new RegExp(`(^|\\s)${escapeRegex(term)}(\\s|$)`, "i");
    return re.test(text);
}
function isCompatibleFeatureType(countryCode, featureScope, termLower, featureType) {
    if (featureScope === "mountain_generic") {
        return featureType === "mountain";
    }
    if (termLower === "bukit" || termLower === "gunung" || termLower === "núi" || termLower === "dãy núi") {
        return featureType === "mountain";
    }
    if (termLower === "batu") {
        return featureType === "mountain" || featureType === "locality" || featureType === "other";
    }
    if (termLower === "sông" || termLower === "suối" || termLower === "sungai") {
        return featureType === "river";
    }
    if (termLower === "đảo" || termLower === "quần đảo" || termLower === "kepulauan") {
        return featureType === "island";
    }
    if (termLower === "parit") {
        return countryCode === "MY" && (featureType === "river" || featureType === "locality" || featureType === "other");
    }
    return true;
}
export function parseLocaleRulesTsv(text) {
    return parseRows(text);
}
export function createLocaleRuleCatalog(rules) {
    const byCountry = new Map();
    for (const rule of rules) {
        let bucket = byCountry.get(rule.countryCode);
        if (!bucket) {
            bucket = [];
            byCountry.set(rule.countryCode, bucket);
        }
        bucket.push(rule);
    }
    function getRulesForCountry(countryCode) {
        return byCountry.get(countryCode.trim().toUpperCase()) ?? [];
    }
    function isProtectedProperElement(countryCode, text) {
        for (const rule of getRulesForCountry(countryCode)) {
            if (rule.scopePolicy !== "protect_full")
                continue;
            for (const form of rule.writtenForms) {
                if (matchesLeadingWord(text, form))
                    return rule;
            }
        }
        return null;
    }
    function getBlockedCollisionRule(countryCode, text) {
        for (const rule of getRulesForCountry(countryCode)) {
            if (rule.scopePolicy !== "blocked_collision")
                continue;
            for (const form of rule.writtenForms) {
                if (matchesWholeOrElement(text, form))
                    return rule;
            }
        }
        return null;
    }
    function getHistoricBlockedAdminRule(countryCode, adminText) {
        const adminKey = normalizeKey(adminText);
        for (const rule of getRulesForCountry(countryCode)) {
            if (rule.scopePolicy !== "historic_standard_review" &&
                rule.scopePolicy !== "historical_search_only") {
                continue;
            }
            for (const form of rule.writtenForms) {
                const formKey = normalizeKey(form);
                if (adminKey === formKey || matchesLeadingWord(adminText, form))
                    return rule;
            }
        }
        return null;
    }
    function findAdminAbbreviation(countryCode, adminText, enabledPolicies) {
        if (enabledPolicies.length === 0)
            return null;
        const enabled = new Set(enabledPolicies);
        const countryRules = getRulesForCountry(countryCode);
        const adminKey = normalizeKey(adminText);
        for (const policy of enabledPolicies) {
            if (BLOCKED_OR_HISTORIC_POLICIES.has(policy) || !enabled.has(policy))
                continue;
            for (const rule of countryRules) {
                if (rule.scopePolicy !== policy || !ADMIN_SCOPES.has(rule.featureScope) || !rule.candidate) {
                    continue;
                }
                for (const form of rule.writtenForms) {
                    if (normalizeKey(form) === adminKey) {
                        return Object.freeze({ rule, from: adminText, to: rule.candidate });
                    }
                }
            }
        }
        return null;
    }
    function findFeatureGenericAbbreviation(countryCode, featureName, featureType, enabledPolicies) {
        const code = countryCode.trim().toUpperCase();
        if (enabledPolicies.length === 0)
            return null;
        if (isProtectedProperElement(code, featureName))
            return null;
        if (getBlockedCollisionRule(code, featureName))
            return null;
        const enabled = new Set(enabledPolicies);
        for (const rule of getRulesForCountry(code)) {
            if (BLOCKED_OR_HISTORIC_POLICIES.has(rule.scopePolicy))
                continue;
            if (!enabled.has(rule.scopePolicy) || !GENERIC_FEATURE_SCOPES.has(rule.featureScope) || !rule.candidate) {
                continue;
            }
            for (const form of rule.writtenForms) {
                if (!matchesLeadingWord(featureName, form))
                    continue;
                if (!isCompatibleFeatureType(code, rule.featureScope, normalizeKey(form), featureType)) {
                    continue;
                }
                const re = new RegExp(`^${escapeRegex(form)}(?=\\s|$)`, "i");
                const replaced = featureName.trim().replace(re, rule.candidate);
                if (replaced !== featureName.trim()) {
                    return Object.freeze({ rule, from: featureName, to: replaced });
                }
            }
        }
        return null;
    }
    return Object.freeze({
        rules: Object.freeze([...rules]),
        getRulesForCountry,
        isProtectedProperElement,
        getBlockedCollisionRule,
        getHistoricBlockedAdminRule,
        findAdminAbbreviation,
        findFeatureGenericAbbreviation,
    });
}
