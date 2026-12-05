/* Spotterra Radar pro Home Assistant (5. 12. 2026).
 *
 * Karta ve stylu navigačního displeje dopravního letadla; uprostřed je dům.
 * Data bere přes websocket integrace `spotterra/radar` po 5 s, jen když je
 * karta vidět. Domov bere z Home Assistantu (hass.config), server ho
 * nevrací. Co je zajímavé a co je příští přelet, rozhoduje Spotterra
 * (stejně jako senzory vedle), karta si to nepočítá znovu; sama dopočítává
 * jen pohyb mezi dotazy, stopy a stoupání z historie.
 *
 * Návrh schválil vlastník 5. 12. 2026 (artefakt „Radar pro Home Assistant“).
 * Bez knihoven a bez sestavení: jeden soubor, který integrace servíruje sama.
 */
(() => {
const VERZE = '0.2.1';
const KROK_MS = 5000;
const HALF = 40;
const rad = Math.PI / 180;
const VYCHOZI = { vzhled: 'kokpit', rezim: 'kruh', dosah_nm: 20, sever_nahore: true, natoceni: 180,
  jednotky: 'letecke', stopy: true, provoz_na_zemi: false, slunce_mesic: true, paprsek: true };

const T = {
  cs: { nad: 'NAD DOMEM', vzduch: 've vzduchu', prelet: 'PŘÍŠTÍ PŘELET', nic: 'nic nad hlavou', ted: 'teď',
    za: 'za', s: 's', sever: 'SEVER NAHOŘE', vyhled: 'VÝHLED', kruh: 'Kruh', vysec: 'Výseč', zemi: 'na zemi',
    vyska: 'Výška', rychlost: 'Rychlost', kde: 'Kde', obzor: 'Nad obzorem', stoupa: 'stoupá', klesa: 'klesá',
    otevrit: 'Otevřít ve Spotterře', zavrit: 'Zavřít', zajimave: 'zajímavé', chybi: 'chybí ve sbírce',
    vypnuto: 'Radar je na serveru Spotterry teď vypnutý.', bez_polohy: 'Ve Spotterře nastav domov (Nastavení → Domov).',
    nenastaveno: 'Přidej integraci Spotterra (Nastavení → Zařízení a služby).', nedostupne: 'Spotterra teď neodpovídá, zkouším znovu.',
    smery: ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'] },
  en: { nad: 'OVERHEAD', vzduch: 'airborne', prelet: 'NEXT FLYOVER', nic: 'nothing overhead', ted: 'now',
    za: 'in', s: 's', sever: 'NORTH UP', vyhled: 'VIEW', kruh: 'Rose', vysec: 'Arc', zemi: 'on ground',
    vyska: 'Altitude', rychlost: 'Speed', kde: 'Where', obzor: 'Elevation', stoupa: 'climbing', klesa: 'descending',
    otevrit: 'Open in Spotterra', zavrit: 'Close', zajimave: 'interesting', chybi: 'missing from collection',
    vypnuto: 'Radar is switched off on the Spotterra server right now.', bez_polohy: 'Set your home in Spotterra (Settings → Home).',
    nenastaveno: 'Add the Spotterra integration (Settings → Devices & services).', nedostupne: 'Spotterra is not responding, retrying.',
    smery: ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'] },
};

const KOKPIT = { bg: '#000', ring: '#4d5a63', ink: '#ffffff', dim: '#9fb0ba', ac: '#ffffff', catch: '#ffb000',
  next: '#ff5ce1', home: '#ffe14d', gnd: '#6b7780', sweep: '47,214,255', font: '"B612 Mono",ui-monospace,monospace' };

// Umístění popisku letadla (x, y = symbol, w = šířka textu, k = měřítko
// pixelu). `tvrde` = obdélníky jiných popisků a symbolů, ty se nekříží nikdy;
// `mekke` = stopy a vektory (váha 1) a pevné značky, tedy písmena růžice
// a Slunce/Měsíc (`v: VAHA_ZNACKY`); vybere se poloha s nejmenší vahou.
// Běžné letadlo, které by muselo přes pevnou značku, popisek nedostane
// (5. 12. na mobilu: AEE8DT přes „N“); symbol zůstane a klepnutím se otevře.
// `nutne` = popisek přednostního letadla se ukáže i přes překryv.
// Vrací { b: obdélník, strana: 1 vpravo | -1 vlevo } nebo null.
const POLOHY = [[1, 0], [-1, 0], [1, -18], [-1, -18], [1, 18], [-1, 18]];
const VAHA_ZNACKY = 10;
function umistiPopisek(x, y, w, k, tvrde, mekke, nutne) {
  const h = 28 * k;
  const kriz = (b, q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0;
  let volba = null, nejmene = Infinity;
  for (const [strana, dy] of POLOHY) {
    const x0 = strana > 0 ? x + 12 * k : x - 12 * k - w, y0 = y - 14 * k + dy * k;
    const b = { x0, x1: x0 + w, y0, y1: y0 + h };
    if (b.x0 < -1.28 || b.x1 > 1.28 || b.y0 < -1.28 || b.y1 > 1.28) continue;
    if (tvrde.some((q) => kriz(b, q))) continue;
    const n = mekke.reduce((m, q) => m + (kriz(b, q) ? (q.v || 1) : 0), 0);
    if (n < nejmene) { volba = { b, strana }; nejmene = n; if (!n) break; }
  }
  if (volba && nejmene >= VAHA_ZNACKY && !nutne) volba = null;
  if (!volba && nutne) {
    const strana = x > 0.6 ? -1 : 1, x0 = strana > 0 ? x + 12 * k : x - 12 * k - w;
    volba = { b: { x0, x1: x0 + w, y0: y - 14 * k, y1: y + 14 * k }, strana };
  }
  return volba;
}
window.__spotterraRadarTest = { umistiPopisek };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Slunce a Měsíc nízkou přesností (Meeus zjednodušeně), na azimut a výšku stačí.
function nebe(tUnix, lat, lon) {
  const d = tUnix / 86400 - 10957.5;
  const gmst = (280.46061837 + 360.98564736629 * d) % 360;
  const eq = (lam, bet) => {
    const e = 23.439 * rad, l = lam * rad, b = bet * rad;
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    const de = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const ha = (gmst + lon) * rad - ra, ph = lat * rad;
    const alt = Math.asin(Math.sin(ph) * Math.sin(de) + Math.cos(ph) * Math.cos(de) * Math.cos(ha));
    const az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(ph) - Math.tan(de) * Math.cos(ph)) / rad + 540) % 360;
    return { az, el: alt / rad };
  };
  const g = (357.528 + 0.9856003 * d) * rad, L = 280.46 + 0.9856474 * d;
  const M = (134.963 + 13.064993 * d) * rad, F = (93.272 + 13.22935 * d) * rad;
  return { sun: eq(L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g), 0),
    moon: eq(218.316 + 13.176396 * d + 6.289 * Math.sin(M), 5.128 * Math.sin(F)) };
}

class SpotterraRadar extends HTMLElement {
  static getStubConfig() { return { ...VYCHOZI }; }
  static getConfigElement() { return document.createElement('spotterra-radar-editor'); }

  constructor() {
    super();
    this._tr = new Map();
    this._sel = null;
    this._err = null;
    this._sweep = 0;
    this._last = 0;
    this._viditelna = true;
  }

  setConfig(c) {
    const cfg = { ...VYCHOZI, ...(c || {}) };
    if (!['kokpit', 'spotterra'].includes(cfg.vzhled)) throw new Error('vzhled: kokpit | spotterra');
    if (!['kruh', 'vysec'].includes(cfg.rezim)) throw new Error('rezim: kruh | vysec');
    cfg.dosah_nm = Math.max(5, Math.min(30, Number(cfg.dosah_nm) || 20));
    cfg.natoceni = ((Number(cfg.natoceni) || 0) % 360 + 360) % 360;
    this._c = cfg;
    this._range = cfg.dosah_nm;
    this._mode = cfg.rezim;
    if (this._root) this._toolbar();
  }

  set hass(h) {
    const prvni = !this._hass;
    this._hass = h;
    if (!this._root) this._build();
    if (prvni && this.isConnected) this._fetch();
  }

  getCardSize() { return 9; }
  getGridOptions() { return { columns: 12, rows: 9, min_columns: 6, min_rows: 6 }; }

  get _t() { return T[(this._hass?.locale?.language || this._hass?.language || 'en').startsWith('cs') ? 'cs' : 'en']; }

  connectedCallback() {
    if (!this._root) this._build();
    this._timer = setInterval(() => this._fetch(), KROK_MS);
    this._io = new IntersectionObserver((e) => { this._viditelna = e.some((x) => x.isIntersecting); });
    this._io.observe(this);
    const smycka = (ts) => { this._raf = requestAnimationFrame(smycka); this._tick(ts); };
    this._raf = requestAnimationFrame(smycka);
    if (this._hass) this._fetch();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    cancelAnimationFrame(this._raf);
    this._io?.disconnect();
  }

  _build() {
    this._root = this.attachShadow({ mode: 'open' });
    this._root.innerHTML = `<style>
      :host{display:block}
      ha-card{overflow:hidden;padding:12px}
      .fig{position:relative;aspect-ratio:1/1;width:100%;border-radius:10px;overflow:hidden}
      svg{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:pointer;user-select:none}
      .bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
      .seg{display:inline-flex;border:1px solid var(--divider-color,#ccc);border-radius:10px;overflow:hidden}
      .seg button{font:inherit;font-size:14px;border:0;background:transparent;color:var(--primary-text-color);padding:0 12px;min-height:36px;cursor:pointer}
      .seg button+button{border-left:1px solid var(--divider-color,#ccc)}
      .seg button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,#fff);font-weight:600}
      button:focus-visible,a:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
      .err{margin-top:8px;font-size:13px;color:var(--secondary-text-color)}
      .det{margin-top:10px;border-top:1px solid var(--divider-color,#ccc);padding-top:10px}
      .det[hidden]{display:none}
      .det h3{margin:0;font-size:20px;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
      .det .typ{font-size:13px;color:var(--secondary-text-color)}
      .det dl{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:8px 0;font-size:14px}
      .det dt{color:var(--secondary-text-color)}.det dd{margin:0;font-variant-numeric:tabular-nums}
      .det .row{display:flex;justify-content:space-between;align-items:center;gap:8px}
      .det a{color:var(--primary-color);font-weight:600}
      .tag{font-size:12px;padding:1px 7px;border-radius:99px;background:rgba(244,167,106,.18);color:var(--spotterra-catch,#b86200);font-weight:600}
      .x{font:inherit;font-size:13px;border:1px solid var(--divider-color,#ccc);background:transparent;color:var(--primary-text-color);border-radius:8px;min-height:32px;padding:0 10px;cursor:pointer}
      .zdroj{margin-top:6px;font-size:11px;color:var(--secondary-text-color)}
    </style>
    <ha-card><div class="fig"><svg role="img"></svg></div>
    <div class="bar" id="bar"></div><div class="err" id="err" hidden></div>
    <div class="det" id="det" hidden></div>
    <div class="zdroj">Spotterra · FlyItaly · adsb.lol (ODbL)</div></ha-card>`;
    this._sv = this._root.querySelector('svg');
    this._fig = this._root.querySelector('.fig');
    this._sv.addEventListener('click', (e) => {
      const h = e.target.closest('[data-h]')?.dataset.h;
      this._sel = h && h !== this._sel ? h : null;
      this._detail();
    });
    this._root.getElementById('bar').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-k]');
      if (!b) return;
      if (b.dataset.k === 'range') this._range = Number(b.dataset.v);
      else this._mode = b.dataset.v;
      this._toolbar();
    });
    this._root.getElementById('det').addEventListener('click', (e) => {
      if (e.target.closest('.x')) { this._sel = null; this._detail(); }
    });
    // Písmo kokpitu (Airbus B612) jen pro vzhled Kokpit; bez sítě zůstane mono.
    if (!document.getElementById('spotterra-b612')) {
      const l = document.createElement('link');
      l.id = 'spotterra-b612'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=B612+Mono:wght@400;700&display=swap';
      document.head.appendChild(l);
    }
    if (this._c) this._toolbar();
  }

  _toolbar() {
    const t = this._t, max = (this._dosahServer || 30) + 0.01;
    const jed = this._c.jednotky === 'metricke';
    // Dosah se drží v NM (tak ho vrací server); metrické volby jsou kulaté km.
    const rozsahy = (jed ? [10, 20, 40, 50].map((km) => km / 1.852) : [5, 10, 20, 30]).filter((r) => r <= max);
    if (!rozsahy.some((r) => Math.abs(r - this._range) < 0.01)) {
      const blizko = rozsahy.reduce((b, r) => (Math.abs(r - this._range) < Math.abs(b - this._range) ? r : b), rozsahy[0] || 5);
      this._range = blizko;
    }
    this._root.getElementById('bar').innerHTML =
      `<div class="seg">${rozsahy.map((r) => `<button data-k="range" data-v="${r}" aria-pressed="${Math.abs(r - this._range) < 0.01}">${jed ? Math.round(r * 1.852) + ' km' : r + ' NM'}</button>`).join('')}</div>
       <div class="seg"><button data-k="mode" data-v="kruh" aria-pressed="${this._mode === 'kruh'}">${t.kruh}</button><button data-k="mode" data-v="vysec" aria-pressed="${this._mode === 'vysec'}">${t.vysec}</button></div>`;
  }

  async _fetch() {
    if (!this._hass || document.hidden || !this._viditelna) return;
    try {
      const msg = { type: 'spotterra/radar' };
      if (this._c?.entry_id) msg.entry_id = this._c.entry_id;
      const d = await this._hass.callWS(msg);
      this._err = null;
      this._ingest(d);
    } catch (e) {
      this._err = ['vypnuto', 'bez_polohy', 'nenastaveno'].includes(e?.code) ? e.code : 'nedostupne';
    }
    const el = this._root.getElementById('err');
    el.hidden = !this._err;
    el.textContent = this._err ? this._t[this._err] : '';
  }

  _ingest(d) {
    const now = Date.now() / 1000;
    if (d.dosah_nm && d.dosah_nm !== this._dosahServer) { this._dosahServer = d.dosah_nm; this._toolbar(); }
    this._dalsi = d.dalsi_prulet ? { ...d.dalsi_prulet, prijato: now } : null;
    for (const a of d.letadla || []) {
      const tr = this._tr.get(a.hex) || { pts: [] };
      const p = tr.pts[tr.pts.length - 1];
      if (!p || p.lat !== a.lat || p.lon !== a.lon) tr.pts.push({ t: now, lat: a.lat, lon: a.lon, alt: a.vyska_ft || 0 });
      if (tr.pts.length > 12) tr.pts.shift();
      tr.a = a; tr.seen = now;
      this._tr.set(a.hex, tr);
    }
    for (const [h, tr] of this._tr) if (now - tr.seen > 30) this._tr.delete(h);
  }

  _home() {
    const c = this._hass?.config || {};
    return { lat: Number(c.latitude) || 0, lon: Number(c.longitude) || 0 };
  }

  // Poloha teď: poslední fix + dopočet podle kurzu a rychlosti (nejvýš 12 s).
  _stav(tr, now, H) {
    const a = tr.a, f = tr.pts[tr.pts.length - 1];
    const dt = Math.min(Math.max(0, now - f.t), 12);
    let lat = f.lat, lon = f.lon;
    if (!a.na_zemi && a.rychlost_kt && a.kurz != null) {
      const d = a.rychlost_kt * dt / 3600;
      lat += d * Math.cos(a.kurz * rad) / 60;
      lon += d * Math.sin(a.kurz * rad) / (60 * Math.cos(lat * rad));
    }
    let vs = 0;
    const p0 = tr.pts.find((p) => f.t - p.t <= 40);
    if (p0 && f.t - p0.t >= 4) vs = (f.alt - p0.alt) / (f.t - p0.t) * 60;
    const alt = a.na_zemi ? 0 : Math.max(0, f.alt + vs * dt / 60);
    const cos = Math.cos(H.lat * rad);
    const x = (lon - H.lon) * 60 * cos, y = (lat - H.lat) * 60;
    const dist = Math.hypot(x, y), brg = (Math.atan2(x, y) / rad + 360) % 360;
    const el = alt > 0 ? Math.atan2(alt * 0.3048, Math.max(dist, 0.05) * 1852) / rad : 0;
    const trail = tr.pts.slice(0, -1).map((p) => ({ x: (p.lon - H.lon) * 60 * cos, y: (p.lat - H.lat) * 60 }));
    return { a, x, y, alt, vs, dist, brg, el, trail, gnd: !!a.na_zemi };
  }

  // „na zemi“ jen podle zdroje; klesající letadlo s dopočtem u nuly je pořád ve vzduchu.
  _fmtAlt(ft, gnd) {
    if (gnd) return this._t.zemi;
    ft = Math.max(0, ft);
    if (this._c.jednotky === 'metricke') return (Math.round(ft * 0.3048 / 10) * 10).toLocaleString(this._hass?.locale?.language) + ' m';
    return ft >= 5000 ? 'FL' + String(Math.round(ft / 100)).padStart(3, '0') : Math.round(ft / 25) * 25 + ' ft';
  }
  _fmtD(nm) {
    const met = this._c.jednotky === 'metricke', v = met ? nm * 1.852 : nm;
    return v.toLocaleString(this._hass?.locale?.language, { maximumFractionDigits: v < 5 ? 1 : 0 }) + (met ? ' km' : ' NM');
  }
  _fmtS(kt) { return this._c.jednotky === 'metricke' ? Math.round(kt * 1.852) + ' km/h' : Math.round(kt) + ' kt'; }
  _fmtV(fpm) { return this._c.jednotky === 'metricke' ? (fpm * 0.00508).toFixed(1) + ' m/s' : Math.round(fpm / 50) * 50 + ' ft/min'; }
  _odpocet(min) {
    const t = this._t;
    if (min < 0.1) return t.ted;
    if (min < 1) return `${t.za} ${Math.round(min * 60)} ${t.s}`;
    return `${t.za} ${Math.floor(min)}:${String(Math.floor(min % 1 * 60)).padStart(2, '0')}`;
  }

  _paleta() {
    if (this._c.vzhled === 'kokpit') return KOKPIT;
    const cs = getComputedStyle(this);
    const g = (n, z) => cs.getPropertyValue(n).trim() || z;
    const tma = !!this._hass?.themes?.darkMode;
    return { bg: g('--card-background-color', tma ? '#161a1d' : '#fff'), ring: g('--divider-color', 'rgba(127,127,127,.3)'),
      ink: g('--primary-text-color', tma ? '#eff2f4' : '#151c1f'), dim: g('--secondary-text-color', '#888'),
      ac: g('--primary-text-color', tma ? '#dde3e7' : '#151c1f'), catch: tma ? '#f4a76a' : '#954e00',
      next: tma ? '#f59ac5' : '#973f6e', home: g('--primary-color', '#0b67a9'), gnd: g('--secondary-text-color', '#888'),
      sweep: tma ? '127,193,255' : '11,103,169', font: 'inherit' };
  }

  _tick(ts) {
    if (!this._sv || !this._c || !this._hass) return;
    if (ts - this._last < 90) return;
    const dt = ts - this._last; this._last = ts;
    if (!this._viditelna || document.hidden) return;
    if (this._c.paprsek && !matchMedia('(prefers-reduced-motion: reduce)').matches) this._sweep = (this._sweep + dt * 0.06) % 360;
    this._draw();
    if (this._sel) this._detail(true);
  }

  _draw() {
    const W = this._sv.clientWidth || 400, k = 2.6 / W, P = this._paleta(), t = this._t;
    const arc = this._mode === 'vysec', rng = this._range;
    const R = arc ? 1.85 : (W < 480 ? 0.86 : 1), cy = arc ? 1.05 : 0;
    const rot = (!this._c.sever_nahore || arc) ? this._c.natoceni : 0;
    const now = Date.now() / 1000, H = this._home();
    const staty = [...this._tr.values()].map((tr) => this._stav(tr, now, H)).filter((s) => !s.gnd || this._c.provoz_na_zemi);
    this._staty = staty;
    const air = staty.filter((s) => !s.gnd);
    const nxHex = this._dalsi?.hex;
    const nx = nxHex ? air.find((s) => s.a.hex === nxHex) : null;
    const pj = (x, y) => { const b = Math.atan2(x, y) - rot * rad, d = Math.hypot(x, y) / rng * R; return [Math.sin(b) * d, cy - Math.cos(b) * d]; };
    const inside = (x, y) => {
      if (Math.hypot(x, y) > rng) return false;
      if (!arc) return true;
      const b = ((Math.atan2(x, y) / rad - rot) % 360 + 540) % 360 - 180;
      return Math.abs(b) <= HALF;
    };
    const fs = (n) => (n * k).toFixed(4);
    const f = P.font;
    const arcPath = (r) => `M${Math.sin(-HALF * rad) * r} ${cy - Math.cos(HALF * rad) * r} A${r} ${r} 0 0 1 ${Math.sin(HALF * rad) * r} ${cy - Math.cos(HALF * rad) * r}`;
    let o = `<rect x="-1.3" y="-1.3" width="2.6" height="2.6" fill="${P.bg}"/>`;
    o += `<defs><clipPath id="cl">${arc ? `<path d="M0 ${cy} L${arcPath(R).slice(1)} Z"/>` : `<circle r="${R}"/>`}</clipPath>
      <linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(${P.sweep},0)"/><stop offset="1" stop-color="rgba(${P.sweep},.22)"/></linearGradient></defs>`;
    const dash = `stroke-dasharray="${fs(4)} ${fs(5)}"`;
    // Měkké překážky popisků: stopy, vektory, purpurová čára, Slunce/Měsíc
    // a písmena růžice.
    // Popisek se jim vyhne, když to jde (5. 12.: UAE9JQ psal přes vlastní
    // stopu a přes značku Měsíce na HA vlastníka).
    const prek = [];
    const bod = (x, y, r = 2.5) => prek.push({ x0: x - r * k, x1: x + r * k, y0: y - r * k, y1: y + r * k });
    const usecka = (x1, y1, x2, y2) => { for (let i = 1; i <= 6; i += 1) bod(x1 + (x2 - x1) * i / 6, y1 + (y2 - y1) * i / 6); };
    if (arc) for (const q of [0.25, 0.5, 0.75, 1]) o += `<path d="${arcPath(R * q)}" fill="none" stroke="${P.ring}" stroke-width="${fs(1.2)}" ${q < 1 ? dash : ''}/>`;
    else for (const q of [0.5, 1]) o += `<circle r="${R * q}" fill="none" stroke="${P.ring}" stroke-width="${fs(1.2)}" ${q < 1 ? dash : ''}/>`;
    // Kompasová růžice: dílky po 5°, čísla po 30° jako na ND.
    for (let b = 0; b < 360; b += 5) {
      const rel = ((b - rot) % 360 + 540) % 360 - 180;
      if (arc && Math.abs(rel) > HALF) continue;
      const a = rel * rad, l = b % 10 ? 0.035 : 0.06;
      o += `<line x1="${Math.sin(a) * R}" y1="${cy - Math.cos(a) * R}" x2="${Math.sin(a) * (R - l)}" y2="${cy - Math.cos(a) * (R - l)}" stroke="${P.ink}" stroke-width="${fs(1.2)}"/>`;
      if (b % 30 === 0) {
        const lb = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[b] ?? String(b / 10), rr = R + (arc ? 0.085 : 0.1);
        prek.push({ x0: Math.sin(a) * rr - 9 * k, x1: Math.sin(a) * rr + 9 * k, y0: cy - Math.cos(a) * rr - 8 * k, y1: cy - Math.cos(a) * rr + 8 * k, v: VAHA_ZNACKY });
        o += `<text x="${Math.sin(a) * rr}" y="${cy - Math.cos(a) * rr}" font-size="${fs(b % 90 ? 12 : 14)}" fill="${P.ink}" text-anchor="middle" dominant-baseline="central" font-family='${f}' font-weight="700">${lb}</text>`;
      }
    }
    o += '<g clip-path="url(#cl)">';
    if (this._c.paprsek) {
      const a = (this._sweep - rot) * rad, r = R * 1.02;
      o += `<path d="M0 ${cy} L${Math.sin(a) * r} ${cy - Math.cos(a) * r} A${r} ${r} 0 0 0 ${Math.sin(a - 0.55) * r} ${cy - Math.cos(a - 0.55) * r} Z" fill="url(#sw)"/>`;
    }
    if (this._c.slunce_mesic) {
      const n = nebe(now, H.lat, H.lon);
      for (const [key, b] of [['sun', n.sun], ['moon', n.moon]]) {
        const rel = ((b.az - rot) % 360 + 540) % 360 - 180;
        if (arc && Math.abs(rel) > HALF) continue;
        const a = rel * rad, x = Math.sin(a) * R * 0.8, y = cy - Math.cos(a) * R * 0.8, c = b.el > 0 ? P.home : P.dim;
        o += key === 'sun'
          ? `<circle cx="${x}" cy="${y}" r="${fs(6)}" fill="${b.el > 0 ? c : 'none'}" stroke="${c}" stroke-width="${fs(1.5)}"/>`
          : `<path d="M${x + 3 * k} ${y - 6 * k} a${fs(6)} ${fs(6)} 0 1 0 0 ${fs(12)} a${fs(4.5)} ${fs(6)} 0 1 1 0 ${-12 * k}Z" fill="${c}"/>`;
        prek.push({ x0: x - 14 * k, x1: x + 14 * k, y0: y - 8 * k, y1: y + 24 * k, v: VAHA_ZNACKY });
        o += `<text x="${x}" y="${y + 11 * k}" font-size="${fs(11)}" fill="${c}" text-anchor="middle" dominant-baseline="hanging" font-family='${f}' paint-order="stroke" stroke="${P.bg}" stroke-width="${fs(3)}">${Math.round(b.el)}°</text>`;
      }
    }
    if (nx && nx.a.rychlost_kt && nx.a.kurz != null) {
      // Purpurová čára k bodu největšího přiblížení, jako aktivní trasa na ND.
      const v = { x: Math.sin(nx.a.kurz * rad) * nx.a.rychlost_kt / 60, y: Math.cos(nx.a.kurz * rad) * nx.a.rychlost_kt / 60 };
      const tm = Math.max(0, -(nx.x * v.x + nx.y * v.y) / (v.x * v.x + v.y * v.y));
      const [x1, y1] = pj(nx.x, nx.y), [x2, y2] = pj(nx.x + v.x * tm, nx.y + v.y * tm);
      usecka(x1, y1, x2, y2);
      o += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${P.next}" stroke-width="${fs(2)}" stroke-dasharray="${fs(6)} ${fs(4)}"/><circle cx="${x2}" cy="${y2}" r="${fs(4)}" fill="${P.next}"/>`;
    }
    const popisky = [];
    for (const s of staty) {
      if (!inside(s.x, s.y)) continue;
      const [x, y] = pj(s.x, s.y), zaj = s.a.zajimave, jeNx = nx === s, sel = this._sel === s.a.hex;
      const c = s.gnd ? P.gnd : zaj ? P.catch : jeNx ? P.next : P.ac;
      if (this._c.stopy && !s.gnd) s.trail.forEach((q, i) => {
        if (!inside(q.x, q.y)) return;
        const [tx, ty] = pj(q.x, q.y);
        bod(tx, ty);
        o += `<circle cx="${tx}" cy="${ty}" r="${fs(1.6)}" fill="${c}" opacity="${(0.15 + 0.5 * i / s.trail.length).toFixed(2)}"/>`;
      });
      if (s.gnd) { o += `<rect x="${x - 2.5 * k}" y="${y - 2.5 * k}" width="${fs(5)}" height="${fs(5)}" fill="${c}" data-h="${esc(s.a.hex)}"/>`; continue; }
      if (s.a.rychlost_kt && s.a.kurz != null) {
        const [ex, ey] = pj(s.x + Math.sin(s.a.kurz * rad) * s.a.rychlost_kt / 60, s.y + Math.cos(s.a.kurz * rad) * s.a.rychlost_kt / 60);
        usecka(x, y, ex, ey);
        o += `<line x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="${fs(1.4)}" opacity=".8"/>`;
      }
      o += `<g transform="translate(${x} ${y}) rotate(${(s.a.kurz || 0) - rot}) scale(${(k * (sel ? 1.35 : 1)).toFixed(5)})" data-h="${esc(s.a.hex)}"><path d="M0 -9 L6.5 7 L0 3.5 L-6.5 7 Z" fill="${zaj || jeNx ? c : P.bg}" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/></g>`;
      if (sel) o += `<circle cx="${x}" cy="${y}" r="${fs(15)}" fill="none" stroke="${c}" stroke-width="${fs(1.4)}"/>`;
      const tr = s.vs > 300 ? ' ↑' : s.vs < -300 ? ' ↓' : '';
      popisky.push({ x, y, c, s, r1: s.a.volaci_znak || s.a.registrace || s.a.hex, r2: this._fmtAlt(s.alt, s.gnd) + tr,
        prio: sel ? 0 : jeNx ? 1 : zaj ? 2 : 3 });
      o += `<circle cx="${x}" cy="${y}" r="${fs(18)}" fill="transparent" data-h="${esc(s.a.hex)}"/>`;
    }
    o += '</g>'; // popisky mimo ořez kruhu, ať je u okraje neusekne
    // Popisky až po symbolech: přednost má vybrané, příští přelet a zajímavé,
    // pak nejbližší. Popisek zkusí šest poloh (vpravo, vlevo, nad a pod nimi)
    // a nikdy nepřekryje jiný popisek ani symbol; z poloh vybere tu, která
    // kříží nejméně stop, vektorů a značek Slunce/Měsíce. Když se nevejde,
    // vynechá se (symbol zůstane a klepnutím se dá otevřít).
    const obsaz = [], halo = `paint-order="stroke" stroke="${P.bg}" stroke-width="${fs(3)}"`;
    popisky.sort((p, q) => p.prio - q.prio || p.s.dist - q.s.dist);
    for (const p of popisky) obsaz.push({ x0: p.x - 9 * k, x1: p.x + 9 * k, y0: p.y - 9 * k, y1: p.y + 9 * k });
    for (const p of popisky) {
      const w = Math.max(p.r1.length * 7.6, p.r2.length * 6.9) * k;
      const volba = umistiPopisek(p.x, p.y, w, k, obsaz, prek, p.prio < 3);
      if (!volba) continue;
      obsaz.push(volba.b);
      const lx = volba.strana > 0 ? volba.b.x0 : volba.b.x1, anc = volba.strana > 0 ? 'start' : 'end', ly = volba.b.y0 + 11 * k;
      o += `<text x="${lx}" y="${ly}" text-anchor="${anc}" font-size="${fs(12)}" fill="${p.c}" font-family='${f}' font-weight="700" ${halo}>${esc(p.r1)}</text>`;
      o += `<text x="${lx}" y="${ly + 14 * k}" text-anchor="${anc}" font-size="${fs(11)}" fill="${p.c}" font-family='${f}' ${halo}>${esc(p.r2)}</text>`;
    }
    o += `<g transform="translate(0 ${cy}) scale(${k.toFixed(5)})"><path d="M0 -9 L9 -1 L6 -1 L6 8 L-6 8 L-6 -1 L-9 -1 Z" fill="none" stroke="${P.home}" stroke-width="2" stroke-linejoin="round"/></g>`;
    const roh = (x, y, anc, radky) => radky.map((l, i) => `<text x="${x}" y="${y + i * 15 * k}" font-size="${fs(l[2] || 12)}" fill="${l[1]}" text-anchor="${anc}" font-family='${f}' font-weight="${l[3] || 400}">${esc(l[0])}</text>`).join('');
    const m = -1.22;
    o += roh(m, m + 12 * k, 'start', [[`${t.nad} ${air.length}`, P.ink, 13, 700]].concat(W < 480 ? [] : [[`${t.vzduch} · ${this._fmtD(this._dosahServer || 30)}`, P.dim, 11]]));
    let zbyva = null;
    if (this._dalsi && this._dalsi.za_min != null) zbyva = Math.max(0, this._dalsi.za_min - (now - this._dalsi.prijato) / 60);
    o += roh(-m, m + 12 * k, 'end', nx
      ? [[nx.a.volaci_znak || nx.a.registrace || nx.a.hex, P.next, 13, 700], [`${zbyva == null ? '' : this._odpocet(zbyva) + ' · '}${Math.round(this._dalsi.elevace ?? nx.el)}°`, P.next, 12]]
      : [[t.prelet, P.dim, 12], [t.nic, P.dim, 11]]);
    o += roh(m, -m - 4 * k, 'start', [[rot ? `${t.vyhled} ${String(rot).padStart(3, '0')}°` : t.sever, P.dim, 11]]);
    o += roh(-m, -m - 4 * k, 'end', [[this._fmtD(rng), P.ink, 13, 700]]);
    this._sv.setAttribute('viewBox', '-1.3 -1.3 2.6 2.6');
    this._sv.innerHTML = o;
    this._fig.style.background = P.bg;
  }

  _detail(jenObnov) {
    const el = this._root.getElementById('det');
    const s = (this._staty || []).find((x) => x.a.hex === this._sel);
    if (!s) { el.hidden = true; el.innerHTML = ''; return; }
    const t = this._t, a = s.a;
    const html = `<div class="row"><h3>${esc(a.volaci_znak || a.registrace || a.hex)}${a.zajimave ? `<span class="tag">${esc(a.duvod || t.zajimave)}</span>` : ''}${a.chybi_ve_sbirce ? `<span class="tag">${t.chybi}</span>` : ''}</h3><button class="x">${t.zavrit}</button></div>
      <div class="typ">${esc([a.typ_nazev || a.typ, a.registrace].filter(Boolean).join(' · '))}</div>
      <dl><dt>${t.vyska}</dt><dd>${esc(this._fmtAlt(s.alt, s.gnd))}${Math.abs(s.vs) > 300 ? ` · ${s.vs > 0 ? t.stoupa : t.klesa} ${esc(this._fmtV(Math.abs(s.vs)))}` : ''}</dd>
      <dt>${t.rychlost}</dt><dd>${a.rychlost_kt == null ? '—' : esc(this._fmtS(a.rychlost_kt))}</dd>
      <dt>${t.kde}</dt><dd>${esc(this._fmtD(s.dist))} · ${t.smery[Math.round(s.brg / 22.5) % 16]} (${Math.round(s.brg)}°)</dd>
      <dt>${t.obzor}</dt><dd>${s.gnd ? '—' : Math.round(s.el) + '°'}</dd></dl>
      <a href="https://spotterra.com/?utm_source=home-assistant&utm_medium=radar" target="_blank" rel="noopener">${t.otevrit}</a>`;
    if (jenObnov && el.dataset.h === a.hex) {
      const dl = el.querySelector('dl'), nove = document.createElement('div');
      nove.innerHTML = html;
      dl.replaceWith(nove.querySelector('dl'));
      return;
    }
    el.dataset.h = a.hex;
    el.innerHTML = html;
    el.hidden = false;
  }
}

