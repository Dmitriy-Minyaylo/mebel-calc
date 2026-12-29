const $ = s => document.querySelector(s), app = $('#app');
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = v => Math.round(v).toLocaleString('ru-RU'), uah = v => nf(v) + ' ₴', signed = v => (v > 0 ? '+' : '−') + uah(Math.abs(v));

// ---------- справочник: как в приложении, плюс четыре декора для примера ----------
const cat = Core.defaultCatalog(); Bazis.seedPrices(cat, Core.uid);
const SHORT = { 'ДСП 16 белый': 'Белый', 'ДСП 16 дуб сонома': 'Дуб сонома', 'ДСП 18 антрацит': 'Антрацит', 'МДФ 18 фасад': 'МДФ бежевый', 'МДФ 16 фасад крашеный': 'МДФ крашеный' };
const white = cat.materials[0];
[['Дуб вотан', '#b58a5c', true], ['Орех', '#7d5539', true], ['Бетон', '#b7b3ab', false], ['Олива', '#858a6b', false]].forEach(([n, color, hasGrain]) => cat.materials.push({ ...white, id: Core.uid(), name: n, color, hasGrain }));
const PLATES = cat.materials.filter(m => +m.thickness >= 15 && !/SWISS/.test(m.name));
const mat = n => PLATES.find(m => m.name === n) || PLATES[1];

// ---------- состояние ----------
const LS = 'mebel.mock.neworder', fresh = () => ({ scr: 'start', step: 1, kind: 'kitchen', dims: { kitchen: [3100, 2700], kupe: [2400, 2700], shkaf: [1800, 2700], hall: [2000, 2700] }, pick: 1, facade: 'ДСП 16 дуб сонома', body: 'ДСП 16 белый', recent: ['ДСП 16 дуб сонома', 'ДСП 16 белый'], prices: {}, client: { name: '', phone: '' }, inc: 50, all: true, star: [], started: false, wallc: '#ece6de', budget: 0, markup: null, extras: {}, edits: {}, rep: true, pantry: false, deep: false, sv: { w: ['', '', ''], c: ['', ''], chk: [] }, stock: [{ mat: 'ДСП 16 белый', l: 1900, w: 900, demo: true }] });
const R = () => S.all && S.rep;
let S = fresh(); try { S = { ...S, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch {}
let dev = 'wide', view = 'front', noFac = false, showDims = true, part = 'facade', sheet = null, past = [], pastT = 0;
let photo = null, sel = -1, opened = new Set(), faces = [];
let list = [], optC = { k: '', v: null }, why = '', delta = 0, base0 = null, deltaT = 0, orbit = { yaw: -0.5, pitch: 0.3 };
const save = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch {} };
const KIND = k => Quick.KINDS.find(x => x.k === k).t;
const change = fn => { const now = Date.now(), snap = JSON.stringify(S); if (now - pastT > 700) { past.push(snap); if (past.length > 60) past.shift(); } pastT = now; fn(); save(); recalc(); };

// ---------- расчёт ----------
function baseOrder() {
  const c = JSON.parse(JSON.stringify(cat));
  c.materials.forEach(m => { if (S.prices['m:' + m.name]) m.pricePerSheet = S.prices['m:' + m.name]; }); c.edgeBands.forEach(b => { if (S.prices['e:' + b.name]) b.pricePerMeter = S.prices['e:' + b.name]; });
  const o = Core.newOrder(null, c); // Первыми идут материалы нового заказа (корпус, фасад, задняя стенка): по их порядку модули выбирают материал.
  const own = (a, b) => a.map(x => b.find(y => y.name === x.name) || x).concat(b.filter(y => !a.some(x => x.name === y.name)));
  o.materials = own(o.materials, c.materials); o.edgeBands = own(o.edgeBands, c.edgeBands);
  for (const [k, v] of Object.entries(S.prices)) { if (k[0] === 'h') o.hardwarePrices[k.slice(2)] = v; if (k[0] === 'k') o.kitchenPrices[k.slice(2)] = v; }
  if (S.markup != null) o.markupPercent = S.markup;
  for (const [n, x] of Object.entries(S.extras)) if (x.on && x.price) { const v = o.services.find(q => q.name === n); if (v) v.price = x.price; else o.services.push({ id: 'x' + n, name: n, unit: 'order', price: x.price }); }
  return o;
}
const plain = p => Core.kindOf(p) === 'baseCabinet' && !p.params.sink && !p.params.appl && !p.params.hob;
function variantsOf(kind, [wall, ceil]) {
  const v = Quick.variants(baseOrder(), kind, wall, ceil, mat(S.facade).id);
  v.forEach(x => x.order.products.forEach(p => { p.params.bodyMaterialID = mat(S.body).id; }));
  v.forEach((x, n) => x.order.products.forEach((p, i) => { const q = S.edits[[kind, n, i].join('|')] || (S.deep && R() ? 'drawers' : ''); if (q && plain(p)) p.name = q === 'drawers' ? 'Тумба, ящики' : 'Тумба', Object.assign(p.params, q === 'drawers' ? { drawers: 3, doors: 0, shelves: 0 } : { drawers: 0, doors: p.params.width <= 500 ? 1 : 2, shelves: 1 }); }));
  v.forEach(x => { x.calc = x.order; const p = pantryOf(x.order); if (p && S.pantry && R()) addPantry(x, p); }); return v;
}
/** Кладовая за фасадами: внутри пенала три ящика, полки на дверцах и подсветка. Детали идут в раскрой и цену, как у любого модуля. */
const pantryOf = o => o.products.find(p => p.name === 'Пенал');
function addPantry(v, p) {
  const o = v.order, q = p.params, inn = q.width - 32, box = inn - 26, body = mat(S.body).id, hdf = (o.materials.find(m => m.kind === 'ХДФ') || {}).id, edge = q.bodyEdgeID || o.edgeBands[1].id;
  if (q.inner) q.inner.shelves = q.inner.shelves.filter(s => s.y > 980); else q.shelves = 2;
  const part = (name, length, width, quantity, materialID, edges = {}) => ({ id: 'pan' + name, name, role: 'other', length, width, quantity, materialID, edges: { l1: null, l2: null, w1: null, w2: null, ...edges } });
  v.calc = { ...o, products: [...o.products, { id: 'pantry', name: 'Кладовая', source: 'manual', quantity: 1, parts: [part('Бок ящика', 480, 160, 6, body, { l1: edge }), part('Торец ящика', box - 32, 160, 6, body, { l1: edge }), part('Дно ящика', 480, box, 3, hdf), part('Полка на двери', q.width / 2 - 60, 90, 8, body, { l1: edge })],
    hardware: [{ name: 'Направляющие 500 мм (пара)', kind: 'drawerSlides', quantity: 3, unitPrice: 0 }, { name: 'Подсветка кладовой', kind: 'led', quantity: 1, unitPrice: 0 }] }] };
}
function pantryBoxes(sc, o) {
  const p = S.pantry && R() && pantryOf(o), m = p && sc.modules.find(x => x.productId === p.id); if (!m) return [];
  const c = mat(S.body).color, b = (x, y, z, dx, dy, dz, color = c) => ({ role: 'pan', productId: p.id, partId: 'pan', n: 1, color, x: m.ox + x, y: m.oy + y, z, dx, dy, dz }), D = m.D, W = m.W, out = [];
  [[130, 330], [390, 230], [650, 130]].forEach(([y, o2]) => { const z = 60 + o2; out.push(b(30, y, z, W - 60, 10, 480), b(30, y + 10, z, 16, 150, 480), b(W - 46, y + 10, z, 16, 150, 480), b(46, y + 10, z + 464, W - 92, 150, 16), b(46, y + 10, z, W - 92, 150, 16)); });
  [320, 760, 1200, 1640].filter(y => y < m.H - 250).forEach(y => { [[20, 1], [W - 110, 0]].forEach(([x]) => out.push(b(x, y, D + 25, 90, 14, W / 2 - 70), b(x === 20 ? 98 : W - 110, y + 14, D + 25, 12, 60, W / 2 - 70))); });
  out.push(b(24, m.H - 60, D - 50, W - 48, 14, 26, '#ffdf7a'), b(17, 1000, 24, 10, m.H - 1080, 12, '#ffdf7a')); return out;
}
/** Сколько прибавит добавка: заказ считается ещё раз с ней и без неё. */
function optDelta(fn) {
  const keep = S, one = () => { const v = variantsOf(S.kind, S.dims[S.kind])[S.pick], e = Core.estimate(v.calc); return { t: e.total, g: gapsOf(e).map(x => x.key) }; };
  S = { ...keep, extras: { ...keep.extras } }; fn(S, false); const a = one(); S = { ...keep, extras: { ...keep.extras } }; fn(S, true); const b = one(); S = keep;
  return { d: Math.round(b.t - a.t), gap: b.g.some(k => !a.g.includes(k)) || S.kind === 'kitchen' && b.g.includes('h:drawerSlides') };
}
function gapsOf(e) {
  const out = [], add = (key, t, unit, qty) => { if (!out.some(g => g.key === key)) out.push({ key, t, unit, qty }); };
  e.materials.forEach(m => +m.material.pricePerSheet || add('m:' + m.material.name, SHORT[m.material.name] || m.material.name, 'за лист', m.sheets + ' л.'));
  e.edges.forEach(x => +x.edgeBand.pricePerMeter || add('e:' + x.edgeBand.name, 'Кромка ' + x.edgeBand.name, 'за метр', (Math.round(x.meters * 10) / 10).toLocaleString('ru-RU') + ' м'));
  e.hardware.forEach(h => +h.unitPrice || add('h:' + h.kind, h.name.replace(/,? п\. м\.| \d+ мм \(пара\)/, ''), h.kind === 'rod' ? 'за метр' : h.kind === 'drawerSlides' ? 'за пару' : 'за штуку', h.quantity.toLocaleString('ru-RU') + (h.kind === 'rod' ? ' м' : h.kind === 'drawerSlides' ? ' пар' : ' шт.')));
  e.kitchen.forEach(k => k.off || k.unitPrice || add('k:' + k.key, k.name, k.unit === 'м' ? 'за метр' : 'за штуку', k.quantity.toLocaleString('ru-RU') + ' ' + k.unit));
  return out;
}
function calc() {
  const d = S.dims[S.kind]; why = Quick.wrong(S.kind, d[0], d[1]); if (why) return;
  list = variantsOf(S.kind, d).map(v => { const e = Core.estimate(v.calc); return { ...v, e, gaps: gapsOf(e) }; });
}
let raf = 0;
function recalc() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
  const was = list[S.pick] && list[S.pick].e.total, now = Date.now(); if (base0 == null || now - deltaT > 2500) base0 = was;
  calc(); if (!why && base0 != null) { delta = Math.round(list[S.pick].e.total) - Math.round(base0); deltaT = now; } refresh(); }); }
