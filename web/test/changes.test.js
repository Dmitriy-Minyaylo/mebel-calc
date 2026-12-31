// «Было и стало»: правки после согласования и цена каждой
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Quick = require('../quick.js'), Changes = require('../changes.js');
const copy = x => JSON.parse(JSON.stringify(x)), ids = l => new Set(l.map(c => c.id));
function kitchen() {
  const c = Core.defaultCatalog(); c.materials.forEach((m, i) => { m.pricePerSheet = 1500 + i * 370; }); c.edgeBands.forEach((m, i) => { m.pricePerMeter = 12 + i * 9; });
  Object.keys(c.hardwarePrices).forEach((k, i) => { c.hardwarePrices[k] = 20 + i * 15; });
  const o = Core.newOrder(null, c); o.kitchenPrices = { countertop: 1800, apron: 900, sink: 3000, tap: 2000 };
  const q = copy(Quick.variants(o, 'kitchen', 3000, 2700)[1].order); q.agreed = Changes.agree(q, 1); return q;
}
/** Все правки назад: цена как при согласовании; доплаты сходятся с итогом при любых галочках. */
function sums(o) {
  const all = Changes.list(o, o.agreed), back = Changes.state(o, o.agreed, all, ids(all));
  assert.equal(Core.estimate(back).total, o.agreed.total);
  assert.deepEqual(Changes.list({ ...back }, o.agreed).filter(c => !c.quiet).map(c => c.title), []);
  for (const off of [new Set(), new Set(all.filter((c, i) => i % 2).map(c => c.id))]) {
    const p = Changes.price(o, o.agreed, {}, off); assert.equal(p.rest, 0);
    assert.equal(p.items.filter(c => c.on).reduce((a, c) => a + c.delta, 0), p.diff);
    assert.equal(p.now, Core.estimate(Changes.state(o, o.agreed, all, off)).total);
  }
  assert.equal(Changes.price(o, o.agreed).now, Core.estimate(o).total);
  return all;
}
test('без правок отличий нет, заказ не меняется', () => {
  const o = kitchen(), s = JSON.stringify(o);
  assert.deepEqual(Changes.list(o, o.agreed), []); assert.equal(Changes.dirty(o, o.agreed, Core.estimate(o).total), false);
  Changes.price(o, o.agreed); assert.equal(JSON.stringify(o), s);
  o.products[0].gapBefore = 0; o.layout.tops = []; o.products[0].params.lid = false; assert.equal(Changes.list(o, o.agreed).filter(c => c.title === 'Столешница').length, 0);
});
test('фасады, размер, новый и убранный модуль, мойка у клиента, цены', () => {
  const o = kitchen(), m = { ...copy(o.materials[1]), id: 'new', name: 'Белый мат', pricePerSheet: 5200 };
  o.materials.push(m); o.products.forEach(p => { p.params.facadeMaterialID = 'new'; });
  const up = o.products.filter(p => Core.kindOf(p) === 'wallCabinet'); up.forEach(p => { p.params.height += 100; });
  const base = o.products.find(p => Core.kindOf(p) === 'baseCabinet' && !p.params.appl); base.params.width -= 50;
  o.products.splice(2, 1); o.products.push({ ...Core.templateProduct(o, 'wardrobe'), name: 'Пенал' });
  o.kitchen.sink = { off: true }; o.laborCost = 4000; o.markupPercent = 40; o.layout.wallLength = 3600;
  const l = sums(o), by = t => l.find(c => c.title === t);
  assert.match(by('Фасады').sub, /→ Белый мат$/); assert.equal(by('Пенал').sub, 'добавлено'); assert.ok(l.some(c => c.sub === 'убрано'));
  assert.equal(by('Мойка').sub, 'покупает клиент'); assert.equal(by('Стена и расстановка').sub, 'длина стены 3000 → 3600'); assert.ok(by('Монтаж и доставка') && by('Цены материалов и работы'));
  assert.equal(l.filter(c => /^высота \d+ → \d+$/.test(c.sub)).length, new Set(up.map(p => p.params.height)).size, 'одинаковая правка верхних идёт одной строкой');
  const w = Changes.list(o, o.agreed, { sizes: false }).map(c => c.sub).join(); assert.ok(/выше/.test(w) && /уже/.test(w) && !/\d{3}/.test(w), 'под ключ размеров нет: ' + w);
});
test('материал заменили в той же строке; удалённый материал возвращается только с правкой', () => {
  let o = kitchen(); const f = o.products[0].params.facadeMaterialID, m = o.materials.find(x => x.id === f); Object.assign(m, { name: 'Дуб крафт', color: '#aa8855', pricePerSheet: 9000 });
  assert.match(sums(o).find(c => /Фасады/.test(c.title)).sub, /→ Дуб крафт$/);
  o = kitchen(); const g = o.products[0].params.facadeMaterialID, to = o.materials.find(x => x.id !== g).id; o.products.forEach(p => { p.params.facadeMaterialID = to; }); o.materials = o.materials.filter(x => x.id !== g);
  const l = sums(o); assert.ok(Changes.state(o, o.agreed, l, ids(l)).materials.some(x => x.id === g)); assert.ok(!Changes.state(o, o.agreed, l, new Set()).materials.some(x => x.id === g));
});
test('порядок, своё изделие, другой набор', () => {
  let o = kitchen(); o.products.reverse(); assert.ok(sums(o).some(c => c.sub === 'переставлены'));
  o = kitchen(); const p = o.products[0]; Object.assign(p, { source: 'manual', fromParams: p.params, parts: Core.manualize(Core.productParts(p, o)) }); delete p.params; p.parts[0].length -= 60; assert.ok(sums(o).some(c => /детали/.test(c.sub)));
  o = kitchen(); o.products = o.products.map(p => ({ ...copy(p), id: Core.uid() })).slice(1); assert.match(sums(o)[0].sub, /другой набор, модулей \d+ → \d+/);
});
test('комнаты: добавили, правили в закрытой, удалили', () => {
  const o = kitchen(), k = o.products.length; Core.addRoom(o, 'Спальня', 'Кухня'); o.products.push(Core.templateProduct(o, 'wardrobe'));
  let l = sums(o); assert.deepEqual(l.map(c => [c.title, c.sub]), [['Спальня', 'добавлена комната']]);
  o.agreed = Changes.agree(o, 2); Core.openRoom(o, o.rooms[0].id); assert.deepEqual(Changes.list(o, o.agreed), [], 'другая открытая комната не правка'); assert.equal(o.products.length, k);
  o.rooms[1].products[0].params.width += 200; l = sums(o); assert.equal(l.length, 1); assert.equal(l[0].room, 'Спальня');
  Core.dropRoom(o, o.rooms[1].id); assert.deepEqual(sums(o).map(c => c.sub), ['комната убрана']);
});
test('согласованная версия без личных данных, доллары пересчитываются', () => {
  const o = kitchen(); o.customer = { name: 'Олена', phone: '1' }; o.agreed = Changes.agree(o, 3); assert.ok(!/Олена|agreed/.test(o.agreed.data));
  o.currency = 'USD'; o.agreed = Changes.agree(o, 3); const was = o.agreed.total; o.agreed = Changes.toUAH(o.agreed, 40); Core.toUAH(o, 40); assert.equal(o.agreed.total, was * 40); assert.deepEqual(Changes.list(o, o.agreed), []);
});
