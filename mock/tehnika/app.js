const $ = s => document.querySelector(s), E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = v => Math.round(v).toLocaleString('ru-RU'), uah = v => nf(v) + ' ₴', copy = v => JSON.parse(JSON.stringify(v));
// ---------- что можно поставить внутрь ----------
// free — отдельностоящая машина: вокруг зазоры, на неё закрывается дверь. built — встраиваемая: видна сама, двери нет.
const KIND = {
  wash: { n: 'Стиральная машина', w: 600, h: 850, d: 650, free: true }, dry: { n: 'Сушильная машина', w: 600, h: 850, d: 650, free: true },
  oven: { n: 'Духовка', h: 590, built: true }, mw: { n: 'Микроволновка', h: 380, built: true },
  fridge: { n: 'Холодильник', h: 1775, built: true, door: true }, own: { n: 'Свой прибор', w: 450, h: 500, d: 450, free: true },
  shelves: { n: 'Полки', flex: true }, drawers: { n: 'Ящики' }, empty: { n: 'Свободное место', flex: true }
};
const ICON = { wash: '<rect x="4" y="3" width="24" height="26" rx="2"/><circle cx="16" cy="18" r="7"/><path d="M8 7h5M22 7h2M11 19c3-2 6 2 10-1"/>', dry: '<rect x="4" y="3" width="24" height="26" rx="2"/><circle cx="16" cy="18" r="7"/><path d="M8 7h5M22 7h2M13 15v6M16 15v6M19 15v6"/>',
  oven: '<rect x="4" y="4" width="24" height="24" rx="2"/><rect x="8" y="13" width="16" height="11"/><path d="M8 8h2M22 8h2M12 8h8"/>', mw: '<rect x="3" y="8" width="26" height="16" rx="2"/><rect x="6" y="11" width="14" height="10"/><path d="M24 12v0M24 16v0M24 20v0"/>',
  shelves: '<path d="M5 4v24M27 4v24M5 11h22M5 20h22"/>', drawers: '<rect x="4" y="4" width="24" height="24" rx="2"/><path d="M4 12h24M4 20h24M14 8h4M14 16h4M14 24h4"/>', empty: '<path d="M5 4v24M27 4v24M5 4h22"/>' };
ICON.fridge = '<rect x="7" y="3" width="18" height="26" rx="2"/><path d="M7 13h18M11 7v3M11 16v6"/>'; ICON.own = '<rect x="5" y="7" width="22" height="18" rx="2" stroke-dasharray="3 3"/><path d="M16 12v8M12 16h8"/>'; ICON.pair = '<rect x="8" y="2" width="16" height="13" rx="2"/><rect x="8" y="17" width="16" height="13" rx="2"/><circle cx="16" cy="9" r="3.5"/><circle cx="16" cy="24" r="3.5"/>';
ICON.dish = '<rect x="4" y="4" width="24" height="24" rx="2"/><path d="M4 10h24M9 7h3M16 14v4M10 24a6 6 0 0 1 12 0z"/>'; ICON.hob = '<rect x="3" y="7" width="26" height="18" rx="2"/><circle cx="11" cy="16" r="4"/><circle cx="22" cy="16" r="3"/>'; ICON.hood = '<path d="M12 4h8v9l8 8v4H4v-4l8-8z"/>';
const UP = '<path d="M5 12l5-5 5 5"/>', DN = '<path d="M5 8l5 5 5-5"/>', DEL = '<path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/>', sv = (p, b = 20) => `<svg viewBox="0 0 ${b} ${b}" aria-hidden="true">${p}</svg>`;
const mk = (k, x = {}) => ({ k, ...(KIND[k].free ? { w: KIND[k].w, h: KIND[k].h, d: KIND[k].d } : KIND[k].built ? { h: KIND[k].h } : k === 'drawers' ? { n: 2 } : k === 'shelves' ? { n: 1 } : {}), ...x });
const base = { H: 2300, W: 0, D: 0, side: 20, rear: 50, plinth: 100, doors: 2, sell: {}, prices: {} };
const PRE = [
  ['blank', 'Пустой пенал', { cols: [[mk('shelves', { n: 5 })]] }],
  ['tower', 'В колонну', { cols: [[mk('wash'), mk('dry'), mk('shelves')]] }],
  ['room', 'С хозшкафом', { cols: [[mk('wash'), mk('dry'), mk('shelves')], [mk('empty'), mk('shelves', { n: 2 })]] }],
  ['oven', 'Духовка и СВЧ', { cols: [[mk('drawers'), mk('oven'), mk('mw'), mk('shelves')]] }]
];
const KEY = 'mebel.mock.tehnika'; let S = { ...copy(base), ...copy(PRE[1][2]), pre: 'tower' }, past = [], col = 0, on = 0, opened = true, view = 'iso', orbit = { yaw: -0.42, pitch: 0.16 }, faces = [], M = null;
try { const q = JSON.parse(localStorage.getItem(KEY)); if (q && q.cols) S = q; } catch {}
let menu = false, said = '';
const change = fn => { said = ''; menu = false; past.push(copy(S)); if (past.length > 50) past.shift(); fn(); render(); };

