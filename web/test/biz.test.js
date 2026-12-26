// Наборы для бизнеса: изделия деталями собираются без ошибок при любой толщине плиты.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Biz = require('../biz.js'), Uk = require('../uk.js');

const order = t => { const o = Core.newOrder(null, Core.defaultCatalog()); if (t) o.materials.forEach(m => { if (m.kind !== 'ХДФ') m.thickness = t; }); o.layout = { ...Core.layoutOf(o), legs: 0, noTop: true, wallLength: 8000 }; return o; };
const makers = Biz.SET.items.flatMap(i => i.m.filter(m => m.make).map(m => [i.n, m.make]));

test('восемь наборов, у каждого название и подпись', () => { assert.equal(Biz.SET.items.length, 8); Biz.SET.items.forEach(i => assert.ok(i.n && i.d && i.m.length)); });

for (const t of [16, 18, 22]) test(`детали на плите ${t} мм: есть размер, материал и место, замечаний нет`, () => {
  for (const [n, make] of makers) {
    const o = order(t), p = make(o); o.products = [p];
    p.parts.forEach(d => { assert.ok(d.length > 0 && d.width > 0, `${n}: ${d.name}`); assert.ok(o.materials.some(m => m.id === d.materialID)); assert.ok(d.pos.y >= 0 && d.pos.x >= 0 && d.pos.z >= 0, `${n}: ${d.name}`); });
    assert.equal(new Set(p.parts.map(d => d.id)).size, p.parts.length);
    assert.deepEqual(Core.checkOrder(o).filter(q => q.level === 'stop' || q.level === 'warn').map(q => q.text), [], n);
  }
});

test('детали не занимают одно место', () => {
  for (const [n, make] of makers) { const o = order(), p = make(o), b = p.parts.flatMap(d => Core.partGeo(d, o).map(g => [d.name, g]));
    b.forEach(([x, g], i) => b.slice(i + 1).forEach(([y, q]) => assert.ok(!['x', 'y', 'z'].every(k => Math.min(g[k] + g['d' + k], q[k] + q['d' + k]) - Math.max(g[k], q[k]) > 1), `${n}: ${x} и ${y}`))); }
});

test('у каждой ячейки замок, ручка и дверь на двух петлях', () => {
  const o = order(), p = Biz.lockers(o, 1200, 4, 3), q = re => (p.hardware.find(h => re.test(h.name)) || {}).quantity;
  assert.equal(p.parts.filter(d => d.role === 'door').length, 12); assert.equal(q(/Замок/), 12); assert.equal(q(/Ручка/), 12); assert.equal(q(/Петля/), 24);
});

test('названия переводятся для украинского КП', () => {
  const o = order(); for (const [, make] of makers) { const n = make(o).name, u = Uk.name(n); assert.ok(!/[ыэё]|шкафчики|ячеек|рабочий/i.test(u), `${n} → ${u}`); }
  ['Спальня', 'Гостиная', 'Детская', 'Санузел', 'Кабинет', 'Балкон', 'Офис', 'Комната 1', 'Гардеробная', 'Прихожая'].forEach(n => assert.ok(!/[ыэёъ]/i.test(Uk.name(n)) || Uk.name(n) !== n, n));
  assert.equal(Uk.name('Санузел'), 'Санвузол'); assert.equal(Uk.name('Стеллаж навесной'), 'Стелаж навісний');
});
