// Быстрый заказ: модули под стену и потолок без замечаний
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Quick = require('../quick.js');
const fresh = () => Core.newOrder(null, Core.defaultCatalog());
const bad = o => Core.checkOrder(o, null).filter(q => q.level === 'warn' || q.level === 'stop').map(q => q.text).filter(t => !/цен/i.test(t));
for (const K of Quick.KINDS) test(`${K.t}: любая стена занята до зазора, замечаний нет`, () => {
  const o = fresh(), err = [];
  for (let wall = K.min + 5; wall <= K.max; wall += 85) for (const ceil of [K.high, 2400, 2500, 2700, 3000]) {
    const vs = Quick.variants(o, K.k, wall, ceil); assert.equal(vs.length, 3);
    vs.forEach((v, i) => {
      const at = `${wall}×${ceil} ${i} ${v.name}: `, low = v.order.products.filter(p => Core.kindOf(p) !== 'wallCabinet').reduce((a, p) => a + p.params.width, 0);
      if (low !== wall - 5) err.push(at + 'ряд ' + low);
      const f = Core.wallFit(v.order)[0]; if (f.high.length || f.long.length) err.push(at + 'не помещается ' + f.high.concat(f.long));
      if (Core.estimate(v.order).cutting.unplaced.length) err.push(at + 'деталь больше листа');
      bad(v.order).forEach(t => err.push(at + t));
    });
  }
  assert.deepEqual([...new Set(err)].slice(0, 12), []);
});
test('исходный заказ не меняется, неверные размеры объясняются', () => {
  const o = fresh(), was = JSON.stringify(o); Quick.variants(o, 'kitchen', 3000, 2700); assert.equal(JSON.stringify(o), was);
  assert.ok(Quick.wrong('kitchen', 900, 2700)); assert.ok(Quick.wrong('kupe', 2000, 0)); assert.equal(Quick.wrong('kupe', 2000, 2700), ''); assert.equal(Quick.variants(o, 'kupe', 200, 2700).length, 0);
});
test('выбранный материал идёт на все фасады', () => { const o = fresh(), id = o.materials[0].id; Quick.variants(o, 'hall', 2400, 2700, id).forEach(v => assert.ok(v.order.products.every(p => p.params.facadeMaterialID === id))); });
test('плита не стоит вплотную к пеналу и к мойке', () => {
  const o = fresh(); for (let w = 2405; w <= 6000; w += 45) Quick.variants(o, 'kitchen', w, 2700).slice(1).forEach(v => {
    const low = v.order.products.filter(p => Core.kindOf(p) !== 'wallCabinet'), i = low.findIndex(p => p.params.hob); assert.notEqual(low[i + 1].name, 'Пенал', 'стена ' + w); assert.ok(!low[i - 1].params.sink, 'стена ' + w); });
});
test('КП с тремя вариантами: только «Под ключ», одна комната, быстрый заказ, и вместо комплектаций', () => {
  const o = fresh(); Core.offerOf(o); o.company.offer = 'key'; o.offer.three = true; o.offer.tiersOn = true;
  assert.equal(Core.offerOf(o).three, false, 'без быстрого заказа показывать нечего');
  o.offer.quick = { k: 'kupe', wall: 2600, ceil: 2700, pick: 1 };
  assert.equal(Core.offerOf(o).three, true); assert.deepEqual(Core.offerOf(o).tiers, []);
  o.company.offer = 'full'; assert.equal(Core.offerOf(o).three, false);
});
test('названия вариантов переводятся на украинский', () => {
  const Uk = require('../uk.js'), o = fresh();
  assert.equal(Uk.name('До потолка'), 'До стелі');
  Quick.KINDS.forEach(K => Quick.variants(o, K.k, 2700, 2700).forEach(v => assert.notEqual(Uk.name(v.name), v.name, v.name)));
});