// ---------- корпус по содержимому ----------
const cat = Core.defaultCatalog(); Bazis.seedPrices(cat, Core.uid);
const O = Core.newOrder(null, cat), oak = cat.materials.find(m => /сонома/.test(m.name)); O.materials.push(oak);
const BODY = O.materials[0], HDF = O.materials[2], EDGE = O.edgeBands[0].id, t = 16;
/** Модуль целиком: коробки для 3D, детали и фурнитура для расчёта, замечания. */
function build(s) {
  const P = [], B = [], hw = {}, notes = [], zonesOut = [], H = s.H, add = (k, name, q, kind) => { (hw[name] ||= { kind: kind || k, name, quantity: 0, unitPrice: +s.prices[name] || 0 }).quantity += q; };
  const need = s.cols.map(c => Math.max(s.cols.length > 1 ? 400 : 568, ...c.map(i => KIND[i.k].free ? i.w + 2 * s.side : KIND[i.k].built ? 564 : 0)));
  const autoW = Math.ceil((need.reduce((a, b) => a + b, 0) + (s.cols.length + 1) * t) / 10) * 10, W = s.W || autoW;
  const all = s.cols.flat(), mach = all.filter(i => KIND[i.k].free), autoD = Math.max(560, ...mach.map(i => i.d + s.rear)), D = s.D || autoD;
  // Лишняя или недостающая ширина уходит в самую свободную секцию без техники, иначе в первую.
  const spare = W - (s.cols.length + 1) * t - need.reduce((a, b) => a + b, 0), fr = s.cols.findIndex(c => !c.some(i => KIND[i.k].free || KIND[i.k].built)), iw = need.map((w, i) => i === (fr < 0 ? 0 : fr) ? w + spare : w);
  const bx = (it, role, color, x, y, z, dx, dy, dz) => B.push({ role, color, productId: it, partId: it, n: B.length, x, y, z, dx, dy, dz });
  const part = (name, l, w, q, mat, e = {}) => { l = Math.round(l); w = Math.round(w); const same = P.find(p => p.name === name && p.length === l && p.width === w); if (same) same.quantity += q; else P.push({ id: 'p' + P.length, name, role: 'other', length: l, width: w, quantity: q, materialID: mat.id, edges: { l1: null, l2: null, w1: null, w2: null, ...e } }); };
  const f = { l1: EDGE }, ring = { l1: EDGE, l2: EDGE, w1: EDGE, w2: EDGE };
  part('Боковина', H, D, 2, BODY, f); bx('case', 'side', BODY.color, 0, 0, 0, t, H, D); bx('case', 'side', BODY.color, W - t, 0, 0, t, H, D);
  const hasM = s.cols.map(c => c.some(i => KIND[i.k].free || KIND[i.k].door)), vent = hasM.map(q => q ? Math.min(s.rear, 100) : 0), vt = Math.max(...vent);
  part('Крыша', W - 2 * t, D - vt, 1, BODY, f); bx('case', 'top', BODY.color, t, H - t, vt, W - 2 * t, t, D - vt); add('confirmat', 'Конфирмат', 4, 'confirmat');
  let x = t;
  s.cols.forEach((items, ci) => {
    const w = iw[ci], first = items[0], floor = !!first && KIND[first.k].free, v = vent[ci];
    if (ci) { part('Стойка', H - t, D, 1, BODY, f); bx('case', 'side', BODY.color, x - t, 0, 0, t, H - t, D); add('confirmat', 'Конфирмат', 4, 'confirmat'); }
    if (s.plinth) { part(floor ? 'Цоколь съёмный' : 'Цоколь', w, s.plinth, 1, BODY, f); if (!(opened && floor)) bx('case', 'plinth', '#d9cfbf', x, 0, D - t - 20, w, s.plinth, t); }
    let y = floor ? 0 : s.plinth; if (!floor) { part('Дно', w, D - v, 1, BODY, f); bx('case', 'bottom', BODY.color, x, y, v, w, t, D - v); y += t; add('confirmat', 'Конфирмат', 4, 'confirmat'); }
    // Перегородки: сушка на стиральной стоит без полки, под сушкой на своей полке плита двойная.
    const pair = i => i > 0 && items[i].k === 'dry' && items[i - 1].k === 'wash' && !items[i].own, sep = i => !i ? 0 : pair(i) ? 5 : KIND[items[i].k].free ? 32 : t;
    const hOf = (it, i) => KIND[it.k].free ? it.h + (items[i + 1] && pair(i + 1) ? 0 : 20) : KIND[it.k].built ? it.h : it.k === 'drawers' ? it.n * 200 : null;
    const fixed = items.reduce((a, it, i) => a + sep(i) + (hOf(it, i) || 0), 0), flex = items.filter((it, i) => hOf(it, i) == null).length, free = H - t - y - fixed, share = flex ? free / flex : 0;
    if (free < 0) notes.push(['warn', `Не помещается по высоте: не хватает ${nf(-free)} мм. Поднимите высоту до ${nf(Math.ceil((H - free) / 10) * 10)} или уберите лишнее.`]);
    else if (flex && share < 180) notes.push(['use', `На «${KIND[items.find((it, i) => hOf(it, i) == null).k].n.toLowerCase()}» остаётся ${nf(share)} мм по высоте.`]);
    const Z = []; items.forEach((it, i) => { y += sep(i); let h = hOf(it, i) ?? Math.max(20, share); if (!flex && i === items.length - 1) h += Math.max(0, free); Z.push({ it, i, y, h, k: KIND[it.k], s: sep(i), pair: pair(i) }); y += h; });
    zonesOut[ci] = Z.map(z => z.h);
    const x0 = ci ? x - t / 2 + 1.5 : 2, x1 = ci === s.cols.length - 1 ? W - 2 : x + w + t / 2 - 1.5, fw = Math.round(x1 - x0);
    const lo = i => i ? Z[i].y - Z[i].s / 2 + 1.5 : s.plinth + 2, hi = i => i === Z.length - 1 ? H - 2 : Z[i + 1].y - Z[i + 1].s / 2 - 1.5;
    const id = i => `${ci}:${i}`;
    Z.forEach(({ it, i, y, h, k, s: sp, pair: pr }) => {
      if (i && !pr) { part(sp > 20 ? 'Полка под машину, двойная' : 'Полка стационарная', w, D - v, sp > 20 ? 2 : 1, BODY, f); bx('case', 'shelf', BODY.color, x, y - sp, v, w, sp, D - v); add('confirmat', 'Конфирмат', sp > 20 ? 8 : 4, 'confirmat'); }
      if (k.free) {
        const mx = x + (w - it.w) / 2, bd = it.d - 50, z0 = D - 50 - bd, W0 = '#f4f5f6';
        bx(id(i), 'appl', W0, mx, y + 12, z0, it.w, it.h - 12, bd); [[30, 40], [it.w - 80, 40]].forEach(([a, b]) => bx(id(i), 'appl', '#777', mx + a, y, D - 50 - 90, 50, 12, b));
        if (it.k !== 'own') bx(id(i), 'appl', '#dfe3e6', mx + 20, y + it.h - 120, D - 50, it.w - 40, 95, 5); if (it.k !== 'own') bx(id(i), 'appl', '#2b2d30', mx + it.w * .55, y + it.h - 105, D - 45, it.w * .3, 60, 4); if (it.k !== 'own') bx(id(i), 'appl', it.k === 'dry' ? '#c0783a' : '#5c7f9a', mx + it.w * .42, y + it.h - 100, D - 45, 50, 50, 12);
        if (it.k !== 'own') { const cy = y + it.h * .44, cx = mx + it.w / 2, disc = (r, z, dz, c, n = 19) => { for (let q = 0; q < n; q++) { const a = -r + 2 * r * q / n, b = a + 2 * r / n, m = Math.sqrt(Math.max(0, r * r - Math.min(a * a, b * b) * .97 - Math.max(a * a, b * b) * .03)); bx(id(i) + ':p', 'appl', c, cx - m, cy + a, z, 2 * m, 2 * r / n, dz); } };
        const r = Math.min(it.w * .36, it.h * .28); disc(r, D - 50, 24, '#8e959b'); disc(r * .74, D - 26, 20, it.k === 'dry' ? '#4a4038' : '#33424d'); }
        part('Планка жёсткости, задняя', w, 100, 1, BODY); add('confirmat', 'Конфирмат', 4, 'confirmat');
      } else if (k.door) { bx(id(i), 'appl', '#dfe3e6', x + 4, y + 4, v, w - 8, 690, D - v - 6); bx(id(i), 'appl', '#eef1f3', x + 4, y + 698, v, w - 8, h - 706, D - v - 6);
      } else if (k.built) {
        bx(id(i), 'appl', '#45494e', x + 4, y + 2, 40, w - 8, h - 8, D - 42); bx(id(i), 'appl', '#2b2d30', x0 + 1, lo(i), D, fw - 2, hi(i) - lo(i), 20);
        bx(id(i), 'appl', '#4c5157', x0 + 60, lo(i) + 50, D + 20, fw - (it.k === 'mw' ? 200 : 120), (hi(i) - lo(i)) * (it.k === 'mw' ? .68 : .55), 3);
        if (it.k === 'oven') bx(id(i), 'appl', '#c3c8cc', x0 + 50, hi(i) - 150, D + 20, fw - 100, 14, 28);
        [0, 1].forEach(q => bx(id(i), 'appl', '#c3c8cc', it.k === 'mw' ? x1 - 90 : q ? x1 - 90 : x0 + 60, it.k === 'mw' ? lo(i) + 70 + q * 90 : hi(i) - 75, D + 20, 34, 34, 14));
      } else {
        part('Задняя стенка', h + t, w + t, 1, HDF); bx('case', 'back', '#ece6da', x, y, v, w, h, 3);
        if (it.k === 'shelves') { for (let q = 1; q <= it.n; q++) bx(id(i), 'shelf', BODY.color, x + 1, y + h * q / (it.n + 1) - 8, v + 4, w - 2, t, D - v - 24); if (it.n) { part('Полка', w - 2, D - v - 20, it.n, BODY, f); add('ss', 'Полкодержатель', it.n * 4, 'shelfSupport'); } }
        if (it.k === 'drawers') { const a = lo(i), fh = (hi(i) - a - 3 * (it.n - 1)) / it.n, bh = Math.max(80, Math.min(180, Math.round(fh) - 60)), L = Math.floor((D - 30) / 50) * 50;
          for (let q = 0; q < it.n; q++) { bx(id(i), 'drawerFront', oak.color, x0, a + q * (fh + 3), D, fw, fh, 16); bx(id(i), 'handle', '#5c4a3a', (x0 + x1) / 2 - 80, a + q * (fh + 3) + fh - 50, D + 16, 160, 14, 20); }
          part('Фасад ящика', fh, fw, it.n, oak, ring); part('Бок ящика', L, bh, 2 * it.n, BODY, f); part('Торец ящика', w - 58, bh, 2 * it.n, BODY, f); part('Дно ящика', L, w - 26, it.n, HDF); add('dr', 'Направляющие (пара)', it.n, 'drawerSlides'); add('h', 'Ручка', it.n, 'handle'); }
      }
    });
    // Двери: техника закрывается одной группой, полки и свободное место своей.
    for (let i = 0; i < Z.length;) { const free1 = !!(Z[i].k.free || Z[i].k.door), door = free1 || Z[i].k.flex; let j = i; if (!door) { i++; continue; }
      while (j + 1 < Z.length && !!(Z[j + 1].k.free || Z[j + 1].k.door) === free1 && (free1 || Z[j + 1].k.flex)) j++;
      if (!(free1 && !s.doors)) { const a = lo(i), b = hi(j), dh = b - a, n = s.doors === 1 || fw < 560 ? 1 : 2, lw = (fw - 3 * (n - 1)) / n;
        part('Дверь', dh, lw, n, oak, ring); add('hg', 'Петля', Core.hingesPerDoor(dh) * n, 'hinge'); add('h', 'Ручка', n, 'handle');
        for (let q = 0; q < n; q++) { const lx = x0 + q * (lw + 3), left = n === 1 ? !ci : !q, hy = free1 ? Math.min(b - 260, Math.max(a + 40, 950)) : a > 1200 ? a + 40 : Math.min(b - 260, 950);
          if (opened) bx('door', 'door', oak.color, left ? lx : lx + lw - 16, a, D + 1, 16, dh, lw); else { bx('door', 'door', oak.color, lx, a, D, lw, dh, 16); bx('door', 'handle', '#5c4a3a', left ? lx + lw - 44 : lx + 30, hy, D + 16, 14, 180, 20); } }
        if (n === 1 && lw > 600) notes.push(['use', `Одна дверь ${nf(lw)} × ${nf(dh)} мм тяжёлая и широкая, две створки надёжнее.`]); }
      i = j + 1; }
    // Замечания по технике.
    items.forEach((it, i) => { const k = KIND[it.k]; if (k.free) {
      const g = (w - it.w) / 2; if (g < 10) notes.push(['warn', `${k.n}: по бокам ${nf(g)} мм. Нужно хотя бы 10, лучше 20.`]);
      const back = D - it.d; if (back < 20) notes.push(['warn', `${k.n}: за спиной ${nf(back)} мм, шланги пережмёт.`]); else if (back < 50) notes.push(['use', `${k.n}: за спиной ${nf(back)} мм. Для шлангов и вилки обычно мало.`]);
      if (it.k === 'wash' && i) notes.push(['warn', 'Стиральная машина должна стоять на полу: от отжима полка расшатается.']);
      if (it.k === 'dry' && pair(i)) { add('kit', 'Соединительный комплект', 1, 'other'); if (it.w !== items[i - 1].w || it.d !== items[i - 1].d) notes.push(['warn', 'Машины разного размера: в колонну не соединятся. Поставьте сушку на свою полку.']); else notes.push(['use', 'В колонну ставят машины одной марки на фирменный комплект. Марки разные: сушка на свою полку.']); }
    } else if (k.built && w < 560) notes.push(['warn', `${k.n}: внутри ${nf(w)} мм, нужно от 560.`]); });
    if (floor && s.doors) add('gr', 'Решётка вентиляционная', 2, 'other');
    x += w + t;
  });
  if (mach.length && s.doors) notes.push(['ok', 'Воздух: снизу решётка в съёмном цоколе, за машинами нет задней стенки, крыша и полки сзади короче.']);
  { const wet = all.filter(i => i.k === 'wash' || i.k === 'dry'); if (wet.length) notes.push(['ok', `В «Замер» добавятся точки: ${wet.some(i => i.k === 'wash') ? 'вода, ' : ''}слив и ${wet.length > 1 ? nf(wet.length) + ' розетки' : 'розетка'} сбоку от машин, не за спиной.`]); }
  return { P, B, hw: Object.values(hw), notes: notes.filter((n, i) => notes.findIndex(q => q[1] === n[1]) === i), W, D, H, autoW, autoD, zones: zonesOut };
}
function money(m) { const e = Core.estimate({ ...O, products: [{ id: 'm', name: 'Модуль', source: 'manual', quantity: 1, parts: m.P, hardware: m.hw }] }); return { e, gaps: e.hardware.filter(h => !h.unitPrice) }; }

