// Overpass API 呼び出し（混雑時は予備サーバーへ切り替えて指数バックオフで再試行）
const ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

export async function overpass(query, { attempts = 6 } = {}) {
  let wait = 10_000;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "sento-map-prototype/0.1 (personal research script)",
        },
        body: "data=" + encodeURIComponent(query),
      });
      const text = await res.text();
      if (res.ok && text.trimStart().startsWith("{")) return JSON.parse(text);
      console.error(url, "->", res.status, text.slice(0, 120).replace(/\s+/g, " "));
    } catch (e) {
      console.error(url, "->", e.message);
    }
    await new Promise((r) => setTimeout(r, wait));
    wait *= 2;
  }
  throw new Error("all Overpass attempts failed");
}

export const JP_BATHS = `
area["ISO3166-1"="JP"][admin_level=2]->.jp;
(
  nwr["amenity"="public_bath"](area.jp);
  nwr["leisure"="sauna"](area.jp);
  nwr["amenity"="sauna"](area.jp);
  nwr["leisure"="spa"](area.jp);
  nwr["amenity"="spa"](area.jp);
)->.b;
`;