class SpotterraRadarEditor extends HTMLElement {
  setConfig(c) { this._c = { ...VYCHOZI, ...c }; this._render(); }
  set hass(h) { this._hass = h; this._render(); }
  _render() {
    if (!this._hass || !this._c) return;
    const cs = (this._hass.locale?.language || '').startsWith('cs');
    const L = cs
      ? { vzhled: 'Vzhled', rezim: 'Režim', dosah_nm: 'Dosah (NM)', sever_nahore: 'Sever nahoře', natoceni: 'Můj výhled (azimut)', jednotky: 'Jednotky', stopy: 'Stopy', provoz_na_zemi: 'Provoz na zemi', slunce_mesic: 'Slunce a Měsíc', paprsek: 'Paprsek' }
      : { vzhled: 'Look', rezim: 'Mode', dosah_nm: 'Range (NM)', sever_nahore: 'North up', natoceni: 'My view (azimuth)', jednotky: 'Units', stopy: 'Trails', provoz_na_zemi: 'Ground traffic', slunce_mesic: 'Sun and Moon', paprsek: 'Sweep' };
    const sel = (o) => ({ select: { mode: 'dropdown', options: o } });
    const schema = [
      { name: 'vzhled', selector: sel([{ value: 'kokpit', label: cs ? 'Kokpit' : 'Cockpit' }, { value: 'spotterra', label: 'Spotterra' }]) },
      { name: 'rezim', selector: sel([{ value: 'kruh', label: cs ? 'Kruh' : 'Rose' }, { value: 'vysec', label: cs ? 'Výseč' : 'Arc' }]) },
      { name: 'dosah_nm', selector: sel(['5', '10', '20', '30'].map((v) => ({ value: v, label: v }))) },
      { name: 'jednotky', selector: sel([{ value: 'letecke', label: 'NM · ft' }, { value: 'metricke', label: 'km · m' }]) },
      { name: 'sever_nahore', selector: { boolean: {} } },
      { name: 'natoceni', selector: { number: { min: 0, max: 355, step: 5, mode: 'slider', unit_of_measurement: '°' } } },
      { name: 'stopy', selector: { boolean: {} } },
      { name: 'provoz_na_zemi', selector: { boolean: {} } },
      { name: 'slunce_mesic', selector: { boolean: {} } },
      { name: 'paprsek', selector: { boolean: {} } },
    ];
    if (!this._form) {
      this._form = document.createElement('ha-form');
      this._form.addEventListener('value-changed', (e) => {
        const v = { ...e.detail.value, dosah_nm: Number(e.detail.value.dosah_nm) };
        this._c = v;
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: v }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = schema;
    this._form.computeLabel = (s) => L[s.name] || s.name;
    this._form.data = { ...this._c, dosah_nm: String(this._c.dosah_nm) };
  }
}

// Panel „Radar“ v postranním menu (0.2.1): integrace ho zaregistruje sama,
// takže radar je vidět hned po instalaci, bez přidávání karty do panelu.
// Uvnitř je tatáž karta s výchozím nastavením; skrýt jde jako každou položku
// menu (podržet název menu → upravit).
class SpotterraRadarPanel extends HTMLElement {
  set hass(h) { this._hass = h; this._render(); }
  set narrow(n) { this._narrow = n; this._render(); }
  set panel(p) { this._panel = p; this._render(); }

  _render() {
    if (!this._hass) return;
    if (!this._root) {
      this._root = this.attachShadow({ mode: 'open' });
      this._root.innerHTML = `<style>
        :host{display:block;min-height:100%;background:var(--primary-background-color)}
        .lista{display:flex;align-items:center;gap:4px;height:var(--header-height,56px);padding:0 12px;box-sizing:border-box;
          color:var(--app-header-text-color,var(--primary-text-color));background:var(--app-header-background-color,var(--primary-background-color));
          border-bottom:var(--app-header-border-bottom,1px solid var(--divider-color,transparent));font-size:20px}
        .obsah{box-sizing:border-box;width:100%;max-width:min(760px,calc(100vh - 170px));min-width:min(100%,320px);margin:0 auto;padding:16px 12px}
      </style><div class="lista"><ha-menu-button></ha-menu-button><span class="nazev"></span></div><div class="obsah"></div>`;
      const karta = document.createElement('spotterra-radar');
      karta.setConfig({ type: 'custom:spotterra-radar', ...(this._panel?.config?.karta || {}) });
      this._root.querySelector('.obsah').appendChild(karta);
      this._karta = karta;
    }
    this._root.querySelector('.nazev').textContent = this._panel?.title || 'Radar';
    const menu = this._root.querySelector('ha-menu-button');
    menu.hass = this._hass;
    menu.narrow = this._narrow;
    this._karta.hass = this._hass;
  }
}

if (!customElements.get('spotterra-radar')) customElements.define('spotterra-radar', SpotterraRadar);
if (!customElements.get('spotterra-radar-panel')) customElements.define('spotterra-radar-panel', SpotterraRadarPanel);
if (!customElements.get('spotterra-radar-editor')) customElements.define('spotterra-radar-editor', SpotterraRadarEditor);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'spotterra-radar')) {
  window.customCards.push({ type: 'spotterra-radar', name: 'Spotterra Radar', preview: true,
    description: 'Aircraft around your home on a cockpit-style navigation display. / Letadla kolem domu jako na displeji v kokpitu.',
    documentationURL: 'https://github.com/martinbrendl/spotterra-home-assistant' });
}
console.info(`%c SPOTTERRA RADAR %c ${VERZE} `, 'background:#000;color:#ffe14d;font-weight:700', 'background:#ffe14d;color:#000');
})();
