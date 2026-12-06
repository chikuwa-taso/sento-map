// 公式サイトを読んで設備の「あり/なし」と料金・営業時間を AI（Claude）で判定する
//
//   判定:  node --env-file=.env.local scripts/enrich/judge-attributes.mjs --limit 50
//   取り込み: node scripts/enrich/judge-attributes.mjs --import
//   閉業・休業の印: node scripts/enrich/judge-attributes.mjs --mark-closed --from <judgments.json>
//   サイト取得だけ試す（AI は呼ばない）: node scripts/enrich/judge-attributes.mjs --dry-run --limit 5
//
// API を使わず Claude Code の会話の中で判定する場合は scripts/enrich/MANUAL_JUDGE.md の手順で
//   --export（本文の書き出し）→ 会話で判定 → --collect（検証とまとめ）→ --import
//
// 判定結果は data/enrich/judgments.json と、人が読む確認用の data/enrich/report.md に書き出す。
// 取り込みは別コマンドにしてあるので、レポートを確認してから Convex に入れられる。
// 認証: ANTHROPIC_API_KEY（.env.local などで設定）または `ant auth login`
import Anthropic from "@anthropic-ai/sdk";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MODEL = "claude-haiku-5-5";
const OUT_DIR = "data/enrich";
const OUT_JSON = path.join(OUT_DIR, "judgments.json");
const OUT_REPORT = path.join(OUT_DIR, "report.md");
const UA = "sento-map-prototype/0.1 (personal research script)";
const MAX_PAGES = 5; // トップページ + 設備・料金などのページ
const MAX_CHARS_PER_PAGE = 8000;
const CONCURRENCY = 4;

const ATTRS = {
  hasManga: "漫画・コミックが読める場所",
  hasOutlet: "利用者が使える電源コンセント",
  hasParking: "駐車場",
  hasWifi: "無料 Wi-Fi",
  hasWorkspace: "作業スペース・ワークスペース・コワーキング席",
  hasSauna: "サウナ",
  hasGanbanyoku: "岩盤浴",
  hasRestaurant: "食事処・レストラン",
  isNaturalOnsen: "天然温泉",
};

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};

// ---- Convex の呼び出し（CLI 経由。Windows でも引数の JSON が崩れないよう、シェルを通さず node で直接起動する） ----
function convexRun(fn, payload) {
  const out = execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(payload)], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out);
}

