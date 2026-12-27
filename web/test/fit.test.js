// Подгонка ряда под стену
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const make = (wall, ws, extra = {}) => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.layoutOf(o), wallLength: wall };
  o.products = ws.map((w, i) => { const p = Core.templateProduct(o, 'baseCabinet'); Object.assign(p, { name: 'Т' + i }); Object.assign(p.params, { width: w }, extra[i]); return p; }); return o; };
const widths = o => o.products.map(p => p.params.width), sum = a => a.reduce((x, y) => x + y, 0);
test('ряд растягивается ровно до стены, доли по ширине', () => {
  const o = make(2603, [800, 800, 800]), f = Core.fitRow(o, 0, false, 0); Core.fitApply(o, f);
  assert.equal(sum(widths(o)), 2603); assert.equal(f.left, 0); assert.ok(Math.max(...widths(o)) - Math.min(...widths(o)) <= 1);
  assert.equal(Core.fitRow(o, 0, false, 0).list.length, 0);
});
test('ряд сжимается, зазор у стены остаётся', () => {
  const o = make(2300, [800, 800, 800]); Core.fitApply(o, Core.fitRow(o, 0, false, 10)); assert.equal(sum(widths(o)), 2290);
});
test('техника и угловой модуль не меняются, пределы дверей держатся', () => {
  const o = make(3000, [600, 1000, 600], { 0: { appl: 'dish' }, 1: { blind: 500 }, 2: { doors: 1 } }), f = Core.fitRow(o, 0, false, 0); Core.fitApply(o, f);
  assert.deepEqual(widths(o).slice(0, 2), [600, 1000]); assert.ok(widths(o)[2] <= 604); assert.equal(f.left, 3000 - sum(widths(o))); assert.equal(f.fixed, 2);
  assert.equal(Core.sizeWarnings(o.products[2], o).length, 0);
});
test('мойка не уже 500, несколько одинаковых модулей', () => {
  const o = make(1500, [600, 600], { 0: { sink: true } }); o.products[1].quantity = 2; const f = Core.fitRow(o, 0, false, 0); Core.fitApply(o, f);
  assert.ok(widths(o)[0] >= 500); assert.equal(f.left, 1500 - widths(o)[0] - 2 * widths(o)[1]); assert.ok(f.left >= 0 && f.left <= 1);
});
test('стойки и полки внутри едут вместе с шириной', () => {
  const o = make(1100, [1000], { 0: { kind: 'wardrobe', height: 2200, inner: { partitions: [{ x: 492 }], shelves: [{ x: 250, y: 900 }, { x: 750, y: 900 }], rods: [] } } }); Core.fitApply(o, Core.fitRow(o, 0, false, 0));
  const p = o.products[0].params; assert.equal(p.width, 1100); assert.equal(p.inner.partitions[0].x, 541); assert.equal(p.inner.shelves[1].x, 825);
});
test('вторая стена угла считается от угла', () => {
  const o = make(3000, [600, 600, 600]); o.layout.corner = true; o.layout.wall2Length = 2000; o.products[1].wall = o.products[2].wall = 2;
  const f = Core.fitRow(o, 2, false, 0); Core.fitApply(o, f); assert.equal(o.products[0].params.width, 600); assert.equal(o.products[1].params.width + o.products[2].params.width, 2000 - o.layout.baseDepth - 40);
});
test('вся стена: верх едет по швам низа, не залезает на пенал', () => {
  for (const wall of [2700, 3000, 3200, 3600]) {
    const o = make(3000, [800, 800, 600]), up = [800, 800].map(w => { const p = Core.templateProduct(o, 'wallCabinet'); p.params.width = w; return p; }), tall = Core.templateProduct(o, 'wardrobe'); tall.params.width = 600; tall.params.height = 2200; o.products[2] = tall; o.products.push(...up);
    o.layout.wallLength = 2200; const r = Core.fitWall(o, 0, 5, wall), w = widths(o); assert.equal(w[3], w[0]); assert.equal(w[4], w[1]); assert.equal(w[0] + w[1] + w[2] + r.left, wall - 5);
    assert.equal(Core.layoutIssues(o).filter(q => q.kind === 'wall').length, 0);
  }
});
test('деталь не становится больше листа', () => { const o = make(3400, [2600], { 0: { kind: 'wardrobe', height: 2200, doors: 3, doorType: 'sliding', shelves: 0, inner: { partitions: [{ x: 860 }, { x: 1720 }], shelves: [], rods: [] } } }), f = Core.fitRow(o, 0, false, 0); Core.fitApply(o, f); assert.ok(f.left > 0); assert.equal(Core.estimate(o).cutting.unplaced.length, 0); });
const closet = (wall, w, q) => { const o = make(wall, [w], { 0: { kind: 'wardrobe', height: 2200, depth: 600, plinthHeight: 70, ...q } }); const f = Core.fitRow(o, 0, false, 5); Core.fitApply(o, f); return { o, f, p: o.products[0].params }; };
test('шкафу не хватает ширины: добавляются дверь и секция', () => {
  const { o, f, p } = closet(1605, 1000, { doors: 2, shelves: 4 });
  assert.equal(p.width, 1600); assert.equal(p.doors, 4); assert.equal(p.inner.partitions.length, 1); assert.equal(p.inner.shelves.length, 8); assert.equal(f.left, 0); assert.deepEqual(f.list[0].doors, [2, 4]);
  assert.deepEqual(Core.sizeWarnings(o.products[0], o), []);
});
test('купе растёт: новая секция повторяет наполнение по порядку', () => {
  const { o, p } = closet(2605, 1500, { doors: 2, doorType: 'sliding', shelves: 0, inner: { partitions: [{ x: 742 }], shelves: [{ x: 300, y: 2000 }, { x: 1100, y: 500 }, { x: 1100, y: 900 }], rods: [{ x: 300, y: 1850 }] } });
  assert.equal(p.width, 2600); assert.equal(p.doors, 3); assert.equal(p.inner.partitions.length, 2); assert.equal(p.inner.rods.length, 2); assert.equal(p.inner.shelves.length, 4); assert.deepEqual(Core.sizeWarnings(o.products[0], o), []);
});
test('ящики и правленые детали: шкаф сам не перестраивается', () => {
  assert.equal(closet(1605, 1000, { doors: 2, drawers: 2 }).p.doors, 2);
  const { p } = closet(1605, 1000, { doors: 2, over: { x: { removed: true } } }); assert.equal(p.doors, 2);
});
