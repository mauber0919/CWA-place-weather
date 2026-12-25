/* 逐3小時預報表。
   授權碼由使用者自己輸入，只存在這台裝置的瀏覽器(localStorage)，不寫進程式。
   省用量：查地名時只讀第一個鄉鎮，其他要按才讀；同一鄉鎮在下次發布前用存好的資料；每天最多LIMIT次。 */
(function () {
  const LIMIT = 200, HOST = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/';
  const DS = { 宜蘭縣: '001', 桃園市: '005', 新竹縣: '009', 苗栗縣: '013', 彰化縣: '017', 南投縣: '021', 雲林縣: '025', 嘉義縣: '029', 屏東縣: '033', 臺東縣: '037', 花蓮縣: '041', 澎湖縣: '045', 基隆市: '049', 新竹市: '053', 嘉義市: '057', 臺北市: '061', 高雄市: '065', 新北市: '069', 臺中市: '073', 臺南市: '077', 連江縣: '081', 金門縣: '085' };
  const WANT = ['溫度', '體感溫度', '相對濕度', '天氣現象', '3小時降雨機率', '風速', '風向', '舒適度指數'];
  const H = 3600e3, esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } }, del(k) { try { localStorage.removeItem(k); } catch { } } };
  const tp = t => new Date(t + 8 * H); // 臺北時間，用getUTC*讀
  /* 目前這一輪發布的時間：05:30、11:30、17:30、23:30，多留10分鐘 */
  const slot = now => Math.floor((now + 8 * H - 5 * H - 40 * 6e4) / (6 * H));
  const today = now => tp(now).toISOString().slice(0, 10);
  const used = now => { const u = ls.get('cwa-count'); return u && u.d === today(now) ? u.n : 0; };

  const wait = new Map();
  async function load(t, now = Date.now()) {
    const k = 'cwa-f-' + t.id, c = ls.get(k), s = slot(now);
    if (c && c.s === s) return c;
    if (wait.has(k)) return wait.get(k);
    const key = ls.get('cwa-key'); if (!key) throw Error('nokey');
    const n = used(now); if (n >= LIMIT) throw Error('limit');
    const job = (async () => {
      ls.set('cwa-count', { d: today(now), n: n + 1 });
      const q = new URLSearchParams({ Authorization: key, format: 'JSON', LocationName: t.name, ElementName: WANT.join(',') });
      let r; try { r = await fetch(HOST + 'F-D0047-' + DS[t.county] + '?' + q, { referrerPolicy: 'no-referrer' }); } catch { throw Error('net'); }
      if (r.status === 401 || r.status === 403) throw Error('auth');
      if (r.status === 429) throw Error('busy');
      if (!r.ok) throw Error('http' + r.status);
      const loc = (await r.json())?.records?.Locations?.[0]?.Location?.find(x => x.LocationName === t.name);
      if (!loc) throw Error('empty');
      const e = {}; for (const w of loc.WeatherElement) if (WANT.includes(w.ElementName)) e[w.ElementName] = w.Time.map(x => [Date.parse(x.DataTime || x.StartTime), Object.assign({}, ...x.ElementValue)]);
      const o = { s, at: now, e };
      for (const x of Object.keys(localStorage)) if (x.startsWith('cwa-f-') && (ls.get(x)?.s ?? 0) < s) ls.del(x);
      ls.set(k, o); return o;
    })();
    wait.set(k, job); try { return await job; } finally { wait.delete(k); }
  }

  const SUN = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f5a623"/>`, MOON = (x, y, r) => `<path d="M${x + r * .4} ${y - r}a${r} ${r} 0 1 0 ${r * .6} ${r * 1.5}a${r * .85} ${r * .85} 0 0 1 ${-r * .6} ${-r * 1.5}z" fill="#e0b84a"/>`;
  const CLOUD = c => `<path d="M9 25a5.5 5.5 0 0 1 .6-11 8 8 0 0 1 15-1.5A6.3 6.3 0 0 1 26 25z" fill="${c}"/>`;
  function icon(text, night) {
    const O = night ? MOON : SUN, w = String(text); let g = '';
    const wet = /雨|雪/.test(w), dark = /^陰/.test(w);
    if (/^晴/.test(w) && !/雲|陰/.test(w)) g = O(17, 16, 9);
    else { if (!dark && /晴|多雲/.test(w)) g = O(23, 10, 6); g += CLOUD(dark || /雷/.test(w) ? '#8b8f92' : '#c4cacd'); }
    if (wet) g += '<path d="M12 27l-1.5 4M18 27l-1.5 4M24 27l-1.5 4" stroke="#1b9ad1" stroke-width="2" stroke-linecap="round"/>';
    if (/雷/.test(w)) g += '<path d="M18 17l-4 7h4l-2 6 6-8h-4l2-5z" fill="#f5c518"/>';
    if (/霧/.test(w)) g += '<path d="M6 28h22M9 31h16" stroke="#9aa5aa" stroke-width="2" stroke-linecap="round"/>';
    return `<svg width="38" height="38" viewBox="0 0 34 34" role="img" aria-label="${esc(w)}">${g}</svg>`;
  }
  const DAY = '日一二三四五六', p2 = n => String(n).padStart(2, '0');
  function table(o, now = Date.now()) {
    const T = o.e['溫度'].filter(x => x[0] > now - H), col = T.map(x => x[0]); if (!col.length) return '<p class="note">這份預報已經過期。</p>';
    const last = o.e['溫度'].at(-1)[0] + 3 * H;
    const flat = (n, f) => { const m = new Map(o.e[n]?.map(x => [x[0], x[1]])); return col.map(c => `<td>${m.has(c) ? f(m.get(c)) : ''}</td>`).join(''); };
    const span = (n, f) => { const L = o.e[n] || []; let h = '', i = 0;
      while (i < col.length) { let j = L.findLastIndex(x => x[0] <= col[i]), end = L[j + 1]?.[0] ?? last, k = i + 1; if (j < 0) end = L[0]?.[0] ?? last; while (k < col.length && col[k] < end) k++; h += `<td colspan="${k - i}">${j < 0 ? '' : f(L[j][1], tp(col[i]).getUTCHours())}</td>`; i = k; } return h; };
    const days = []; for (const c of col) { const d = tp(c), k = (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); days.at(-1)?.k === k ? days.at(-1).n++ : days.push({ k, n: 1, w: DAY[d.getUTCDay()] }); }
    const tr = (n, h, c = '') => `<tr${c}><th scope="row">${n}</th>${h}</tr>`, pc = v => /^\d+$/.test(v) ? v + '%' : esc(v);
    return `<div class="cwa" tabindex="0" role="region" aria-label="逐時預報，可左右滑動"><table>${tr('日期', days.map(d => `<td colspan="${d.n}"><span>${d.k} 星期${d.w}</span></td>`).join(''), ' class="day"')}${tr('時間', col.map(c => `<td>${p2(tp(c).getUTCHours())}:00</td>`).join(''), ' class="time"')}${tr('溫度', flat('溫度', v => esc(v.Temperature) + '°C'))}${tr('體感溫度', flat('體感溫度', v => esc(v.ApparentTemperature) + '°C'))}${tr('相對溼度', flat('相對濕度', v => pc(v.RelativeHumidity)))}${tr('天氣狀況', span('天氣現象', (v, h) => icon(v.Weather, h < 6 || h >= 18)))}${tr('降雨機率', span('3小時降雨機率', v => pc(v.ProbabilityOfPrecipitation)))}${tr('蒲福風級', span('風速', v => esc(v.BeaufortScale)))}${tr('風向', span('風向', v => esc(v.WindDirection)))}${tr('舒適度', flat('舒適度指數', v => esc(v.ComfortIndexDescription)))}</table></div>`;
  }
  const MSG = { auth: '氣象署不接受這組授權碼。請到下面的設定重新輸入。', busy: '氣象署說查得太頻繁，等一下再試。', limit: `今天已經查了${LIMIT}次，明天再查，或直接點鄉鎮看氣象署的頁面。`, net: '這個瀏覽器讀不到氣象署的資料，可能是沒有網路，或氣象署不開放網頁直接讀取。可以點鄉鎮看氣象署的頁面。', empty: '氣象署沒有回傳這個鄉鎮的資料。' };

  function settings(el, redraw) {
    const has = !!ls.get('cwa-key'), d = document.createElement('details'); d.className = 'cwa-set'; d.open = false;
    d.innerHTML = `<summary>${has ? '氣象署授權碼設定' : '在這裡直接看預報表(要有自己的授權碼)'}</summary><p class="note">${has ? `已存好授權碼。今天用了${used(Date.now())}次，上限自訂為${LIMIT}次。` : '查地名、看地圖、點氣象署的連結都不用授權碼。想在這裡直接看預報表，每個人要到<a href="https://opendata.cwa.gov.tw/" target="_blank" rel="noopener">氣象資料開放平臺</a>免費申請自己的授權碼，再貼到這裡。'}授權碼只存在這台裝置的瀏覽器，查詢時只傳給氣象署。</p><form><input type="password" id="cwaKey" autocomplete="off" aria-label="授權碼" placeholder="${has ? '輸入新的授權碼' : '授權碼'}"><button>儲存</button>${has ? '<button type="button" data-clear>清除</button>' : ''}</form>`;
    d.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = d.querySelector('input').value.trim(); if (!v) return; ls.set('cwa-key', v); redraw(); });
    d.querySelector('[data-clear]')?.addEventListener('click', () => { ls.del('cwa-key'); redraw(); });
    el.append(d);
  }
  let run = 0;
  function show(el, towns) {
    const me = ++run, again = () => show(el, towns), key = !!ls.get('cwa-key'); el.innerHTML = '';
    towns.forEach((t, i) => {
      if (!key) return;
      const b = document.createElement('div'); el.append(b);
      const go = async () => {
        b.innerHTML = `<p class="note">讀取${esc(t.name)}的預報</p>`;
        try { const o = await load(t); if (me !== run) return; b.innerHTML = `<h3>${esc(t.county + t.name)}</h3>${table(o)}`; }
        catch (e) { if (me === run) b.innerHTML = `<p class="note">${esc(MSG[e.message] || '氣象署的資料暫時讀不到(' + e.message + ')。')}</p>`; }
      };
      if (i === 0 || ls.get('cwa-f-' + t.id)?.s === slot(Date.now())) go();
      else { b.innerHTML = `<button type="button" class="more">顯示${esc(t.name)}的逐時預報</button>`; b.firstChild.addEventListener('click', go); }
    });
    settings(el, again);
  }
  const css = `.cwa{overflow-x:auto;margin:6px 0 14px;border:1px solid var(--rule)}.cwa table{border-collapse:collapse;font-size:15px;text-align:center}.cwa th,.cwa td{border:1px solid var(--rule);padding:7px 9px;white-space:nowrap}.cwa th{position:sticky;left:0;background:var(--bg);color:light-dark(#0f6f80,#6fc7d6);font-weight:700;z-index:1}.cwa tr:nth-child(odd) td{background:light-dark(#fffcf5,#13262f)}.cwa .day th,.cwa tr.day td{background:#0f7a8c;color:#fff;font-weight:700}.cwa .day td{text-align:left}.cwa .day span{position:sticky;left:96px}.cwa .time td{color:light-dark(#b8410c,#ffa36b);font-weight:700}.cwa svg{display:block;margin:auto}#api h3{font-size:17px;margin:16px 0 4px}.cwa-set{margin:12px 0}.cwa-set summary{min-height:44px;padding:10px 0;cursor:pointer}.cwa-set input{flex:1;border:1px solid var(--ink);border-radius:8px;background:var(--field);padding:8px 10px;min-height:44px;font-size:16px}.cwa-set button{border:1px solid var(--ink);border-radius:8px;background:none;min-height:44px;padding:0 14px}`;
  if (typeof document !== 'undefined') { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }
  const api = { show, load, table, slot, icon, DS };
  if (typeof window !== 'undefined') window.CwaApi = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
