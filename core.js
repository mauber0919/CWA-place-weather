/* 地名比對、距離、鄉鎮判斷。瀏覽器和node都能用。 */
(function (root) {
  const CAT = { Biking: '單車', River: '溪流', Mountain: '登山', StarView: '觀星', Airport: '機場', Ballpark: '棒球場', NatPark: '國家公園', NatScenic: '國家風景區', NatForest: '國家森林遊樂區', Farm: '農場旅遊', Reservoir: '主要水庫', Beach: '海水浴場', Port: '主要港口', Harbors: '休閒漁港', Fishing: '海釣', Surfing: '衝浪', Snorkeling: '浮潛' };
  const LEISURE = ['Biking', 'River', 'Mountain', 'StarView', 'Airport', 'Ballpark', 'NatPark', 'NatScenic', 'NatForest', 'Farm', 'Reservoir'];
  const SEA = ['Beach', 'Port', 'Harbors', 'Fishing', 'Surfing', 'Snorkeling'];
  const BASE = 'https://www.cwa.gov.tw/V8/C/';
  const CLOSE = 5, NEAR = 15, BORDER = 1; // 公里：很近、附近、離界線多近要列隔壁鄉鎮

  const norm = s => String(s).normalize('NFKC').toUpperCase().replace(/台/g, '臺').replace(/恒/g, '恆').replace(/峨嵋/g, '峨眉').replace(/歧頭/g, '岐頭')
    .replace(/[\s,，.。、!！?？:：;；'"「」『』()\/\-~～]/g, '');
  const FILL = /(天氣預報|氣象預報|氣象報告|天氣|氣象|預報|溫度|氣溫|降雨機率|會不會下雨|會下雨|下雨|請問|我想知道|我想問|我想查|我想看|我要查|我要看|我要去|我在|幫我|幫忙|查詢|查一下|查看|查|看一下|告訴我|今天|明天|後天|這週|本週|下週|週末|未來|一週|怎麼樣|怎樣|如何|好不好|附近|那邊|那裡|這邊|的|呢|嗎|啊|吧|喔)/g;
  const clean = s => { const n = norm(s), c = n.replace(FILL, ''); return c || n; };

  function km(a, b, c, d) {
    const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
    return 2 * 6371.0088 * Math.asin(Math.sqrt(x));
  }

  function build(towns, places, villages, bounds, extra, sites) {
    const T = towns.map((t, i) => ({ kind: 'town', i, id: t[0], county: t[1], name: t[2], lat: t[3], lon: t[4], url: BASE + 'W/Town/Town.html?TID=' + t[0] }));
    const P = places.map(p => ({ kind: 'place', id: p[0], cat: p[1], town: p[2], name: p[3], short: p[4], route: p[5], lat: p[6], lon: p[7], alt: p[8], doubt: p[9], url: `${BASE}L/${p[1]}/${p[1]}.html?PID=${p[0]}` }));
    const V = villages.map(v => ({ kind: 'village', name: v[0], town: v[1], lat: v[2], lon: v[3] }));
    const X = (extra || []).map(e => ({ kind: 'spot', name: e[0], lat: e[1], lon: e[2] }));
    // 範圍：整數差分[緯,經,…]，單位1e-5度
    const area = rs => { const g = rs.map(r => { const o = []; let y = 0, x = 0; for (let k = 0; k < r.length; k += 2) { y += r[k]; x += r[k + 1]; o.push([x / 1e5, y / 1e5]); } return o; }), f = g.flat(), xs = f.map(p => p[0]), ys = f.map(p => p[1]); return { g, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; };
    const A = [], addAreas = L => { for (const [code, old, rs] of L) { const r = area(rs); r.code = code; r.name = old; A.push(r); const s = S.find(x => x.name === old); if (s) { s.r = r; s.code = code; s.keys.push(norm(code)); } } };
    const site = s => ({ kind: 'site', name: s[0], cls: s[1], lat: s[2], lon: s[3], br: s[4], r: s[5] && area(s[5]) }), S = (sites || []).map(site); // 大規模崩塌場址，座標是範圍的中心點
    const B = []; // 每個鄉鎮的環，經緯度
    for (const [i, rs] of bounds) B[i] = rs.map(r => { const o = []; let x = 0, y = 0; for (let k = 0; k < r.length; k += 2) { x += r[k]; y += r[k + 1]; o.push([x / 1e4, y / 1e4]); } return o; });
    const box = B.map(rs => { let a = 999, b = 999, c = -999, d = -999; for (const r of rs) for (const [x, y] of r) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; });

    const SUF = /(國家森林遊樂區|森林遊樂區|森林遊樂特定區|國家風景區|風景特定區|國家公園|國際機場|水庫|農場|機場|海水浴場|海灘|棒球場)$/;
    const keysOf = e => {
      const k = new Set(), n = norm(e.name); k.add(n);
      if (e.kind === 'town') { const s = n.replace(/[鄉鎮市區]$/, ''); if (s.length > 1) k.add(s); }
      if (e.kind === 'village') { const s = n.replace(/[村里]$/, ''); if (s.length > 1) k.add(s); }
      if (e.kind === 'site') { const s = e.name.split('-'); k.add(norm(s[1] + s[2])); k.add(norm(s[2])); }
      if (e.kind === 'place') {
        if (e.short) k.add(norm(e.short));
        if (e.route) k.add(norm(e.route));
        const m = /\(([^)]+)\)/.exec(e.name); if (m) { const z = norm(m[1]).replace(/(遊客服務中心|旅遊服務中心|遊客暨行政中心|遊客中心|生態遊客中心|旅遊諮詢站|資訊站)$/, ''); if (z.length > 1) k.add(z); }
        for (const q of [...k]) { const s = q.replace(SUF, ''); if (s.length > 1) k.add(s); }
      }
      return [...k];
    };
    for (const g of [T, P, V, X, S]) for (const e of g) e.keys = keysOf(e);
    const COUNTY = [...new Set(T.map(t => t.county))];

    const inRing = (lat, lon, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, y1] = r[j], [x2, y2] = r[i]; if ((y1 > lat) !== (y2 > lat) && lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) c = !c; } return c; };
    const inside = (lat, lon, i) => { const b = box[i]; if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return false; let c = false; for (const r of B[i]) if (inRing(lat, lon, r)) c = !c; return c; };
    const edge = (lat, lon, i) => {
      const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.574; let m = 1e9;
      for (const r of B[i]) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const ax = (r[b][0] - lon) * kx, ay = (r[b][1] - lat) * ky, dx = (r[a][0] - lon) * kx - ax, dy = (r[a][1] - lat) * ky - ay, L = dx * dx + dy * dy;
        const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0; m = Math.min(m, Math.hypot(ax + t * dx, ay + t * dy));
      } return m;
    };
    /* 座標落在哪個鄉鎮；離界線1公里內連隔壁一起給 */
    function townsAt(lat, lon) {
      const d = T.map(t => { const b = box[t.i], far = Math.max(b[0] - lon, lon - b[2], b[1] - lat, lat - b[3]); return [t.i, inside(lat, lon, t.i) ? 0 : far > .3 ? 99 : edge(lat, lon, t.i)]; }).sort((a, b) => a[1] - b[1]);
      if (d[0][1] === 99) return [T.map(t => [t.i, edge(lat, lon, t.i)]).sort((a, b) => a[1] - b[1])[0]]; // 離岸很遠：逐一算最近的界線
      const hit = d.filter(x => x[1] === 0 || x[1] <= BORDER);
      return hit.length ? hit : [d[0]];
    }
    /* 預報點：5公里內有就列這些，沒有就列15公里內全部，再沒有就列最近3個 */
    function nearest(lat, lon) {
      const s = P.map(p => ({ p, d: km(lat, lon, p.lat, p.lon) })).sort((a, b) => a.d - b.d);
      const c = s.filter(x => x.d <= CLOSE); if (c.length) return { rule: 'close', list: c };
      const n = s.filter(x => x.d <= NEAR); if (n.length) return { rule: 'near', list: n };
      return { rule: 'far', list: s.slice(0, 3) };
    }
    /* 某個地點要給哪些鄉鎮：景點用查核過的鄉鎮，在交界上的兩個都給；其他地點用座標判斷 */
    function townsOf(a) {
      if (a.kind === 'town') return [[a.i, 0]];
      if (a.kind === 'village') return [[a.town, 0]];
      if (a.kind !== 'place') return townsAt(a.lat, a.lon);
      const far = i => inside(a.lat, a.lon, i) ? 0 : edge(a.lat, a.lon, i);
      return a.alt < 0 ? [[a.town, 0]] : [[a.town, far(a.town)], [a.alt, far(a.alt)]];
    }

    /* 最近的鄉鎮預報點；在中央山脈另一側就不算，回到所在鄉鎮：用縣市界分東西，宜蘭和雙北、基隆隔的是雪山山脈，算同一側 */
    const side = i => /^(花蓮|臺東)/.test(T[i].county) ? 'E' : /^宜蘭/.test(T[i].county) ? 'Y' : /^(新北|臺北|基隆)/.test(T[i].county) ? 'N' : 'W';
    const cross = (i, j) => { const k = [side(i), side(j)].sort().join(''); return k === 'EW' || k === 'EN' || k === 'WY'; };
    function nearTown(a) { const o = townsOf(a)[0][0], t = T.map(t => [km(a.lat, a.lon, t.lat, t.lon), t]).sort((x, y) => x[0] - y[0])[0][1]; return cross(o, t.i) ? T[o] : t; }

    function coords(s) {
      const t = String(s).normalize('NFKC');
      let m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /(-?\d{2,3}\.\d+)\s*[,\s]\s*(-?\d{2,3}\.\d+)/.exec(t);
      if (!m) return null; let a = +m[1], b = +m[2]; if (a > 100 && b < 90) [a, b] = [b, a];
      return a > 20 && a < 27 && b > 117 && b < 124 ? { lat: a, lon: b } : null;
    }

    function find(raw, mine) {
      const pt = coords(raw);
      if (pt) return { q: raw, anchors: [{ kind: 'point', name: '這個座標', ...pt }], approx: null };
      let q = clean(raw), full = q; if (!q) return { q, anchors: [] };
      const spots = [...(mine || []).map(m => ({ kind: 'spot', name: m[0], lat: m[1], lon: m[2], keys: [norm(m[0])], mine: true })), ...X, ...S];
      const named = P.filter(p => norm(p.name) === q), first = named.length > 0 && !T.some(t => t.keys.includes(q)); // 名稱完全一樣的景點放前面
      let county = null, town = null;
      const okT = i => (county == null || T[i].county === county) && (town == null || i === town);
      const ok = e => e.kind === 'town' ? okT(e.i) : e.town == null ? county == null && town == null : okT(e.town);
      const pool = () => [spots, T, P, V];
      const exact = s => pool().map(g => g.filter(e => ok(e) && e.keys.includes(s)));
      const part = s => s.length < 2 ? [[], [], [], []] : pool().map(g => g.filter(e => ok(e) && e.keys.some(k => k.includes(s))));
      const total = g => g.reduce((n, x) => n + x.length, 0);
      const pick = g => { // 村里太多就不混進來
        const other = g[0].length + g[1].length + g[2].length;
        return [...g[0], ...g[1], ...g[2], ...(other && g[3].length > 3 ? [] : g[3])];
      };
      const c0 = COUNTY.find(c => c === q || c.replace(/[縣市]$/, '') === q && !['基隆', '新竹', '嘉義'].includes(q));
      if (c0 && c0 === q) return { q, county: c0, anchors: [] };
      let g = exact(q);
      if (!total(g)) {
        for (const c of COUNTY) if (q.startsWith(c) && q.length > c.length) { county = c; q = q.slice(c.length); break; }
        if (!county) { const c = COUNTY.filter(c => q.startsWith(c.slice(0, -1)) && q.length > c.length); if (c.length && !total(part(q))) { for (const x of c) { county = x; const r = q.slice(x.length - 1); if (total(exact(r))) { q = r; break; } county = null; } } }
        g = exact(q);
        if (!total(g)) { const t = T.filter(t => (county == null || t.county === county) && q.startsWith(t.name) && q.length > t.name.length); if (t.length === 1) { town = t[0].i; q = q.slice(t[0].name.length); g = exact(q); if (!total(g) && !total(part(q))) { return { q: full, anchors: [t[0]], approx: t[0].name }; } } }
      }
      if (total(g)) { let a = pick(g); if (first) a = [...a.filter(e => named.includes(e)), ...a.filter(e => !named.includes(e))]; const same = part(q)[2].filter(p => !a.includes(p)); return { q: full, anchors: a, also: same, approx: null, placeFirst: first }; }
      g = part(q); if (total(g)) return { q: full, anchors: pick(g), approx: null, partial: true };
      /* 反過來找：句子裡包含的最長地名 */
      let best = 1, hit = [[], [], [], []];
      pool().forEach((grp, gi) => { for (const e of grp) { if (!ok(e)) continue; for (const k of e.keys) if (k.length > 1 && k.length >= best && q.includes(k)) { if (k.length > best) { best = k.length; hit = [[], [], [], []]; } if (!hit[gi].includes(e)) hit[gi].push(e); hit.key = k; } } });
      if (best > 1) return { q: full, anchors: pick(hit), approx: hit.key };
      return { q: full, anchors: [] };
    }
    const addSites = L => { for (const s of L) { const e = site(s); e.keys = keysOf(e); S.push(e); if (e.r) { e.r.name = e.name; A.push(e.r); } } };
    return { T, P, V, S, A, addAreas, addSites, B, box, COUNTY, inRing, find, nearest, nearTown, townsOf, townsAt, km };
  }
  root.Core = { build, SITE: ['防災警戒', '優先', '關注'], BRANCH: ['新竹', '臺中', '南投', '嘉義', '屏東', '臺東', '花蓮', '宜蘭'].map(x => x + '分署'), CAT, LEISURE, SEA, norm, clean, CLOSE, NEAR };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : globalThis);