// ---- 公式サイトの取得 ----
async function fetchPage(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "ja" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("html")) throw new Error(`not html: ${type}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // 日本のサイトは Shift_JIS / EUC-JP も多いので文字コードを見て読み分ける
  const head = buf.subarray(0, 4000).toString("latin1");
  const charset =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  let html;
  try {
    html = new TextDecoder(charset.toLowerCase()).decode(buf);
  } catch {
    html = new TextDecoder("utf-8").decode(buf);
  }
  return { url: res.url, html };
}

function htmlToText(html) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<img[^>]*alt=["']([^"']+)["'][^>]*>/gi, " $1 ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|dt|dd)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t　]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

const LINK_HINT =
  /施設|設備|館内|料金|ご利用|利用案内|案内|サービス|お風呂|浴場|サウナ|岩盤浴|食事|レストラン|お食事|休憩|リラク|ワーク|フロア|アクセス|faq|よくある|facility|floor|guide|price|fee|service|bath|spa|sauna|restaurant|about|access/i;

function pickLinks(html, baseUrl) {
  const base = new URL(baseUrl);
  const segments = base.pathname.split("/").filter(Boolean);
  const scope = segments.length >= 2 ? base.pathname.replace(/[^/]*$/, "") : null; // 例: /sisetu/shieionsen/
  const seen = new Set();
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u;
    try {
      u = new URL(m[1], base);
    } catch {
      continue;
    }
    if (u.host !== base.host || !/^https?:$/.test(u.protocol)) continue;
    // 市役所サイトなど、施設のページがサイトの一部にすぎない場合は同じ階層の中だけを見る
    if (scope && !u.pathname.startsWith(scope)) continue;
    if (/\.(pdf|jpe?g|png|gif|zip)$/i.test(u.pathname)) continue;
    const label = htmlToText(m[2]);
    const key = u.origin + u.pathname;
    if (seen.has(key) || key === base.origin + base.pathname) continue;
    if (!LINK_HINT.test(label + " " + u.pathname)) continue;
    seen.add(key);
    links.push(u.href);
  }
  return links.slice(0, MAX_PAGES - 1);
}

async function collectSite(website) {
  const top = await fetchPage(website);
  const pages = [{ url: top.url, text: htmlToText(top.html).slice(0, MAX_CHARS_PER_PAGE) }];
  for (const link of pickLinks(top.html, top.url)) {
    try {
      const p = await fetchPage(link);
      pages.push({ url: p.url, text: htmlToText(p.html).slice(0, MAX_CHARS_PER_PAGE) });
    } catch {
      // 下層ページの取得失敗は無視して続ける
    }
  }
  return pages.filter((p) => p.text.length > 50);
}

// ---- AI による判定 ----
const statusProp = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["yes", "no", "unknown"] },
    evidence: { type: "string", description: "根拠としたページ本文からの短い引用（そのまま抜き出す）。unknown なら空文字" },
    url: { type: "string", description: "根拠のページの URL。unknown なら空文字" },
  },
  required: ["status", "evidence", "url"],
  additionalProperties: false,
};

const SCHEMA = {
  type: "object",
  properties: {
    isThisFacility: {
      type: "boolean",
      description: "このサイトが対象施設そのものの情報か（チェーン全体のトップだけ・別施設・閉館告知などなら false）",
    },
    closedNotice: { type: "boolean", description: "閉館・営業終了の告知があるか" },
    attributes: {
      type: "object",
      properties: Object.fromEntries(Object.keys(ATTRS).map((k) => [k, statusProp])),
      required: Object.keys(ATTRS),
      additionalProperties: false,
    },
    priceText: { type: "string", description: "大人の基本入館料を 40 字以内で（例: 大人 平日 900円・土日祝 1,100円）。書かれていなければ空文字" },
    hoursText: { type: "string", description: "営業時間を 40 字以内で（例: 9:00〜翌1:00）。書かれていなければ空文字" },
  },
  required: ["isThisFacility", "closedNotice", "attributes", "priceText", "hoursText"],
  additionalProperties: false,
};

const SYSTEM = `あなたは日本の温浴施設（スーパー銭湯・日帰り温泉・サウナ）の公式サイトから設備情報を正確に抜き出す担当です。
与えられたページ本文だけを根拠に判定し、推測や一般論では判定しないでください。

設備ごとの判定基準:
- yes: その施設にあることが本文にはっきり書かれている
- no: その施設に無いことが本文にはっきり書かれている（「Wi-Fiはございません」など）。単に記載が無いだけなら no にしない
- unknown: 上のどちらでもない
evidence には根拠になった本文をそのまま短く（60 字以内）抜き出してください。言い換えないこと。
「漫画」は館内で漫画・コミックを読めるコーナーや書架、「作業スペース」は PC 作業向けの席・ワークスペース・コワーキングを指します。
「駐車場」は施設専用または提携の駐車場です。`;

async function judge(client, facility, pages) {
  const body = pages.map((p) => `### ページ: ${p.url}\n${p.text}`).join("\n\n");
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `対象施設: ${facility.name}（${facility.address ?? facility.prefecture ?? "所在地不明"}）\n公式サイト: ${facility.website}\n\n${body}`,
      },
    ],
  });
  if (res.stop_reason === "refusal") throw new Error("refusal");
  if (res.stop_reason === "max_tokens") throw new Error("max_tokens");
  const text = res.content.find((b) => b.type === "text")?.text;
  return { result: JSON.parse(text), usage: res.usage };
}

// 引用が本文に実在するかを確かめる（無ければ AI の言い換え・作り話とみなして unknown に戻す）
const norm = (s) => s.normalize("NFKC").replace(/\s+/g, "");
function verify(result, pages) {
  const all = norm(pages.map((p) => p.text).join("\n"));
  const attrs = {};
  for (const [key, a] of Object.entries(result.attributes)) {
    if (a.status === "unknown") continue;
    if (!a.evidence || !all.includes(norm(a.evidence))) continue;
    attrs[key] = { value: a.status === "yes", evidence: a.evidence, url: a.url || pages[0].url };
  }
  return attrs;
}

