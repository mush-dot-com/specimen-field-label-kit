import type { ConfirmedLocalityRecord } from "../src/types.js";

/**
 * Notation test fixture from Spec Section 5.
 * Explicitly synthetic: NOT a real collection record or factual locality claim.
 */
export const FUJI_NOTATION_FIXTURE: ConfirmedLocalityRecord = {
  confirmed: true,
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Shizuoka Pref.",
  admin1Ja: "静岡県",
  featureName: "Mount Fuji",
  featureNameJa: "富士山",
  registeredShortName: "Mt. Fuji",
  featureType: "mountain",
  confirmedCardinal: "north",
  siteNote: "north trailhead",
  siteNoteJa: "北側登山口",
  disambiguationRequired: false,
  source: {
    datasetId: "synthetic-notation-fixture-v0.1",
    dataVersion: "0.1.0-synthetic.1",
    recordId: "rec-notation-fuji",
  },
};

export const FUJI_EXPECTED_TEXT = {
  detailed: "Japan, Shizuoka Pref., Mount Fuji, north trailhead",
  standard: "Japan, Shizuoka Pref., Mt. Fuji, north trailhead",
  compact: "JP: Shizuoka, Mt. Fuji, N trailhead",
  jaStandard: "日本 静岡県 富士山 北側登山口",
  jaDomestic: "静岡県 富士山 北側登山口",
} as const;

export const MOUNT_KIRI_DISAMBIGUATED_FIXTURE: ConfirmedLocalityRecord = {
  confirmed: true,
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Kurokawa Pref.",
  admin1Ja: "黒川県",
  admin2: "Minami Town",
  admin2Ja: "南町",
  featureName: "Mount Kiri",
  featureNameJa: "霧山",
  registeredShortName: "Mt. Kiri",
  featureType: "mountain",
  confirmedCardinal: "north",
  siteNote: "north trailhead",
  siteNoteJa: "北側登山口",
  disambiguationRequired: true,
  disambiguatingAdminKeys: ["admin1", "admin2"],
  source: {
    datasetId: "synthetic-field-geo-v0.1",
    dataVersion: "0.1.0-synthetic.1",
    recordId: "rec-nat-003",
  },
};

export const ALREADY_ABBREVIATED_FUJI_FIXTURE: ConfirmedLocalityRecord = {
  ...FUJI_NOTATION_FIXTURE,
  featureName: "Mt. Fuji",
  registeredShortName: undefined,
};

export const PROPER_NOUN_NORTH_FIXTURE: ConfirmedLocalityRecord = {
  confirmed: true,
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Kurokawa Pref.",
  admin1Ja: "黒川県",
  featureName: "North Ridge",
  featureNameJa: "ノース尾根",
  featureType: "locality",
  disambiguationRequired: false,
  source: {
    datasetId: "synthetic-field-geo-v0.1",
    dataVersion: "0.1.0-synthetic.1",
    recordId: "rec-nat-006",
  },
};

export const RIVER_DEFAULT_FIXTURE: ConfirmedLocalityRecord = {
  confirmed: true,
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Kurokawa Pref.",
  admin1Ja: "黒川県",
  featureName: "Kiri River",
  featureNameJa: "霧川",
  featureType: "river",
  disambiguationRequired: false,
  source: {
    datasetId: "synthetic-field-geo-v0.1",
    dataVersion: "0.1.0-synthetic.1",
    recordId: "rec-nat-005",
  },
};
