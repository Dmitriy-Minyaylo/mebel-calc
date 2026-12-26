// Файлы для станка: контур, отверстия, стороны, одинаковые детали
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), Cnc = require('../cnc.js');
const make = (kind = 'baseCabinet', extra = {}, drill) => { const o = Core.newOrder(null, Core.defaultCatalog()), p = Core.templateProduct(o, kind); Object.assign(p.params, extra); o.products = [p]; if (drill) o.drill = drill; return o; };
const find = (o, re) => Cnc.parts(o).list.filter(p => re.test(p.name));
test('боковины зеркальные: два файла, рабочая сторона сверху', () => {
  const s = find(make(), /Боковина/); assert.equal(s.length, 2);
  const key = (p, m) => p.holes.map(h => [h.side, h.d, h.x, m ? Math.round((p.W - h.y) * 10) / 10 : h.y].join()).sort().join('|');
  assert.equal(key(s[0]), key(s[1], true)); assert.notEqual(key(s[0]), key(s[1]));
  s.forEach(p => { assert.ok(p.holes.filter(h => h.kind === 'plate').every(h => h.side === 'top')); assert.ok(p.holes.filter(h => h.kind === 'confirmat').every(h => h.side === 'through')); });
});
test('планки петель стоят у переднего края, там же кромка', () => {
  for (const p of find(make(), /Боковина/)) { const front = p.zFront === 'low' ? 0 : p.W; p.holes.filter(h => h.kind === 'plate').forEach(h => assert.equal(Math.abs(h.y - front), 37)); assert.ok(p.edge[p.zFront === 'low' ? 0 : 1]); assert.ok(!p.edge[p.zFront === 'low' ? 1 : 0]); }
});
test('дверь: чашки снизу лица нет, глубина 13, торцы свободны', () => { const d = find(make('baseCabinet', { doors: 1 }), /Дверь/)[0]; assert.deepEqual(d.holes.map(h => [h.side, h.d, h.depth]), [['top', 35, 13], ['top', 35, 13]]); });
test('все отверстия внутри детали, в торец на краю', () => {
  for (const kind of ['baseCabinet', 'wallCabinet', 'wardrobe']) for (const joint of ['confirmat', 'minifix']) for (const p of Cnc.parts(make(kind, { drawers: kind === 'wallCabinet' ? 0 : 1 }, { joint })).list) p.holes.forEach(h => {
    assert.ok(h.x >= -0.1 && h.x <= p.L + 0.1 && h.y >= -0.1 && h.y <= p.W + 0.1, `${p.name} ${JSON.stringify(h)}`); if (h.side === 'end') { assert.ok([h.x, p.L - h.x, h.y, p.W - h.y].some(v => Math.abs(v) < 0.2)); assert.equal(h.z, p.T / 2); } });
});
test('минификс: у каждого эксцентрика канал в торце', () => { const o = make('wallCabinet', {}, { joint: 'minifix' }), h = Cnc.parts(o).list.flatMap(p => p.holes); assert.ok(h.some(x => x.kind === 'mfEnd')); assert.equal(h.filter(x => x.kind === 'mfEnd').length, h.filter(x => x.kind === 'minifix').length); });
test('количество деталей как в раскрое', () => {
  const o = make('baseCabinet', { drawers: 3, doors: 0 }); o.products[0].quantity = 3; const r = Cnc.parts(o), n = a => a.reduce((x, p) => x + p.qty, 0), all = Core.productParts(o.products[0], o).reduce((a, d) => a + d.quantity, 0) * 3;
  assert.equal(n(r.list) + n(r.rest), all); assert.ok(r.rest.length);
});
test('DXF: слои, замкнутый контур, окружности; в архиве памятка и таблицы', () => {
  const o = make(), f = Cnc.files(o), side = f.find(x => /dxf\/001/.test(x.name)); assert.match(side.data, /AC1009/); assert.match(side.data, /Werkstk_16/); assert.match(side.data, /V_BohrLSL/); assert.ok(side.data.endsWith('EOF\r\n'));
  assert.equal(side.data.split('CIRCLE').length - 1, Cnc.parts(o).list[0].holes.length); assert.deepEqual(f.slice(0, 3).map(x => x.name), ['PROCHTI.txt', 'spisok.csv', 'otverstiya.csv']); assert.ok(f.every(x => /^[\x20-\x7e]+$/.test(x.name)));
});