const V = () => list[S.pick], E1 = () => V().e;

// ---------- картинки ----------
const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;left:-4000px;top:0'; document.body.appendChild(cv);
const shots = new Map();
function shot(order, bare, key, w = 320, h = 260) {
  if (shots.has(key)) return shots.get(key);
  cv.style.cssText = `position:fixed;left:-4000px;top:0;width:${w}px;height:${h}px`;
  const sc = Core.scene(order, { noRoom: true }), b = sc.items.concat(sc.decor).filter(x => !(x.role === 'shadow' && x.dy > 2)).filter(x => !bare || !(FACADE.has(x.role) || x.role === 'handle'));
  draw3d(cv, b, { yaw: -0.5, pitch: 0.28, zoom: 1, fit: 14 }); const url = cv.toDataURL(); if (shots.size > 60) shots.clear(); shots.set(key, url); return url;
}
const BARE = k => k === 'kupe' || k === 'shkaf';
const vShot = i => shot(list[i].order, BARE(S.kind), [S.kind, S.dims[S.kind], i, S.facade, S.body, JSON.stringify(S.edits), S.pantry && R(), S.deep && R()].join('|'));
const tileShot = k => shot(variantsOf(k, S.dims[k])[1].order, false, 'tile' + k + S.facade + S.body + S.dims[k], 320, 320);

/** Стена с мебелью. Размеры стоят на рисунке полями ввода: их координаты берутся из той же проекции. */
function drawStage() {
  const c = $('#c'); if (!c || !list.length) return;
  const v = V(), L = v.order.layout, W = L.wallLength, H = L.wallHeight, wide = c.clientWidth > 450, ids = new Set([...opened].map(i => (v.order.products[i] || {}).id)), pn = S.pantry && R() && pantryOf(v.order), sc = Core.scene(v.order, { openIds: pn ? ids.add(pn.id) : ids }), showing = S.scr === 'show', dimsOn = showDims && !showing;
  const deep = sc.depth + 420, bare = showing && photo, boxes = sc.items.concat(sc.decor, pantryBoxes(sc, v.order)).filter(b => !bare || !(b.role === 'wall' || b.role === 'floor' || b.role === 'shadow')).filter(b => !noFac || !(FACADE.has(b.role) || b.role === 'handle')).flatMap(b => {
    if (b.role === 'wall') return [{ ...b, x: 0, dx: W, dy: H, color: S.wallc }];
    if (b.role === 'floor') return b.z >= deep ? [] : [{ ...b, x: 0, dx: W, dz: Math.min(b.dz, deep - b.z) }];
    return [b]; });
  const front = view === 'front' && !showing, selId = (v.order.products[sel] || {}).id, f = faces = draw3d(c, boxes, { ...(front ? { yaw: 0, pitch: 0.06 } : orbit), zoom: 1, fit: dimsOn ? (wide ? 78 : 54) : 22 }, null, [], selId);
  if (showing) return; bubble(sc, f, c, selId);
  const svg = $('#lines'), di = [$('#d0'), $('#d1')]; di.forEach(x => x.classList.toggle('off', !dimsOn)); svg.innerHTML = ''; if (!dimsOn || !f.tf) return;
  const P = (x, y, z, dx, dy) => { const q = f.tf(x, y, z); return [q[0] + dx, q[1] + dy]; }, off = wide ? 34 : 25;
  const ln = [[P(0, -30, deep, 0, off), P(W, -30, deep, 0, off)], [P(0, 0, deep, -off, 0), P(0, H, front ? -40 : deep, -off, 0)]];
  svg.innerHTML = ln.map(([a, b]) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(t) * 7, ny = Math.cos(t) * 7;
    return `<path d="M${a}L${b}M${a[0] - nx} ${a[1] - ny}L${a[0] + nx} ${a[1] + ny}M${b[0] - nx} ${b[1] - ny}L${b[0] + nx} ${b[1] + ny}" stroke="#8a5a2b" stroke-width="2" fill="none"/>`; }).join('');
  const hw = di[0].offsetWidth / 2 + 6, hh = di[0].offsetHeight / 2 + 4;
  ln.forEach(([a, b], i) => { di[i].style.left = Math.max(hw, Math.min(c.clientWidth - hw, (a[0] + b[0]) / 2)) + 'px'; di[i].style.top = Math.max(hh, Math.min(c.clientHeight - hh, (a[1] + b[1]) / 2)) + 'px'; });
}

/** Меню на самом шкафу: открыть и поменять наполнение, не заходя в окно «Модуль». */
function bubble(sc, f, c, id) {
  const el = $('#bub'), p = V().order.products[sel]; if (!el) return; el.hidden = !p || !f.tf || !S.all; if (el.hidden) return;
  const it = sc.items.filter(b => b.productId === id); if (!it.length) { el.hidden = true; return; }
  const x0 = Math.min(...it.map(b => b.x)), x1 = Math.max(...it.map(b => b.x + b.dx)), y1 = Math.max(...it.map(b => b.y + b.dy)), q = f.tf((x0 + x1) / 2, y1, sc.depth), dr = +p.params.drawers > 0;
  el.innerHTML = `<b>${E(p.name)}, ${nf(p.params.width)} мм</b><span><button data-a="mopen">${opened.has(sel) ? 'Закрыть' : 'Открыть'}</button>${plain(p) ? `<button data-a="mfill">${dr ? 'Сделать дверцы' : 'Сделать ящики'}</button>` : ''}</span>`;
  const w = el.offsetWidth / 2 + 6, h = el.offsetHeight; el.style.left = Math.max(w, Math.min(c.clientWidth - w, q[0])) + 'px'; el.style.top = Math.max(34, Math.min(c.clientHeight - h - 6, q[1] - h - 8)) + 'px';
}

// ---------- экраны ----------
const WAYS = [['survey', 'По фото замера', 'размеры и выводы на снимке'], ['copy', 'Как прошлый заказ', 'те же модули, новый клиент'], ['sofa', 'Из готового набора', 'угловые кухни, ТВ-зоны, комоды'], ['edit', 'Собрать вручную', 'пустая стена и модули'], ['docs', 'Из Базиса', 'файл спецификации XML'], ['upload', 'Из файла копии', 'заказ с другого устройства']];
function vStart() {
  const go = S.all && S.started && V() && !why ? `<button class="cont" data-a="resume" data-i="20"><img alt="" src="${vShot(S.pick)}"><span><b>Продолжить: ${KIND(S.kind).toLowerCase()} ${nf(S.dims[S.kind][0])}</b><small>${uah(E1().total)}, шаг «${STEPS[S.step - 1]}»</small></span>${ic('right')}</button>` : '';
  return `<div class="start">${go}<h1>Что считаем?</h1><div class="tiles" data-i="1">${Quick.KINDS.map(k => `<button class="tile" data-a="kind:${k.k}"><img alt="" src="${tileShot(k.k)}">${k.t}</button>`).join('')}</div>${S.all ? `<form class="line" id="lf" data-i="11"><label for="lq">Или одной строкой, можно надиктовать</label><div><input id="lq" autocomplete="off" placeholder="кухня 3200 потолок 2600 орех"><button class="go">Посчитать</button></div></form>` : ''}
    <details class="other"><summary>${ic('back').replace('class="i"', 'class="i" style="transform:rotate(-90deg)"')}Другие способы</summary><div class="ways">${WAYS.map(w => `<button data-a="now:${E(w[1])}">${ic(w[0])}<span>${w[1]}<small>${w[2]}</small></span></button>`).join('')}</div></details></div>`;
}
const TOOLS = {
  survey: ['survey', 'Замер'], corner: ['corner', 'Угол'], dims: ['ruler', 'Размеры', 1], v3: ['scene', '3D', 1], fac: ['door', 'Без фасадов', 1], list: ['list', 'Список'], add: ['sofa', 'Мебель'], mod: ['products', 'Модуль'],
  est: ['est', 'Смета'], check: ['check', 'Проверка'], buy: ['buy', 'Закупка'], client: ['client', 'Клиент'], prices: ['materials', 'Цены'], cut: ['cut', 'Раскрой'], qr: ['qr', 'QR'], docs: ['docs', 'PDF и Базис'] };
