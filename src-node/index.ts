import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

import { getLocaleRulesDataDir } from "specimen-locale-rules-data/node";
import {
  countNaturalPlacesFile as countFromDataPkg,
  getNaturalPlacesDataDir,
} from "specimen-natural-places-data/node";

import {
  createLocaleRuleCatalog,
  parseLocaleRulesTsv,
  type LocaleRuleCatalog,
} from "../src/locale-rules.js";
import {
  createNaturalPlaceIndex,
  parseNaturalCoverageTsv,
  type NaturalCoverageRecord,
  type NaturalPlaceAddonRecord,
  type NaturalPlaceIndex,
} from "../src/natural-index.js";

export type LoadNaturalIndexOptions = Readonly<{
  countryCodes?: readonly string[];
  maxRows?: number;
}>;

export type NaturalFileCounts = Readonly<{
  newPlaceRows: number;
  distinctCountryCodes: number;
  featureCodes: number;
}>;

export function loadLocaleRuleCatalogFromDir(
  dirPath: string = getLocaleRulesDataDir(),
): LocaleRuleCatalog {
  const tsv = readFileSync(join(dirPath, "locale-rules-addon.tsv"), "utf8");
  return createLocaleRuleCatalog(parseLocaleRulesTsv(tsv));
}

export function loadNaturalCoverageFromDir(
  dirPath: string = getNaturalPlacesDataDir(),
): readonly NaturalCoverageRecord[] {
  const tsv = readFileSync(join(dirPath, "natural-places-coverage.tsv"), "utf8");
  return parseNaturalCoverageTsv(tsv);
}

export async function countNaturalPlacesFile(
  dirPath: string = getNaturalPlacesDataDir(),
): Promise<NaturalFileCounts> {
  const res = await countFromDataPkg(dirPath);
  return Object.freeze({
    newPlaceRows: res.newPlaceRows,
    distinctCountryCodes: res.distinctCountryCodes,
    featureCodes: res.featureCodes,
  });
}

export async function loadNaturalPlaceIndexFromDir(
  dirPath: string = getNaturalPlacesDataDir(),
  options: LoadNaturalIndexOptions = {},
): Promise<NaturalPlaceIndex> {
  const coverage = loadNaturalCoverageFromDir(dirPath);
  const countrySet =
    options.countryCodes && options.countryCodes.length > 0
      ? new Set(options.countryCodes.map((c) => c.trim().toUpperCase()))
      : null;

  const filePath = join(dirPath, "natural-places-addon.tsv.gz");
  const rl = createInterface({
    input: createReadStream(filePath).pipe(createGunzip()),
    crlfDelay: Infinity,
  });

  let isHeader = true;
  const records: NaturalPlaceAddonRecord[] = [];
  for await (const line of rl) {
    if (options.maxRows !== undefined && records.length >= options.maxRows) break;
    if (line.length === 0) continue;
    if (isHeader) {
      isHeader = false;
      continue;
    }
    const cols = line.split("\t");
    const countryCode = (cols[5] ?? "").trim().toUpperCase();
    if (countrySet && !countrySet.has(countryCode)) continue;

    records.push({
      geonamesId: cols[0] ?? "",
      name: cols[1] ?? "",
      asciiSearchName: cols[2] ?? "",
      featureClass: cols[3] ?? "",
      featureCode: cols[4] ?? "",
      countryCode,
      admin1CodeUpstream: cols[6] ?? "",
      admin2CodeUpstream: cols[7] ?? "",
      admin3CodeUpstream: cols[8] ?? "",
      admin4CodeUpstream: cols[9] ?? "",
      upstreamModified: cols[10] ?? "",
    });
  }

  return createNaturalPlaceIndex(records, coverage);
}
