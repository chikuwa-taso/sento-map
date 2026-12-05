// 手順4: facilities.json から確認用マップ data/osm/preview.html を作る
// 使い方: node scripts/osm/preview.mjs → npx http-server data/osm で開く
import { readFile, writeFile } from "node:fs/promises";

const f = JSON.parse(await readFile(new URL("../../data/osm/facilities.json", import.meta.url), "utf8"));
const rows = f.filter((x) => x.lat).map((x) => [
  +x.lat.toFixed(6), +x.lng.toFixed(6), x.name || "(名前なし)", x.category, x.confidence === "high" ? 1 : 0,
  x.reason, x.footprint ?? "", x.maxParkingArea, x.osmIds[0],
]);

const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>OSM検証マップ</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{height:100%;margin:0;font-family:system-ui,sans-serif}
.leaflet-control-layers{font-size:13px}.note{font-size:11px;color:#555;padding:4px 0 0}</style></head>
<body><div id="m"></div><script>
const D=${JSON.stringify(rows)};
const C={super_sento:["#d62728","スーパー銭湯"],onsen:["#ff7f0e","日帰り温泉"],sauna:["#1f77b4","サウナ"],
onsen_small:["#bcbd22","小規模温泉（共同浴場など）"],sento:["#2ca02c","町の銭湯"],unknown:["#7f7f7f","不明"],exclude:["#e377c2","除外"]};
const OFF=new Set(["exclude"]);
const m=L.map("m",{preferCanvas:true}).setView([36,138],6);
L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png",{maxZoom:18,attribution:"国土地理院 | データ © OpenStreetMap contributors"}).addTo(m);
const layers={},cnt={};
for(const k in C){layers[k+"1"]=L.layerGroup();layers[k+"0"]=L.layerGroup();}
for(const [a,b,n,c,h,r,fp,pk,id] of D){
  const key=c+h;cnt[key]=(cnt[key]||0)+1;
  L.circleMarker([a,b],{radius:h?6:5,color:C[c][0],fillColor:h?C[c][0]:"#fff",fillOpacity:h?.85:.9,weight:h?1:2.5})
   .bindPopup("<b>"+n+"</b><br>"+C[c][1]+(h?"":"（要確認）")+"<br>理由: "+r+"<br>建物 "+(fp||"?")+"㎡ / 近くの最大駐車場 "+pk+"㎡<br><a target=_blank href=https://www.openstreetmap.org/"+id+">OSMで見る</a>")
   .addTo(layers[key]);
}
const ov={};
for(const k in C)for(const h of [1,0]){const key=k+h;if(!cnt[key])continue;
  ov['<span style="color:'+C[k][0]+'">'+(h?"●":"○")+"</span> "+C[k][1]+(h?"":"（要確認）")+" ("+cnt[key]+")"]=layers[key];
  if(!OFF.has(k))layers[key].addTo(m);}
L.control.layers(null,ov,{collapsed:matchMedia("(max-width:600px)").matches}).addTo(m);
const note=L.control({position:"bottomleft"});note.onAdd=()=>{const d=L.DomUtil.create("div","leaflet-bar");d.style.cssText="background:#fff;padding:6px 8px;font-size:12px";
d.innerHTML="●＝判定に自信あり ○＝要確認<br>対象はスーパー銭湯・日帰り温泉・サウナ";return d};note.addTo(m);
</script></body></html>`;

await writeFile(new URL("../../data/osm/preview.html", import.meta.url), html);
console.log("preview rows:", rows.length);
