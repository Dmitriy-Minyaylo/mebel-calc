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
const LS = 'mebel.mock.neworder', fresh = () => ({ scr: 'start', step: 1, kind: 'kitchen', dims: { kitchen: [3100, 2700], kupe: [2400, 2700], shkaf: [1800, 2700], hall: [2000, 2700] }, pick: 1, facade: 'ДСП 16 дуб сонома', body: 'ДСП 16 белый', recent: ['ДСП 16 дуб сонома', 'ДСП 16 белый'], prices: {}, client: { name: '', phone: '' }, inc: 50 });
let S = fresh(); try { S = { ...S, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch {}
let dev = 'wide', view = 'front', noFac = false, showDims = true, part = 'facade', sheet = null, past = [], pastT = 0;
let list = [], why = '', delta = 0, base0 = null, deltaT = 0, orbit = { yaw: -0.5, pitch: 0.3 };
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
  return o;
}
function variantsOf(kind, [wall, ceil]) {
  const v = Quick.variants(baseOrder(), kind, wall, ceil, mat(S.facade).id);
  v.forEach(x => x.order.products.forEach(p => { p.params.bodyMaterialID = mat(S.body).id; })); return v;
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
  list = variantsOf(S.kind, d).map(v => { const e = Core.estimate(v.order); return { ...v, e, gaps: gapsOf(e) }; });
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
const vShot = i => shot(list[i].order, BARE(S.kind), [S.kind, S.dims[S.kind], i, S.facade, S.body].join('|'));
const tileShot = k => shot(variantsOf(k, S.dims[k])[1].order, false, 'tile' + k + S.facade + S.body + S.dims[k], 320, 320);

/** Стена с мебелью. Размеры стоят на рисунке полями ввода: их координаты берутся из той же проекции. */
function drawStage() {
  const c = $('#c'); if (!c || !list.length) return;
  const v = V(), L = v.order.layout, W = L.wallLength, H = L.wallHeight, wide = c.clientWidth > 450, sc = Core.scene(v.order);
  const deep = sc.depth + 420, boxes = sc.items.concat(sc.decor).filter(b => !noFac || !(FACADE.has(b.role) || b.role === 'handle')).flatMap(b => {
    if (b.role === 'wall') return [{ ...b, x: 0, dx: W, dy: H }];
    if (b.role === 'floor') return b.z >= deep ? [] : [{ ...b, x: 0, dx: W, dz: Math.min(b.dz, deep - b.z) }];
    return [b]; });
  const front = view === 'front', f = draw3d(c, boxes, { ...(front ? { yaw: 0, pitch: 0.06 } : orbit), zoom: 1, fit: showDims ? (wide ? 78 : 54) : 22 });
  const svg = $('#lines'), di = [$('#d0'), $('#d1')]; di.forEach(x => x.classList.toggle('off', !showDims)); svg.innerHTML = ''; if (!showDims || !f.tf) return;
  const P = (x, y, z, dx, dy) => { const q = f.tf(x, y, z); return [q[0] + dx, q[1] + dy]; }, off = wide ? 34 : 25;
  const ln = [[P(0, -30, deep, 0, off), P(W, -30, deep, 0, off)], [P(0, 0, deep, -off, 0), P(0, H, front ? -40 : deep, -off, 0)]];
  svg.innerHTML = ln.map(([a, b]) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(t) * 7, ny = Math.cos(t) * 7;
    return `<path d="M${a}L${b}M${a[0] - nx} ${a[1] - ny}L${a[0] + nx} ${a[1] + ny}M${b[0] - nx} ${b[1] - ny}L${b[0] + nx} ${b[1] + ny}" stroke="#8a5a2b" stroke-width="2" fill="none"/>`; }).join('');
  const hw = di[0].offsetWidth / 2 + 6, hh = di[0].offsetHeight / 2 + 4;
  ln.forEach(([a, b], i) => { di[i].style.left = Math.max(hw, Math.min(c.clientWidth - hw, (a[0] + b[0]) / 2)) + 'px'; di[i].style.top = Math.max(hh, Math.min(c.clientHeight - hh, (a[1] + b[1]) / 2)) + 'px'; });
}

// ---------- экраны ----------
const WAYS = [['survey', 'По фото замера', 'размеры и выводы на снимке'], ['copy', 'Как прошлый заказ', 'те же модули, новый клиент'], ['sofa', 'Из готового набора', 'угловые кухни, ТВ-зоны, комоды'], ['edit', 'Собрать вручную', 'пустая стена и модули'], ['docs', 'Из Базиса', 'файл спецификации XML'], ['upload', 'Из файла копии', 'заказ с другого устройства']];
function vStart() {
  return `<div class="start"><h1>Что считаем?</h1><div class="tiles" data-i="1">${Quick.KINDS.map(k => `<button class="tile" data-a="kind:${k.k}"><img alt="" src="${tileShot(k.k)}">${k.t}</button>`).join('')}</div>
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
      <input class="dim" id="d0" data-d="0" data-i="5" inputmode="numeric" autocomplete="off" aria-label="Длина стены, мм"><input class="dim" id="d1" data-d="1" inputmode="numeric" autocomplete="off" aria-label="Высота потолка, мм"></div><div class="why" id="why" role="status" hidden></div></div>
    <div class="panel" id="panel"></div><nav class="rail" id="rail" data-i="3" aria-label="Инструменты этапа"></nav>
    <div class="foot"><div class="price" id="price" data-i="8" aria-live="polite"></div><button class="go" id="go" data-a="go" data-i="4"></button></div></div>`;
}
const num = (i, t) => `<div class="num" ${i ? '' : 'data-i="6"'}><span>${t}, мм</span><button data-rep="${i}:-1" aria-label="${t}: меньше">−</button><output id="o${i}"></output><button data-rep="${i}:1" aria-label="${t}: больше">+</button></div>`;
const grain = m => { const c = m.color; if (m.hasGrain) return `background:repeating-linear-gradient(92deg,#0000 0 5px,#3a1f0a1c 5px 6px,#0000 6px 13px,#3a1f0a2b 13px 14px,#0000 14px 17px),linear-gradient(90deg,#ffffff24,#0000 40%,#00000014 70%,#ffffff18),${c}`;
  if (m.name === 'Бетон') return `background:radial-gradient(circle at 25% 30%,#ffffff40,#0000 45%),radial-gradient(circle at 75% 65%,#00000018,#0000 40%),${c}`; return `background:${m.kind === 'МДФ' ? 'linear-gradient(135deg,#ffffff55,#0000 55%),' : ''}${c}`; };
function vPanel() {
  if (S.step === 1) return num(0, 'Длина стены') + num(1, 'Потолок') + `<div class="seg" role="group" aria-label="Шаг кнопок"><span>Шаг кнопок</span>${[10, 50, 100].map(n => `<button data-a="inc:${n}" aria-pressed="${S.inc === n}">${n}</button>`).join('')}</div>`;
  if (S.step === 2) {
    const t = V() ? Math.round(E1().total) : 0, sel = S[part], sw = [...PLATES].sort((a, b) => (S.recent.indexOf(a.name) + 1 || 99) - (S.recent.indexOf(b.name) + 1 || 99));
    return `<div class="vars">${list.map((v, i) => { const d = Math.round(v.e.total) - t; return `<button class="var" data-a="pick:${i}" aria-pressed="${i === S.pick}"><img alt="" src="${vShot(i)}"><span><span class="r"><b>${E(v.name)}</b><i>${i === S.pick ? 'выбран' : d ? signed(d) : 'та же цена'}</i></span><small>${E(v.note)}</small></span></button>`; }).join('')}</div>
      <div class="tabs" data-i="7"><h2>Материал</h2><div class="seg">${[['facade', 'Фасады'], ['body', 'Корпус']].map(([k, n]) => `<button data-a="part:${k}" aria-pressed="${part === k}">${n}</button>`).join('')}</div></div>
      <div class="sws">${sw.map(m => `<button class="sw" data-a="mat:${E(m.name)}" aria-pressed="${sel === m.name}"><i style="${grain(m)}">${+m.pricePerSheet || S.prices['m:' + m.name] ? '' : '<em title="Нет цены">!</em>'}</i>${E(SHORT[m.name] || m.name)}</button>`).join('')}</div>
      <p class="hint mute">Недавние стоят первыми. Дуб вотан, орех, бетон и олива добавлены для примера по цене белого ДСП.</p>`;
  }
  const e = E1(), g = V().gaps, sv = e.servicesCost + e.laborCost, rows = [['Плиты', e.materialsCost], ['Кромка', e.edgesCost], ['Фурнитура', e.hardwareCost], ['Столешница и мойка', e.kitchenCost], ['Работа', sv], ['Ваша наценка', e.markupAmount, 1]].filter(r => r[1] > 0);
  return (g.length ? `<div class="gaps" data-i="9"><b>Нет ${g.length} ${g.length % 10 === 1 && g.length !== 11 ? 'цены' : 'цен'}, итог занижен</b><div>${g.map((x, i) => `<button data-a="gap:${i}">${E(x.t)}</button>`).join('')}</div></div>` : `<div class="full" data-i="9">Все цены на месте, можно отправлять КП.</div>`)
    + `<h2>Из чего цена</h2><div class="bars">${rows.map(([t, v, m]) => `<div class="${m ? 'm' : ''}">${t}<b>${uah(v)}</b><span><u style="width:${v / e.total * 100}%"></u></span></div>`).join('')}</div>
    <h2>Клиент</h2><button class="row" data-a="client" data-i="10">${ic('client')}<span>${S.client.name || S.client.phone ? `${E(S.client.name || 'Без имени')}<small>${E(S.client.phone)}</small>` : 'Ещё не указан<small>спросим перед отправкой КП</small>'}</span></button>`;
}
function refresh() {
  if (S.scr !== 'work') return;
  const d = S.dims[S.kind], g = V() ? V().gaps.length : 0;
  $('#undo').disabled = !past.length;
  [1, 2, 3].forEach(i => { const b = $('#st' + i); b.className = i < S.step ? 'done' : ''; i === S.step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.innerHTML = (i < S.step ? ic('ok') : '') + STEPS[i - 1]; b.disabled = !!why && i > 1; });
  [0, 1].forEach(i => { const el = $('#d' + i); if (document.activeElement !== el) el.value = d[i]; });
  const p = $('#panel'), key = S.step + S.kind; if (S.step !== 1 || p.dataset.k !== key) { const st = p.scrollTop, same = p.dataset.k === key; p.innerHTML = vPanel(); p.dataset.k = key; p.scrollTop = same ? st : 0; }
  if (S.step === 1) { [0, 1].forEach(i => { $('#o' + i).textContent = nf(d[i]); }); document.querySelectorAll('[data-a^="inc:"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === 'inc:' + S.inc)); }
  $('#rail').innerHTML = RAIL[S.step].map(tool).join('') + `<button data-a="more">${ic('list')}Ещё</button>`;
  $('#why').hidden = !why; $('#why').textContent = why;
  $('#price').innerHTML = why ? '<small>Исправьте размер, и появится цена</small>' : `<b class="${g ? 'warn' : ''}">${uah(E1().total)}</b>${delta ? `<span class="delta ${delta > 0 ? 'up' : 'down'}">${signed(delta)}</span>` : `<small class="delta" style="font-weight:400">${g ? 'не все цены' : 'для клиента'}</small>`}`;
  const go = $('#go'); go.disabled = !!why; go.textContent = S.step === 1 ? 'Выбрать вариант' : S.step === 2 ? 'Проверить цену' : g ? 'Вписать цены' : 'Отправить КП';
  drawStage();
}
function vKp() {
  const D = new Date().toLocaleDateString('ru-RU');
  return `<div class="head"><button class="rb" data-a="unkp" aria-label="Назад к заказу">${ic('back')}</button><h1>Так увидит клиент</h1></div>
    <div class="kp"><div class="paper"><h2>${KIND(S.kind) === 'Распашной' ? 'Распашной шкаф' : KIND(S.kind) === 'Купе' ? 'Шкаф-купе' : KIND(S.kind)} по вашим размерам</h2><p class="mute">${S.client.name ? E(S.client.name) + ', ' : ''}${D}. Стена ${nf(S.dims[S.kind][0])} мм, потолок ${nf(S.dims[S.kind][1])} мм.</p>
    <div class="kv">${list.map((v, i) => `<section class="${i === S.pick ? 'pick' : ''}"><img alt="" src="${vShot(i)}"><h3>${E(v.name)}</h3><strong class="${v.gaps.length ? 'warn' : ''}">${v.gaps.length ? 'цена уточняется' : uah(v.e.total)}</strong><p class="mute">${E(v.note)}</p></section>`).join('')}</div></div></div>
    <div class="foot"><div class="price"><small>${E(S.client.phone || 'телефон не указан')}</small></div><button class="go" data-a="send">Отправить</button></div>`;
}
function render() { app.innerHTML = S.scr === 'start' ? vStart() : S.scr === 'kp' ? vKp() : vWork(); if (S.scr === 'work') { bindOrbit(); ro.disconnect(); ro.observe($('#c')); } refresh(); }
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
  ['Клиент в конце', 'Имя и телефон спрашиваем перед КП.', 3]];
function ideas() { open('10 идей', IDEAS.map((x, i) => `<button class="idea" data-a="idea:${i}"><b>${i + 1}</b><span><b>${x[0]}</b><small>${x[1]}</small></span>${ic('right')}</button>`).join('') + '<p class="hint mute">Нажмите на идею, и макет покажет её место. Расчёт и картинки настоящие, из приложения.</p>'); }
function showIdea(i) {
  const to = IDEAS[i][2]; close(); if (why) { S.dims = fresh().dims; calc(); }
  if (to === 'start') S.scr = 'start'; else { S.scr = 'work'; S.step = to; if (i === 4) { showDims = true; view = 'front'; } }
  if (i === 7 && !delta) { const was = E1().total; delta = Math.round(list[(S.pick + 1) % 3].e.total - was); S.pick = (S.pick + 1) % 3; }
  save(); render(); const el = document.querySelector(`[data-i="${i + 1}"]`); if (el) { el.classList.add('hi'); el.scrollIntoView({ block: 'nearest' }); setTimeout(() => el.classList.remove('hi'), 4000); } toast(`${i + 1}. ${IDEAS[i][1]}`, 5000); if (el && el.getBoundingClientRect().bottom > innerHeight * 0.6) $('#toast').classList.add('up');
}
const sheets = {
  list: () => open('Модули заказа', `<table>${V().order.products.map(p => `<tr><td>${E(p.name)}</td><td>${[p.params.width, p.params.height, p.params.depth].map(nf).join(' × ')}</td></tr>`).join('')}</table><p class="hint mute">Ширина × высота × глубина, мм.</p>`),
  est: () => { const e = E1(), r = [...e.materials.map(m => [m.material.name, `${m.sheets} л.`, m.cost]), ...e.edges.map(x => [x.edgeBand.name, `${nf(x.meters)} м`, x.cost]), ...e.hardware.map(h => [h.name, h.quantity.toLocaleString('ru-RU'), h.cost]), ...e.kitchen.map(k => [k.name, `${k.quantity.toLocaleString('ru-RU')} ${k.unit}`, k.cost]), ...e.services.filter(s => s.cost).map(s => [s.name, nf(s.quantity), s.cost]), ['Наценка', '', e.markupAmount], ['Итого', '', e.total]];
    open('Смета', `<table>${r.map(x => `<tr><td>${E(x[0])}<small>${x[1]}</small></td><td class="${x[2] ? '' : 'warn'}">${x[2] ? uah(x[2]) : '! нет цены'}</td></tr>`).join('')}</table>`); },
  check: () => { const q = Core.checkOrder(V().order, E1()).filter(x => x.level !== 'price'); open('Проверка', q.length ? `<table>${q.map(x => `<tr><td>${E(x.text)}</td><td></td></tr>`).join('')}</table>` : '<p>Замечаний нет.</p>'); },
  client: () => clientSheet(false), dims: () => { showDims = !showDims; refresh(); }, v3: () => { view = view === 'front' ? 'iso' : 'front'; refresh(); }, fac: () => { noFac = !noFac; refresh(); } };

// ---------- действия ----------
const A = {
  kind: k => { past = []; S.kind = k; S.scr = 'work'; S.step = 1; delta = 0; base0 = null; view = 'front'; calc(); base0 = why ? null : E1().total; save(); render(); },
  now: nowText, back: () => { if (S.step > 1) S.step--; else S.scr = 'start'; save(); render(); }, step: n => { S.step = +n; save(); refresh(); },
  inc: n => { S.inc = +n; save(); refresh(); }, pick: i => change(() => { const was = E1().total; base0 = was; deltaT = Date.now(); S.pick = +i; }), part: k => { part = k; refresh(); },
  mat: n => change(() => { S[part] = n; S.recent = [n, ...S.recent.filter(x => x !== n)].slice(0, 4); }),
  undo: () => { const s = past.pop(); if (!s) return; const { scr, step } = S; S = { ...JSON.parse(s), scr, step }; pastT = 0; deltaT = 0; save(); recalc(); },
  more: () => { const rest = Object.keys(TOOLS).filter(k => !RAIL[S.step].includes(k)); open('Все инструменты', `<div class="tools">${rest.map(tool).join('')}</div>`); },
  tool: k => { close(); (sheets[k] || (() => nowText(TOOLS[k][1])))(); }, close, client: () => clientSheet(false), gap: i => gapSheet(+i),
  go: () => { if (S.step < 3) { S.step++; save(); refresh(); } else if (V().gaps.length) gapSheet(0); else clientSheet(true); },
  kp: () => { close(); S.scr = 'kp'; save(); render(); }, unkp: () => { S.scr = 'work'; save(); render(); }, send: () => toast('В макете ничего не отправляется. На сайте здесь будет готовый PDF.'),
  ideas, idea: i => showIdea(+i), dev: d => { dev = d; setDev(); }
};
function setDev() { app.classList.toggle('phone', dev === 'phone' && innerWidth >= 860); $('#dvp').setAttribute('aria-pressed', dev === 'phone'); $('#dvw').setAttribute('aria-pressed', dev !== 'phone'); }
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const s = b.dataset.a, i = s.indexOf(':'); A[i < 0 ? s : s.slice(0, i)](i < 0 ? undefined : s.slice(i + 1)); });
const setDim = (i, v) => change(() => { const d = [...S.dims[S.kind]]; d[i] = v; S.dims = { ...S.dims, [S.kind]: d }; });
document.addEventListener('input', e => { const i = e.target.dataset && e.target.dataset.d; if (i != null) setDim(+i, parseInt(e.target.value.replace(/\D/g, '')) || 0); });
document.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.d != null) e.target.select(); });
document.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.d != null) setTimeout(refresh, 0); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'Enter' && e.target.dataset && e.target.dataset.d != null) e.target.blur(); });
// Кнопки ±: нажатие и удержание. С клавиатуры приходит обычный click без указателя.
let rep = 0; const bump = b => { const [i, s] = b.dataset.rep.split(':').map(Number), v = S.dims[S.kind][i], n = S.inc; setDim(i, Math.max(0, s > 0 ? Math.floor(v / n) * n + n : Math.ceil(v / n) * n - n)); };
document.addEventListener('pointerdown', e => { const b = e.target.closest('[data-rep]'); if (!b) return; bump(b); clearTimeout(rep); const go = () => { bump(b); rep = setTimeout(go, 110); }; rep = setTimeout(go, 450); });
['pointerup', 'pointercancel', 'blur'].forEach(n => addEventListener(n, () => clearTimeout(rep)));
document.addEventListener('click', e => { const b = e.target.closest('[data-rep]'); if (b && e.detail === 0) bump(b); });
function bindOrbit() { const c = $('#c'); let p = null; c.onpointerdown = e => { p = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); }; c.onpointerup = c.onpointercancel = () => { p = null; };
  c.onpointermove = e => { if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (view === 'front') { if (Math.abs(dx) < 12) return; view = 'iso'; orbit = { yaw: 0, pitch: 0.12 }; refresh(); } p = [e.clientX, e.clientY]; orbit.yaw = Math.max(-1.2, Math.min(1.2, orbit.yaw + dx * 0.008)); orbit.pitch = Math.max(0.02, Math.min(1.2, orbit.pitch + dy * 0.008)); drawStage(); }; }
addEventListener('resize', setDev);
calc(); if (!list.length) { S.dims = fresh().dims; calc(); } setDev(); render();