// ---------- рисунок ----------
const room = m => [{ role: 'floor', color: '#d8bf9a', x: -500, y: -12, z: 0, dx: m.W + 1000, dy: 10, dz: m.D + 700 }, { role: 'wall', color: '#ece6de', x: -500, y: 0, z: -14, dx: m.W + 1000, dy: m.H + 200, dz: 10 }];
function draw() {
  const c = $('#c'), w = c.clientWidth; if (!w) return; const v = view === 'front' ? { yaw: 0, pitch: 0.03 } : orbit;
  faces = draw3d(c, room(M).concat(M.B), { ...v, zoom: 1, fit: w > 500 ? 40 : 14 }, null, [], `${col}:${on}`); const tf = faces.tf; if (!tf) return;
  const z = view === 'front' ? M.D : M.D + (opened ? 0 : 20), ln = [[[0, 0, z], [M.W, 0, z], 0, 24, nf(M.W)], [[0, 0, z], [0, M.H, z], -30, 0, nf(M.H)]]; if (view !== 'front' && orbit.yaw < -.15) ln.push([[M.W, 0, 0], [M.W, 0, M.D], 22, 20, nf(M.D)]);
  $('#lines').innerHTML = ln.map(([a, b, ax, ay, tx]) => { const p = tf(...a), q = tf(...b), A = [p[0] + ax, p[1] + ay], Q = [q[0] + ax, q[1] + ay], mx = (A[0] + Q[0]) / 2, my = (A[1] + Q[1]) / 2; return `<path d="M${A}L${Q}" stroke="#8a5a2b" stroke-width="1.6"/><rect x="${mx - 27}" y="${my - 12}" width="54" height="24" rx="7" fill="#fffdf9"/><text x="${mx}" y="${my}">${tx}</text>`; }).join('');
}
const shots = {}; function shot(i) { if (shots[i]) return shots[i]; const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;left:-4000px;top:0;width:180px;height:240px'; document.body.append(cv); const o = opened, m = (opened = true, build({ ...copy(base), ...copy(PRE[i][2]) })); opened = o;
  draw3d(cv, m.B, { yaw: -0.3, pitch: 0.12, zoom: 1, fit: 8 }); shots[i] = cv.toDataURL(); cv.remove(); return shots[i]; }