const RAIL = { 1: ['survey', 'corner', 'dims', 'v3'], 2: ['fac', 'add', 'mod', 'list'], 3: ['est', 'check', 'buy', 'client'] };
const isOn = k => ({ dims: showDims, v3: view !== 'front', fac: noFac })[k];
const tool = k => `<button data-a="tool:${k}" ${TOOLS[k][2] ? `aria-pressed="${isOn(k)}"` : ''}>${ic(TOOLS[k][0])}${TOOLS[k][1]}</button>`;
const STEPS = ['Размеры', 'Вариант', 'Цена и КП'];
function vWork() {
  return `<div class="head"><button class="rb" data-a="back" aria-label="Назад">${ic('back')}</button><h1>Новый заказ: ${KIND(S.kind).toLowerCase()}</h1><button class="rb" data-a="undo" id="undo" aria-label="Отменить шаг">${ic('undo')}</button>
    <nav class="steps" data-i="2" aria-label="Шаги">${STEPS.map((t, i) => `<button data-a="step:${i + 1}" id="st${i + 1}">${t}</button>`).join('')}</nav></div>
    <div class="work"><div class="stage"><div class="scn"><canvas id="c" aria-label="Стена с мебелью, 3D"></canvas><svg id="lines" aria-hidden="true"></svg>
      <input class="dim" id="d0" data-d="0" data-i="5" inputmode="numeric" autocomplete="off" aria-label="Длина стены, мм"><input class="dim" id="d1" data-d="1" inputmode="numeric" autocomplete="off" aria-label="Высота потолка, мм"><div class="bub" id="bub" hidden></div></div><div class="why" id="why" role="status" hidden></div><button class="vw" id="vw" data-a="show" data-i="16">${ic('scene')}Показ</button></div>
    <div class="panel" id="panel"></div><nav class="rail" id="rail" data-i="3" aria-label="Инструменты этапа"></nav>
    <div class="foot"><div class="price" id="price" data-i="8" aria-live="polite"></div><button class="go" id="go" data-a="go" data-i="4"></button></div></div>`;
}
const SIZES = { kitchen: [2400, 2700, 3000, 3600], kupe: [1800, 2000, 2400, 3000], shkaf: [1200, 1600, 1800, 2400], hall: [1500, 1800, 2000, 2500] }, CEILS = [2500, 2600, 2700, 3000];
const sizes = i => S.all ? `<div class="chips" ${i ? '' : 'data-i="12"'}>${(i ? CEILS : SIZES[S.kind]).map(n => `<button data-a="size:${i}:${n}">${n}</button>`).join('')}</div>` : '';
const num = (i, t) => `<div class="num" ${i ? '' : 'data-i="6"'}><span>${t}, мм</span><button data-rep="${i}:-1" aria-label="${t}: меньше">−</button><output id="o${i}"></output><button data-rep="${i}:1" aria-label="${t}: больше">+</button></div>`;
const grain = m => { const c = m.color; if (m.hasGrain) return `background:repeating-linear-gradient(92deg,#0000 0 5px,#3a1f0a1c 5px 6px,#0000 6px 13px,#3a1f0a2b 13px 14px,#0000 14px 17px),linear-gradient(90deg,#ffffff24,#0000 40%,#00000014 70%,#ffffff18),${c}`;
  if (m.name === 'Бетон') return `background:radial-gradient(circle at 25% 30%,#ffffff40,#0000 45%),radial-gradient(circle at 75% 65%,#00000018,#0000 40%),${c}`; return `background:${m.kind === 'МДФ' ? 'linear-gradient(135deg,#ffffff55,#0000 55%),' : ''}${c}`; };