async function runJudge() {
  const limit = Number(opt("--limit", "50"));
  const dryRun = flag("--dry-run");
  const client = dryRun ? null : new Anthropic();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const done = fs.existsSync(OUT_JSON) ? JSON.parse(fs.readFileSync(OUT_JSON, "utf8")) : [];
  const doneIds = new Set(done.map((d) => d.id));

  console.log("Convex から判定対象を取得中…");
  const candidates = convexRun("enrich:listJudgeCandidates", {}).filter((c) => !doneIds.has(c._id));
  // 地域・分類が偏らないよう、ID 順に並べて等間隔に選ぶ
  candidates.sort((a, b) => (a._id < b._id ? -1 : 1));
  const step = Math.max(1, Math.floor(candidates.length / limit));
  const targets = candidates.filter((_, i) => i % step === 0).slice(0, limit);
  console.log(`候補 ${candidates.length} 件から ${targets.length} 件を判定します（モデル: ${MODEL}）`);

  const usage = { input: 0, output: 0 };
  const results = [...done];
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const f = targets[next++];
      const row = { id: f._id, name: f.name, website: f.website, judgedAt: Date.now(), model: MODEL };
      try {
        const pages = await collectSite(f.website);
        if (pages.length === 0) throw new Error("本文を取得できませんでした");
        if (dryRun) {
          const chars = pages.reduce((n, p) => n + p.text.length, 0);
          console.log(`・${f.name}  ${pages.length} ページ / ${chars.toLocaleString()} 字`);
          for (const p of pages) console.log(`   ${p.url}`);
          continue;
        }
        const { result, usage: u } = await judge(client, f, pages);
        usage.input += u.input_tokens;
        usage.output += u.output_tokens;
        Object.assign(row, {
          sourceUrls: pages.map((p) => p.url),
          isThisFacility: result.isThisFacility,
          closedNotice: result.closedNotice,
          raw: result.attributes,
          attributes: verify(result, pages),
          priceText: result.priceText || undefined,
          hoursText: result.hoursText || undefined,
        });
        console.log(`✔ ${f.name}  あり/なし判定 ${Object.keys(row.attributes).length} 項目`);
      } catch (e) {
        row.error = e instanceof Error ? e.message : String(e);
        console.log(`✖ ${f.name}  ${row.error}`);
      }
      results.push(row);
      fs.writeFileSync(OUT_JSON, JSON.stringify(results, null, 2));
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (dryRun) return;

  // Haiku 5.5 の料金（2026-11 時点、100 万トークンあたり 入力 $0.10 / 出力 $0.50）
  const cost = (usage.input * 0.1 + usage.output * 0.5) / 1e6;
  writeReport(results);
  console.log(`\n入力 ${usage.input.toLocaleString()} / 出力 ${usage.output.toLocaleString()} トークン、約 $${cost.toFixed(3)}`);
  console.log(`結果: ${OUT_JSON}\n確認用レポート: ${OUT_REPORT}`);
}

// ---- API を使わず、Claude Code の会話の中で判定するためのモード ----
// --export: 判定対象のサイト本文を data/enrich/manual/pages/<id>.json に書き出す
// --collect: data/enrich/manual/results/<id>.json（会話の中で書いた判定）を検証して judgments.json と report.md にまとめる
const MANUAL_DIR = path.join(OUT_DIR, "manual");
const PAGES_DIR = path.join(MANUAL_DIR, "pages");
const RESULTS_DIR = path.join(MANUAL_DIR, "results");
const QUEUE = path.join(MANUAL_DIR, "queue.json");

async function runExport() {
  const limit = Number(opt("--limit", "50"));
  fs.mkdirSync(PAGES_DIR, { recursive: true });
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const queue = fs.existsSync(QUEUE) ? JSON.parse(fs.readFileSync(QUEUE, "utf8")) : [];
  const queued = new Set(queue.map((q) => q.id));

  const candidates = convexRun("enrich:listJudgeCandidates", {}).filter((c) => !queued.has(c._id));
  candidates.sort((a, b) => (a._id < b._id ? -1 : 1));
  const step = Math.max(1, Math.floor(candidates.length / limit));
  const targets = candidates.filter((_, i) => i % step === 0).slice(0, limit);
  console.log(`候補 ${candidates.length} 件から ${targets.length} 件のサイト本文を書き出します`);

  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const f = targets[next++];
      const item = { id: f._id, name: f.name, address: f.address ?? f.prefecture, website: f.website };
      try {
        const pages = await collectSite(f.website);
        if (pages.length === 0) throw new Error("本文を取得できませんでした");
        fs.writeFileSync(path.join(PAGES_DIR, `${f._id}.json`), JSON.stringify({ ...item, pages }, null, 1));
        console.log(`✔ ${f.name}  ${pages.length} ページ`);
      } catch (e) {
        item.error = e instanceof Error ? e.message : String(e);
        console.log(`✖ ${f.name}  ${item.error}`);
      }
      queue.push(item);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  fs.writeFileSync(QUEUE, JSON.stringify(queue, null, 2));
  console.log(`キュー: ${QUEUE}（${queue.filter((q) => !q.error).length} 件が判定待ち）`);
}

