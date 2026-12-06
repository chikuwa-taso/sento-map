// usage: node mk.mjs spec.json   (spec: {id, ...fields, a:{key:[status,evidence,url,kind]}})
import fs from 'node:fs';
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const keys = ['hasManga','hasOutlet','hasParking','hasWifi','hasWorkspace','hasSauna','hasGanbanyoku','hasRestaurant','isNaturalOnsen'];
const attributes = {};
for (const k of keys) {
  const v = (spec.a || {})[k];
  attributes[k] = v ? { status: v[0], evidence: (v[1]||'').slice(0,60), url: v[2]||'', sourceKind: v[3]||'' } : { status: 'unknown', evidence: '', url: '', sourceKind: '' };
}
const out = { model: 'sonnet', found: spec.found !== false, officialUrl: spec.officialUrl || '', businessStatus: spec.businessStatus || 'unknown', facilityType: spec.facilityType || 'unknown', attributes, priceText: spec.priceText || '', hoursText: spec.hoursText || '', notes: spec.notes || '' };
fs.writeFileSync(`C:/Users/leole/Documents/銭湯App/data/enrich/kansai/results/${spec.id}.json`, JSON.stringify(out, null, 2), 'utf8');
console.log('wrote', spec.id);
