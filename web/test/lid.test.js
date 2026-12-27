// Верхняя крышка тумбы без столешницы
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const one = (q = {}, noTop = true) => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.layoutOf(o), noTop, wallLength: 2000 }; const p = Core.templateProduct(o, 'baseCabinet'); p.name = 'Комод'; Object.assign(p.params, { width: 800, height: 900, depth: 450, doors: 0, shelves: 0, drawers: 4 }, q); o.products = [p]; return { o, p }; };
const noLid = o => Core.checkOrder(o, null).filter(q => /нет крышки/.test(q.text)).length;
test('крышка закрывает боковины и фасады, высота модуля та же', () => {
  const { o, p } = one({ lid: true }), b = Core.buildTemplate(p.params, o, p.id), lid = b.parts.find(d => d.name === 'Крышка'), side = b.parts.find(d => d.role === 'side'), g = lid.geo[0];
  assert.deepEqual([lid.length, lid.width, side.length, g.y + g.dy], [800, 450 + 18, 884, 900]); assert.ok(!b.parts.some(d => d.role === 'rail')); assert.equal(lid.edges.l1, null); assert.ok(lid.edges.l2 && lid.edges.w1 && lid.edges.w2);
  b.parts.filter(d => d.role === 'drawerFront').flatMap(d => d.geo).forEach(f => assert.ok(f.y + f.dy <= 884)); assert.deepEqual(Core.insideWarnings(p, o), []);
});
test('без признака крышки детали прежние: цена сохранённого заказа не меняется, есть замечание', () => {
  const { o, p } = one(), b = Core.buildTemplate(p.params, o, p.id); assert.equal(b.parts.find(d => d.role === 'side').length, 900); assert.equal(b.parts.find(d => d.role === 'rail').quantity, 2); assert.equal(noLid(o), 1);
  assert.equal(noLid(one({ lid: true }).o), 0); assert.equal(noLid(one({}, false).o), 0);
});
test('на тумбу с крышкой столешница не кладётся', () => {
  const { o } = one({ lid: true }, false); assert.ok(!Core.kitchenLines(o).some(k => k.key === 'countertop')); assert.ok(Core.kitchenLines(one({}, false).o).some(k => k.key === 'countertop'));
});
test('крышка и двери, мойка крышку не просит', () => {
  const { o, p } = one({ lid: true, doors: 2, drawers: 0, shelves: 1 }); assert.deepEqual(Core.sizeWarnings(p, o).concat(Core.insideWarnings(p, o)), []); assert.equal(Core.wantsLid(one({ sink: true }).p), false);
});
