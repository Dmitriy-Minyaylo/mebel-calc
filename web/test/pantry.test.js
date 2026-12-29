// Кладовая за фасадами: ящики внутри, полки на дверцах, подсветка
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const one = (q = {}) => { const o = Core.newOrder(null, Core.defaultCatalog()), p = Core.templateProduct(o, 'wardrobe'); Object.assign(p.params, { width: 600, height: 2228, depth: 560, doors: 2, shelves: 3, drawers: 0, plinthHeight: 100 }, q); p.name = 'Пенал'; o.products = [p]; o.layout = { ...Core.DEFAULT_LAYOUT }; return { o, p, b: Core.buildTemplate(p.params, o, p.id) }; };
const hw = (b, k) => (b.hardware.find(h => h.kind === k) || {}).quantity || 0, role = (b, r) => b.parts.filter(d => d.role === r);
const hit = (a, c) => ['x', 'y', 'z'].every(k => Math.min(a[k] + a['d' + k], c[k] + c['d' + k]) - Math.max(a[k], c[k]) > 0.5);
const PAN = { drawers: 3, racks: 5, light: true };

test('без кладовой модуль прежний, с ней добавляются ящики, стеллажи, петли 155° и подсветка', () => {
  const a = one().b, { b } = one({ pantry: PAN });
  assert.equal(a.pantry, null); assert.equal(hw(b, 'drawerSlides'), 3); assert.equal(hw(b, 'light'), 1); assert.equal(hw(b, 'hinge'), 0); assert.equal(hw(b, 'hingeWide'), hw(a, 'hinge'));
  assert.equal(hw(b, 'handle'), hw(a, 'handle')); assert.equal(hw(b, 'confirmat'), hw(a, 'confirmat') + 3 * 8 + 10 * 4);
  assert.deepEqual(role(b, 'innerDrawer').map(d => [d.length, d.width, d.quantity]), [[400, 160, 6], [600 - 32 - 26 - 32, 160, 6], [396, 538, 3]]);
  assert.deepEqual(role(b, 'doorRack').map(d => d.quantity), [4, 10, 10]); assert.equal(role(b, 'shelf')[0].quantity, 3);
  assert.equal(hw(one({ pantry: { drawers: 0, racks: 0, light: true } }).b, 'hinge'), hw(a, 'hinge'));
});
test('детали закрытой кладовой не занимают одно место при разных размерах', () => {
  for (const width of [350, 450, 600, 900, 1000]) for (const depth of [400, 560, 600]) for (const doors of [1, 2]) for (const drawers of [0, 3, 5]) for (const racks of [0, 4, 9]) for (const bodyMaterialID of [0, 1]) {
    const x = one(); const { b } = one({ width, depth, doors, pantry: { drawers, racks, light: true }, bodyMaterialID: bodyMaterialID ? x.o.materials[1].id : undefined }); if (b.pantry.why) continue;
    const all = b.parts.flatMap(d => d.geo.map(g => ({ n: d.name, ...g }))).concat(b.extras);
    b.parts.forEach(d => { assert.equal(d.geo.length, d.quantity, d.name); assert.ok(d.length > 0 && d.width > 0, d.name); });
    all.forEach((p, i) => all.slice(i + 1).forEach(q => assert.ok(!hit(p, q) || p.n === 'Задняя стенка' || q.n === 'Задняя стенка', `${width}×${depth} ${doors}/${drawers}/${racks}: ${p.n || p.name} и ${q.n || q.name}`)));
  }
});
test('в открытой кладовой ящики не упираются в дверцы и стеллажи, у обеих сторон петель', () => {
  for (const q of [{ doors: 2 }, { doors: 1, width: 450 }, { doors: 1, width: 450, hinges: ['r'] }]) {
    const { o, p, b } = one({ ...q, pantry: PAN }), check = () => { const it = Core.scene(o, { open: true, noRoom: true }).items, mv = it.filter(x => x.role === 'innerDrawer'), rest = it.filter(x => x.role === 'door' || x.role === 'doorRack');
      assert.ok(mv.length && rest.length); mv.forEach(a => rest.forEach(c => assert.ok(!hit(a, c), a.name + ' и ' + c.name))); return it.length; };
    const n = check(); p.source = 'manual'; p.fromParams = p.params; p.parts = Core.manualize(b.parts); assert.equal(check(), n);
  }
});
test('кладовая не ставится, где не работает, и «Проверка» говорит почему', () => {
  for (const [q, re] of [[{ doors: 0 }, /распашные/], [{ doors: 3, width: 1500 }, /одна или две/], [{ doors: 2, doorType: 'sliding' }, /купе/], [{ drawers: 2 }, /обычные ящики/], [{ inner: { partitions: [{ x: 300 }], shelves: [], rods: [] } }, /стойки/], [{ width: 320 }, /не меньше 300/]]) {
    const { o, p, b } = one({ ...q, pantry: PAN }); assert.match(b.pantry.why, re); assert.equal(role(b, 'innerDrawer').length + role(b, 'doorRack').length + hw(b, 'light'), 0); assert.ok(Core.sizeWarnings(p, o).some(t => /кладовая не поставлена/.test(t)));
  }
  const { o, p } = one({ pantry: { drawers: 9, racks: 40 } }); assert.ok(Core.sizeWarnings(p, o).some(t => /помещается 5, а не 9/.test(t)));
  assert.equal(one({ appl: 'fridgeIn', pantry: PAN }).b.pantry, null);
});
test('свои полки на месте ящиков не делаются и возвращаются, если кладовую выключить', () => {
  const inner = { partitions: [], shelves: [{ x: 300, y: 500 }, { x: 300, y: 1500 }], rods: [{ x: 300, y: 600 }] }, { o, p, b } = one({ inner, pantry: PAN });
  assert.equal(role(b, 'shelf').reduce((a, d) => a + d.quantity, 0), 1); assert.equal(b.innerGeo.shelves[0].i, 1); assert.equal(b.pantry.hidden, 2);
  delete p.params.pantry; assert.equal(role(Core.buildTemplate(p.params, o, p.id), 'shelf').reduce((a, d) => a + d.quantity, 0), 2);
});
test('у стены дверца со стеллажом не откроется настежь, и об этом сказано', () => {
  const w = q => { const { o } = one({ pantry: { ...PAN, ...q } }); return Core.layoutWarnings(o).filter(t => /не пустят внутренние ящики/.test(t)); };
  assert.equal(w({}).length, 1); assert.equal(w({ racks: 0 }).length, 0);
  const { o, p } = one({ pantry: PAN }); p.gapBefore = 300; assert.equal(Core.layoutWarnings(o).filter(t => /не пустят/.test(t)).length, 0);
});
test('детали кладовой попадают в раскрой, кромку и смету', () => {
  const { o, p } = one({ pantry: PAN }), e = Core.estimate(o); assert.equal(e.cutting.unplaced.length + e.cutting.missingMaterial.length, 0);
  assert.ok(e.warnings.includes('Не указана цена: Петля 155°') && e.warnings.some(t => /Не указана цена: Подсветка, комплект/.test(t)));
  assert.ok(!Core.checkOrder(o, e).some(q => q.level === 'stop')); assert.ok(!Core.insideWarnings(p, o).length, Core.insideWarnings(p, o).join('; '));
});
