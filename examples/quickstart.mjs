import { formatLocality } from "specimen-field-label-kit";

const label = formatLocality({
  countryCode: "JP", countryName: "Japan", admin1: "Shizuoka Pref.",
  featureType: "mountain", featureName: "Mount Fuji",
  confirmed: true, disambiguationRequired: false,
  source: { datasetId: "example", dataVersion: "1", recordId: "sample" }
}, "standard");
console.log(label.text);
