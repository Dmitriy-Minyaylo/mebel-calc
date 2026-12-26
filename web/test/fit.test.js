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