function runCollect() {
  const queue = JSON.parse(fs.readFileSync(QUEUE, "utf8"));
  const results = [];
  const pending = [];
  for (const q of queue) {
    const row = { id: q.id, name: q.name, website: q.website };
    if (q.error) {
      results.push({ ...row, error: q.error });
      continue;
    }
    const resultFile = path.join(RESULTS_DIR, `${q.id}.json`);
    if (!fs.existsSync(resultFile)) {
      pending.push(q.name);
      continue;
    }
    const { pages } = JSON.parse(fs.readFileSync(path.join(PAGES_DIR, `${q.id}.json`), "utf8"));
    try {
      const r = JSON.parse(fs.readFileSync(resultFile, "utf8"));
      results.push({
        ...row,
        judgedAt: fs.statSync(resultFile).mtimeMs,
        model: r.model ?? "claude-code",
        sourceUrls: pages.map((p) => p.url),
        isThisFacility: r.isThisFacility,
        closedNotice: r.closedNotice,
        raw: r.attributes,
        attributes: verify(r, pages),
        priceText: r.priceText || undefined,
        hoursText: r.hoursText || undefined,
      });
    } catch (e) {
      results.push({ ...row, error: `判定ファイルを読めません: ${e instanceof Error ? e.message : e}` });
    }
  }
  fs.writeFileSync(OUT_JSON, JSON.stringify(results, null, 2));
  writeReport(results);
  // 検証で落ちた（引用が本文に見つからない）判定の数も出す
  const dropped = results
    .filter((r) => r.raw)
    .reduce((n, r) => n + Object.values(r.raw).filter((a) => a.status !== "unknown").length - Object.keys(r.attributes).length, 0);
  console.log(`まとめ ${results.length} 件 / 判定待ち ${pending.length} 件 / 引用が本文に無く「不明」に戻した判定 ${dropped} 個`);
  console.log(`確認用レポート: ${OUT_REPORT}`);
}

function writeReport(results, file = OUT_REPORT) {
  const ok = results.filter((r) => !r.error);
  const lines = [
    `# 公式サイトからの自動判定（${new Date().toLocaleString("ja-JP")}）`,
    "",
    `- 判定 ${results.length} 件（成功 ${ok.length} / 失敗 ${results.length - ok.length}）`,
    `- 施設本人のサイトでないと判断: ${ok.filter((r) => !r.isThisFacility).length} 件（取り込み対象外）`,
    "",
    "| 項目 | あり | なし |",
    "|---|---|---|",
    ...Object.entries(ATTRS).map(([k, label]) => {
      const vals = ok.map((r) => r.attributes[k]?.value);
      return `| ${label} | ${vals.filter((v) => v === true).length} | ${vals.filter((v) => v === false).length} |`;
    }),
    "",
  ];
  for (const r of results) {
    lines.push(`## ${r.name}`, "", `${r.website ?? "公式サイト不明"}`, "");
    if (r.error) {
      lines.push(`失敗: ${r.error}`, "");
      continue;
    }
    if (!r.isThisFacility) lines.push("**施設本人のサイトではないと判断（取り込まない）**", "");
    if (r.closedNotice) lines.push("**閉館の告知あり**", "");
    if (r.facilityType) lines.push(`- 実態: ${r.facilityType}`);
    if (r.notes) lines.push(`- メモ: ${r.notes}`);
    if (r.priceText) lines.push(`- 料金: ${r.priceText}`);
    if (r.hoursText) lines.push(`- 営業時間: ${r.hoursText}`);
    for (const [k, a] of Object.entries(r.attributes)) {
      lines.push(`- ${ATTRS[k]}: **${a.value ? "あり" : "なし"}** 「${a.evidence}」${a.sourceKind ? `（${a.sourceKind}）` : ""}`);
    }
    lines.push("");
  }
  fs.writeFileSync(file, lines.join("\n"));
}