// ---------- окно модуля ----------
const num = (label, path, v, st, auto) => `<div class="num"><span>${label}</span><div><button data-a="step:${path}:${-st}" aria-label="${label}: меньше">−</button><input id="n-${path.replace(/\W/g, '-')}" data-n="${path}" inputmode="numeric" value="${v}" aria-label="${label}"><button data-a="step:${path}:${st}" aria-label="${label}: больше">+</button></div></div>`;
const item = () => (S.cols[col] || [])[on];
function details(it, i) {
  const k = KIND[it.k], pr = i > 0 && it.k === 'dry' && S.cols[col][i - 1].k === 'wash'; let h = '';
  if (k.free) h += `<div class="nums">${num('Ширина', 'i.w', it.w, 5)}${num('Высота', 'i.h', it.h, 5)}${num('Глубина', 'i.d', it.d, 10)}</div><small>Размеры из паспорта машины, глубина вместе с дверцей.</small>`;
  if (pr) h += `<div class="seg"><span>Как стоит</span><div class="row"><button data-a="own:0" aria-pressed="${!it.own}">На стиральной</button><button data-a="own:1" aria-pressed="${!!it.own}">На своей полке</button></div></div>`;
  if (k.built) h += `<div class="nums">${num('Ниша, высота', 'i.h', it.h, 5)}</div>`;
  if (it.k === 'shelves' || it.k === 'drawers') h += `<div class="nums">${num(it.k === 'shelves' ? 'Полок' : 'Ящиков', 'i.n', it.n, 1)}</div>`;
  if (k.free || k.built) { const key = it.k; h += `<div class="seg"><span>Чья техника</span><div class="row"><button data-a="sell:${key}:0" aria-pressed="${S.sell[key] == null}">Клиента</button><button data-a="sell:${key}:1" aria-pressed="${S.sell[key] != null}">Продаём мы</button></div></div>${S.sell[key] != null ? `<label class="pr"><span>Цена для клиента, ₴</span><input class="pin ${+S.sell[key] ? '' : 'no'}" id="sell-${key}" data-sell="${key}" inputmode="numeric" placeholder="!" value="${+S.sell[key] || ''}"></label>` : ''}`; }
  return h;
}
function render() {
  col = Math.min(col, S.cols.length - 1); if (on >= S.cols[col].length) on = -1; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  M = build(S); const { e, gaps } = money(M), it = S.cols[col], own = [...new Set(S.cols.flat().map(i => i.k))].filter(k => S.sell[k] != null), cnt = k => S.cols.flat().filter(i => i.k === k).length;
  const sellSum = own.reduce((a, k) => a + (+S.sell[k] || 0) * cnt(k), 0), noSell = own.some(k => !+S.sell[k]), foc = document.activeElement && document.activeElement.id, win = $('#win'), top = win.scrollTop;
  $('#total').textContent = uah(e.total + sellSum); $('#total').style.color = gaps.length || noSell ? 'var(--warn)' : ''; $('#sub').textContent = `${nf(e.parts.reduce((a, p) => a + p.quantity, 0))} дет. · ${gaps.length + (noSell ? 1 : 0) ? 'не все цены вписаны' : 'с наценкой ' + O.markupPercent + '%'}`;
  $('#bfront').setAttribute('aria-pressed', view === 'front'); $('#biso').setAttribute('aria-pressed', view === 'iso'); $('#undo').disabled = !past.length;
  const mach = S.cols.flat().some(i => KIND[i.k].free), rows = it.map((x, i) => [x, i]).reverse();
  win.innerHTML = `<div class="wh"><h2>${E((PRE.find(q => q[0] === S.pre) || [0, 'Свой модуль'])[1])}</h2></div>
    <div class="tools"><button data-a="open" aria-pressed="${opened}">${sv(ICON.empty, 32)}Открыть модуль</button><button class="tech" data-a="menu" id="tech" aria-expanded="${menu}">Техника +</button><button disabled>Кромка в 3D</button><button disabled>Присадка</button></div>
    ${menu ? `<div class="menu" id="menu">${MENU.map(([k, n, d, no]) => `<button data-a="put:${k}" ${no ? 'disabled' : ''}>${sv(ICON[k], 32)}<span><b>${n}</b><small>${d}</small></span></button>`).join('')}</div>` : ''}
    ${said ? `<p class="said" role="status">${said}</p>` : ''}
    <h2>Готовые варианты</h2><div class="pre">${PRE.map(([k, n], i) => `<button data-a="pre:${i}" aria-pressed="${S.pre === k}"><img alt="" src="${shot(i)}">${n}</button>`).join('')}</div>
    <h2>Что внутри</h2><div class="row tabs">${S.cols.length > 1 ? S.cols.map((_, i) => `<button data-a="col:${i}" aria-pressed="${i === col}">Секция ${i + 1}</button>`).join('') : ''}${S.cols.length < 3 ? '<button data-a="addcol">+ Секция рядом</button>' : ''}${S.cols.length > 1 ? `<button data-a="delcol">Убрать секцию ${col + 1}</button>` : ''}</div>
    <div class="stack">${rows.map(([x, i]) => `<div class="it ${i === on ? 'on' : ''}"><div class="ih"><button class="nm" data-a="pick:${i}" aria-expanded="${i === on}">${sv(ICON[x.k], 32)}<span><b>${KIND[x.k].n}</b><small>${KIND[x.k].free ? `${x.w} × ${x.h} × ${x.d}` : `${x.n != null ? x.n + ' шт., ' : ''}высота ${nf(M.zones[col][i])} мм`}</small></span></button><button data-a="mv:${i}:1" aria-label="Выше" ${i === it.length - 1 ? 'disabled' : ''}>${sv(UP)}</button><button data-a="mv:${i}:-1" aria-label="Ниже" ${i ? '' : 'disabled'}>${sv(DN)}</button><button data-a="rm:${i}" aria-label="Убрать" ${it.length < 2 ? 'disabled' : ''}>${sv(DEL)}</button></div>${i === on && x.k !== 'empty' ? `<div class="ib">${details(x, i)}</div>` : ''}</div>`).join('')}<div class="floor">${KIND[it[0].k].free ? 'Пол: машина стоит на нём, дна у шкафа нет' : 'Дно шкафа на цоколе'}</div></div>
    <div class="row add"><button data-a="put:shelves">+ Полки</button><button data-a="put:drawers">+ Ящики</button></div>
    <h2>Размеры шкафа</h2><div class="nums">${num('Ширина', 's.W', M.W, 10)}${num('Высота', 's.H', M.H, 10)}${num('Глубина', 's.D', M.D, 10)}</div>
    <div class="auto">${S.W || S.D ? `<button data-a="auto">Под технику: ${nf(M.autoW)} × ${nf(M.autoD)}</button>` : '<span class="mute">Ширина и глубина подобраны под технику.</span>'}</div>
    ${mach ? `<div class="nums" style="margin-top:10px">${num('Зазор сбоку', 's.side', S.side, 5)}${num('За машиной', 's.rear', S.rear, 10)}${num('Цоколь', 's.plinth', S.plinth, 10)}</div>
    <h2>Двери перед машинами</h2><div class="row">${[[2, 'Две створки'], [1, 'Одна'], [0, 'Без дверей']].map(([v, n]) => `<button data-a="doors:${v}" aria-pressed="${S.doors === v}">${n}</button>`).join('')}</div>` : ''}
    <h2>Проверка</h2><ul class="chk">${M.notes.map(n => `<li class="${n[0]}">${E(n[1])}</li>`).join('') || '<li>Замечаний нет.</li>'}</ul>
    <h2>Цена</h2><div class="pr"><span>Шкаф с наценкой ${O.markupPercent}%</span><output>${uah(e.total)}</output>${own.map(k => `<span>${KIND[k].n}${cnt(k) > 1 ? ' × ' + cnt(k) : ''}</span><output>${+S.sell[k] ? uah(S.sell[k] * cnt(k)) : '!'}</output>`).join('')}${gaps.map(h => `<label for="g-${E(h.name)}">${E(h.name)}, ${nf(h.quantity)} шт.</label><input class="pin no" id="g-${E(h.name)}" data-price="${E(h.name)}" inputmode="numeric" placeholder="!">`).join('')}</div>
    ${Object.keys(S.prices).length ? `<div class="pr" style="margin-top:8px">${Object.entries(S.prices).filter(([n]) => M.hw.some(h => h.name === n)).map(([n, v]) => `<label for="g-${E(n)}">${E(n)}</label><input class="pin" id="g-${E(n)}" data-price="${E(n)}" inputmode="numeric" value="${+v || ''}">`).join('')}</div>` : ''}
    <details ${win.querySelector('details') && win.querySelector('details').open ? 'open' : ''}><summary>Детали в раскрой</summary><table>${M.P.map(p => `<tr><td>${E(p.name)}<td>${nf(p.length)} × ${nf(p.width)}<td>${p.quantity} шт.</tr>`).join('')}</table></details>`;
  win.scrollTop = top; if (foc && document.getElementById(foc)) document.getElementById(foc).focus({ preventScroll: true }); draw();
}
const MENU = [['wash', 'Стиральная', '600 × 850 × 650'], ['dry', 'Сушильная', '600 × 850 × 650'], ['pair', 'Стиральная и сушка', 'сразу в колонну'], ['oven', 'Духовка', 'ниша 590 мм'], ['mw', 'СВЧ-печь', 'ниша 380 мм'], ['fridge', 'Холодильник', 'встроенный, ниша 1775 мм'],
  ['dish', 'Посудомойка', 'только в нижнюю тумбу', 1], ['hob', 'Варочная', 'только на нижнюю тумбу', 1], ['hood', 'Вытяжка', 'только в верхний модуль', 1], ['own', 'Свой прибор', 'по габаритам']];
