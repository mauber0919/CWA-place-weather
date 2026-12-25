/* 表裡沒有的地名，用OpenStreetMap的Nominatim查位置。
   使用規定：https://operations.osmfoundation.org/policies/nominatim/
   - 所有使用者合計每秒最多1次，所以只在按下「查」以後才查，不做邊打邊查，也不在開啟頁面時查。
   - 查過的結果存在使用者自己的瀏覽器，同一個名稱不重複查。
   - 要能隨時關掉：把config.json的osm改成false就停用，不用改程式。
   - 頁面要標示© OpenStreetMap貢獻者。 */
(function () {
  const KEEP = 200, DAY = 864e5, GAP = 1200, REST = 30e3;
  const TYPE = { peak: '山峰', volcano: '山峰', ridge: '稜線', saddle: '鞍部', valley: '谷地', cliff: '崖壁', bare_rock: '裸岩', spring: '泉水', hot_spring: '溫泉', waterfall: '瀑布', beach: '海灘', bay: '海灣', cape: '岬角', island: '島', islet: '島', wood: '森林', forest: '森林', water: '水域', lake: '湖泊', reservoir: '水庫', dam: '水壩', weir: '攔河堰', river: '河流', stream: '溪流', canal: '渠道', bridge: '橋', bus_stop: '公車站', station: '車站', halt: '車站', stop: '車站', hotel: '住宿', hostel: '住宿', guest_house: '住宿', alpine_hut: '山屋', wilderness_hut: '山屋', camp_site: '露營地', viewpoint: '觀景點', attraction: '景點', museum: '博物館', information: '旅遊資訊', picnic_site: '休憩點', theme_park: '遊樂園', park: '公園', nature_reserve: '保護區', national_park: '國家公園', protected_area: '保護區', place_of_worship: '寺廟教堂', school: '學校', university: '大學', college: '學校', hospital: '醫院', clinic: '診所', restaurant: '餐廳', cafe: '咖啡店', parking: '停車場', police: '警察單位', townhall: '公所', administrative: '行政區', village: '聚落', hamlet: '聚落', suburb: '聚落', neighbourhood: '聚落', locality: '地名', town: '鄉鎮', city: '城市', quarter: '聚落', isolated_dwelling: '聚落', farm: '農場', industrial: '工業區', residential: '道路或住宅區', path: '步道', footway: '步道', track: '林道', cycleway: '單車道', trunk: '道路', primary: '道路', secondary: '道路', tertiary: '道路', unclassified: '道路', service: '道路', harbour: '港口', marina: '港口', aerodrome: '機場' };
  const store = { get() { try { return JSON.parse(localStorage.getItem('osm3')) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('osm3', JSON.stringify(v)); } catch { } } };
  const conf = fetch('config.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const kindOf = r => TYPE[r.type] || TYPE[r.addresstype] || { highway: '道路', shop: '商店', amenity: '設施', tourism: '景點', natural: '自然地形', place: '地名', building: '建築物', historic: '古蹟', leisure: '休閒設施', railway: '鐵路設施', waterway: '水路' }[r.class || r.category] || '地點';
  const near = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 102) < .15;
  try { localStorage.removeItem('osm'); localStorage.removeItem('osm2'); } catch { } // 舊格式的結果沒有合併，丟掉重查
  /* 同一條河或同一條路在OpenStreetMap常分成好幾段：同名、範圍相連或很近的合成一個(查詢只回傳其中幾段，中間會有空隙)，用最長的那段代表 */
  const GAPKM = { waterway: 10, highway: .3, railway: .3 };
  const apart = (a, b) => Math.hypot(Math.max(0, a[0] - b[1], b[0] - a[1]) * 111, Math.max(0, a[2] - b[3], b[2] - a[3]) * 102);
  const size = b => Math.hypot((b[1] - b[0]) * 111, (b[3] - b[2]) * 102);
  function join(list) {
    const groups = [];
    for (const o of list) {
      const g = GAPKM[o.c] == null ? [] : groups.filter(x => x[0].c === o.c && x[0].name === o.name && x.some(y => apart(y.b, o.b) <= GAPKM[o.c]));
      if (!g.length) { groups.push([o]); continue; }
      g[0].push(o, ...g.slice(1).flat()); for (const x of g.slice(1)) groups.splice(groups.indexOf(x), 1);
    }
    return groups.map(g => g.reduce((m, x) => size(x.b) > size(m.b) ? x : m)).map(({ name, type, lat, lon }) => ({ name, type, lat, lon }));
  }
  let last = 0, busy = null, bad = 0;

  /* 回傳 [{name,type,lat,lon}]；空陣列是查不到；停用時丟出off，連不上時丟出net */
  async function find(name) {
    const key = name.normalize('NFKC').replace(/\s+/g, ' ').trim(), all = store.get(), hit = all[key];
    if (hit && (hit.r.length || Date.now() - hit.t < 30 * DAY)) return hit.r;
    const c = await conf; if (!c.osm || !c.osmUrl) throw Error('off');
    while (busy) await busy.catch(() => { });
    const again = store.get()[key]; if (again) return again.r;
    if (Date.now() - bad < REST) throw Error('net'); // 剛失敗過，先停30秒，不連續重試
    busy = (async () => {
      const w = last + GAP - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w)); last = Date.now();
      let j; try {
        const r = await fetch(c.osmUrl + '?' + new URLSearchParams({ q: key, format: 'json', countrycodes: 'tw', 'accept-language': 'zh-TW', limit: 6 }), { referrerPolicy: 'no-referrer-when-downgrade' });
        if (!r.ok) throw 0; j = await r.json();
      } catch { bad = Date.now(); throw Error('net'); }
      let out = [];
      for (const r of Array.isArray(j) ? j : []) {
        const o = { name: String(r.name || String(r.display_name || '').split(/[,，]/)[0] || key).slice(0, 40), type: kindOf(r), lat: +(+r.lat).toFixed(5), lon: +(+r.lon).toFixed(5) };
        const b = (r.boundingbox || []).map(Number); o.c = r.class || r.category; o.b = b.length === 4 && b.every(Number.isFinite) ? b : [o.lat, o.lat, o.lon, o.lon];
        if (!(o.lat > 20 && o.lat < 27 && o.lon > 117 && o.lon < 124)) continue;
        if (!out.some(x => x.name === o.name && x.type === o.type && near(x, o))) out.push(o);
      }
      out = join(out);
      const s = store.get(); s[key] = { t: Date.now(), r: out };
      const ks = Object.keys(s); if (ks.length > KEEP) ks.sort((a, b) => s[a].t - s[b].t).slice(0, ks.length - KEEP).forEach(k => delete s[k]);
      store.set(s); return out;
    })();
    try { return await busy; } finally { busy = null; }
  }
  window.Osm = { find, ready: conf.then(c => !!(c.osm && c.osmUrl)) };
})();
