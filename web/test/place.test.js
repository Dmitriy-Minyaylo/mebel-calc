const test = require('node:test');
const assert = require('node:assert');
const Core = require('../core.js');

const mk = (n = 6, up = 4, L = {}) => {
  const o = Core.newOrder(null, Core.defaultCatalog());
  o.layout = { ...Core.layoutOf(o), wallLength: 3600, ...L };
  const add = (k, w, p = {}) => { const m = Core.templateProduct(o, k); m.name = (k === 'wallCabinet' ? 'Верх ' : 'Низ ') + (o.products.length + 1); Object.assign(m.params, { width: w }, p); o.products.push(m); return m; };
  for (let i = 0; i < n; i++) add('baseCabinet', 600); for (let i = 0; i < up; i++) add('wallCabinet', 600);
  return Object.assign(o, { add });
};
const win = (x, w = 1200, q = {}) => ({ id: 'w1', kind: 'window', x, y: 900, w, h: 1400, ...q });
const uppers = o => Core.scene(Core.wallOrder(o, 1)).modules.filter(m => m.kind === 'wallCabinet').map(m => [Math.round(m.ox), Math.round(m.ox + m.W)]).sort((a, b) => a[0] - b[0]);
const free = (o, x, w, g = 60) => uppers(o).every(([a, b]) => b <= x - g + 1 || a >= x + w + g - 1);

test('верхние шкафы сами обходят окно, от левой и от правой стены', () => {
  for (const start of ['left', 'right']) {
    const o = mk(6, 3, { start }); const before = uppers(o); assert.ok(!free(o, 1200, 1200) );
    o.layout.openings = [win(1200)];
    assert.ok(free(o, 1200, 1200), JSON.stringify(uppers(o))); assert.notDeepStrictEqual(uppers(o), before);
  }
});

test('окно выше или ниже верхних их не двигает', () => {
  const o = mk(), a = uppers(o); o.layout.openings = [win(1200, 1200, { y: 100, h: 600 })]; assert.deepStrictEqual(uppers(o), a);
});

test('разложить верхние: обе стороны заняты до миллиметра, вытяжка не пропадает', () => {
  for (const start of ['left', 'right']) {
    const o = mk(6, 2, { start }); o.layout.openings = [win(1300)];
    Core.fitUppers(o, 0, 5);
    const u = uppers(o), sum = u.reduce((a, [x, y]) => a + y - x, 0);
    assert.ok(free(o, 1300, 1200)); assert.strictEqual(sum, 1240 + 1040 - 5);
    assert.ok(u.every(([a, b]) => b - a >= 250 && b - a <= 900)); assert.ok(u[0][0] >= 0 && u[u.length - 1][1] <= 3600);
    o.products.filter(p => Core.kindOf(p) === 'wallCabinet').forEach(p => assert.ok(p.params.width / p.params.doors <= 600));
  }
  const o = mk(6, 6); const h = o.products.find(p => Core.kindOf(p) === 'wallCabinet'); h.params.blind = 200; h.params.width = 700;
  o.layout.openings = [win(800, 2400)]; Core.fitUppers(o, 0, 0); assert.ok(o.products.includes(h)); assert.strictEqual(h.params.width, 700);
  // Повторное нажатие ничего не меняет.
  const o2 = mk(6, 3); o2.layout.openings = [win(1300)]; Core.fitUppers(o2, 0, 5); const a = uppers(o2); Core.fitUppers(o2, 0, 5); assert.deepStrictEqual(uppers(o2), a);
});

test('фартук под окном доходит до подоконника', () => {
  const o = mk(6, 3); o.layout.openings = [win(1200)];
  const ap = Core.scene(o).decor.filter(b => b.role === 'apron');
  assert.ok(ap.every(b => b.x + b.dx <= 1201 || b.x >= 2399 || b.y + b.dy <= 900));
  assert.strictEqual(Core.scene(o).decor.filter(b => b.role === 'window').length, 3);
});

test('подоконник ниже столешницы, шкаф на окне и окно за стеной попадают в проверку', () => {
  const o = mk(6, 0); o.layout.openings = [win(1200, 1200, { y: 800 })];
  const t = () => Core.placeIssues(o).map(q => q.text).join('|');
  assert.match(t(), /Подоконник на 58 мм ниже столешницы \(858\)/);
  o.layout.openings[0].y = 860; assert.doesNotMatch(t(), /ниже/);
  o.layout.openings[0].x = 3000; assert.match(t(), /выходит за стену на 600/);
  const b = mk(0, 0); b.add('wardrobe', 1000); b.layout.openings = [win(500)]; assert.match(Core.placeIssues(b)[0].text, /закрывает окно на 500 мм/);
  assert.ok(Core.checkOrder(b).some(q => q.go && q.go.panel === 'place'));
});