function vPanel() {
  if (S.step === 1) return num(0, 'Длина стены') + sizes(0) + num(1, 'Потолок') + sizes(1) + `<div class="seg" role="group" aria-label="Шаг кнопок"><span>Шаг кнопок</span>${[10, 50, 100].map(n => `<button data-a="inc:${n}" aria-pressed="${S.inc === n}">${n}</button>`).join('')}</div>` + (R() ? '<div class="ans" data-i="25"><span id="ans"></span><button data-a="copyans">Скопировать</button></div>' : '');
  if (S.step === 2) {
    const t = V() ? Math.round(E1().total) : 0, chosen = S[part], sw = [...PLATES].sort((a, b) => (S.recent.indexOf(a.name) + 1 || 99) - (S.recent.indexOf(b.name) + 1 || 99));
    const fit = v => { if (!S.all || !S.budget) return ''; const l = S.budget - Math.round(v.e.total); const g = v.gaps.length; return `<small class="${l < 0 ? 'warn' : g ? '' : 'okk'}">${l < 0 ? 'дороже бюджета на ' + uah(-l) : 'в бюджете, запас ' + uah(l) + (g ? ', но цены не все' : '')}</small>`; };
    const top = S.all ? `<div class="bud"><label data-i="13">Бюджет клиента, ₴<input id="bud" inputmode="numeric" autocomplete="off" placeholder="не назвал" value="${S.budget || ''}"></label><button data-a="cmp" data-i="14">Сравнить</button></div>` : '';
    const WALLS = [['Белая', '#f6f4ef'], ['Тёплая', '#ece6de'], ['Песочная', '#e3cfae'], ['Серая', '#b9bcbd'], ['Шалфей', '#b4bfa6'], ['Голубая', '#b5cad6'], ['Терракота', '#c98a6b'], ['Тёмная', '#5a5f66']];
    return top + `<div class="vars">${list.map((v, i) => { const d = Math.round(v.e.total) - t; return `<button class="var" data-a="pick:${i}" aria-pressed="${i === S.pick}"><img alt="" src="${vShot(i)}"><span><span class="r"><b>${E(v.name)}</b><i>${i === S.pick ? 'выбран' : d ? signed(d) : 'та же цена'}</i></span><small>${E(v.note)}</small>${fit(v)}</span></button>`; }).join('')}</div>${R() && S.kind === 'kitchen' ? pantryCard() : ''}
      <div class="tabs" data-i="7"><h2>Цвет</h2><div class="seg">${[['facade', 'Фасады'], ['body', 'Корпус'], ...(S.all ? [['wall', 'Стена']] : [])].map(([k, n]) => `<button data-a="part:${k}" aria-pressed="${part === k}" ${k === 'wall' ? 'data-i="17"' : ''}>${n}</button>`).join('')}</div></div>${part === 'wall' ? `<div class="sws">${WALLS.map(([n, c]) => `<button class="sw" data-a="wallc:${c}" aria-pressed="${S.wallc === c}"><i style="background:${c}"></i>${n}</button>`).join('')}</div><p class="hint mute">Похожая на стену клиента. На цену не влияет.</p>` : `
      <div class="sws">${sw.map(m => `<button class="sw" data-a="mat:${E(m.name)}" aria-pressed="${chosen === m.name}"><i style="${grain(m)}">${+m.pricePerSheet || S.prices['m:' + m.name] ? '' : '<em title="Нет цены">!</em>'}</i>${E(SHORT[m.name] || m.name)}</button>`).join('')}</div>
      <p class="hint mute">Недавние стоят первыми. Дуб вотан, орех, бетон и олива добавлены для примера по цене белого ДСП.</p>`}`;
  }
  const e = E1(), g = V().gaps, sv = e.servicesCost + e.laborCost, rows = [['Плиты', e.materialsCost], ['Кромка', e.edgesCost], ['Фурнитура', e.hardwareCost], ['Столешница и мойка', e.kitchenCost], ['Работа', sv], ['Ваша наценка', e.markupAmount, 1]].filter(r => r[1] > 0);
  return (g.length ? `<div class="gaps" data-i="9"><b>Нет ${g.length} ${g.length % 10 === 1 && g.length !== 11 ? 'цены' : 'цен'}, итог занижен</b><div>${g.map((x, i) => `<button data-a="gap:${i}">${E(x.t)}</button>`).join('')}</div></div>` : `<div class="full" data-i="9">Все цены на месте, можно отправлять КП.</div>`)
    + (S.all ? `<h2>Добавить к заказу</h2><div class="ext" data-i="18">${EXTRAS.map((n, i) => { const x = S.extras[n] || {}; return `<button data-a="ext:${i}" aria-pressed="${!!x.on}"><span>${n}</span><i>${x.price ? '+' + uah(x.price * (1 + pct(e) / 100)) : 'цена?'}</i></button>`; }).join('')}</div>
      <h2>Наценка</h2><div class="mk" data-i="19"><button data-a="mk:-5" aria-label="Наценка меньше">−</button><output>${(Math.round(pct(e) * 10) / 10).toLocaleString('ru-RU')} %</output><button data-a="mk:5" aria-label="Наценка больше">+</button>${e.total - nice(e) ? `<button class="rnd" data-a="round">Ровно ${uah(nice(e))}</button>` : '<span class="okk">ровная цена</span>'}</div>` : '')
    + `<h2>Из чего цена</h2><div class="bars">${rows.map(([t, v, m]) => `<div class="${m ? 'm' : ''}">${t}<b>${uah(v)}</b><span><u style="width:${v / e.total * 100}%"></u></span></div>`).join('')}</div>
    ${R() ? restBlock() : ''}<h2>Клиент</h2><button class="row" data-a="client" data-i="10">${ic('client')}<span>${S.client.name || S.client.phone ? `${E(S.client.name || 'Без имени')}<small>${E(S.client.phone)}</small>` : 'Ещё не указан<small>спросим перед отправкой КП</small>'}</span></button>`;
}
const answer = () => { if (why || !list.length) return null; const t = list.map(v => v.e.total); return [Math.floor(Math.min(...t) / 500) * 500, Math.ceil(Math.max(...t) / 500) * 500]; };
function pantryCard() {
  const has = pantryOf(V().order), q = has && optDelta(OPTS[0][2]);
  return `<button class="pan" data-i="21" data-a="pantry" aria-pressed="${!!(S.pantry && has)}" ${has ? '' : 'disabled'}><span><b>Кладовая за фасадами</b><small>${has ? 'ящики внутри, полки на дверцах, подсветка' : 'нужен пенал: выберите вариант с ним'}</small></span><i>${has ? `${signed(q.d)}${q.gap ? '<small class="warn">цены не все</small>' : ''}` : ''}</i></button>`;
}
const EXTRAS = ['Монтаж', 'Доставка', 'Подсветка', 'Вывоз старой мебели'];
const pct = e => e.costPrice > 0 ? e.markupAmount / e.costPrice * 100 : 0, nice = e => { const t = Math.ceil(Math.round(e.total) / 500) * 500; return Math.abs(t - e.total) < 1 ? e.total : t; };
const OPTS = [['pantry', 'Кладовая за фасадами', (s, on) => { s.pantry = on; }], ['deep', 'Ящики вместо дверок', (s, on) => { s.deep = on; }], ...['Подсветка', 'Монтаж'].map(n => [n, n, (s, on) => { s.extras[n] = { ...s.extras[n], on }; }])];
function showOpts() {
  return OPTS.map(([k, t, fn]) => { if (k === 'pantry' && !pantryOf(V().order)) return null; const x = S.extras[k], q = optDelta(fn); if (k === 'deep' && !q.d) return null;
    return { k, t, on: k === 'pantry' || k === 'deep' ? S[k] : !!(x && x.on), d: q.d, gap: q.gap && k !== 'Подсветка' && k !== 'Монтаж' || (k === 'Подсветка' || k === 'Монтаж') && !(x && x.price) }; }).filter(Boolean);
}
function placePhoto() {
  const r = $('#room'), c = $('#c'); if (!r) return; r.style.background = photo ? `center/cover url(${photo.url})` : ''; c.style.transform = photo ? `translate(${photo.x}px,${photo.y}px) scale(${photo.k})` : '';
  if ($('#turn')) { $('#turn').hidden = $('#phx').hidden = !photo; $('#pht').textContent = photo ? 'Фото' : 'Фото комнаты'; if (photo) { $('#rt').value = orbit.yaw; $('#rs').value = photo.k; } }
}
/** Показ на встрече: только мебель, вариант, цвет и цена, без закупки и наценки. */
function vShow() {
  return `<div class="show"><div class="scn" id="room"><canvas id="c" aria-label="Мебель клиента, 3D"></canvas></div>${R() ? `<div class="pbar" data-i="27"><label class="btn">${ic('cam')}<span id="pht">Фото комнаты</span><input type="file" accept="image/*" id="phf"></label><button data-a="nophoto" id="phx" hidden>Убрать</button></div><div class="turn" id="turn" hidden><label>Поворот<input type="range" id="rt" min="-1.1" max="1.1" step="0.02"></label><label>Размер<input type="range" id="rs" min="0.3" max="1.6" step="0.02"></label></div>` : ''}<button class="vw" data-a="endshow" style="display:flex">Закончить</button>
    <div class="sbar"><div class="stx" id="stx"></div><div class="seg" id="sv"></div><div class="ssw" id="ssw"></div>${R() ? '<div class="sx" id="sx" data-i="22"></div>' : ''}</div></div>`;
}
function refreshShow() {
  const v = V(); $('#stx').innerHTML = `<b>${E(v.name)}</b><strong>${v.gaps.length ? 'цена уточняется' : uah(v.e.total)}</strong><small>${E(v.note)}</small>`;
  $('#sv').innerHTML = list.map((x, i) => `<button data-a="pick:${i}" aria-pressed="${i === S.pick}">${E(x.name)}</button>`).join('');
  if ($('#sx')) { const k = JSON.stringify([S.kind, S.dims, S.pick, S.facade, S.body, S.prices, S.markup, S.extras, S.edits, S.pantry, S.deep]); if (optC.k !== k) optC = { k, v: showOpts() };
    $('#sx').innerHTML = optC.v.map(x => `<button data-a="opt:${x.k}" aria-pressed="${x.on}"><span>${x.t}</span><i>${x.gap ? 'цена уточняется' : signed(x.d)}</i></button>`).join(''); }
  $('#ssw').innerHTML = PLATES.map(m => `<button data-a="fc:${E(m.name)}" aria-pressed="${S.facade === m.name}" aria-label="Фасады: ${E(SHORT[m.name] || m.name)}" style="${grain(m)}"></button>`).join(''); placePhoto(); drawStage();
}
function refresh() {
  $('#ideasBtn').textContent = S.star.length ? `27 идей, отмечено ${S.star.length}` : '27 идей';
  if (S.scr === 'show') return refreshShow();
  if (S.scr !== 'work') return;
  const d = S.dims[S.kind], g = V() ? V().gaps.length : 0;
  $('#undo').disabled = !past.length;
  [1, 2, 3].forEach(i => { const b = $('#st' + i); b.className = i < S.step ? 'done' : ''; i === S.step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.innerHTML = (i < S.step ? ic('ok') : '') + STEPS[i - 1]; b.disabled = !!why && i > 1; });
  [0, 1].forEach(i => { const el = $('#d' + i); if (document.activeElement !== el) el.value = d[i]; });
  const p = $('#panel'), key = S.step + S.kind; if (S.step !== 1 || p.dataset.k !== key) { const st = p.scrollTop, same = p.dataset.k === key; p.innerHTML = vPanel(); p.dataset.k = key; p.scrollTop = same ? st : 0; }
  if (S.step === 1 && $('#ans')) { const a = answer(); $('#ans').innerHTML = a ? `<small>Ответ клиенту по телефону</small><b>от ${nf(a[0])} до ${uah(a[1])}</b>${list.some(v => v.gaps.length) ? '<small class="warn">посчитаны не все цены</small>' : ''}` : ''; $('.ans').hidden = !a; }
  if (S.step === 1) { [0, 1].forEach(i => { $('#o' + i).textContent = nf(d[i]); }); document.querySelectorAll('[data-a^="size:"]').forEach(b => { const [, i, n] = b.dataset.a.split(':'); b.setAttribute('aria-pressed', d[i] === +n); }); document.querySelectorAll('[data-a^="inc:"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === 'inc:' + S.inc)); }
  $('#rail').innerHTML = RAIL[S.step].map(tool).join('') + `<button data-a="more">${ic('list')}Ещё</button>`;
  $('#vw').style.display = S.all && S.step > 1 ? 'flex' : 'none';
  $('#why').hidden = !why; $('#why').textContent = why;
  $('#price').innerHTML = why ? '<small>Исправьте размер, и появится цена</small>' : `<b class="${g ? 'warn' : ''}">${uah(E1().total)}</b>${delta ? `<span class="delta ${delta > 0 ? 'up' : 'down'}">${signed(delta)}</span>` : `<small class="delta" style="font-weight:400">${g ? 'не все цены' : 'для клиента'}</small>`}`;
  const go = $('#go'); go.disabled = !!why; go.textContent = S.step === 1 ? 'Выбрать вариант' : S.step === 2 ? 'Проверить цену' : g ? 'Вписать цены' : 'Отправить КП';
  drawStage();
}
function vKp() {
  const D = new Date().toLocaleDateString('ru-RU'), inc = [...(S.pantry && R() && pantryOf(V().order) ? ['Кладовая за фасадами в вариантах с пеналом'] : []), ...EXTRAS.filter(n => (S.extras[n] || {}).on)];
  return `<div class="head"><button class="rb" data-a="unkp" aria-label="Назад к заказу">${ic('back')}</button><h1>Так увидит клиент</h1></div>
    <div class="kp"><div class="paper"><h2>${KIND(S.kind) === 'Распашной' ? 'Распашной шкаф' : KIND(S.kind) === 'Купе' ? 'Шкаф-купе' : KIND(S.kind)} по вашим размерам</h2><p class="mute">${S.client.name ? E(S.client.name) + ', ' : ''}${D}. Стена ${nf(S.dims[S.kind][0])} мм, потолок ${nf(S.dims[S.kind][1])} мм.</p>
    <div class="kv">${list.map((v, i) => `<section class="${i === S.pick ? 'pick' : ''}"><img alt="" src="${vShot(i)}"><h3>${E(v.name)}</h3><strong class="${v.gaps.length ? 'warn' : ''}">${v.gaps.length ? 'цена уточняется' : uah(v.e.total)}</strong><p class="mute">${E(v.note)}</p></section>`).join('')}</div>${inc.length ? `<p style="margin-top:18px"><b>В цену входит:</b> ${inc.join(', ').toLowerCase()}.</p>` : ''}</div></div>
    <div class="foot"><div class="price"><small>${E(S.client.phone || 'телефон не указан')}</small></div><button class="go" data-a="send">Отправить</button></div>`;
}
function render() { app.innerHTML = S.scr === 'start' ? vStart() : S.scr === 'kp' ? vKp() : S.scr === 'show' ? vShow() : vWork(); if (S.scr === 'work' || S.scr === 'show') { bindOrbit(); ro.disconnect(); ro.observe($('#c')); } refresh(); }
const ro = new ResizeObserver(() => drawStage());

// ---------- шторки ----------
function open(title, body) { close(); const v = document.createElement('div'); v.className = 'veil'; v.id = 'veil'; v.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${E(title)}"><header><h2>${E(title)}</h2><button class="rb" data-a="close" aria-label="Закрыть">${ic('x')}</button></header><div class="in">${body}</div></div>`; v.addEventListener('pointerdown', e => { if (e.target === v) close(); }); app.appendChild(v); return v; }
function close() { const v = $('#veil'); if (v) v.remove(); }
let tt = 0;
function toast(t, ms = 3200) { let el = $('#toast'); if (el) el.remove(); el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = t; app.appendChild(el); clearTimeout(tt); tt = setTimeout(() => el.remove(), ms); }
const nowText = t => toast(`«${t}» работает на сайте и останется как есть, в макете не открывается.`);
/** Цена на месте: одно поле, «Дальше» ведёт к следующей пустой цене, после последней возвращаемся в заказ. */
function gapSheet(i) {
  const g = V().gaps, x = g[i]; if (!x) return close();
  const v = open(x.t, `<form id="gf"><label class="fld money">Цена ${x.unit}, ₴. В заказе ${x.qty}<input id="gv" inputmode="decimal" autocomplete="off" placeholder="!"></label><div class="two"><button class="go" type="submit">${g.length > 1 ? `Дальше, ещё ${g.length - 1}` : 'Готово'}</button></div></form>`);
  $('#gv').focus();
  $('#gf').onsubmit = ev => { ev.preventDefault(); const n = parseFloat($('#gv').value.replace(',', '.').replace(/\s/g, '')); if (!(n > 0)) return $('#gv').focus();
    change(() => { S.prices = { ...S.prices, [x.key]: n }; }); cancelAnimationFrame(raf); const was = E1().total; calc(); delta = Math.round(E1().total - was); base0 = was; deltaT = Date.now(); refresh();
    if (V().gaps.length) gapSheet(Math.min(i, V().gaps.length - 1)); else { close(); toast('Все цены на месте'); } };
}
function clientSheet(kp) {
  open(kp ? 'Кому КП?' : 'Клиент', `<form id="cf"><label class="fld">Имя<input id="cn" autocomplete="off" value="${E(S.client.name)}"></label><label class="fld">Телефон<input id="cp" type="tel" autocomplete="off" value="${E(S.client.phone)}"></label><div class="two">${kp ? '<button type="button" data-a="kp">Без имени</button>' : ''}<button class="go" type="submit">${kp ? 'Показать КП' : 'Сохранить'}</button></div></form>`);
  $('#cn').focus();
  $('#cf').onsubmit = ev => { ev.preventDefault(); S.client = { name: $('#cn').value.trim(), phone: $('#cp').value.trim() }; save(); close(); if (kp) { S.scr = 'kp'; save(); render(); } else refresh(); };
}
const IDEAS = [
  ['Начинать с картинки', 'Четыре крупные плитки. Замер по фото, Базис и файл копии под «Другие способы».', 'start'],
  ['Три шага сверху', 'Размеры, вариант, цена и КП. По шагам можно ходить нажатием.', 1],
  ['Панель по этапу', 'На каждом шаге четыре своих кнопки, остальные под «Ещё».', 2],
  ['Одна главная кнопка', 'Внизу справа, всегда ведёт к следующему делу.', 1],
  ['Размеры на рисунке', 'Нажмите на число у стены и впишите своё: мебель перестроится.', 1],
  ['Крупные цифры и ±', 'Шаг 10, 50 или 100 мм. Кнопку можно держать.', 1],
  ['Материалы образцами', 'Цвет и фактура, недавние первыми. Красный «!» значит, что цены нет.', 2],
  ['Цена с разницей', 'Рядом с суммой видно, на сколько изменилась цена.', 2],
  ['Замечания на месте', 'Нажмите на позицию без цены, впишите, и откроется следующая.', 3],
  ['Клиент в конце', 'Имя и телефон спрашиваем перед КП.', 3],
  ['Заказ одной строкой', 'Написали или надиктовали «кухня 3200 потолок 2600 орех», и заказ открыт.', 'start'],
  ['Частые размеры в одно касание', 'Кнопки 2400, 2700, 3000 под длиной стены и под потолком.', 1],
  ['Бюджет клиента', 'Вписали сумму, и видно, какой вариант в неё входит и сколько остаётся.', 2],
  ['Сравнить варианты', 'Три варианта в одной таблице: дверцы, ящики, полки, цена.', 2],
  ['Меню на самом шкафу', 'Нажмите на шкаф на рисунке: открыть его или поменять дверцы на ящики.', 2],
  ['Показ клиенту', 'Во весь экран мебель, цвета и цена. Закупка и наценка спрятаны.', 2],
  ['Цвет стены как у клиента', 'Мебель видно на фоне, похожем на его комнату.', 2],
  ['Добавки галочкой', 'Монтаж, доставка, подсветка: одно касание, и сумма уже с ними.', 3],
  ['Наценка и ровная цена', 'Наценка кнопками ±, рядом округление до ровной суммы.', 3],
  ['Продолжить с того же места', 'Незаконченный заказ ждёт на первом экране.', 'start'],
  ['Кухня-кладовая', 'Одно касание: в пенале ящики внутри, полки на дверцах и подсветка. Доплата видна сразу.', 2],
  ['Доплаты при клиенте', 'На экране показа клиент сам включает кладовую, ящики или подсветку и видит новую сумму.', 'show'],
  ['Кривые стены и углы', 'Три ширины и два угла: видно завал, щели и какой размер ставить в заказ.', 1],
  ['Остатки листов', 'Крупный кусок сохраняется на склад. В новом заказе видно, что лист можно не покупать.', 3],
  ['Цена «от и до» по телефону', 'Готовый ответ клиенту по трём вариантам, копируется одной кнопкой.', 1],
  ['Памятка замерщика', 'Список того, что забывают: вентиляция, плинтус, лифт. Отмечается касанием.', 1],
  ['Мебель на фото комнаты', 'Загрузили фото, поставили мебель пальцем, подобрали размер и поворот.', 'show']];
const starText = () => { const f = [...S.star].sort((a, b) => a - b).map(i => i + 1); return `Беру идеи: ${f.join(', ')}`; };
function ideas(st = 0) {
  open('27 идей', `<div class="seg"><span>В макете</span>${[['', 'Первые 10'], ['1', '20'], ['2', 'Все 27']].map(([k, t]) => `<button data-a="all:${k}" aria-pressed="${k === (!S.all ? '' : R() ? '2' : '1')}">${t}</button>`).join('')}</div>
    ${IDEAS.map((x, i) => `${i === 10 ? '<h3 class="newh">Второй список</h3>' : i === 20 ? '<h3 class="newh">Из отчёта по конкурентам</h3>' : ''}<div class="idea"><button class="igo" data-a="idea:${i}"><b>${i + 1}</b><span><b>${x[0]}</b><small>${x[1]}</small></span></button><button class="star" data-a="star:${i}" aria-pressed="${S.star.includes(i)}" aria-label="Беру: ${x[0]}">${ic('ok')}</button></div>`).join('')}
    <p class="hint mute">Нажмите на идею, и макет покажет её место. Галочкой отметьте лучшие.</p>${S.star.length ? `<div class="two" style="margin-top:12px"><button class="go" data-a="copystar">Скопировать выбор</button></div><p class="hint" id="stt">${starText()}</p>` : ''}`);
  $('#veil .in').scrollTop = st;
}
function showIdea(i) {
  const to = IDEAS[i][2]; close(); showDims = true; if (i > 9) S.all = true; if (i > 19) S.rep = true; if (i === 19) S.started = true; if (why) { S.dims = fresh().dims; calc(); }
  if (i === 20) { S.kind = 'kitchen'; if (S.dims.kitchen[0] < 2700) S.dims.kitchen = [3100, 2700]; if (!S.pick) S.pick = 1; S.pantry = true; view = 'iso'; orbit = { yaw: 0.35, pitch: 0.16 }; }
  if (i > 9) { calc(); if (i === 20) { base0 = null; delta = 0; } }
  if (to === 'start') S.scr = 'start'; else if (to === 'show') { S.scr = 'show'; orbit = { yaw: -0.4, pitch: 0.22 }; } else { S.scr = 'work'; S.step = to; if (i === 4) { showDims = true; view = 'front'; } }
  if (i === 7 && !delta) { const was = E1().total; delta = Math.round(list[(S.pick + 1) % 3].e.total - was); S.pick = (S.pick + 1) % 3; }
  sel = -1; if (i === 14) { sel = V().order.products.findIndex(plain); if (sel < 0) sel = 0; opened = new Set([sel]); showDims = false; }
  save(); render(); if (i === 22 || i === 25) wallSheet(); const el = i === 22 ? $('#wbox') : i === 25 ? $('#memo') : i === 14 ? $('#bub') : document.querySelector(`[data-i="${i + 1}"]`); if (el) { el.classList.add('hi'); el.scrollIntoView({ block: i === 23 ? 'start' : 'nearest' }); setTimeout(() => el.classList.remove('hi'), 4000); } toast(`${i + 1}. ${IDEAS[i][0]}`, 3500); if (el && el.getBoundingClientRect().bottom > innerHeight * 0.6) $('#toast').classList.add('up');
}
/** «кухня 3,2 м потолок 2600 орех»: что за мебель, стена, потолок и цвет фасадов. */
function parseLine(t) {
  t = ' ' + t.toLowerCase().replace(/ё/g, 'е') + ' '; const k = [['kitchen', /кухн/], ['kupe', /купе/], ['hall', /прихож|коридор/], ['shkaf', /шкаф|распаш/]].find(x => x[1].test(t)); if (!k) return null;
  const mm = (n, u) => { n = parseFloat(n.replace(',', '.')); return Math.round(n < 10 ? n * 1000 : n < 1000 ? n * 10 : n); };
  let ceil = 0; t = t.replace(/потол\S*\s*(\d+(?:[.,]\d+)?)/, (_, n) => { ceil = mm(n); return ' '; });
  const n = [...t.matchAll(/\d+(?:[.,]\d+)?/g)].map(x => mm(x[0]));
  const c = [['вотан', 'Дуб вотан'], ['сонома', 'ДСП 16 дуб сонома'], ['дуб', 'ДСП 16 дуб сонома'], ['орех', 'Орех'], ['бетон', 'Бетон'], ['олив', 'Олива'], ['антрацит', 'ДСП 18 антрацит'], ['крашен', 'МДФ 16 фасад крашеный'], ['мдф', 'МДФ 18 фасад'], ['бел', 'ДСП 16 белый']].find(x => t.includes(x[0]));
  return { kind: k[0], wall: n[0] || 0, ceil: ceil || n[1] || 0, color: c && c[1] };
}
function compare() {
  const cnt = (v, role) => v.order.products.reduce((a, p) => a + Core.productParts(p, v.order).filter(d => d.role === role).reduce((x, d) => x + (+d.quantity || 0), 0), 0), hi = v => Math.max(...v.order.products.map(p => Core.kindOf(p) === 'wallCabinet' ? Core.upperY(v.order) + +p.params.height : +p.params.height));
  const rows = [['Дверцы', v => cnt(v, 'door')], ['Ящики', v => cnt(v, 'drawerFront')], ['Полки', v => cnt(v, 'shelf')], ['Высота', v => nf(hi(v))], ['Цена', v => uah(v.e.total), 1]];
  open('Сравнение', `<table class="cmp"><tr><td></td>${list.map((v, i) => `<td><img alt="" src="${vShot(i)}">${E(v.name)}</td>`).join('')}</tr>${rows.map(([t, f, b]) => `<tr${b ? ' class="tot"' : ''}><td>${t}</td>${list.map(v => `<td>${f(v) || 'нет'}</td>`).join('')}</tr>`).join('')}<tr><td></td>${list.map((v, i) => `<td><button data-a="cpick:${i}" aria-label="Выбрать: ${E(v.name)}" ${i === S.pick ? 'disabled' : ''}>${i === S.pick ? 'Выбран' : 'Взять'}</button></td>`).join('')}</tr></table>`);
}
function extSheet(n) {
  open(n, `<form id="xf"><label class="fld money">Ваша цена без наценки, ₴<input id="xv" inputmode="decimal" autocomplete="off" placeholder="!"></label><div class="two"><button class="go">Добавить</button></div></form>`); $('#xv').focus();
  $('#xf').onsubmit = ev => { ev.preventDefault(); const p = parseFloat($('#xv').value.replace(',', '.').replace(/\s/g, '')); if (!(p > 0)) return $('#xv').focus(); close(); change(() => { S.extras = { ...S.extras, [n]: { on: true, price: p } }; }); };
}
// ---------- остатки листов ----------
/** Самый большой свободный прямоугольник на листе: края берутся по деталям и пропилу. */
function freeRect(s, trim = 10, kerf = 4) {
  const P = s.placements, W = s.sheetLength - trim, H = s.sheetWidth - trim, xs = [...new Set([trim, ...P.map(p => p.x + p.sizeX + kerf)])].filter(x => x < W - 200), ys = [...new Set([trim, ...P.map(p => p.y + p.sizeY + kerf)])].filter(y => y < H - 200); let best = null;
  for (const x of xs) for (const y of ys) { let lim = H; const right = P.filter(p => p.x + p.sizeX > x).sort((a, b) => a.x - b.x); const test = x1 => { const w = x1 - x, h = lim - y; if (w > 200 && h > 200 && (!best || w * h > best.w * best.h)) best = { x, y, w, h }; };
    for (const p of right) { if (p.y + p.sizeY <= y) continue; if (p.y - kerf >= lim) continue; test(Math.max(x, p.x - kerf)); lim = Math.min(lim, p.y - kerf); if (lim <= y) break; } if (lim > y) test(W); }
  return best && Math.min(best.w, best.h) >= 300 && Math.max(best.w, best.h) >= 600 ? { ...best, w: Math.floor(best.w / 10) * 10, h: Math.floor(best.h / 10) * 10 } : null;
}
/** Влезают ли детали листа в кусок со склада: рядами, как режет пила. */
function fitsIn(P, L, W) { let x = 0, y = 0, row = 0; for (const p of [...P].sort((a, b) => Math.min(b.sizeX, b.sizeY) - Math.min(a.sizeX, a.sizeY))) { const l = Math.max(p.sizeX, p.sizeY), w = Math.min(p.sizeX, p.sizeY); if (l > L) return false; if (x + l > L) { x = 0; y += row + 4; row = 0; } if (y + w > W) return false; x += l + 4; row = Math.max(row, w); } return true; }
const lastSheets = () => { const o = V().calc, by = new Map(); E1().cutting.sheets.forEach(s => { const c = P => P.reduce((a, p) => a + p.sizeX * p.sizeY, 0), m = by.get(s.materialID); if (!m || c(s.placements) < c(m.placements)) by.set(s.materialID, s); }); return [...by].map(([id, s]) => ({ s, m: o.materials.find(q => q.id === id) })); };
let rests = [];
function restBlock() {
  const L = lastSheets(), nm = m => SHORT[m.name] || m.name; rests = L.map(({ s, m }) => ({ s, m, f: freeRect(s) })).filter(q => q.f && q.m.kind !== 'ХДФ');
  const use = S.stock.map(k => { const q = L.find(z => z.m.name === k.mat); return { k, q, ok: q && fitsIn(q.s.placements, Math.max(k.l, k.w), Math.min(k.l, k.w)) }; });
  const saved = q => S.stock.some(k => k.mat === q.m.name && k.l === q.f.w && k.w === q.f.h);
  return `<div data-i="24"><h2>Остатки листов</h2>${use.map(({ k, ok, q }) => `<p class="stk ${ok ? 'okk' : 'mute'}">На складе: ${E(SHORT[k.mat] || k.mat)} ${nf(k.l)} × ${nf(k.w)}${k.demo ? ' (пример)' : ''}. ${ok ? `Все детали последнего листа влезают, лист можно не покупать${+q.m.pricePerSheet ? ': минус ' + uah(q.m.pricePerSheet) : ''}.` : 'В этом заказе лист не экономит.'}</p>`).join('')}
    <div class="rests">${rests.map((q, i) => `<div><svg viewBox="0 0 ${q.s.sheetLength} ${q.s.sheetWidth}" aria-hidden="true"><rect width="100%" height="100%" fill="#efe4d4"/>${q.s.placements.map(p => `<rect x="${p.x}" y="${p.y}" width="${p.sizeX}" height="${p.sizeY}" fill="#c9a57c" stroke="#fff" stroke-width="12"/>`).join('')}<rect x="${q.f.x}" y="${q.f.y}" width="${q.f.w}" height="${q.f.h}" fill="#b9d3a6" stroke="#4f7a3a" stroke-width="18"/></svg><span>${E(nm(q.m))}<b>${nf(q.f.w)} × ${nf(q.f.h)}</b></span><button data-a="keep:${i}" aria-pressed="${saved(q)}">${saved(q) ? 'На складе' : 'Сохранить'}</button></div>`).join('') || '<p class="mute">Крупных кусков не останется.</p>'}</div></div>`;
}
// ---------- замер кривой стены и памятка ----------
const MEMO = { kitchen: ['Вода и канализация', 'Розетки и выключатели', 'Вентиляция', 'Газовая труба', 'Окно и подоконник', 'Батарея', 'Плинтус', 'Модели техники', 'Дверь и наличник', 'Лифт и лестница'], other: ['Розетки и выключатели', 'Плинтус', 'Дверь и наличник', 'Натяжной потолок', 'Карниз и шторы', 'Батарея', 'Уровень пола', 'Лифт и лестница'] };
function wallCheck() {
  const n = x => parseFloat(String(x).replace(',', '.')) || 0, w = S.sv.w.map(n), D = S.kind === 'shkaf' ? 580 : S.kind === 'hall' ? 500 : 600, left = [...w, ...S.sv.c.map(n)].filter(x => !x).length, out = [], ok = w.filter(Boolean);
  let min = ok.length ? Math.min(...ok) : 0; const spread = ok.length > 1 ? Math.max(...ok) - min : 0;
  if (ok.length > 1) out.push([spread > 5, spread > 5 ? `Стены завалены: разница ${spread} мм. Считаем по самому узкому месту, щель закрывает доборная планка.` : 'Стены ровные, разница до 5 мм.']);
  S.sv.c.map(n).forEach((c, i) => { if (!c) return; const t = i ? 'Правый' : 'Левый'; if (c < 600 || c > 1100) return out.push([true, `${t} угол: проверьте число, при прямом угле выходит 849 мм.`]);
    const a = Math.acos((720000 - c * c) / 720000), off = Math.round(D / Math.tan(a)); if (off > 3) { min -= off; out.push([true, `${t} угол острее прямого: у фасада стена ближе на ${off} мм, мебель делаем уже.`]); } else if (off < -3) out.push([true, `${t} угол шире прямого: у фасада будет щель ${-off} мм, нужна планка.`]); else out.push([false, `${t} угол прямой.`]); });
  return { w, left, out, min: Math.floor(min) };
}
function wallOut() {
  const q = wallCheck(), m = Math.min(...q.w.filter(Boolean)), pts = q.w.map((x, i) => [110 - (x ? Math.min(30, (x - m) * 0.5) / 2 : 0), [112, 62, 12][i]]);
  $('#wout').innerHTML = `<svg viewBox="0 0 320 124" aria-hidden="true"><path d="M${pts.map(([d, y]) => `${160 - 130 + d - 80} ${y}`).join('L')}L${[...pts].reverse().map(([d, y]) => `${290 - d + 80} ${y}`).join('L')}Z" fill="#ece1d1" stroke="#8a5a2b" stroke-width="2.5"/>${pts.map(([d, y], i) => `<path d="M${d - 48} ${y}H${368 - d}" stroke="#8a5a2b" stroke-dasharray="3 5"/><text x="160" y="${[104, 66, 28][i]}" text-anchor="middle">${q.w[i] ? nf(q.w[i]) : ['у пола', 'по центру', 'у потолка'][i]}</text>`).join('')}</svg>
    ${q.out.map(([bad, t]) => `<p class="${bad ? 'warn' : 'okk'}">${t}</p>`).join('')}<p class="mute">${q.left ? `Ещё не измерено: ${q.left}` : 'Все размеры сняты.'}</p>`;
  const b = $('#wtake'); b.disabled = !(q.min > 0); b.textContent = q.min > 0 ? `Поставить ${nf(q.min)} мм в заказ` : 'Впишите ширину';
}
function wallSheet() {
  const f = (k, i, t) => `<label class="fld">${t}<input data-sv="${k}:${i}" inputmode="decimal" autocomplete="off" placeholder="мм" value="${E(S.sv[k][i])}"></label>`, memo = MEMO[S.kind] || MEMO.other;
  open('Замер стены', `<div id="wbox"><div id="wout" class="wout"></div><h3>Ширина</h3><div class="f3">${f('w', 2, 'У потолка')}${f('w', 1, 'По центру')}${f('w', 0, 'У пола')}</div>
    <h3>Углы</h3><p class="mute">Отложите от угла по 600 мм в обе стороны и измерьте между метками. Прямой угол даёт 849.</p><div class="f3 two2">${f('c', 0, 'Левый')}${f('c', 1, 'Правый')}</div><button class="go wide" id="wtake" data-a="wtake"></button></div>
    <div id="memo"><h3>Не забыть на замере <span class="mute" id="mc"></span></h3><div class="memo">${memo.map((t, i) => `<button data-a="memo:${i}" aria-pressed="${S.sv.chk.includes(i)}">${ic('ok')}${t}</button>`).join('')}</div></div>`); wallOut(); memoCount();
}
const memoCount = () => { const m = MEMO[S.kind] || MEMO.other; $('#mc').textContent = `${S.sv.chk.length} из ${m.length}`; };
const sheets = {
  survey: () => R() ? wallSheet() : nowText('Замер'),
  list: () => open('Модули заказа', `<table>${V().order.products.map(p => `<tr><td>${E(p.name)}</td><td>${[p.params.width, p.params.height, p.params.depth].map(nf).join(' × ')}</td></tr>`).join('')}</table><p class="hint mute">Ширина × высота × глубина, мм.</p>`),
  est: () => { const e = E1(), r = [...e.materials.map(m => [m.material.name, `${m.sheets} л.`, m.cost]), ...e.edges.map(x => [x.edgeBand.name, `${nf(x.meters)} м`, x.cost]), ...e.hardware.map(h => [h.name, h.quantity.toLocaleString('ru-RU'), h.cost]), ...e.kitchen.map(k => [k.name, `${k.quantity.toLocaleString('ru-RU')} ${k.unit}`, k.cost]), ...e.services.filter(s => s.cost).map(s => [s.name, nf(s.quantity), s.cost]), ['Наценка', '', e.markupAmount], ['Итого', '', e.total]];
    open('Смета', `<table>${r.map(x => `<tr><td>${E(x[0])}<small>${x[1]}</small></td><td class="${x[2] ? '' : 'warn'}">${x[2] ? uah(x[2]) : '! нет цены'}</td></tr>`).join('')}</table>`); },
  check: () => { const q = Core.checkOrder(V().order, E1()).filter(x => x.level !== 'price'); open('Проверка', q.length ? `<table>${q.map(x => `<tr><td>${E(x.text)}</td><td></td></tr>`).join('')}</table>` : '<p>Замечаний нет.</p>'); },
  client: () => clientSheet(false), dims: () => { showDims = !showDims; refresh(); }, v3: () => { view = view === 'front' ? 'iso' : 'front'; refresh(); }, fac: () => { noFac = !noFac; refresh(); } };

// ---------- действия ----------
const A = {
  kind: k => { past = []; S.kind = k; S.scr = 'work'; S.step = 1; S.started = true; S.edits = {}; S.deep = false; S.sv = fresh().sv; sel = -1; opened.clear(); delta = 0; base0 = null; view = 'front'; calc(); base0 = why ? null : E1().total; save(); render(); },
  now: nowText, back: () => { if (S.step > 1) S.step--; else S.scr = 'start'; save(); render(); }, step: n => { S.step = +n; save(); refresh(); },
  inc: n => { S.inc = +n; save(); refresh(); }, pick: i => change(() => { const was = E1().total; base0 = was; deltaT = Date.now(); S.pick = +i; sel = -1; opened.clear(); }), part: k => { part = k; refresh(); },
  mat: n => change(() => { S[part] = n; S.recent = [n, ...S.recent.filter(x => x !== n)].slice(0, 4); }),
  undo: () => { const s = past.pop(); if (!s) return; const { scr, step, star, all, rep, stock } = S; S = { ...JSON.parse(s), scr, step, star, all, rep, stock }; pastT = 0; deltaT = 0; save(); recalc(); },
  more: () => { const rest = Object.keys(TOOLS).filter(k => !RAIL[S.step].includes(k)); open('Все инструменты', `<div class="tools">${rest.map(tool).join('')}</div>`); },
  tool: k => { close(); (sheets[k] || (() => nowText(TOOLS[k][1])))(); }, close, client: () => clientSheet(false), gap: i => gapSheet(+i),
  go: () => { if (S.step < 3) { S.step++; save(); refresh(); } else if (V().gaps.length) gapSheet(0); else clientSheet(true); },
  kp: () => { close(); S.scr = 'kp'; save(); render(); }, unkp: () => { S.scr = 'work'; save(); render(); }, send: () => toast('В макете ничего не отправляется. На сайте здесь будет готовый PDF.'),
  ideas: () => ideas(), idea: i => showIdea(+i), all: v => { S.all = !!v; S.rep = v !== '1'; calc(); sel = -1; if (part === 'wall') part = 'facade'; if (S.scr === 'show') S.scr = 'work'; save(); render(); ideas(); },
  star: i => { i = +i; S.star = S.star.includes(i) ? S.star.filter(x => x !== i) : [...S.star, i]; save(); const st = $('#veil .in').scrollTop; refresh(); ideas(st); },
  copystar: async () => { try { await navigator.clipboard.writeText(starText()); toast('Скопировано, вставьте в чат'); } catch { const r = document.createRange(); r.selectNodeContents($('#stt')); const g = getSelection(); g.removeAllRanges(); g.addRange(r); toast('Выделил строку под кнопкой, скопируйте её'); } },
  resume: () => { S.scr = 'work'; save(); render(); }, size: v => { const [i, n] = v.split(':'); setDim(+i, +n); }, cmp: compare, cpick: i => { close(); A.pick(i); },
  pantry: () => change(() => { S.pantry = !S.pantry; if (S.pantry) { view = 'iso'; orbit = { yaw: 0.35, pitch: 0.16 }; } }),
  opt: k => { const o = OPTS.find(x => x[0] === k), x = S.extras[k]; if (!(k in S) && !(x && x.price)) return extSheet(k); change(() => { S.extras = { ...S.extras }; o[2](S, k in S ? !S[k] : !x.on); }); },
  nophoto: () => { if (photo) URL.revokeObjectURL(photo.url); photo = null; placePhoto(); drawStage(); },
  copyans: async () => { const a = answer(), t = `${KIND(S.kind) === 'Распашной' ? 'Распашной шкаф' : KIND(S.kind) === 'Купе' ? 'Шкаф-купе' : KIND(S.kind)} ${(S.dims[S.kind][0] / 1000).toLocaleString('ru-RU')} м: от ${nf(a[0])} до ${uah(a[1])}, зависит от наполнения и материала. Точная цена после замера.`; if (list.some(v => v.gaps.length)) return toast('Сначала впишите недостающие цены: сейчас ответ был бы занижен.'); try { await navigator.clipboard.writeText(t); toast('Скопировано: ' + t, 5000); } catch { toast(t, 8000); } },
  keep: i => { const q = rests[+i], k = { mat: q.m.name, l: q.f.w, w: q.f.h }, at = S.stock.findIndex(x => x.mat === k.mat && x.l === k.l && x.w === k.w); S.stock = at < 0 ? [...S.stock, k] : S.stock.filter((_, j) => j !== at); save(); refresh(); },
  wtake: () => { const q = wallCheck(); close(); setDim(0, q.min); toast(`Стена ${nf(q.min)} мм поставлена в заказ`); },
  memo: i => { i = +i; const c = S.sv.chk; S.sv = { ...S.sv, chk: c.includes(i) ? c.filter(x => x !== i) : [...c, i] }; save(); document.querySelector(`[data-a="memo:${i}"]`).setAttribute('aria-pressed', S.sv.chk.includes(i)); memoCount(); },
  mopenAt: i => { opened.has(i) ? opened.delete(i) : opened.add(i); drawStage(); }, mopen: () => { opened.has(sel) ? opened.delete(sel) : opened.add(sel); drawStage(); }, mfill: () => change(() => { const p = V().order.products[sel]; S.edits = { ...S.edits, [[S.kind, S.pick, sel].join('|')]: +p.params.drawers > 0 ? 'doors' : 'drawers' }; }),
  show: () => { S.scr = 'show'; orbit = { yaw: -0.4, pitch: 0.22 }; sel = -1; save(); render(); }, endshow: () => { S.scr = 'work'; save(); render(); }, fc: n => { part = 'facade'; A.mat(n); },
  wallc: c => change(() => { S.wallc = c; }), ext: i => { const n = EXTRAS[i], x = S.extras[n]; if (!x || !x.price) return extSheet(n); change(() => { S.extras = { ...S.extras, [n]: { ...x, on: !x.on } }; }); },
  mk: d => change(() => { S.markup = Math.max(0, Math.round(pct(E1())) + +d); }), round: () => change(() => { const e = E1(); S.markup = (nice(e) / e.costPrice - 1) * 100; }), dev: d => { dev = d; setDev(); }
};
function setDev() { app.classList.toggle('phone', dev === 'phone' && innerWidth >= 860); $('#dvp').setAttribute('aria-pressed', dev === 'phone'); $('#dvw').setAttribute('aria-pressed', dev !== 'phone'); }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const s = b.dataset.a, i = s.indexOf(':'); A[i < 0 ? s : s.slice(0, i)](i < 0 ? undefined : s.slice(i + 1)); });
const setDim = (i, v) => change(() => { const d = [...S.dims[S.kind]]; d[i] = v; S.dims = { ...S.dims, [S.kind]: d }; });
document.addEventListener('input', e => { const i = e.target.dataset && e.target.dataset.d; if (i != null) setDim(+i, parseInt(e.target.value.replace(/\D/g, '')) || 0); });
document.addEventListener('submit', e => { if (e.target.id !== 'lf') return; e.preventDefault(); const q = parseLine($('#lq').value); if (!q) return toast('Напишите, что за мебель: кухня, купе, распашной шкаф или прихожая.');
  if (q.wall || q.ceil) { const d = S.dims[q.kind]; S.dims = { ...S.dims, [q.kind]: [q.wall || d[0], q.ceil || d[1]] }; } if (q.color) { S.facade = q.color; S.recent = [q.color, ...S.recent.filter(x => x !== q.color)].slice(0, 4); } A.kind(q.kind); });
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.sv; if (k) { const [a, i] = k.split(':'), v = [...S.sv[a]]; v[i] = e.target.value; S.sv = { ...S.sv, [a]: v }; save(); wallOut(); } if (e.target.id === 'rt') { orbit.yaw = +e.target.value; drawStage(); } if (e.target.id === 'rs' && photo) { photo.k = +e.target.value; placePhoto(); } });
document.addEventListener('change', e => { if (e.target.id === 'phf' && e.target.files[0]) { if (photo) URL.revokeObjectURL(photo.url); photo = { url: URL.createObjectURL(e.target.files[0]), x: 0, y: 0, k: 0.8 }; orbit.pitch = 0.1; e.target.value = ''; placePhoto(); drawStage(); } if (e.target.id === 'bud') { const v = parseInt(e.target.value.replace(/\D/g, '')) || 0; change(() => { S.budget = v; }); } });
document.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.d != null) e.target.select(); });
document.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.d != null) setTimeout(refresh, 0); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && (e.target.id === 'bud' || (e.target.dataset && e.target.dataset.d != null))) e.target.blur(); });
// Кнопки ±: нажатие и удержание. С клавиатуры приходит обычный click без указателя.
let rep = 0; const bump = b => { const [i, s] = b.dataset.rep.split(':').map(Number), v = S.dims[S.kind][i], n = S.inc; setDim(i, Math.max(0, s > 0 ? Math.floor(v / n) * n + n : Math.ceil(v / n) * n - n)); };
document.addEventListener('pointerdown', e => { const b = e.target.closest('[data-rep]'); if (!b) return; bump(b); clearTimeout(rep); const go = () => { bump(b); rep = setTimeout(go, 110); }; rep = setTimeout(go, 450); });
['pointerup', 'pointercancel', 'blur'].forEach(n => addEventListener(n, () => clearTimeout(rep)));
document.addEventListener('click', e => { const b = e.target.closest('[data-rep]'); if (b && e.detail === 0) bump(b); });
function bindOrbit() { const c = $('#c'); let p = null, z = null; c.onpointerdown = e => { p = z = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); }; c.onpointercancel = () => { p = null; }; c.onpointerup = e => { p = null; if (!z || Math.hypot(e.clientX - z[0], e.clientY - z[1]) > 8 || !S.all) return;
    const b = c.getBoundingClientRect(), q0 = b.width / c.clientWidth, x = (e.clientX - b.left) / q0, y = (e.clientY - b.top) / q0, h = [...faces].reverse().find(f => f.b.productId && inPoly(x, y, f.pts)), i = h ? V().order.products.findIndex(q => q.id === h.b.productId) : -1;
    if (S.scr === 'show') { if (i >= 0) A.mopenAt(i); return; } sel = i === sel ? -1 : i; drawStage(); };
  c.onpointermove = e => { if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (view === 'front' && S.scr !== 'show') { if (Math.abs(dx) < 12) return; view = 'iso'; orbit = { yaw: 0, pitch: 0.12 }; refresh(); } const old = p; p = [e.clientX, e.clientY]; if (S.scr === 'show' && photo) { photo.x += p[0] - old[0]; photo.y += p[1] - old[1]; placePhoto(); return; } orbit.yaw = Math.max(-1.2, Math.min(1.2, orbit.yaw + dx * 0.008)); orbit.pitch = Math.max(0.02, Math.min(1.2, orbit.pitch + dy * 0.008)); drawStage(); }; }
addEventListener('resize', setDev);
calc(); if (!list.length) { S.dims = fresh().dims; calc(); } setDev(); render();
