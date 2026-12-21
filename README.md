# specimen-field-label-kit

Turn field GPS readings into specimen labels with local boundaries, manual confirmation and privacy controls. Try synthetic locations in your browser.

**[Try it in your browser](https://mush-dot-com.github.io/specimen-field-label-kit/)** · [All 7 tools / 用途別一覧](#biolabeler-tools) · [Download v0.2.0](https://github.com/mush-dot-com/specimen-field-label-kit/releases/tag/v0.2.0) · [Related project](https://github.com/mush-dot-com/specimen-natural-places-data)

Load the Mount Fuji sample to compare label formats without granting location access. Boundaries in the demo are fictional.<br>
富士山のサンプルで表記を比較できます。位置情報の許可は不要です。境界は架空です。

## Install from GitHub · Node.js 20+

[Open the runnable example / 実行用サンプル](examples/quickstart.mjs)

```sh
npm install https://github.com/mush-dot-com/specimen-field-label-kit/releases/download/v0.2.0/specimen-field-label-kit-0.2.0.tgz
```

Save as `example.mjs` and run `node example.mjs` after installing in an empty project.<br>
インストール後、次のコードを `example.mjs` に保存し、`node example.mjs` を実行します。

```js
import { formatLocality } from "specimen-field-label-kit";

const label = formatLocality({
  countryCode: "JP", countryName: "Japan", admin1: "Shizuoka Pref.",
  featureType: "mountain", featureName: "Mount Fuji",
  confirmed: true, disambiguationRequired: false,
  source: { datasetId: "example", dataVersion: "1", recordId: "sample" }
}, "standard");
console.log(label.text);
```

Expected output / 実行結果

```text
Japan, Shizuoka Pref., Mt. Fuji
```

### Development / 開発用

From a source checkout run `npm ci`, `npm run typecheck` and `npm test`. Keep sensitive collecting sites out of public issues.

[MIT for original code](LICENSE) · [Data sources and terms](DATA-SOURCES-AND-LICENSES.md) · [Notices](THIRD-PARTY-LICENSES.md)

> **English summary follows below the Japanese section.**

採集現場での**端末測位 → 地名候補 → 人の確認 → 昆虫標本ラベル用の短い地名**を一貫して扱う TypeScript ライブラリおよびローカル Web デモ（`0.2.0` / サードパーティ・ランタイム依存ゼロ）。

## 解決する問題と他手段との差
- 多くの測位・逆引きツールは座標の平均化や最寄り行政区での穴埋め、無言の文字列切り詰めを行います。
- 本パッケージは鮮度・精度・静止ばらつきを満たす**実観測点**だけを採用し、境界誤差・未収録域・同名地物を明示警告します。
- `printReady` は確認済み **かつ** 指定された文字数・物理幅制約が有効に検証されて収まる場合のみ `true` です。
- 公開共有（`createPublicSharePayload`）は許可リスト方式で、既定で自然地名・現場メモ・座標・`verbatimText` を除外します。

## 対応形状と GeoJSON 変換
- 対応形状: 単一外周の GeoJSON `Polygon`（座標順 `[lon, lat]`）。
- `convertGeoJsonFeatureToAdminBoundary(feature, meta)` は穴付きポリゴン（`coordinates.length > 1`）、`MultiPolygon`、非 `Polygon`、未閉合リング、範囲外座標を黙って外周だけ使わず `DatasetValidationError` で明示拒否します。
- 付属 `fixtures/synthetic-geo-dataset.json` はすべて架空データ（`sourceKind: "synthetic"`）です。実境界データの確認状況は [MANUAL-VERIFICATION-CHECKLIST.md](./MANUAL-VERIFICATION-CHECKLIST.md) を参照してください（すべて未確認）。
- `natural-index.ts` の `searchByName` は文字検索専用であり、距離計算や近傍順位付けには使用しません。

## 境界データを使う応用例（入力データは別途用意）

```ts
import {
  convertGeoJsonFeatureToAdminBoundary,
  createLocalGeoResolver,
  createPublicSharePayload,
  evaluateFixQuality,
  formatAllLocalityVariants,
} from "specimen-field-label-kit";

const boundary = convertGeoJsonFeatureToAdminBoundary(geojsonPolygonFeature, {
  recordId: "gj-1",
  adminId: "example:aoba",
  countryCode: "JP",
  countryName: "Japan",
  countryNameJa: "日本",
  admin1: "Aoba Pref.",
  admin1Ja: "青葉県",
  admin2: "Midori City",
  admin2Ja: "緑市",
});

const variants = formatAllLocalityVariants(confirmedRecord, {
  maxWidthMm: 20,
  measureWidthMm: (t) => t.length * 0.45,
});
// variants.compact.printReady === true only when confirmed & within valid width budget

const share = createPublicSharePayload(confirmedRecord, variants.compact);
// Defaults: hideNaturalFeature = true, hideSiteNote = true, coordinatesIncluded = false
```

## データ版・兄弟パッケージ・制限
- 依存:
  - `field-gps-quality` `0.2.0`
  - `specimen-locale-rules-data` `0.2.0`（148 行 / 9 か国・地域）
  - `specimen-natural-places-data` `0.2.0`（388,068 行 / 235 国・地域コード、座標なし）
- `0.2.0` の破壊的変更: `printReady` 厳格化、`createPublicSharePayload` 既定マスク化。詳細は [CHANGELOG.md](./CHANGELOG.md)。
- 制限: 本番全球境界データ・外部リバースジオコーディング・フォント実寸自動計測・バックグラウンド測位はスコープ外。自由入力文字列内の機微情報・座標表記は完全自動検出できないため共有前プレビューが必須です。

## 導入・テスト・デモ

```powershell
npm install
npm run typecheck
npm run build
npm test
npm run demo
```

デモは `http://127.0.0.1:4174/demo/` で起動します。スマホ実機の Geolocation は HTTPS（または localhost）が必要です。

## 変更履歴・問い合わせ先
- 変更履歴: [CHANGELOG.md](./CHANGELOG.md)

---

## English Summary

`specimen-field-label-kit` (`0.2.0`) connects **field GPS quality gating → local boundary resolution → human confirmation → short entomology specimen labels** with zero third-party runtime dependencies.

- **Key differences**: Never averages coordinates, never fills coverage gaps with the nearest polygon, never truncates labels silently, and omits raw coordinate fields in print/share payloads.
- **GeoJSON support**: `convertGeoJsonFeatureToAdminBoundary` accepts single-ring GeoJSON `Polygon` (`[lon, lat]`) and explicitly throws `DatasetValidationError` for holes, `MultiPolygon`, non-`Polygon`, unclosed rings, or invalid coordinates. `GeoDataset` adds optional `manifest.sourceKind` (`"synthetic" | "authoritative" | "user_supplied"`); `SyntheticGeoDataset` remains a compatible alias.
- **Strict `printReady` (`0.2.0`)**: `true` only when `record.confirmed === true` and every explicit constraint (`maxGraphemes`, `maxWidthMm`) is validly verified. Missing, non-finite, or negative `measureWidthMm` outputs set `printReady: false`, `fit: "unmeasured"`, and warn `"invalid_or_missing_width_measurement"`.
- **Safe public-share defaults (`0.2.0`)**: `createPublicSharePayload` defaults to `hideNaturalFeature: true` and `hideSiteNote: true`, builds from an allowlist-only record (omitting raw coordinate fields and `verbatimText`; review all free text), and preserves `language`, `omitCountryForDomestic`, and optional `formatOptions`. Always show a preview before sharing.
- **Verification**: `npm run typecheck && npm run build && npm test`. Bundled fixtures are synthetic (`sourceKind: "synthetic"`); real-boundary, browser UI, smartphone GNSS, and 20 mm print checks remain **unverified** (see [MANUAL-VERIFICATION-CHECKLIST.md](./MANUAL-VERIFICATION-CHECKLIST.md)).

## BioLabeler tools

Choose by task. Each demo works with sample data. Please keep real collecting sites out of public issues.

| Task / 用途 | Source / コード | Try / 体験 |
|---|---|---|
| Check browser GPS readings · GPS測位の品質判定 | [field-gps-quality](https://github.com/mush-dot-com/field-gps-quality) | [Demo](https://mush-dot-com.github.io/field-gps-quality/demo/) |
| Format a field label · 採集ラベルの作成 | **specimen-field-label-kit** | [Demo](https://mush-dot-com.github.io/specimen-field-label-kit/) |
| Expand label abbreviations · 地名略語の展開 | [specimen-locality-expander](https://github.com/mush-dot-com/specimen-locality-expander) | [Demo](https://mush-dot-com.github.io/specimen-locality-expander/) |
| Look up regional rules · 国別ルールの確認 | [specimen-locale-rules-data](https://github.com/mush-dot-com/specimen-locale-rules-data) | [Demo](https://mush-dot-com.github.io/specimen-locale-rules-data/) |
| Trace a historical locality · 旧地名の照合 | [specimen-locality-kit](https://github.com/mush-dot-com/specimen-locality-kit) | [Demo](https://mush-dot-com.github.io/specimen-locality-kit/) |
| Inspect historical evidence · 旧地名の根拠資料 | [specimen-world-history-data](https://github.com/mush-dot-com/specimen-world-history-data) | [Demo](https://mush-dot-com.github.io/specimen-world-history-data/) |
| Check natural feature coverage · 山・川などの収録範囲 | [specimen-natural-places-data](https://github.com/mush-dot-com/specimen-natural-places-data) | [Demo](https://mush-dot-com.github.io/specimen-natural-places-data/) |
