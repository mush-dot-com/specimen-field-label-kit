# DATA-SOURCES-AND-LICENSES.md

## 1. v0.1 同梱データの範囲

同梱の [`fixtures/synthetic-geo-dataset.json`](./fixtures/synthetic-geo-dataset.json) は、すべて **架空データ（`synthetic`）** です。

- `datasetId`: `synthetic-field-geo-v0.1`
- `dataVersion`: `0.1.0-synthetic.1`
- `schemaVersion`: `0.1.0`
- 出典区分: `synthetic`（仕様確認・自動テスト・ローカルデモ専用）
- 含まれる内容:
  - 架空の行政境界ポリゴン 4 件（隣接境界横断・重なり・意図的な隙間を含む）
  - 架空の自然地物 6 件（点・ポリゴン・同名山 2 件・河川・固有名詞 `North Ridge`）
- テスト内の富士山表記例（`Mount Fuji / Mt. Fuji`）は仕様書 5 章の表記変換テスト用フィクスチャであり、実在の採集記録や位置関係を示すものではありません。

### 含まれないもの

- 実在の採集記録・標本台帳・ユーザーデータ
- 実測座標・基準点座標・ラベル写真
- 外部 OSS のソースコード・外部地理データセット

## 2. 参考 OSS・公的資料の比較記録（v0.1 ではコード・データ非同梱）

| 参考 | 参考にした設計点 | v0.1 での扱い | 採用前確認事項 |
|---|---|---|---|
| [QField 測位機能](https://docs.qfield.org/fieldwork/navigation-and-positioning/gnss/) | 推定精度表示と基準による入力制限 | 画面・しきい値設計の参考のみ。GIS 本体・平均化は持ち込まない | コードライセンス・依存範囲（導入しない場合不要） |
| [GPSTest](https://github.com/barbeau/gpstest/blob/master/ACCURACY.md) | 推定精度と実誤差の分離比較 | Galaxy 検証時の任意補助ツール。Web デモへは組み込まない | Android 側で別途インストール・利用規約確認 |
| [Nominatim](https://nominatim.org/release-docs/5.1/api/Reverse/) / [reverse-geocoder](https://github.com/thampiman/reverse-geocoder) | 座標からの候補検索の考え方 | 公開サービスは呼ばず、将来のアダプター比較用 | 利用ポリシー・レート制限・データライセンス（ODbL 等） |
| [OpenCage Address Formatting](https://github.com/opencagedata/address-formatting) | 国別の構造化地名テンプレート | 郵便住所用のため昆虫ラベル保護ルールは独自実装 | 参照・導入する場合は版とライセンスを記録 |
| [国土地理院 地名集](https://www.gsi.go.jp/kihonjohochousa/gazetteer.html) / [英語表記資料](https://www.gsi.go.jp/common/000138867.pdf#page=1) | 国内公的地名の照合先・構造に応じた英語表記方式 | 設計根拠の参照のみ。データ未同梱 | 個別データの利用条件・帰属表示・小地名網羅性 |

## 3. 外部コード・実データ採用時のチェックリスト

- [ ] 採用するコードのバージョン・配布元・ライセンス・表示義務を記録した
- [ ] 採用するデータセットの出典・取得日・版（`dataVersion`）・再配布条件・帰属表示を記録した
- [ ] コードのライセンスとデータのライセンスを**別々に**確認した
- [ ] 希少種・保護区の採集地点や個人情報が公開デモ・公開リポジトリに混入しないことを確認した


## 4. 統合済みデータパック：`data/world-names-addon-v2/`（`02-Specimen-Field-Label-World-Names-Addon-v2.zip`）

自然地名は [specimen-natural-places-data](https://github.com/mush-dot-com/specimen-natural-places-data/tree/v0.2.0/data)、略記は [specimen-locale-rules-data](https://github.com/mush-dot-com/specimen-locale-rules-data/tree/v0.2.0/data) から読み込みます。

| ファイル | 内容・件数（実測 / `natural-counts.json`） | 出典・ライセンス・加工記録 |
|---|---|---|
| `locale-rules-addon.tsv` | 9 か国・地域（`CA`, `US`, `ZA`, `MY`, `VN`, `TH`, `MX`, `TW`, `DZ`）の表記・保護・衝突ブロック・略記候補 148 行 | 各行の `source_url` に基づく適用条件整理表（公的資料全文の再配布許可を意味しない）。**既定の自動変換は無効** |
| `natural-places-addon.tsv.gz` | GeoNames 由来自然地名 388,068 行 / 235 国・地域コード / 29 地物種別（座標列なし） | [GeoNames](https://www.geonames.org/export/)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。ID 重複除外・国×種別上限（420）・座標除去を実施 |
| `natural-places-coverage.tsv` | 国・地域コード×地物種別ごとの収録／未収録カバレッジ表 | 上記集計結果 |
| `input-fingerprints.json` | 上流 `allCountries.zip`（SHA-256: `0de1a6c91442ee04b9fc2625523a2cab1cea02a41ba639871e850215f69d0c12`）等の指紋 | 改変照合用 |

### 安全側の組み込み方針

- `CA` の `Mount` / `DZ` の `Oued`・`Djebel` など `protect_full` 要素は構造略記（`Mount → Mt.`）より優先して保護。
- `MY` の `Pulau`（`P.`）、`VN` の `Hòn`/`Huyện`（`H.`）、`US` の `river`（`R`）など `blocked_collision` は opt-in 時も短縮しない。
- `VN` の旧行政略記（`Huyện` 等、`historic_standard_review`）と `ZA` の旧州（`Cape` 等、`historical_search_only`）は現代印刷で短縮しない。
- `US` の `CA`（California）など `postal_opt_in` 適用時は、`omitCountryForDomestic: true` が指定されても国コード `US` を強制維持。
- `MY` の `Bukit` / `Batu` / `Parit` 等は `countryCode === "MY"` に限定し、他国（例: `ID`）へ流用しない。