test('батарея: тумбы без задней стенки и короче внутри, решётка в смете, всё возвращается', () => {
  const o = mk(6, 0); o.products[2].params.drawers = 3; o.products[2].params.doors = 0; const was = JSON.stringify(o.products), sum0 = Core.estimate(o).parts.length;
  o.layout.openings = [{ id: 'r', kind: 'rad', x: 1300, y: 120, w: 1000, h: 500, d: 100 }];
  Core.heatSync(o);
  assert.deepStrictEqual(o.products.map(p => p.params.heat || 0), [0, 0, 150, 150, 0, 0]);
  const b = Core.buildTemplate(o.products[3].params, o), dr = Core.buildTemplate(o.products[2].params, o);
  assert.ok(!b.parts.some(d => d.role === 'back')); assert.ok(b.parts.filter(d => d.role === 'shelf' || d.role === 'bottom').every(d => d.geo.every(g => g.z >= 150)));
  assert.ok(dr.parts.some(d => d.name === 'Ящик: дно')); assert.match(dr.hardware.find(h => h.kind === 'drawerSlides').name, / 350 мм/);
  const k = Core.estimate(o).kitchen.find(q => q.key === 'grille'); assert.strictEqual(k.quantity, 1);
  assert.match(Core.placeIssues(o).map(q => q.text).join('|'), /подрежьте сзади боковины на 150 мм/);
  o.layout.openings = []; Core.heatSync(o); assert.strictEqual(JSON.stringify(o.products), was); assert.strictEqual(Core.estimate(o).parts.length, sum0);
});

test('остров: не мешает стене, входит в детали и метры, стоит в комнате', () => {
  const o = mk(6, 3, { roomDepth: 4000 }), wall = JSON.stringify(Core.scene(o).modules), e0 = Core.estimate(o), m0 = Core.runMeters(o);
  const q = Core.addIsland(o);
  assert.strictEqual(q.len, 1800); assert.strictEqual(q.seats, 3); assert.ok(q.gaps.every(g => g.ok), JSON.stringify(q.gaps));
  assert.strictEqual(JSON.stringify(Core.scene(o).modules), wall);
  assert.ok(!Core.layoutWarnings(o).some(t => /длиннее/.test(t)));
  const e = Core.estimate(o); assert.ok(e.parts.length > e0.parts.length); assert.ok(e.parts.some(p => p.partName === 'Спинка острова')); assert.ok(Core.runMeters(o) > m0 + 1.7);
  assert.ok(Math.abs(e.kitchen.find(k => k.key === 'countertop').auto - e0.kitchen.find(k => k.key === 'countertop').auto - 1.8) < 0.011);
  assert.strictEqual(e.kitchen.find(k => k.key === 'apron').auto, e0.kitchen.find(k => k.key === 'apron').auto);
  Core.dropIsland(o); assert.strictEqual(Core.estimate(o).total, e0.total);
});

test('остров: поворот оставляет детали в своём прямоугольнике, проходы считаются до ближайшего', () => {
  const o = mk(4, 0, { roomDepth: 5000, wallLength: 5000 }); o.add('wardrobe', 600, { depth: 580 }); Core.addIsland(o);
  for (let t = 0; t < 4; t++) {
    Object.assign(o.layout.island, { turn: t, x: 1000, y: 1700 }); const q = Core.islandInfo(o), ids = new Set(o.products.filter(Core.onIsland).map(p => p.id));
    const b = Core.scene(o).items.filter(i => ids.has(i.productId)); assert.ok(b.length);
    b.forEach(i => assert.ok(i.x >= q.x - 1 && i.x + i.dx <= q.x + q.w + 1 && i.z >= q.y - 1 && i.z + i.dz <= q.y + q.d + 1, `${t} ${i.name}`));
    assert.strictEqual(q.gaps.find(g => g.side === 'up').v, 1700 - 600); assert.strictEqual(q.gaps.find(g => g.side === 'left').v, 1000);
    assert.strictEqual(q.gaps.find(g => g.seat).side, ['down', 'left', 'up', 'right'][t]);
  }
  o.layout.island.turn = 0; o.layout.island.y = 1200; assert.ok(Core.placeIssues(o).some(x => /до тумб 600 мм, нужно от 900/.test(x.text)));
  o.layout.island.y = 400; assert.ok(Core.placeIssues(o).some(x => /заходит на/.test(x.text)));
  o.pass = { walk: 1200 }; o.layout.island.y = 1700; assert.ok(!Core.islandInfo(o).gaps[0].ok);
});

test('остров: длина меняет ширины, добавляет и убирает модули', () => {
  const o = mk(4, 0, { roomDepth: 5000, wallLength: 5000 }); Core.addIsland(o); const n = () => o.products.filter(Core.onIsland).length;
  for (const [l, k] of [[2000, 3], [3000, 4], [1200, 3], [900, 2]]) { Core.islandLen(o, l); assert.strictEqual(Core.islandInfo(o).len, l); assert.strictEqual(n(), k); assert.ok(o.products.filter(Core.onIsland).every(p => p.params.width >= 280 && p.params.width <= 800)); }
  assert.strictEqual(new Set(o.products.map(p => p.id)).size, o.products.length);
});

test('остров работает и с угловой кухней, без глубины комнаты проход сзади не выдумывается', () => {
  const c = mk(4, 2, { corner: true, wall2Length: 4000 }); c.products[3].wall = 2; Core.addIsland(c);
  assert.ok(Core.islandInfo(c).gaps.every(g => g.v > 0), JSON.stringify(Core.islandInfo(c).gaps)); assert.ok(Core.scene(c).modules2.length === 1);
  const o = mk(); Core.addIsland(o); assert.strictEqual(Core.islandInfo(o).gaps.find(g => g.side === 'down').v, null);
  assert.ok(Core.placeIssues(o).some(q => /глубина комнаты не вписана/.test(q.text)));
});