const sheet = (h, b) => { const v = $('#veil'); v.hidden = false; v.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${h}"><header><h2>${h}</h2><button data-a="close">Закрыть</button></header>${b}</div>`; v.querySelector('button').focus(); };
const put = k => { const was = M, cost = money(M).e.total; menu = false; past.push(copy(S)); const c = S.cols[col], add = (q, at) => { at = at < 0 ? c.length : at; c.splice(at, 0, mk(q)); on = at; }, at = q => c.findIndex(i => i.k === q); S.pre = '';
  if (k === 'pair' || k === 'wash') add('wash', 0); if (k === 'pair' || k === 'dry') add('dry', at('wash') + 1); if (k === 'fridge' || k === 'own') add(k, k === 'own' ? c.findIndex(i => KIND[i.k].flex) : 0);
  if (k === 'shelves' || k === 'drawers') add(k, k === 'drawers' && !KIND[c[0].k].free ? 0 : c.length);
  // Духовка встаёт на удобную высоту: полки под ней и над ней, микроволновка сразу над духовкой.
  if (k === 'oven' || k === 'mw') { const o = at('oven'), fl = c.map((q, i) => KIND[q.k].flex ? i : -1).filter(i => i >= 0); if (k === 'mw' && o >= 0) add(k, o + 1); else if (at('drawers') === 0) add(k, 1); else if (fl.length === 1 && fl[0] === 0) { c.push(mk('shelves')); add(k, 1); } else add(k, fl.length ? fl[fl.length - 1] : -1); }
  const z = build(S).zones[col]; c.forEach((q, i) => { if (q.k === 'shelves' && k !== 'shelves') q.n = Math.max(1, Math.min(q.n, Math.floor(z[i] / 280))); });
  const m = build(S), d = money(m).e.total - cost, sz = [['ширина', was.W, m.W], ['глубина', was.D, m.D]].filter(q => q[1] !== q[2]).map(q => `${q[0]} ${nf(q[1])} → ${nf(q[2])}`).join(', '); if (KIND[k] && !KIND[k].flex || k === 'pair') said = `Добавлено. ${sz ? `Шкаф подогнан: ${sz} мм. ` : 'Размер шкафа не изменился. '}Цена шкафа ${uah(cost)} → ${uah(cost + d)}${money(m).gaps.length ? ', пока без позиций с «!»' : ''}. Плиты считаются целыми листами.`; render(); };
const setN = (p, v) => { const [a, k] = p.split('.'), max = { n: 8, side: 100, rear: 200, plinth: 200, h: 1200, w: 900, d: 900 }[k] || 3000, min = { n: 1, side: 0, rear: 0, plinth: 60, W: 300, H: 700, D: 300 }[k] ?? 100; v = Math.max(min, Math.min(max, Math.round(v) || min)); if (a === 'i') item()[k] = v; else S[k] = v; };
const getN = p => { const [a, k] = p.split('.'); return a === 'i' ? item()[k] : k === 'W' ? M.W : k === 'D' ? M.D : S[k]; };
const A = {
  pre: i => change(() => { S = { ...copy(base), ...copy(PRE[i][2]), pre: PRE[i][0], prices: S.prices, sell: S.sell }; col = 0; on = 0; }), col: i => { col = +i; on = -1; render(); },
  addcol: () => change(() => { S.cols.push([mk('shelves', { n: 4 })]); S.W = 0; S.pre = ''; col = S.cols.length - 1; on = 0; }), delcol: () => change(() => { S.cols.splice(col, 1); S.W = 0; S.pre = ''; col = 0; on = -1; }),
  pick: i => { on = +i === on ? -1 : +i; render(); }, mv: (i, d) => change(() => { const c = S.cols[col], a = +i, b = a + +d; [c[a], c[b]] = [c[b], c[a]]; on = b; S.pre = ''; }), rm: i => change(() => { S.cols[col].splice(+i, 1); on = -1; S.pre = ''; }),
  put: k => put(k), menu: () => { menu = !menu; said = ''; render(); }, step: (p, d) => change(() => setN(p, getN(p) + +d)), own: v => change(() => { item().own = v === '1'; S.pre = ''; }), sell: (k, v) => change(() => { if (v === '1') S.sell[k] ??= 0; else delete S.sell[k]; }),
  auto: () => change(() => { S.W = 0; S.D = 0; }), doors: v => change(() => { S.doors = +v; }), open: () => { opened = !opened; render(); }, front: () => { view = 'front'; render(); }, iso: () => { view = 'iso'; render(); },
  undo: () => { said = ''; if (past.length) { S = past.pop(); on = -1; render(); } }, close: () => { $('#veil').hidden = true; },
  notes: () => sheet('Мысли', `<h3>«Техника +» вместо «Открыть все»</h3><p>Кнопка стоит в окне модуля, меню раскрывается под ней. Что в этот модуль не ставится, видно серым и с причиной. «Открыть модуль» остаётся. «Открыть все» относится ко всей кухне, а не к модулю, поэтому её место справа, рядом с «Без фасадов».</p><h3>Техника становится частью наполнения</h3><p>Сейчас в приложении есть два готовых пенала: под духовку и под холодильник. Вместо нового пенала под каждый прибор любой модуль собирается снизу вверх из техники, полок и ящиков. Стиральная с сушкой, духовка с микроволновкой и хозшкаф получаются одним способом.</p>
    <h3>Размеры считаются от машины</h3><p>Обычный пенал 600 × 560 под стиральную не подходит: сама машина 600 в ширину и до 650 в глубину с дверцей. С зазорами выходит шкаф около 680 × 700. Приложение ставит это само и предупреждает, если размер уменьшили.</p>
    <h3>Стиральная стоит на полу</h3><p>Дна под ней нет, цоколь съёмный, чтобы добраться до фильтра. Поэтому вибрация не идёт в корпус. На другое место в списке её поставить можно, но проверка покажет ошибку.</p>
    <h3>Сушка сверху, два способа</h3><p>На стиральной: нужен комплект той же марки, Bosch разрешает только свои машины одинаковой ширины и глубины. На своей полке: марки любые, полка из двух плит. Усиление полки и крепёж нужно проверить с Виталием.</p>
    <h3>Воздух и подключение</h3><p>За машинами нет задней стенки, сверху и снизу есть проход для воздуха. Розетки, вода и слив ставятся сбоку, чтобы вилку можно было достать. Точки сразу попадают в «Замер».</p>
    <h3>Техника в цене</h3><p>По умолчанию техника клиента, в КП это написано прямо. Если продаём мы, она идёт отдельной строкой без наценки на мебель, а пустая цена горит красным.</p>
    <h3>Откуда размеры</h3><p>Bosch WTH85204UA: 598 × 842 мм, глубина 665 с дверцей. Fisher & Paykel: ниша от 622 × 688 мм, по 10 мм с боков. Samsung DV16DG8600: по 20 мм с боков, сверху и сзади. LG для колонны WashTower просит больше: 50 мм с боков и 100 сзади. Поэтому зазоры можно менять, а точные числа берутся из паспорта.</p>`)
};
document.addEventListener('click', e => { if (e.target.id === 'veil') return A.close(); const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const [a, ...r] = b.dataset.a.split(':'); A[a](...r); });
document.addEventListener('change', e => { const d = e.target.dataset, v = parseInt(e.target.value.replace(/\D/g, '')) || 0; if (d.n) change(() => setN(d.n, v)); if (d.price) change(() => { if (v) S.prices[d.price] = v; else delete S.prices[d.price]; }); if (d.sell) change(() => { S.sell[d.sell] = v; }); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { A.close(); if (menu) A.menu(); } if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
{ const c = $('#c'); let p = null, z = null; c.onpointerdown = e => { p = z = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); }; c.onpointercancel = () => { p = null; };
  c.onpointermove = e => { if (!p || Math.hypot(e.clientX - z[0], e.clientY - z[1]) < 6) return; if (view === 'front') { view = 'iso'; orbit = { yaw: 0, pitch: .05 }; $('#bfront').setAttribute('aria-pressed', false); $('#biso').setAttribute('aria-pressed', true); } orbit = { yaw: Math.max(-1.2, Math.min(1.2, orbit.yaw + (e.clientX - p[0]) * .008)), pitch: Math.max(.02, Math.min(1.1, orbit.pitch + (e.clientY - p[1]) * .008)) }; p = [e.clientX, e.clientY]; draw(); };
  c.onpointerup = e => { p = null; if (Math.hypot(e.clientX - z[0], e.clientY - z[1]) > 6) return; const b = c.getBoundingClientRect(), h = [...faces].reverse().find(f => /^\d+:\d+/.test(f.b.productId || '') && inPoly(e.clientX - b.left, e.clientY - b.top, f.pts)); if (h) { [col, on] = h.b.productId.split(':').map(Number); render(); const o = $('.it.on'); if (o) o.scrollIntoView({ block: 'nearest' }); } }; }
const ro = new ResizeObserver(() => M && draw()); ro.observe($('#c'));
render();
