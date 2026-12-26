// Способы цены: наценка, погонный метр, материал × число
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const make = price => { const o = Core.newOrder(null, Core.defaultCatalog()); o.materials.forEach(m => { m.pricePerSheet = 1500; }); o.edgeBands.forEach(b => { b.pricePerMeter = 15; }); Object.keys(Core.HW).forEach(k => { o.hardwarePrices[k] = 50; });
  o.layout.noTop = true; o.laborCost = 2000; o.markupPercent = 30; o.services = [{ id: 's', name: 'Порезка', unit: 'sheet', price: 200 }]; o.products = [800, 600].map(w => { const p = Core.templateProduct(o, 'baseCabinet'); p.params.width = w; return p; }); if (price) o.price = price; return o; };
test('без выбора цена считается по наценке, как раньше', () => { const e = Core.estimate(make()); assert.equal(e.total, Math.round(e.costPrice * 1.3)); assert.equal(e.price.goods, 1.3); assert.equal(e.price.labor, 2600); });
test('за метр: длина × цена, монтаж сверху', () => { const e = Core.estimate(make({ mode: 'meter', meter: 20000 })); assert.equal(e.total, 1.4 * 20000 + 2000); assert.equal(Math.round(e.markupAmount), Math.round(e.total - e.costPrice)); assert.equal(e.price.labor, 2000); });
test('материал × число: только закупка, без услуг', () => { const e = Core.estimate(make({ mode: 'factor', factor: 2 })); assert.equal(e.total, Math.round(e.buyCost * 2 + 2000)); assert.ok(Math.abs(e.price.goods * (e.costPrice - 2000) + 2000 - e.total) < 1); });
test('цифра не вписана: цена по наценке и замечание', () => { const o = make({ mode: 'meter' }), e = Core.estimate(o); assert.equal(e.total, Core.estimate(make()).total); assert.ok(Core.checkOrder(o, e).some(q => q.level === 'price' && /погонного метра/.test(q.text))); });
test('комнаты: метры складываются; комплектация меняет цену метра на разницу закупки', () => {
  const o = make({ mode: 'meter', meter: 20000 }); Core.addRoom(o, 'Спальня', 'Кухня'); const p = Core.templateProduct(o, 'wardrobe'); p.params.width = 1000; o.products = [p]; assert.equal(Core.estimate(o).total, Math.round(2.4 * 20000 + 2000));
  const a = make({ mode: 'meter', meter: 20000 }), base = Core.estimate(a), t = Core.estimate(Core.tierOrder(a, { name: 'Премиум', extra: 1000 })); assert.equal(t.total, base.total + 1300);
});
test('новый заказ помнит способ цены', () => { const n = Core.newOrder(make({ mode: 'factor', factor: 2.5 }), Core.defaultCatalog()); assert.equal(n.price.factor, 2.5); });