// Web 調査（WEB_JUDGE.md）の結果をまとめる。根拠の記述と URL がそろった yes/no だけを採用する
function runCollectWeb(region) {
  const dir = path.join(OUT_DIR, region);
  const queue = JSON.parse(fs.readFileSync(path.join(dir, "queue.json"), "utf8"));
  const results = [];
  let pending = 0;
  let dropped = 0;
  for (const q of queue) {
    const file = path.join(dir, "results", `${q.id}.json`);
    if (!fs.existsSync(file)) {
      pending++;
      continue;
    }
    const row = { id: q.id, name: q.name, website: q.website ?? undefined };
    try {
      const r = JSON.parse(fs.readFileSync(file, "utf8"));
      const attributes = {};
      for (const [key, a] of Object.entries(r.attributes ?? {})) {
        if (!ATTRS[key] || a.status === "unknown") continue;
        if (!a.evidence?.trim() || !/^https?:\/\//.test(a.url ?? "")) {
          dropped++;
          continue;
        }
        attributes[key] = {
          value: a.status === "yes",
          evidence: a.evidence.trim().slice(0, 120),
          url: a.url,
          sourceKind: a.sourceKind,
        };
      }
      const urls = [r.officialUrl, ...Object.values(attributes).map((a) => a.url)].filter(Boolean);
      results.push({
        ...row,
        website: r.officialUrl || row.website,
        judgedAt: fs.statSync(file).mtimeMs,
        model: r.model ?? "claude-code",
        sourceUrls: [...new Set(urls)],
        isThisFacility: r.found !== false,
        closedNotice: r.businessStatus === "closed",
        facilityType: r.facilityType,
        notes: r.notes || undefined,
        attributes,
        priceText: r.priceText || undefined,
        hoursText: r.hoursText || undefined,
      });
    } catch (e) {
      results.push({ ...row, error: `判定ファイルを読めません: ${e instanceof Error ? e.message : e}` });
    }
  }
  fs.writeFileSync(path.join(dir, "judgments.json"), JSON.stringify(results, null, 2));
  writeReport(results, path.join(dir, "report.md"));
  const closed = results.filter((r) => r.closedNotice).map((r) => r.name);
  console.log(`まとめ ${results.length} 件 / 判定待ち ${pending} 件 / 根拠不足で外した判定 ${dropped} 個`);
  if (closed.length) console.log(`閉業の可能性: ${closed.join("、")}`);
  console.log(`確認用レポート: ${path.join(dir, "report.md")}`);
}

// ---- Convex への取り込み ----
function runImport() {
  const results = JSON.parse(fs.readFileSync(opt("--from", OUT_JSON), "utf8"));
  const items = results
    .filter((r) => !r.error && r.isThisFacility)
    .map((r) => ({
      id: r.id,
      auto: {
        judgedAt: r.judgedAt,
        model: r.model,
        sourceUrls: r.sourceUrls,
        ...(r.priceText && { priceText: r.priceText }),
        ...(r.hoursText && { hoursText: r.hoursText }),
        // Convex に入れるのは value / evidence / url だけ
        attributes: Object.fromEntries(
          Object.entries(r.attributes).map(([k, a]) => [k, { value: a.value, evidence: a.evidence, url: a.url }]),
        ),
      },
    }));
  // コマンドラインの長さ制限に収まるよう少しずつ送る
  // Windows で CLI がまれに異常終了する（0xC0000409）ので、失敗したら 3 回まで送り直す
  for (let i = 0; i < items.length; i += 5) {
    for (let attempt = 1; ; attempt++) {
      try {
        convexRun("enrich:saveJudgments", { items: items.slice(i, i + 5) });
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        console.log(`${i + 1} 件目からの送信に失敗（終了コード ${e.status}）。送り直します`);
      }
    }
  }
  console.log(`${items.length} 件を Convex に取り込みました`);
}

// ---- 閉業・休業の印を付ける（地図に出さなくなる） ----
//   node scripts/enrich/judge-attributes.mjs --mark-closed --from <judgments.json>
function runMarkClosed() {
  const results = JSON.parse(fs.readFileSync(opt("--from", OUT_JSON), "utf8"));
  const items = results
    .filter((r) => !r.error && r.closedNotice)
    .map((r) => ({
      id: r.id,
      closure: { note: r.notes || "閉館の告知あり", sourceUrls: r.sourceUrls ?? [], checkedAt: r.judgedAt },
    }));
  for (let i = 0; i < items.length; i += 10) {
    for (let attempt = 1; ; attempt++) {
      try {
        convexRun("enrich:saveClosures", { items: items.slice(i, i + 10) });
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
      }
    }
  }
  console.log(`${items.length} 件に閉業・休業の印を付けました`);
}

if (flag("--mark-closed")) runMarkClosed();
else if (flag("--import")) runImport();
else if (flag("--export")) await runExport();
else if (flag("--collect")) runCollect();
else if (flag("--collect-web")) runCollectWeb(opt("--collect-web"));
else if (flag("--api") || flag("--dry-run")) await runJudge();
else console.log("モードを指定してください: --api / --dry-run / --export / --collect / --collect-web <region> / --import [--from file] / --mark-closed [--from file]");
