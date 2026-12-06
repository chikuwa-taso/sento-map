# 公式サイトからの設備判定（Claude Code の会話の中で行う手順）

Anthropic API を使わず、Claude Code のセッション（とそのサブエージェント）が判定する。
途中で利用制限などで止まっても、結果は 1 施設 1 ファイルで残るので、続きから再開できる。

## ファイル

- `data/enrich/manual/queue.json` … 判定対象の一覧（`error` があるものはサイト取得に失敗したので対象外）
- `data/enrich/manual/pages/<id>.json` … 施設ごとのサイト本文 `{ id, name, address, website, pages: [{ url, text }] }`
- `data/enrich/manual/results/<id>.json` … 判定結果（このファイルがあれば判定済み）
- `data/enrich/manual/LOCK` … 作業中の印（中身は開始時刻の ISO 文字列）
- `data/enrich/manual/DONE` … 全件の判定とまとめが終わった印

## 進め方（取りまとめ役）

1. `DONE` があれば何もしない。
2. `LOCK` があり、中の時刻から 90 分以内なら、別の作業が進行中なので何もしない。そうでなければ `LOCK` に現在時刻を書く。
3. `queue.json` のうち `error` がなく、`results/<id>.json` がまだない施設を「残り」とする。
4. 残りを 8 件ずつに分け、サブエージェント（Agent ツール）に判定させる。同時に動かすのは 3 つまで。
   - モデルの使い分け: 本文の合計が 15,000 字未満で 1 施設 1 サイトの素直なもの → `haiku`。
     市役所・チェーン本部・複数施設が混ざるサイト、本文が長いもの → `sonnet`。
   - サブエージェントへの指示には「判定のしかた（担当者向け）」の節をそのまま含め、担当する施設の id を列挙する。
5. 全件の結果ファイルがそろったら `node scripts/enrich/judge-attributes.mjs --collect` を実行し、`DONE` を作って `LOCK` を消す。
   取り込み（`--import`）は人がレポート `data/enrich/report.md` を確認してから行うので、ここでは実行しない。
6. 途中で終わる場合も `LOCK` を消してから終える。

## 判定のしかた（担当者向け）

担当する施設ごとに `data/enrich/manual/pages/<id>.json` を読み、本文だけを根拠に判定して、
`data/enrich/manual/results/<id>.json` に次の形の JSON を書く（UTF-8、他のファイルは変更しない）。

```json
{
  "model": "使ったモデル名（haiku / sonnet など）",
  "isThisFacility": true,
  "closedNotice": false,
  "attributes": {
    "hasManga":       { "status": "yes", "evidence": "本文からの引用", "url": "根拠のページの URL" },
    "hasOutlet":      { "status": "unknown", "evidence": "", "url": "" },
    "hasParking":     { ... },
    "hasWifi":        { ... },
    "hasWorkspace":   { ... },
    "hasSauna":       { ... },
    "hasGanbanyoku":  { ... },
    "hasRestaurant":  { ... },
    "isNaturalOnsen": { ... }
  },
  "priceText": "大人の基本入館料を 40 字以内で。書かれていなければ空文字",
  "hoursText": "営業時間を 40 字以内で。書かれていなければ空文字"
}
```

- 9 項目すべてを必ず書く。
  - `hasManga` 漫画・コミックを読めるコーナーや書架
  - `hasOutlet` 利用者が使える電源コンセント
  - `hasParking` 施設専用または提携の駐車場
  - `hasWifi` 無料 Wi-Fi
  - `hasWorkspace` PC 作業向けの席・ワークスペース・コワーキング（コンセントがあるだけなら `hasOutlet` のみ yes）
  - `hasSauna` サウナ
  - `hasGanbanyoku` 岩盤浴
  - `hasRestaurant` 食事処・レストラン
  - `isNaturalOnsen` 天然温泉
- `status`
  - `yes`: その施設にあることが本文にはっきり書かれている
  - `no`: その施設に無いことが本文にはっきり書かれている（「Wi-Fi はございません」など）。記載が無いだけなら `no` にしない
  - `unknown`: どちらでもない。推測や一般論では判定しない
- `evidence` は本文の文字列をそのまま 60 字以内で抜き出す（言い換え・要約・つなぎ合わせをしない）。
  後で本文と照合し、見つからない引用の判定は自動で「不明」に戻される。
- `isThisFacility`: サイトが対象施設そのものの情報なら true。チェーン本部のトップだけ・別施設の情報・
  市役所の一覧ページで対象施設の記述がほぼ無い、などは false。
- `closedNotice`: 閉館・営業終了の告知があれば true。
