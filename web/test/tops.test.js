// Столешницы: сами ложатся по тумбам, правятся, убираются, добавляются свои.
const test = require('node:test'), assert = require('node:assert'), Core = require('../core.js');
const mod = (o, kind, params, extra = {}) => { const p = Core.templateProduct(o, kind); Object.assign(p.params, params); Object.assign(p, extra); o.products.push(p); return p; };
function kitchen(mid, layout = {}) {
  const c = Core.defaultCatalog(), o = Core.newOrder ? Core.newOrder('1', c) : { ...c, products: [] };
  o.products = []; o.layout = { ...Core.layoutOf(o), wallLength: 4000, ...layout }; o.kitchen = {}; o.kitchenPrices = { countertop: 1000 }; o.laborCost = 0;
  const base = w => mod(o, 'baseCabinet', { width: w, height: 720, depth: 560 });
  base(600); base(600); if (mid) mod(o, 'wardrobe', { width: 600, height: 2100, depth: 560 }); base(800); return o;
}
const line = o => Core.kitchenLines(o).find(k => k.key === 'countertop');

test('нетронутая столешница лежит по тумбам, пенал делит её на две', () => {
  assert.deepStrictEqual(Core.topsOf(kitchen()).map(t => [t.x, t.w, t.d, t.t, t.h, t.edited]), [[0, 2000, 600, 38, 858, false]]);
  assert.deepStrictEqual(Core.topsOf(kitchen(true)).map(t => [t.x, t.w]), [[0, 1200], [1800, 800]]);
});
test('длина и свесы меняют 3D, метры и цену', () => {
  const o = kitchen(), id = Core.topsOf(o)[0].id, was = Core.estimate(o).total;
  Core.setTop(o, id, 'l', 20); Core.setTop(o, id, 'w', 2100);
  const t = Core.topsOf(o)[0]; assert.deepStrictEqual([t.id, t.x, t.w, t.l, t.r], [id, -20, 2100, 20, 80]);
  assert.strictEqual(line(o).quantity, 2.1); assert.ok(Core.estimate(o).total > was);
  Core.setTop(o, id, 'w', 0); assert.strictEqual(Core.topsOf(o)[0].w, 2020);
  Core.resetTop(o, id); assert.strictEqual(Core.estimate(o).total, was);
});
test('правка остаётся, когда ряд меняется: добавили, удалили первый, разрезали', () => {
  for (const start of ['left', 'right']) {
    const o = kitchen(false, { start }), id = Core.topsOf(o)[0].id; Core.setTop(o, id, 'd', 700);
    mod(o, 'baseCabinet', { width: 400, height: 720, depth: 560 }); assert.deepStrictEqual(Core.topsOf(o).map(t => [t.id, t.w, t.d]), [[id, 2400, 700]]);
    const p = o.products.shift(); assert.deepStrictEqual(Core.topsOf(o).map(t => [t.id, t.w, t.d]), [[id, 1800, 700]]);
    o.products.unshift(p); const w = mod(o, 'wardrobe', { width: 600, height: 2100, depth: 560 }); o.products.splice(2, 0, o.products.pop());
    const L = Core.topsOf(o); assert.strictEqual(L.length, 2); assert.strictEqual(new Set(L.map(t => t.id)).size, 2); assert.strictEqual(L.filter(t => t.d === 700).length, 1); assert.ok(w);
  }
});
test('толщина поднимает мойку и фартук, убранная столешница уходит из цены и возвращается', () => {
  const o = kitchen(), id = Core.topsOf(o)[0].id; o.products[1].params.sink = true;
  Core.setTop(o, id, 't', 60); const at = r => Core.scene(o).decor.find(b => b.role === r).y;
  assert.strictEqual(at('sink'), 880); assert.strictEqual(at('apron'), 880);
  Core.dropTop(o, id); assert.strictEqual(line(o), undefined); assert.ok(Core.topsOf(o)[0].off); assert.ok(Core.kitchenLines(o).some(k => k.key === 'sink'));
  Core.resetTop(o, id); assert.strictEqual(line(o).quantity, 2);
});
test('своя столешница: место, метры, размеры в закупке', () => {
  const o = kitchen(), r = Core.addTop(o); assert.strictEqual(r.raised, false);
  let t = Core.topsOf(o).find(x => x.id === r.id); assert.deepStrictEqual([t.x, t.w, t.h], [2000, 2000, 858]);
  Core.setTop(o, r.id, 'w', 900); Core.setTop(o, r.id, 'dec', 'Орех'); assert.strictEqual(line(o).quantity, 2.9);
  assert.strictEqual(Core.purchaseList(o).items.find(x => x.key === 'k:countertop').note, '2000 × 600 × 38 мм; 900 × 600 × 38 мм, Орех');
  const full = kitchen(false, { wallLength: 2000 }), b = Core.addTop(full); assert.strictEqual(b.raised, true); assert.strictEqual(Core.topsOf(full).find(x => x.id === b.id).h, 1058);
  o.layout.noTop = true; assert.strictEqual(line(o).quantity, 0.9);
  Core.dropTop(o, r.id); assert.strictEqual(Core.topsOf(o).length, 0);
});
test('своя между двумя тумбами держится за их бока, с одной стороны край висит', () => {
  const o = kitchen(); o.products[2].gapBefore = 600; const r = Core.addTop(o); Core.setTop(o, r.id, 'x', 1200); Core.setTop(o, r.id, 'w', 600);
  assert.deepStrictEqual(Core.topIssues(o), []);
  Core.setTop(o, r.id, 'x', 2600); assert.match(Core.topIssues(o)[0].text, /край висит на 600 мм/);
});
test('угловая: своя столешница второй стены не рисуется на первой', () => {
  const o = kitchen(false, { corner: true, wall2Length: 2500 }); mod(o, 'baseCabinet', { width: 600, height: 720, depth: 560 }, { wall: 2 });
  const r = Core.addTop(o, 2), L = Core.topsOf(o); assert.deepStrictEqual(L.map(t => t.wall), [1, 2, 2]);
  assert.strictEqual(Core.scene(o).decor.filter(b => b.role === 'countertop').length, 3); assert.strictEqual(L[2].id, r.id); assert.deepStrictEqual(Core.topIssues(o).filter(q => !/нужн[аы] опор/.test(q.text)), []);
});
test('проверка: заходит на пенал, за стену, висит без опоры; нетронутые молчат', () => {
  const o = kitchen(true), [a, b] = Core.topsOf(o); assert.deepStrictEqual(Core.topIssues(o), []);
  Core.setTop(o, a.id, 'r', 100); Core.setTop(o, b.id, 'r', 1500); const txt = Core.topIssues(o).map(q => q.text).join('\n');
  assert.match(txt, /заходит на «.+» на 100 мм/); assert.match(txt, /выходит за стену на 100 мм/); assert.match(txt, /висит на 1500 мм/);
  assert.ok(Core.checkOrder(o).some(q => q.go && q.go.topId === a.id));
});
test('стиральная под столешницей: глубже столешница убирает замечание, сама машина опорой не считается', () => {
  const o = kitchen(), i = 1; o.products[i].params = { ...o.products[i].params, appl: 'wash', machD: 600 };
  const deep = () => Core.applWarnings(o).some(q => /выйдет за край столешницы/.test(q.text)); assert.ok(deep());
  const id = Core.topsOf(o)[0].id; assert.strictEqual(Core.topsOf(o)[0].w, 2000); Core.setTop(o, id, 'd', 700); assert.ok(!deep()); assert.deepStrictEqual(Core.topIssues(o), []);
});
