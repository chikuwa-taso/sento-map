# Web 調査による設備判定（地域ごと・Claude Code の会話の中で行う手順）

公式サイトの URL が分からない施設も含めて、Web 検索で公式サイト・紹介記事・ブログなどを調べ、
設備の有無・料金・営業時間を判定する。結果は 1 施設 1 ファイルなので、途中で止まっても続きから再開できる。

## ファイル（`<region>` は kanto など）

- `data/enrich/<region>/queue.json` … 対象施設の一覧（`make-region-queue.mjs` が作る）
- `data/enrich/<region>/results/<id>.json` … 判定結果（あれば判定済み）
- `data/enrich/<region>/LOCK` … 取りまとめ役が作業中の印（中身は最後に更新した時刻の ISO 文字列）
- `data/enrich/<region>/DONE` … 全件終わった印

## 進め方（取りまとめ役）

1. `DONE` があれば何もしない。
2. `LOCK` があり、中の時刻から 60 分以内なら別の作業が進行中なので何もしない。そうでなければ `LOCK` に現在時刻を書く。
   作業中は、サブエージェントを起動するたびに `LOCK` の時刻を書き直す。
3. `node scripts/enrich/next-batches.mjs <region> <バッチ数>` で、未着手の施設を 8 件ずつのバッチで受け取る
   （表示した施設は割り当て済みとして記録され、LOCK の時刻も更新される）。各バッチをサブエージェント（Agent ツール、
   subagent_type は general-purpose）に任せる。同時に動かすのは 4 つまで。1 つ終わるごとに 1 バッチ追加する。
   - モデル: 基本は `sonnet`。`website` が分かっていて名前が明快な施設だけのバッチは `haiku` でもよい。
   - 指示には「調査と判定のしかた（担当者向け）」の節を読むよう書き、担当施設の id と名前・都県・町名を列挙する。
4. 全件の結果がそろったら `node scripts/enrich/judge-attributes.mjs --collect-web <region>` を実行し、`DONE` を作って `LOCK` を消す。
5. 途中で終わる場合も `LOCK` を消してから終える。

## 調査と判定のしかた（担当者向け）

担当する施設ごとに、次の順で調べる（WebSearch と、ページを読むツールを使う）。

1. **施設の特定**: 「施設名 + 都県名・町名」で検索し、公式サイトを探す。同名の別施設に注意し、所在地で確かめる。
   閉業・閉館していないかも確かめる。見つからなければ別の言い方（「温泉」「スパ」を外す等）でも探す。
2. **公式サイトを読む**: トップ・館内案内・施設紹介・料金・よくある質問などを読む。
3. **足りない項目を記事で補う**: 公式で分からない項目は「施設名 漫画」「施設名 Wi-Fi」「施設名 電源 作業」
   「施設名 岩盤浴」などで検索し、紹介記事・ブログ・温泉/サウナの情報サイトを読む。
   新しい記事を優先し、古い記事（数年前）は改装で変わっている可能性があることを踏まえる。
4. **してはいけないこと**: Google マップの口コミページを読みにいかない（規約上、大量に読み取れない）。
   推測や「この規模なら普通ある」といった一般論で判定しない。

結果を `data/enrich/<region>/results/<id>.json` に次の形の JSON で書く（UTF-8、他のファイルは変更しない）。

```json
{
  "model": "使ったモデル名（sonnet / haiku など）",
  "found": true,
  "officialUrl": "公式サイトの URL（無ければ空文字）",
  "businessStatus": "open",
  "facilityType": "super_sento",
  "attributes": {
    "hasManga":       { "status": "yes", "evidence": "根拠の記述（引用、60 字以内）", "url": "根拠のページ", "sourceKind": "official" },
    "hasOutlet":      { "status": "unknown", "evidence": "", "url": "", "sourceKind": "" },
    "hasParking":     { ... },
    "hasWifi":        { ... },
    "hasWorkspace":   { ... },
    "hasSauna":       { ... },
    "hasGanbanyoku":  { ... },
    "hasRestaurant":  { ... },
    "isNaturalOnsen": { ... }
  },
  "priceText": "大人の基本入館料を 40 字以内で（例: 平日 900円・土日祝 1,100円）。分からなければ空文字",
  "hoursText": "営業時間を 40 字以内で（例: 9:00〜翌1:00）。分からなければ空文字",
  "notes": "判断に迷った点を 1〜2 文で（無ければ空文字）"
}
```

- `found`: 施設を特定できなければ false（そのときは attributes をすべて unknown にする）。
- `businessStatus`: `open`（営業中）/ `closed`（閉業・閉館）/ `unknown`。
- `facilityType`: 実態に近いもの。`super_sento`（スーパー銭湯・健康ランド）/ `onsen`（日帰り温泉施設）/
  `sauna`（サウナ専門）/ `sento`（町の銭湯）/ `hotel`（宿泊施設の付帯浴場）/ `other` / `unknown`。
- 9 項目すべてを必ず書く。
  - `hasManga` 漫画・コミックを読めるコーナーや書架
  - `hasOutlet` 利用者が使える電源コンセント
  - `hasParking` 施設専用または提携の駐車場
  - `hasWifi` 無料 Wi-Fi
  - `hasWorkspace` PC 作業向けの席・ワークスペース・コワーキング（コンセントがあるだけなら `hasOutlet` のみ yes）
  - `hasSauna` サウナ
  - `hasGanbanyoku` 岩盤浴
  - `hasRestaurant` 食事処・レストラン
  - `isNaturalOnsen` 天然温泉（「人工温泉」「人工炭酸泉のみ」なら no）
- `status`: `yes` = あると書かれている / `no` = 無いと書かれている（記載が無いだけなら no にしない）/ `unknown`。
  公式と記事で食い違うときは公式・新しい情報を優先する。
- `evidence` はページの記述をできるだけそのまま 60 字以内で。`url` はその記述があったページ。
- `sourceKind`: `official`（公式サイト）/ `article`（ニュース・紹介記事・情報サイト）/ `blog`（個人ブログ・体験記）。
