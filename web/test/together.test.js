// Новое от 31.12 вместе: окно, батарея, остров, рейки, скос, «Было и стало», планировщик.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Changes = require('../changes.js'), Planner = require('../planner.js');
const copy = x => JSON.parse(JSON.stringify(x));
const add = (o, kind, q, extra) => { const p = Core.templateProduct(o, kind); Object.assign(p.params, q); Object.assign(p, extra); o.products.push(p); return p; };
function kitchen() {
  const o = Core.newOrder(); o.products = []; o.layout = { ...Core.layoutOf(o), wallLength: 3600, roomDepth: 4200 };
  for (let i = 0; i < 6; i++) add(o, 'baseCabinet', { width: 600 }, { name: 'Тумба ' + i });
  for (let i = 0; i < 4; i++) add(o, 'wallCabinet', { width: 600 }, { name: 'Верхний ' + i });
  return o;
}
const slats = o => add(o, 'wardrobe', { width: 1800, height: 2400, shelves: 0, doors: 0, drawers: 0, plinthHeight: 0, slats: { w: 30, gap: 20, t: 20, from: 'ready', top: true, tv: 55, tvY: 1200 } }, { name: 'Рейки' });

test('тумбы на рейках не считаются верхними у окна', () => {
  const o = Core.newOrder(); o.products = []; o.layout = { ...Core.layoutOf(o), wallLength: 4000 };
  const s = slats(o), u = Core.hangUnit(o, s); u.quantity = 2; u.params.width = 600;
  add(o, 'wallCabinet', { width: 600 }, { name: 'Верхний' });
  o.layout.openings = [{ id: 'w', kind: 'window', wall: 1, x: 2500, y: 900, w: 800, h: 1400 }];
  Core.fitUppers(o, 0);
  const t = o.products.find(p => p.id === u.id);
  assert.ok(t && t.params.on && t.quantity === 2 && t.params.width === 600);
  assert.ok(Core.hangOf(o.products).has(t));
  assert.ok(Core.scene(o).modules.filter(m => m.on).every(m => m.ox >= 0 && m.ox + m.W <= 1801));
});

test('на остров не ставятся рейки, скос и верхние', () => {
  const o = kitchen(), s = slats(o), sl = add(o, 'wardrobe', { width: 1200, height: 2400, slope: {} });
  assert.equal(Core.canIsland(s), false); assert.equal(Core.canIsland(sl), !Core.isSlope(sl.params));
  assert.equal(Core.canIsland(o.products[0]), true); assert.equal(Core.canIsland(o.products[6]), false);
});

test('тумба на рейках мешает проходу у острова', () => {
  const o = Core.newOrder(); o.products = []; o.layout = { ...Core.layoutOf(o), wallLength: 3600, roomDepth: 4200 };
  const s = slats(o); Core.hangUnit(o, s);
  const r = Core.floorRects(o).find(q => q.name === 'Тумба под ТВ');
  assert.ok(r && !r.up && r.y1 >= 400 + 36);
});

test('«Было и стало» видит остров, окно и батарею, правки сходятся до гривны', () => {
  const o = kitchen(); o.agreed = Changes.agree(o); const was = Core.estimate(o).total;
  o.layout.openings = [{ id: 'w', kind: 'window', wall: 1, x: 1200, y: 900, w: 1200, h: 1400 }, { id: 'r', kind: 'rad', wall: 1, x: 1300, y: 120, w: 1000, h: 500, d: 100 }];
  Core.heatSync(o); Core.fitUppers(o, 0); Core.addIsland(o);
  assert.ok(o.products.some(p => p.params.heat));
  const L = {}, all = Changes.list(o, o.agreed, L), p = Changes.price(o, o.agreed, L);
  assert.match(all.find(c => c.id.startsWith('lay')).sub, /окна и батареи/);
  assert.match(all.find(c => c.id.startsWith('lay')).sub, /остров/);
  assert.ok(!all.some(c => c.sub === 'детали'));
  assert.ok(Math.abs(p.items.reduce((a, c) => a + c.delta, 0) + p.rest - p.diff) < 0.01);
  const back = Changes.state(o, o.agreed, all, new Set(all.map(c => c.id)));
  assert.equal(Core.estimate(back).total, was);
  assert.ok(!back.products.some(q => q.params.heat || q.wall === 3));
});

test('оплаты и траты не попадают в согласованный вариант и не считаются правкой', () => {
  const o = kitchen(), e = Core.estimate(o); Planner.receive(o, 'pre', 10000); Planner.spend(o, 'mat', 500);
  o.agreed = Changes.agree(o); const d = JSON.parse(o.agreed.data); assert.ok(!d.pay && !d.costs && !d.crm && !d.schedule);
  Planner.receive(o, 'mid', 5000); assert.equal(Changes.list(o, o.agreed).length, 0);
  assert.equal(Planner.payments(o, e.total).got, 15000);
  const s = Changes.state(o, o.agreed, [], new Set()); assert.equal(Planner.payments(s, e.total).got, 15000);
});

test('старый заказ без нового считается по-прежнему', () => {
  const o = kitchen(), t = Core.estimate(o).total, q = copy(o); Core.heatSync(q); assert.equal(Core.estimate(q).total, t); assert.deepEqual(Core.placeIssues(q), []);
});
