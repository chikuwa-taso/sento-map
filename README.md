# sento-map

日本国内のスーパー銭湯・日帰り温泉・サウナを地図で一覧し、訪問記録や設備（漫画・コンセント・駐車場など）を管理するブラウザアプリ。

## 構成

- フロントエンド: Next.js（App Router）+ Tailwind CSS
- 地図: Google Maps JavaScript API（`@vis.gl/react-google-maps` + `@googlemaps/markerclusterer`）
- バックエンド: Convex（認証は今後 Clerk を導入予定）
- 施設データ: OpenStreetMap（Overpass API）から取得して分類

## セットアップ

```bash
npm install
npx convex dev        # 初回は Convex へのログインとプロジェクト作成。.env.local が作られる
```

`.env.local` に Google Maps の API キーを追加する。

```
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=...
```

別のターミナルで開発サーバーを起動する。

```bash
npm run dev           # http://localhost:3000
```

## 施設データ

| コマンド | 内容 |
|---|---|
| `npm run data:osm` | Overpass から取得 → 建物・駐車場の判定材料を取得 → 分類 → 確認用マップ作成 |
| `npm run data:classify` | 取得済みデータで分類と確認用マップだけ作り直す |
| `npm run data:import` | 分類結果を Convex の `facilities` テーブルに反映する（OSM の ID で照合して更新・追加。判定結果や手入力は消さない） |

分類結果は `data/osm/facilities.json` に保存される。

## ライセンス表記

施設データは © OpenStreetMap contributors（[ODbL](https://opendatacommons.org/licenses/odbl/)）。
