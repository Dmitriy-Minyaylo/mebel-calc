// Стена с рейками: точный зазор, основа, подсветка, тумбы на рейках
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Uk = require('../uk.js');
const one = (q = {}, s = {}) => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.DEFAULT_LAYOUT, noTop: true }; const p = Core.templateProduct(o, 'wardrobe');
  Object.assign(p.params, { width: 1800, height: 2600, shelves: 0, doors: 0, drawers: 0, plinthHeight: 0, slats: { w: 30, gap: 20, t: 20, from: 'ready', ...s } }, q); p.name = 'Стена с рейками'; o.products = [p]; return { o, p, b: () => Core.buildTemplate(p.params, o, p.id) }; };
const hw = (e, k) => (e.hardware.find(h => h.kind === k) || {}).quantity || 0;

test('крайние рейки стоят ровно по краям при любых размерах', () => {
  for (const width of [600, 1000, 1815, 2600]) for (const w of [20, 30, 60]) for (const gap of [0, 10, 20, 50]) {
    const q = Core.slatPlan(one({ width }, { w, gap }).p.params, one().o); assert.equal(q.xs[0], 0); assert.ok(Math.abs(q.xs[q.n - 1] + w - width) < 1e-6); assert.ok(q.gap >= gap - 1e-9);
  }
  const q = Core.slatPlan(one().p.params, one().o); assert.equal(q.n, 36); assert.equal(q.meters, 93.6);
});
test('готовые рейки идут метрами, из плиты — в раскрой с кромкой', () => {
  const a = one(), e = Core.estimate(a.o); assert.equal(hw(e, 'slat'), 93.6); assert.equal(e.parts.length, 1);
  const it = Core.purchaseList(a.o, e).items.find(x => /^Рейка/.test(x.name)); assert.deepEqual([it.qty, it.unit, it.note], [93.6, 'м', '2600 мм × 36']);
  const c = one({}, { from: 'sheet' }), f = Core.estimate(c.o), d = f.parts.find(x => x.role === 'slat'); assert.equal(hw(f, 'slat'), 0); assert.deepEqual([d.length, d.width, d.quantity], [2600, 30, 36]); assert.ok(d.edges.l1 && d.edges.l2 && !d.edges.w1); assert.equal(f.cutting.unplaced.length, 0);
});
test('широкая основа делится под рейкой, кромка только снаружи; без основы рейки на стене', () => {
  for (const width of [2100, 2600, 4300, 6000]) { const x = one({ width }), b = x.b(), P = b.parts.filter(d => d.role === 'slatBase'), q = b.slats;
    assert.equal(P.reduce((a, d) => a + d.width, 0), width); assert.ok(P.every(d => d.width <= 2050)); P.slice(1).forEach(d => assert.ok(q.xs.some(s => d.geo[0].x > s && d.geo[0].x < s + q.w))); assert.ok(P[0].edges.l1 && !P[0].edges.l2 && P[P.length - 1].edges.l2); }
  const x = one({ bodyMaterialID: null }); assert.equal(x.b().parts.length, 0); assert.equal(Core.scene(x.o).modules[0].W, 1800); assert.equal(hw(Core.estimate(x.o), 'slat'), 93.6);
});
test('лента метрами, блок питания один на комнату на каждые 5 м', () => {
  const { o, p } = one({}, { top: true }); assert.deepEqual([hw(Core.estimate(o), 'led'), hw(Core.estimate(o), 'ledPower')], [1.8, 1]);
  p.params.slats.bottom = true; Core.hangUnit(o, p); let e = Core.estimate(o); assert.equal(e.hardware.filter(h => h.kind === 'ledPower')[0].quantity, 2);
  assert.ok(Math.abs(e.hardware.filter(h => h.kind === 'led').reduce((a, h) => a + h.quantity, 0) - 5.28) < 1e-6);
  const r = Core.templateProduct(o, 'wardrobe'); Object.assign(r.params, { width: 480, height: 2400, doors: 0, shelves: 4, ledShelves: true }); assert.equal(Core.buildTemplate(r.params, o, r.id).extras.filter(x => x.role === 'led').length, 5);
  r.params.doors = 1; assert.equal(Core.buildTemplate(r.params, o, r.id).extras.filter(x => x.role === 'led').length, 0);
});
test('тумбы висят по центру реек, перед ними и не занимают верхний ряд', () => {
  const { o, p } = one({}, { tv: 65 }), u = Core.hangUnit(o, p), sc = Core.scene(o), m = sc.modules.filter(x => x.on), D = sc.modules[0].D;
  assert.equal(m.length, 3); assert.equal(m[0].ox - 0, 1800 - m[2].ox - m[2].W); assert.equal(m[0].oy, 280); assert.equal(sc.upperWidth, 0);
  assert.ok(sc.items.filter(b => b.productId === u.id && b.role !== 'back').every(b => b.z >= D)); assert.deepEqual(Core.layoutWarnings(o), []);
  assert.ok(!Core.scene(o).decor.some(b => b.role === 'glow')); assert.ok(Core.scene(o, { glow: true }).decor.some(b => b.role === 'glow'));
  u.params.onY = 700; assert.ok(Core.layoutWarnings(o).some(t => /телевизор заходит/.test(t)));
  u.params.onY = 280; p.params.width = 1200; assert.ok(Core.layoutWarnings(o).some(t => /шире самих реек/.test(t))); Core.fitHung(o); assert.ok(u.params.width * 3 <= 1200);
  o.products = [u]; assert.equal(Core.scene(o).modules[0].on, undefined);
});
test('рейки тянутся при подгонке под стену, телевизор остаётся у клиента', () => {
  const { o, p } = one({}, { tv: 65 }); o.layout.wallLength = 2000; Core.fitApply(o, Core.fitRow(o, 0, false, 0)); assert.equal(p.params.width, 2000);
  assert.deepEqual(Core.purchaseList(o).client, ['Телевизор']); assert.ok(!Core.checkOrder(o).some(q => /паспорт/.test(q.text)));
});
test('украинский: рейки и подсветка', () => {
  assert.equal(Uk.name('Стена с рейками'), 'Стіна з рейками'); assert.equal(Uk.name('Ниши с подсветкой'), 'Ніші з підсвіткою'); assert.equal(Uk.name(Core.HW.ledPower), 'Блок живлення для підсвітки');
});
