const $ = (s, r = document) => r.querySelector(s), E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = v => Math.round(v).toLocaleString('ru-RU'), n1 = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU'), uah = v => nf(v) + ' ₴', copy = v => JSON.parse(JSON.stringify(v));
const pl = (n, a, b, c) => { n = Math.abs(n) % 100; const d = n % 10; return n > 10 && n < 20 ? c : d === 1 ? a : d > 1 && d < 5 ? b : c; };
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], fd = d => d.getDate() + ' ' + MON[d.getMonth()];

// ---------- элементы управления ----------
const rng = (k, t, v, a, b, st, u = ' мм') => `<label class="rng"><span>${t}<output data-o="${k}">${nf(v)}${u}</output></span><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${b}" step="${st}" value="${v}"></label>`;
const seg = (k, t, v, list) => `<div class="seg" role="group" aria-label="${t}"><span>${t}</span><div>${list.map(([x, n]) => `<button data-a="set:${k}:${x}" aria-pressed="${String(v) === String(x)}">${n}</button>`).join('')}</div></div>`;
const chk = (a, on, t, sub = '', r = '') => `<button class="chk" data-a="${a}" aria-pressed="${!!on}"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><b>${r}</b></button>`;
const kv = rows => `<dl class="kv">${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
const say = (t, c = '') => `<p class="say ${c}">${t}</p>`;
const NOP = '<span class="no" title="Нет цены">!</span>';
const svg = (w, h, b) => `<svg viewBox="0 0 ${w} ${h}" height="${h}" aria-hidden="true">${b}</svg>`;
const R = (x, y, w, h, f, x2 = '') => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" fill="${f}" ${x2}/>`;
const T = (x, y, t, x2 = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" ${x2}>${t}</text>`;
/** Подпись размера на светлой плашке: читается на любом фоне. */
const tag = (x, y, t, c = '#5b3a18') => { const w = String(t).length * 8.2 + 14; return R(x - w / 2, y - 12, w, 24, '#fffdf9', 'rx="7"') + T(x, y + 5, t, `style="fill:${c}"`); };

// ---------- расчёт: ядро приложения, недостающие цены условные ----------
const cat = Core.defaultCatalog(); Bazis.seedPrices(cat, Core.uid);
const TRY = { hinge: 70, drawerSlides: 420, handle: 95, leg: 14, hanger: 38 }, TRYK = { countertop: 1450, apron: 780, sink: 3200, tap: 2100, plinth: 160 };
const mat = r => cat.materials.find(m => r.test(m.name)), WHITE = mat(/16 белый/), OAK = mat(/сонома/), PAINT = mat(/крашен/);
cat.materials.forEach(m => { if (!m.pricePerSheet) m.pricePerSheet = /крашен/.test(m.name) ? 7600 : 5200; }); cat.edgeBands.forEach(b => { if (!b.pricePerMeter) b.pricePerMeter = /2 мм/.test(b.name) ? 48 : 22; });
function order() {
  const o = Core.newOrder(null, copy(cat)), own = (a, b) => a.map(x => b.find(y => y.name === x.name) || x).concat(b.filter(y => !a.some(x => x.name === y.name)));
  o.materials = own(o.materials, copy(cat.materials)); o.edgeBands = own(o.edgeBands, copy(cat.edgeBands)); Object.assign(o.hardwarePrices, TRY); Object.assign(o.kitchenPrices, TRYK); return o;
}
/** Кухня 3 м: tall — верхние до потолка, up/low — материал фасадов, dr — ящики в последней тумбе. */
const kMemo = new Map();
function kitchen({ tall = false, up = OAK, low = OAK, dr = true, top = 1450, sink = true } = {}) {
  const key = [tall, up.name, low.name, dr, top, sink].join(); if (kMemo.has(key)) return kMemo.get(key);
  const o = Quick.variants(order(), 'kitchen', 3000, 2700, low.id)[tall ? 2 : 1].order;
  o.products.forEach(p => { const u = Core.kindOf(p) === 'wallCabinet'; p.params.facadeMaterialID = (u ? up : low).id; if (!dr && p.name === 'Тумба, ящики') { p.name = 'Тумба'; Object.assign(p.params, { drawers: 0, doors: 2, shelves: 1 }); } });
  o.kitchenPrices.countertop = top; if (!sink) o.kitchen = { ...(o.kitchen || {}), sink: { off: true }, tap: { off: true } };
  const r = { o, e: Core.estimate(o) }; kMemo.set(key, r); return r;
}
const manual = (parts, hardware) => { const o = order(); o.products = [{ id: 'm', name: 'Модуль', source: 'manual', quantity: 1, parts, hardware }]; return Core.estimate(o); };
const part = (name, length, width, quantity, materialID, e) => ({ id: Core.uid(), name, role: 'other', length: Math.round(length), width: Math.round(width), quantity, materialID, edges: { l1: e || null, l2: null, w1: null, w2: null } });

const shots = new Map();
function shot(o, key, w, h) {
  if (shots.has(key)) return shots.get(key);
  const c = document.createElement('canvas'); c.style.cssText = `position:fixed;left:-4000px;top:0;width:${w}px;height:${h}px`; document.body.append(c);
  const sc = Core.scene(o), deep = 1500, L = o.layout;
  const b = sc.items.concat(sc.decor).filter(q => q.role !== 'floor' || q.z < deep).map(q => q.role === 'floor' ? { ...q, x: 0, dx: L.wallLength, dz: Math.min(q.dz, deep - q.z) } : q.role === 'wall' ? { ...q, x: 0, dx: L.wallLength, dy: L.wallHeight } : q);
  draw3d(c, b, { yaw: -0.42, pitch: 0.2, zoom: 1, fit: 14 }); const u = c.toDataURL(); c.remove(); shots.set(key, u); return u;
}
