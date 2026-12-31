const test = require('node:test');
const assert = require('node:assert');
const Core = require('../core.js');

const order = () => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.layoutOf(o), wallLength: 3000, wallHeight: 2700, noTop: true, points: [] }; return o; };
const attic = (o, slope = {}, x = {}) => { const p = Core.templateProduct(o, 'wardrobe'); p.name = 'Под скос';
  Object.assign(p.params, { width: 2400, height: 2360, depth: 580, doors: 4, shelves: 0, plinthHeight: 70, slope: { low: 1060, side: 'left', gap: 40, front: 'slope', ...slope } }, x); o.products.push(p); return p; };
const near = (a, b, d = 0.6) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`);
const by = (b, re) => b.parts.filter(d => re.test(d.name));

test('двери косые: размеры сторон идут по линии скоса и повторяют друг друга на стыках', () => {
  const o = order(), p = attic(o), b = Core.buildTemplate(p.params, o, p.id), D = by(b, /^Дверь/);
  assert.equal(D.length, 4); near(b.slope.ang, 28.44, 0.02);
  D.forEach(d => { const s = b.slope, x = d.geo[0].x; near(d.skew.l, s.line(x) - 2 - 72, 1); near(d.skew.r, s.line(x + d.width) - 74, 1); assert.equal(d.length, Math.max(d.skew.l, d.skew.r)); assert.equal(d.quantity, 1); });
  assert.match(D[0].name, /^Дверь 1, скос \d+ \/ \d+$/);
  assert.ok(D[0].skew.r < D[1].skew.l && D[1].skew.l - D[0].skew.r < 5);
});
test('корпус: детали не выходят за скос, крыша лежит между стойками', () => {
  for (const side of ['left', 'right']) { const o = order(), p = attic(o, { side }), b = Core.buildTemplate(p.params, o, p.id), s = b.slope;
    for (const d of b.parts) for (const g of d.geo) for (const [i, x] of [[2, g.x], [3, g.x + g.dx]]) assert.ok(g.y + (g.sk ? g.sk[i] : g.dy) <= s.line(x) + 0.01, `${side} ${d.name}`);
    for (const x of b.extras) assert.ok(x.y + x.dy < Math.min(s.line(x.x), s.line(x.x + x.dx)) - 16);
    const v = by(b, /^(Боковина|Стойка)/); assert.equal(v.length, 5); assert.ok(v.every(d => d.bevel)); assert.equal(Math.max(...v.map(d => d.length)), 2360);
    const caps = by(b, /^Крыша/); assert.equal(caps.reduce((a, d) => a + d.quantity, 0), 4); caps.forEach(d => { near(d.bevel.face, d.geo[0].dx / Math.cos(s.a), 0.01); assert.ok(d.length > d.bevel.face); });
  }
});
test('петли по умолчанию на высокой стороне; на низкой дверь упирается в скос, в нише нет', () => {
  const o = order(), p = attic(o), stop = () => Core.buildTemplate(p.params, o, p.id).slope.secs.map(q => q.stop);
  assert.deepEqual(Core.hingeSides(p.params, 4), [false, false, false, false]); assert.deepEqual(stop(), [0, 0, 0, 0]); assert.deepEqual(Core.slopeWarnings(p, o), []);
  p.params.slope.hinge = 'lo'; assert.deepEqual(Core.hingeSides(p.params, 4), [true, true, true, true]);
  // Подъём скоса на ширину двери 597 мм: 1300 × 597 / 2400 ≈ 323 мм, места 42 мм.
  stop().forEach(a => near(a, Math.acos(1 - 42 / (1300 * 597 / 2400)) * 180 / Math.PI, 0.5)); assert.match(Core.slopeWarnings(p, o)[0], /двери 1, 2, 3, 4 упрутся в скос, открывшись на 29°/);
  assert.ok(Core.checkOrder(o).some(q => q.level === 'warn' && /упрутся в скос/.test(q.text)));
  p.params.slope.front = 'flat'; assert.deepEqual(stop(), [0, 0, 0, 0]);
  p.params.slope.front = 'slope'; delete p.params.slope.hinge; p.params.hinges = ['r', 'l', 'r', 'r']; assert.deepEqual(stop().map(a => a > 0), [false, true, false, false]); assert.match(Core.slopeWarnings(p, o)[0], /дверь 2 упрётся/);
  delete p.params.hinges; p.params.slope.side = 'right'; assert.deepEqual(Core.hingeSides(p.params, 4), [true, true, true, true]); assert.deepEqual(stop(), [0, 0, 0, 0]);
});
test('стена над скосом в цену не входит', () => { const o = order(); attic(o); assert.deepEqual(Core.estimate(o).kitchen, []); assert.ok(Core.scene(o).decor.some(b => b.role === 'slope')); });
test('зеркальный шкаф: те же детали и та же цена', () => {
  const sum = side => { const o = order(); attic(o, { side }); o.materials.forEach(m => { m.pricePerSheet = 2000; }); o.edgeBands.forEach(b => { b.pricePerMeter = 10; }); const e = Core.estimate(o); return [e.materials.map(m => m.sheets), e.edges.map(x => x.meters), e.hardware.map(h => h.quantity), e.total]; };
  const [a, b] = [sum('left'), sum('right')]; assert.deepEqual(a[0], b[0]); assert.deepEqual(a[2], b[2]); a[1].forEach((v, i) => near(v, b[1][i], 0.11)); near(a[3], b[3], 5); // остаток от деления на двери всегда справа
});
test('кромка косой двери считается по её сторонам, рез по скосу входит в метры реза', () => {
  const o = order(), p = attic(o), d = by(Core.buildTemplate(p.params, o, p.id), /^Дверь 1/)[0], id = p.params.facadeEdgeID, m = Core.edgeMeters(d)[id];
  near(m, (d.skew.l + d.skew.r + d.width + Math.hypot(d.width, d.skew.r - d.skew.l)) / 1000, 0.001);
  assert.ok(m < 2 * (d.length + d.width) / 1000);
});
test('петли стоят по высоте своей стороны двери и не выше неё, полки их не задевают', () => {
  for (const hinge of [undefined, 'lo']) for (const doors of [3, 4, 5]) { const o = order(), p = attic(o, { hinge, front: 'flat' }, { doors, width: doors * 590 }), b = Core.buildTemplate(p.params, o, p.id);
    b.drill.holes.filter(h => h.kind === 'cup').forEach(h => { const g = b.parts.find(d => d.id === h.partId).geo[0]; assert.ok(h.y < g.y + g.sk[hinge ? 2 : 3] - 40 && h.y > g.y + 40); });
    assert.deepEqual(Core.insideWarnings(p, o), []); assert.deepEqual(Core.sizeWarnings(p, o), []); }
});
test('ровный верх даёт обычный шкаф без уголков и косых деталей', () => {
  const o = order(), p = attic(o, { low: 2360 }), b = Core.buildTemplate(p.params, o, p.id);
  assert.ok(b.parts.every(d => !d.skew && !d.bevel && !/скос|наклон/i.test(d.name))); assert.ok(!b.hardware.some(h => h.kind === 'slopeCorner')); assert.ok(b.drill.counts.confirmat > 0);
});
test('уголки под крышу без цены видны как пропуск в смете', () => {
  const o = order(); attic(o); const e = Core.estimate(o); assert.equal(e.hardware.find(h => h.kind === 'slopeCorner').quantity, 16); assert.ok(Core.checkOrder(o, e).some(q => q.level === 'price' && /Уголок регулируемый/.test(q.text)));
});
test('правка длины двери сдвигает оба края, перевод в «Деталями» сохраняет форму', () => {
  const o = order(), p = attic(o), b0 = Core.buildTemplate(p.params, o, p.id), d = by(b0, /^Дверь 2/)[0], m = Core.manualize(b0.parts), man = { ...p, source: 'manual', parts: m, fromParams: p.params };
  const flat = l => l.map(g => [g.x, g.y, g.dx, g.dy, ...(g.sk || [])].map(Math.round)).sort().join('|'), all = b0.parts.flatMap(x => x.geo), got = m.flatMap(x => Core.partGeo(x, o));
  assert.equal(got.length, all.length); assert.equal(got.filter(g => g.sk).length, all.filter(g => g.sk).length);
  got.filter(g => g.sk).forEach(g => assert.ok(all.some(q => q.sk && Math.abs(q.x - g.x) < 1 && Math.abs(q.sk[3] - g.sk[3]) < 1)));
  void flat; assert.deepEqual(Core.estimate({ ...o, products: [man] }).edges.map(x => x.meters), Core.estimate(o).edges.map(x => x.meters));
  p.params.over = { [d.id]: { role: 'door', length: d.length - 10 } }; const c = by(Core.buildTemplate(p.params, o, p.id), /^Дверь 2/)[0];
  near(c.skew.l, d.skew.l - 10); near(c.geo[0].sk[3], d.geo[0].sk[3] - 10); assert.match(c.name, new RegExp(`${c.skew.l} / ${c.skew.r}`));
});
test('подгонка под стену ширину шкафа под скос не меняет, выводы над скосом в детали не попадают', () => {
  const o = order(), p = attic(o); assert.equal(Core.canWiden(p), false); assert.equal(Core.stackWhy(p), 'шкаф под скос');
  o.layout.points = [{ id: 'a', kind: 'power', x: 100, y: 1600 }]; assert.equal(Core.pointHits(o).length, 0);
  o.layout.points = [{ id: 'a', kind: 'power', x: 300, y: 600 }]; assert.ok(Core.pointHits(o).length > 0);
});
test('в угловой комнате на второй стене скос поворачивается вместе со шкафом', () => {
  for (const start of ['left', 'right']) { const o = order(); Object.assign(o.layout, { corner: true, wall2Length: 3000, start }); const p = attic(o); p.wall = 2;
    const it = Core.scene(o).items.filter(b => b.role === 'door'); assert.ok(it.every(b => b.ska === 'z'));
    // Соседние двери по стене продолжают одну линию.
    const s = it.map(b => [b.z, b.sk[2], b.sk[3]]).sort((a, b) => a[0] - b[0]); for (let i = 1; i < s.length; i++) near(s[i][1], s[i - 1][2], 4); }
});
