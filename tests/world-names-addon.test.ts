import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getNaturalPlacesDataDir, readNaturalCounts } from "specimen-natural-places-data/node";

import { formatLocality, type ConfirmedLocalityRecord } from "../src/index.js";
import {
  countNaturalPlacesFile,
  loadLocaleRuleCatalogFromDir,
  loadNaturalPlaceIndexFromDir,
} from "../src-node/index.js";

const naturalCounts = readNaturalCounts();

const SOURCE = {
  datasetId: "synthetic-addon-test",
  dataVersion: "0.1.0",
  recordId: "test-1",
};

describe("World Names Addon v2 real-data integration tests", () => {
  const catalog = loadLocaleRuleCatalogFromDir();

  it("loads all 148 locale rules across 9 countries/regions", () => {
    assert.equal(catalog.rules.length, 148);
    const countries = new Set(catalog.rules.map((r) => r.countryCode));
    assert.equal(countries.size, 9);
    for (const cc of ["CA", "US", "ZA", "MY", "VN", "TH", "MX", "TW", "DZ"]) {
      assert.equal(countries.has(cc), true, `Missing country ${cc}`);
    }
  });

  it("protects CA Mount Robson and applies CA print_opt_in / postal_opt_in only on opt-in", () => {
    const robson: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "CA",
      countryName: "Canada",
      admin1: "British Columbia",
      featureName: "Mount Robson",
      featureType: "mountain",
      source: SOURCE,
    };

    // Default: no opt-in policy -> British Columbia stays full, Mount Robson protected
    const def = formatLocality(robson, "compact", { localeRuleCatalog: catalog });
    assert.equal(def.text, "CA: British Columbia, Mount Robson");
    assert.ok(def.ruleIds.includes("locale_protect_full"));

    // print_opt_in -> B.C., Mount Robson still protected
    const trad = formatLocality(robson, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["print_opt_in"],
    });
    assert.equal(trad.text, "CA: B.C., Mount Robson");

    // postal_opt_in -> BC, Mount Robson still protected
    const postal = formatLocality(robson, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["postal_opt_in"],
    });
    assert.equal(postal.text, "CA: BC, Mount Robson");
  });

  it("keeps US country context when California is abbreviated to CA (postal_opt_in)", () => {
    const calif: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "US",
      countryName: "United States",
      admin1: "California",
      featureName: "Yosemite Valley",
      featureType: "locality",
      source: SOURCE,
    };

    const res = formatLocality(calif, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["postal_opt_in"],
      omitCountryForDomestic: true,
    });
    assert.equal(res.text, "US: CA, Yosemite Valley");
    assert.ok(res.warnings.includes("postal_code_requires_country_context"));
    assert.equal(res.omittedFields.includes("country"), false);
  });

  it("applies MY topographic rules strictly to MY (not ID) and blocks Pulau/Hòn/river collisions", () => {
    const bukitMy: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "MY",
      countryName: "Malaysia",
      featureName: "Bukit Merah",
      featureType: "mountain",
      source: SOURCE,
    };
    const batuMy: ConfirmedLocalityRecord = {
      ...bukitMy,
      featureName: "Batu Caves",
      featureType: "locality",
    };
    const paritMy: ConfirmedLocalityRecord = {
      ...bukitMy,
      featureName: "Parit Raja",
      featureType: "locality",
    };

    assert.equal(
      formatLocality(bukitMy, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "MY: Bkt. Merah",
    );
    assert.equal(
      formatLocality(batuMy, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "MY: Bt. Caves",
    );
    assert.equal(
      formatLocality(paritMy, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "MY: Pt. Raja",
    );

    // Must NOT leak MY rules to Indonesia (ID)
    const paritId: ConfirmedLocalityRecord = {
      ...paritMy,
      countryCode: "ID",
      countryName: "Indonesia",
    };
    assert.equal(
      formatLocality(paritId, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "ID: Parit Raja",
    );

    // Blocked collisions
    const pulauMy: ConfirmedLocalityRecord = {
      ...bukitMy,
      featureName: "Pulau Tioman",
      featureType: "island",
    };
    const pulauRes = formatLocality(pulauMy, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["topographic_style_review"],
    });
    assert.equal(pulauRes.text, "MY: Pulau Tioman");
    assert.ok(pulauRes.warnings.some((w) => w.startsWith("locale_blocked_collision:MY:")));

    const honVn: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "VN",
      countryName: "Vietnam",
      featureName: "Hòn Tre",
      featureType: "island",
      source: SOURCE,
    };
    const honRes = formatLocality(honVn, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["topographic_style_review"],
    });
    assert.equal(honRes.text, "VN: Hòn Tre");
    assert.ok(honRes.warnings.some((w) => w.startsWith("locale_blocked_collision:VN:")));
  });

  it("enforces VN historic admin protection, MX mountain-only Cerro, ZA historic province, and DZ protect_full", () => {
    const nuiVn: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "VN",
      countryName: "Vietnam",
      admin1: "Huyện Kon Plông",
      featureName: "Núi Langbiang",
      featureType: "mountain",
      source: SOURCE,
    };
    const vnRes = formatLocality(nuiVn, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["topographic_style_review"],
    });
    assert.equal(vnRes.text, "VN: Huyện Kon Plông, N. Langbiang");
    assert.ok(vnRes.warnings.includes("locale_historic_admin_preserved:VN"));

    // MX Cerro -> C. only when featureType === mountain
    const cerroMtn: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "MX",
      countryName: "Mexico",
      featureName: "Cerro Pelón",
      featureType: "mountain",
      source: SOURCE,
    };
    assert.equal(
      formatLocality(cerroMtn, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "MX: C. Pelón",
    );
    assert.equal(
      formatLocality(
        { ...cerroMtn, featureType: "locality" },
        "compact",
        {
          localeRuleCatalog: catalog,
          enabledLocalePolicies: ["topographic_style_review"],
        },
      ).text,
      "MX: Cerro Pelón",
    );

    // ZA Gauteng default full; Cape historic blocked
    const zaGauteng: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "ZA",
      countryName: "South Africa",
      admin1: "Gauteng",
      source: SOURCE,
      featureType: "locality",
    };
    assert.equal(
      formatLocality(zaGauteng, "compact", { localeRuleCatalog: catalog }).text,
      "ZA: Gauteng",
    );
    assert.equal(
      formatLocality(zaGauteng, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["census_style_review"],
      }).text,
      "ZA: GP",
    );
    const zaCape: ConfirmedLocalityRecord = { ...zaGauteng, admin1: "Cape" };
    const capeRes = formatLocality(zaCape, "compact", {
      localeRuleCatalog: catalog,
      enabledLocalePolicies: ["census_style_review"],
    });
    assert.equal(capeRes.text, "ZA: Cape");
    assert.ok(capeRes.warnings.includes("locale_historic_admin_preserved:ZA"));

    // DZ Oued / Djebel protected
    const dzDjebel: ConfirmedLocalityRecord = {
      confirmed: true,
      countryCode: "DZ",
      countryName: "Algeria",
      featureName: "Djebel Chélia",
      featureType: "mountain",
      source: SOURCE,
    };
    assert.equal(
      formatLocality(dzDjebel, "compact", {
        localeRuleCatalog: catalog,
        enabledLocalePolicies: ["topographic_style_review"],
      }).text,
      "DZ: Djebel Chélia",
    );
  });

  it("streams natural-places-addon.tsv.gz matching natural-counts.json and searches JP/MY/CA subset without coordinates", async () => {
    const fileCounts = await countNaturalPlacesFile();
    assert.equal(fileCounts.newPlaceRows, naturalCounts.new_place_rows);
    assert.equal(fileCounts.distinctCountryCodes, naturalCounts.distinct_upstream_code_values);
    assert.equal(fileCounts.featureCodes, naturalCounts.feature_codes);

    const subsetIndex = await loadNaturalPlaceIndexFromDir(getNaturalPlacesDataDir(), {
      countryCodes: ["JP", "MY", "CA"],
    });
    const stats = subsetIndex.getStats();
    assert.ok(stats.totalRecords > 0);
    assert.equal(stats.distinctCountryCodes, 3);
    assert.ok(subsetIndex.getCoverage("JP").length > 0);

    // Search a known row from JP coverage if present — verify zero coordinate fields
    const sampleHits = subsetIndex.searchByName("Mount", { limit: 5 });
    const serialized = JSON.stringify(sampleHits);
    assert.equal(serialized.includes('"lat"'), false);
    assert.equal(serialized.includes('"lon"'), false);
  });
});
