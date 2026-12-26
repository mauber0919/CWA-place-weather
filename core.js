/* 地名比對、距離、鄉鎮判斷。瀏覽器和node都能用。 */
(function (root) {
  const CAT = { Biking: '單車', River: '溪流', Mountain: '登山', StarView: '觀星', Airport: '機場', Ballpark: '棒球場', NatPark: '國家公園', NatScenic: '國家風景區', NatForest: '國家森林遊樂區', Farm: '農場旅遊', Reservoir: '主要水庫', Beach: '海水浴場', Port: '主要港口', Harbors: '休閒漁港', Fishing: '海釣', Surfing: '衝浪', Snorkeling: '浮潛' };
  const LEISURE = ['Biking', 'River', 'Mountain', 'StarView', 'Airport', 'Ballpark', 'NatPark', 'NatScenic', 'NatForest', 'Farm', 'Reservoir'];
  const SEA = ['Beach', 'Port', 'Harbors', 'Fishing', 'Surfing', 'Snorkeling'];
  const BASE = 'https://www.cwa.gov.tw/V8/C/';
  const CLOSE = 5, FAR = 10, BORDER = 1; // 公里：附近景點(QPF網格2格)、比鄉鎮代表點近的景點最遠到哪(4格)、離界線多近要列隔壁鄉鎮

  const norm = s => String(s).normalize('NFKC').toUpperCase().replace(/台/g, '臺').replace(/恒/g, '恆').replace(/峨嵋/g, '峨眉').replace(/歧頭/g, '岐頭')
    .replace(/[\s,，.。、!！?？:：;；'"「」『』()\/\-~～]/g, '');
  const FILL = /(天氣預報|氣象預報|氣象報告|天氣|氣象|預報|溫度|氣溫|降雨機率|會不會下雨|會下雨|下雨|請問|我想知道|我想問|我想查|我想看|我要查|我要看|我要去|我在|幫我|幫忙|查詢|查一下|查看|查|看一下|告訴我|今天|明天|後天|這週|本週|下週|週末|未來|一週|怎麼樣|怎樣|如何|好不好|附近|那邊|那裡|這邊|去|的|呢|嗎|啊|吧|喔)/g;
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
    // 範圍裡的代表位置：最大一塊的形心，不在範圍裡就取同緯度最寬那段的中間
    const mid = r => {
      const size = g => { let s = 0, x = 0, y = 0; const [x0, y0] = g[0]; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const a = g[j][0] - x0, b = g[j][1] - y0, c = g[i][0] - x0, d = g[i][1] - y0, k = a * d - c * b; s += k; x += (a + c) * k; y += (b + d) * k; } return [Math.abs(s), y / 3 / s + y0, x / 3 / s + x0]; };
      const g = r.g.map(g => [size(g), g]).sort((a, b) => b[0][0] - a[0][0])[0], [, lat, lon] = g[0];
      if (inRing(lat, lon, g[1])) return [+lat.toFixed(5), +lon.toFixed(5)];
      const c = []; g[1].forEach(([x1, y1], i) => { const [x2, y2] = g[1][(i + 1) % g[1].length]; if ((y1 > lat) !== (y2 > lat)) c.push(x1 + (x2 - x1) * (lat - y1) / (y2 - y1)); }); c.sort((a, b) => a - b);
      let w = [0, lon]; for (let i = 0; i + 1 < c.length; i += 2) if (c[i + 1] - c[i] > w[0]) w = [c[i + 1] - c[i], (c[i] + c[i + 1]) / 2]; return [+lat.toFixed(5), +w[1].toFixed(5)];
    };
    const O = []; // 清單以外的公開潛勢區，只能用編號查
    const A = [], addAreas = L => { for (const [code, old, rs] of L) { const r = area(rs); r.code = code; r.name = old; A.push(r); let s = S.find(x => x.name === old); if (!s) { const [lat, lon] = mid(r); s = { kind: 'site', name: old, lat, lon }; s.keys = keysOf(s); O.push(s); } s.r = r; s.code = code; s.keys.push(norm(code)); } };
    const site = s => ({ kind: 'site', name: s[0], cls: s[1], lat: s[2], lon: s[3], br: s[4], r: s[5] && area(s[5]) }), S = (sites || []).map(site); // 大規模崩塌場址，座標是範圍的中心點
    const B = []; // 每個鄉鎮的環，經緯度
    for (const [i, rs] of bounds) B[i] = rs.map(r => { const o = []; let x = 0, y = 0; for (let k = 0; k < r.length; k += 2) { x += r[k]; y += r[k + 1]; o.push([x / 1e4, y / 1e4]); } return o; });
    const box = B.map(rs => { let a = 999, b = 999, c = -999, d = -999; for (const r of rs) for (const [x, y] of r) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; });

    const SUF = /(國家森林遊樂區|森林遊樂區|森林遊樂特定區|國家風景區|風景特定區|國家公園|國際機場|水庫|農場|機場|海水浴場|海灘|棒球場)$/;
    const keysOf = e => {
      const k = new Set(), n = norm(e.name); k.add(n);
      if (e.kind === 'town') { const s = n.replace(/[鄉鎮市區]$/, ''); if (s.length > 1) k.add(s); }
      if (e.kind === 'village') { const s = n.replace(/村$/, ''); if (s.length > 1) k.add(s); } // 里要打全名，村可以省略「村」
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
    /* 附近景點只看距離，跟名稱無關。QPF網格一格約2.5公里。2格(5公里)內都列；4格(10公里)內，比鄉鎮代表點近的也列；都沒有就列最近1個。中央山脈另一側的不算 */
    function nearest(a) {
      const x = across(a), s = P.map(p => ({ p, d: km(a.lat, a.lon, p.lat, p.lon) })).sort((u, v) => u.d - v.d);
      const lim = Math.min(FAR, ...[T[townsOf(a)[0][0]], nearTown(a)].map(t => km(a.lat, a.lon, t.lat, t.lon)));
      const c = s.filter(y => (y.d <= CLOSE || y.d < lim) && !x(y.p));
      return c.length ? c : [s.find(y => !x(y.p))];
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
/* 稜線1公里內(同時列出兩側鄉鎮的地方)兩側都算 */
    const ridge = a => { const t = townsAt(a.lat, a.lon); return t.some(u => t.some(v => cross(u[0], v[0]))); };
    const across = a => { if (ridge(a)) return () => false; const o = townsOf(a)[0][0]; return p => p.kind === 'town' ? cross(o, p.i) : cross(o, p.town) && !(p.top ??= ridge(p) ? 1 : 0); };
    function nearTown(a) { const o = townsOf(a)[0][0], t = T.map(t => [km(a.lat, a.lon, t.lat, t.lon), t]).sort((x, y) => x[0] - y[0])[0][1]; return cross(o, t.i) ? T[o] : t; }
    /* 同一個座標、名稱或路線有共同字詞的景點合成一個，keep優先留下 */
    const words = p => { const n = norm(p.name + p.short + (p.route || '')).replace(/(國家|公園|風景區|森林|遊樂區|遊客|中心|自行車道|特定區)/g, '|'), w = new Set(); for (const x of n.split('|')) for (let i = 0; i < x.length - 1; i++) w.add(x.slice(i, i + 2)); return w; };
    const alike = (p, q) => p.kind === 'place' && q.kind === 'place' && Math.abs(p.lat - q.lat) < 6e-4 && Math.abs(p.lon - q.lon) < 6e-4 && [...words(p)].some(w => words(q).has(w));
    const RANK = ['NatForest', 'NatPark', 'NatScenic', 'Harbors', 'Mountain'];
    function merge(list, get, keep) {
      const out = []; for (const x of list) { const p = get(x), k = out.findIndex(y => alike(get(y), p)); if (k < 0) out.push(x); else if (p === keep || get(out[k]) !== keep && order(p) < order(get(out[k]))) out[k] = x; } return out;
    }
    const order = p => { const k = RANK.indexOf(p.cat); return k < 0 ? 9 : k; };

    /* TWD97二度分帶(中央經線121度，GRS80)轉經緯度 */
    function tm2(x, y) {
      const a = 6378137, f = 1 / 298.257222101, k0 = .9999, e2 = f * (2 - f), ep = e2 / (1 - e2), M = y / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
      const p = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + 151 * e1 ** 3 / 96 * Math.sin(6 * mu);
      const C = ep * Math.cos(p) ** 2, t = Math.tan(p) ** 2, w = 1 - e2 * Math.sin(p) ** 2, N = a / Math.sqrt(w), R = a * (1 - e2) / w ** 1.5, D = (x - 250000) / (N * k0);
      const lat = p - N * Math.tan(p) / R * (D ** 2 / 2 - (5 + 3 * t + 10 * C - 4 * C ** 2 - 9 * ep) * D ** 4 / 24 + (61 + 90 * t + 298 * C + 45 * t ** 2 - 252 * ep - 3 * C ** 2) * D ** 6 / 720);
      const lon = (D - (1 + 2 * t + C) * D ** 3 / 6 + (5 - 2 * C + 28 * t - 3 * C ** 2 + 8 * ep + 24 * t ** 2) * D ** 5 / 120) / Math.cos(p);
      return [+(lat * 180 / Math.PI).toFixed(6), +(121 + lon * 180 / Math.PI).toFixed(6)];
    }
    /* 座標：十進位度、度分、度分秒、TWD97二度分帶，前後順序和N/E、北緯東經都可以；不是座標回null */
    const UNIT = /(TWD97|TM2|WGS84|北緯|東經|緯度|經度|座標|LATITUDE|LONGITUDE|LAT|LONG|LON|LNG|[NEXY度分秒:=&,;、/()[\]°º˚'’′"”″\s])/g;
    const onlyNum = s => { const t = String(s).normalize('NFKC').toUpperCase(); return /\d/.test(t) && !/[^\d.\-+]/.test(t.replace(UNIT, '')); };
    function coords(s) {
      const t = String(s).normalize('NFKC'), ok = (a, b) => { if (a > 100 && b < 90) [a, b] = [b, a]; return a > 20 && a < 27 && b > 117 && b < 124 ? { lat: a, lon: b } : null; };
      const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /(-?\d{2,3}\.\d+)\s*[,\s]\s*(-?\d{2,3}\.\d+)(?![\d°º˚'’′"”″度分])/.exec(t);
      if (m) return ok(+m[1], +m[2]);
      const two = /^\s*\(?\s*(\d{2,3}(?:\.\d+)?)\s*[,\s\/]\s*(\d{2,3}(?:\.\d+)?)\s*\)?\s*$/.exec(t); if (two) return ok(+two[1], +two[2]);
      if (!onlyNum(t)) return null;
      const n = (t.toUpperCase().replace(/(TWD97|TM2|WGS84)/g, ' ').match(/\d{1,3}(,\d{3})+(\.\d+)?|\d+(\.\d+)?/g) || []).map(x => +x.replace(/,/g, ''));
      if (n.length === 2) { let [x, y] = n; if (x > 1e6) [x, y] = [y, x]; if (y > 2.3e6 && y < 2.95e6 && x > 5e4 && x < 4.5e5) return ok(...tm2(x, y)); return ok(...n); }
      if (n.length === 4 || n.length === 6) { const k = n.length / 2, v = q => q.reduce((r, x, i) => r + x / 60 ** i, 0), q = [n.slice(0, k), n.slice(k)]; if (q.every(z => z.slice(1).every(x => x < 60))) return ok(...q.map(z => +v(z).toFixed(6))); }
      return null;
    }

    function find(raw, mine) {
      const pt = coords(raw);
      if (pt) return { q: raw, anchors: [{ kind: 'point', name: '這個座標', ...pt }], approx: null };
      if (onlyNum(raw)) return { q: String(raw).trim(), anchors: [], num: true };
      let q = clean(raw), full = q; if (!q) return { q, anchors: [] };
      q = q.replace(/(^|[^A-Z0-9])(D|F|T|LL)(\d{1,2})$/, (_, a, b, c) => a + b + c.padStart(3, '0')); // D44也查得到D044
      const spots = [...(mine || []).map(m => ({ kind: 'spot', name: m[0], lat: m[1], lon: m[2], keys: [norm(m[0])], mine: true })), ...X, ...S, ...O];
      const named = P.filter(p => norm(p.name) === q), first = named.length > 0 && !T.some(t => t.keys.includes(q)); // 名稱完全一樣的景點放前面
      let county = null, town = null;
      const okT = i => (county == null || T[i].county === county) && (town == null || i === town);
      const ok = e => e.kind === 'town' ? okT(e.i) : e.town == null ? county == null && town == null : okT(e.town);
      const pool = () => [spots, T, P, V];
      const exact = s => pool().map(g => g.filter(e => ok(e) && e.keys.includes(s)));
      const part = s => s.length < 2 ? [[], [], [], []] : pool().map(g => g.filter(e => ok(e) && e.keys.some(k => k.includes(s)) && !(e.kind === 'village' && /里$/.test(e.name) && !s.endsWith('里'))));
      const total = g => g.reduce((n, x) => n + x.length, 0);
      const pick = g => { // 村里太多就不混進來
        const other = g[0].length + g[1].length + g[2].length;
        return [...g[0], ...g[1], ...g[2], ...(other && g[3].length > 3 ? [] : g[3])];
      };
      /* 只打縣市名：列出鄉鎮。花蓮、宜蘭這種同時是市名的，直接給那個市 */
      const c0 = COUNTY.filter(c => c === q || c.slice(0, -1) === q);
      if (c0.length && (c0.includes(q) || !T.some(t => t.keys.includes(q)))) return { q, county: c0, anchors: [] };
      let g = exact(q);
      /* 地名加編號：桃源D364、高雄六龜D015、甲仙LL007，縣市鄉鎮的字可以省略；對不上就是找不到 */
      const cm = !total(g) && /^(.*?)-?((?:D|F|T|LL)\d{3})$/.exec(q);
      if (cm) {
        const bare = s => norm(s).replace(/[-縣市鄉鎮區]/g, ''), hit = [...S, ...O].filter(s => s.keys.some(k => k.endsWith(cm[2]))).filter(s => { const n = s.name.split('-'); return bare(n[0] + n[1]).includes(bare(cm[1])); });
        return hit.length ? { q: full, anchors: hit, approx: null } : { q: String(raw).trim(), anchors: [], num: true };
      }
      if (!total(g)) {
        for (const c of COUNTY) if (q.startsWith(c) && q.length > c.length) { county = c; q = q.slice(c.length); break; }
        if (!county) { const c = COUNTY.filter(c => q.startsWith(c.slice(0, -1)) && q.length > c.length); if (c.length) { for (const x of c) { county = x; const r = q.slice(x.length - 1); if (total(exact(r))) { q = r; break; } county = null; } } }
        g = exact(q);
        if (!total(g)) { const t = T.filter(t => (county == null || t.county === county) && q.startsWith(t.name) && q.length > t.name.length); if (t.length > 1) { // 基隆和臺北都有信義區：後面的地名在哪一個就給哪一個
          const L = t.flatMap(x => { town = x.i; const r = pick(exact(q.slice(x.name.length))); town = null; return r; }); if (L.length) return { q: full, anchors: L, approx: null };
        }
        if (t.length === 1) { town = t[0].i; q = q.slice(t[0].name.length); g = exact(q); if (!total(g) && !total(part(q))) { return { q: full, anchors: [t[0]], approx: t[0].name }; } } }
      }
      if (total(g)) { let a = pick(g); if (first) a = [...a.filter(e => named.includes(e)), ...a.filter(e => !named.includes(e))]; return { q: full, anchors: a, approx: null, placeFirst: first }; }
      g = part(q); if (total(g)) return { q: full, anchors: pick(g), approx: null, partial: true };
      /* 反過來找：開頭是鄉鎮名的，給那個鄉鎮 */
      let key = '';
      for (const t of T) if (ok(t)) for (const k of t.keys) if (k.length > key.length && q.startsWith(k)) key = k;
      if (key) return { q: full, anchors: T.filter(t => ok(t) && t.keys.includes(key)), approx: key };
      return { q: full, anchors: [] };
    }
    /* 大規模崩塌警戒：農業部的公開資料，用潛勢區名稱對(去掉後面括號裡的地名)，也對LL編號。w是1黃色、2紅色 */
    function setAlerts(L) {
      const m = new Map(), nm = s => norm(String(s ?? '').replace(/[((].*?[))]/g, ''));
      for (const x of L) { const v = String(x.AlertLevel ?? ''), w = /^r|紅/i.test(v) ? 2 : /^y|黃/i.test(v) ? 1 : 0; if (!w) continue;
        const d = /(\d{4})\D(\d{1,2})\D(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/.exec(x.LastUpdateDate ?? ''), at = d ? `${+d[2]}/${+d[3]}` + (d[4] && !/T00:00:00/.test(x.LastUpdateDate) ? ` ${+d[4]}:${d[5]}` : '') : '';
        for (const k of [nm(x.LandslideName), nm(x.LandslideNo), nm(x.LandslideID)]) if (k.length > 2 && !(m.get(k)?.w > w)) m.set(k, { w, at }); }
      let n = 0; for (const r of A) { r.w = m.get(nm(r.name)) || (r.code && m.get(nm(r.code))) || null; if (r.w) n++; } return n;
    }
    const addSites = L => { for (const s of L) { const e = site(s); e.keys = keysOf(e); S.push(e); if (e.r) { e.r.name = e.name; A.push(e.r); } } };
    /* 座標落在哪一處潛勢區範圍；上鎖的要解開以後才在A裡。重疊時取範圍小的 */
    const areaAt = (lat, lon) => A.filter(r => lon >= r.box[0] && lon <= r.box[2] && lat >= r.box[1] && lat <= r.box[3] && r.g.reduce((c, g) => c !== inRing(lat, lon, g), false)).sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];
    return { T, P, V, S, A, areaAt, across, merge, coords, addAreas, addSites, setAlerts, B, box, COUNTY, inRing, find, nearest, nearTown, townsOf, townsAt, km };
  }
  root.Core = { build, SITE: ['防災警戒', '優先', '關注'], BRANCH: ['新竹', '臺中', '南投', '嘉義', '屏東', '臺東', '花蓮', '宜蘭'].map(x => x + '分署'), CAT, LEISURE, SEA, norm, clean, CLOSE, CELL: 2.5 };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : globalThis);
