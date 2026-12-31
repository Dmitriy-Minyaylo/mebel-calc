// Техника внутри модуля: стиральная, сушка, духовка, холодильник, полки и ящики снизу вверх
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const one = (q = {}, kinds = []) => { const o = Core.newOrder(null, Core.defaultCatalog()), p = Core.templateProduct(o, 'wardrobe'); Object.assign(p.params, { width: 600, height: 2228, depth: 560, doors: 2, shelves: 5, drawers: 0, plinthHeight: 100 }, q); p.name = 'Пенал'; o.products = [p]; o.layout = { ...Core.DEFAULT_LAYOUT };
  if (kinds.length) { Core.toStack(p.params, o); kinds.forEach(k => Core.stackAdd(p.params, o, k)); } return { o, p, b: Core.buildTemplate(p.params, o, p.id) }; };
const hw = (b, k) => b.hardware.filter(h => h.kind === k).reduce((a, h) => a + h.quantity, 0), ks = p => p.params.stack.cols.map(c => c.items.map(i => i.k).join());
const hit = (a, c) => ['x', 'y', 'z'].every(k => Math.min(a[k] + a['d' + k], c[k] + c['d' + k]) - Math.max(a[k], c[k]) > 0.6);
const clash = (b, tag) => { const all = b.parts.flatMap(d => d.geo.map(g => ({ n: d.name, ...g }))).concat(b.extras.map(x => ({ n: 'прибор', ...x })));
  all.forEach((p, i) => all.slice(i + 1).forEach(q => assert.ok(!hit(p, q) || (p.n === 'прибор' && q.n === 'прибор'), `${tag}: ${p.n} и ${q.n}`))); };

test('стиральная и сушка в пенал: шкаф 680 × 700, дна нет, комплект и решётки в фурнитуре', () => {
  const { o, p, b } = one({}, ['pair']);
  assert.deepEqual([p.params.width, p.params.depth, p.params.height], [680, 700, 2228]); assert.deepEqual(ks(p), ['wash,dry,shelves']);
  assert.equal(b.parts.filter(d => d.name === 'Дно').length, 0); assert.ok(b.parts.some(d => d.name === 'Цоколь съёмный')); assert.equal(hw(b, 'stackKit'), 1); assert.equal(hw(b, 'grille'), 2);
  assert.equal(b.parts.filter(d => d.role === 'door').reduce((a, d) => a + d.quantity, 0), 4); assert.equal(hw(b, 'handle'), 4);
  assert.deepEqual(Core.stackWarnings(p, o), []); clash(b, 'колонна');
});
test('сушка на своей полке: полка двойная, комплект не нужен', () => {
  const { o, p } = one({}, ['pair']); Core.stackEdit(p.params, o, c => { c[0].items[1].own = true; }); const b = Core.buildTemplate(p.params, o, p.id);
  assert.equal(hw(b, 'stackKit'), 0); assert.equal(b.parts.find(d => /двойная/.test(d.name)).quantity, 2); clash(b, 'полка');
});
test('детали не занимают одно место, размеры положительные, двери висят на боковинах', () => {
  for (const height of [2100, 2228, 2600]) for (const m of [0, 1]) for (const kinds of [['wash'], ['dry'], ['pair'], ['oven'], ['oven', 'mw'], ['mw'], ['fridge'], ['own'], ['drawers', 'oven'], ['pair', 'own'], ['wash', 'drawers']]) for (const leaf of [0, 1, 2]) for (const extra of [false, true]) {
    const { o, p } = one({ height }, kinds); if (m) { p.params.bodyMaterialID = o.materials[1].id; } p.params.stack.leaf = leaf;
    if (extra) Core.stackEdit(p.params, o, c => c.push({ items: [Core.stackItem('empty'), Core.stackItem('shelves', { n: 2 })] }));
    const w = Core.stackNeed(p.params, o); p.params.width = Math.max(p.params.width, w.W);
    const b = Core.buildTemplate(p.params, o, p.id), tag = [height, m, kinds, leaf, extra].join('|'); if (b.stackZones.some(z => z.lack)) { assert.ok(Core.stackWarnings(p, o).some(x => /не помещаются/.test(x[1])), tag); continue; }
    clash(b, tag); b.parts.forEach(d => { assert.ok(d.length > 0 && d.width > 0 && d.quantity > 0, tag + d.name); if (d.geo.length) assert.equal(d.geo.length, d.quantity); });
    const doors = b.parts.filter(d => d.role === 'door').reduce((a, d) => a + d.quantity, 0); assert.equal(Core.stackSides(p.params).length, doors, tag);
    assert.ok(!Core.sizeWarnings(p, o).some(x => /не на что повесить/.test(x)), tag + Core.sizeWarnings(p, o)); assert.equal(new Set(b.parts.map(d => d.id)).size, b.parts.length);
    const f = b.parts.filter(d => ['door', 'drawerFront'].includes(d.role)).flatMap(d => d.geo); f.forEach(g => assert.ok(g.x >= 0 && g.x + g.dx <= p.params.width && g.y + g.dy <= height, tag));
  }
});
test('духовка встаёт на высоту рабочей зоны, микроволновка над ней', () => {
  const { p, b } = one({}, ['oven', 'mw']); assert.deepEqual(ks(p), ['shelves,oven,mw,shelves']); assert.equal(Math.round(b.stackZones[0].list[1].y), 820); assert.equal(p.params.width, 600); assert.equal(p.params.depth, 560);
});
test('пеналы с духовкой и под холодильник переходят в стопку с тем же прибором на той же высоте', () => {
  const a = one({ appl: 'ovenTall', shelves: 1, shelvesUp: 1, ovenAt: 900, niche: 590, doors: 0 }); Core.toStack(a.p.params, a.o); const z = Core.stackZones(a.p.params, a.o)[0].list; assert.deepEqual(ks(a.p), ['shelves,oven,shelves']); assert.equal(Math.round(z[1].y), 900);
  const f = one({ appl: 'fridgeIn', shelves: 0, doors: 0 }); Core.toStack(f.p.params, f.o); assert.deepEqual(ks(f.p), ['fridge,empty']); assert.equal(hw(Core.buildTemplate(f.p.params, f.o, 'x'), 'handle'), 4);
});
test('размер идёт за техникой, а свой больший не трогается', () => {
  const { o, p } = one({}, ['pair']), q = p.params; Core.stackEdit(q, o, c => { c[0].items[0].w = c[0].items[1].w = 640; }); assert.equal(q.width, 720);
  q.width = 800; Core.stackEdit(q, o, c => { c[0].items[0].w = c[0].items[1].w = 600; }); assert.equal(q.width, 800);
  q.width = 610; assert.ok(Core.stackWarnings(p, o).some(x => /по бокам/.test(x[1])));
});
test('«Проверка»: стиральная не на полу, тесно по высоте', () => {
  const { o, p } = one({}, ['pair']); Core.stackEdit(p.params, o, c => c[0].items.reverse()); assert.ok(Core.applWarnings(o).some(x => /не на полу/.test(x.text)));
  const low = one({ height: 1500 }, ['pair']); assert.ok(Core.applWarnings(low.o).some(x => /не помещаются/.test(x.text)));
});
test('своя техника отдельной суммой без наценки, техника клиента в цену не входит', () => {
  const { o, p } = one({}, ['pair']), t0 = Core.estimate(o); assert.equal(t0.appliancesCost, 0); assert.deepEqual(Core.applianceList(o).map(x => [x.name, x.priced]), [['Стиральная машина', false], ['Сушильная машина', false]]);
  Object.assign(p.params.stack.cols[0].items[0], { sell: true, price: 20000 }); const t1 = Core.estimate(o); assert.equal(t1.total - t0.total, 20000); assert.equal(t1.markupAmount, t0.markupAmount); assert.equal(Core.applianceList(o)[0].priced, true);
  p.params.stack.cols[0].items[0].price = 0; assert.ok(Core.checkOrder(o).some(x => x.level === 'price' && /Стиральная/.test(x.text)));
});
test('шкаф-купе, широкий и со стойками стопкой не становится; точки для замера сбоку от модуля', () => {
  for (const q of [{ width: 1800 }, { doorType: 'sliding' }, { inner: { partitions: [{ x: 300 }], shelves: [], rods: [] } }]) assert.ok(Core.stackWhy(one(q).p)); assert.equal(Core.stackWhy(one().p), '');
  const { o, p } = one({}, ['pair']), pts = Core.stackPoints(p, o); assert.deepEqual(pts.map(x => x.kind), ['water', 'sewer', 'power', 'power']); assert.ok(pts.every(x => x.x > 680));
});
test('переход в «Деталями» сохраняет все детали и сторону петель', () => {
  const { o, p, b } = one({}, ['pair']), n = Core.scene(o, { open: true, noRoom: true }).items.filter(x => x.role === 'door').map(x => Math.round(x.x)); p.source = 'manual'; p.fromParams = p.params; p.parts = Core.manualize(b.parts);
  assert.deepEqual(Core.scene(o, { open: true, noRoom: true }).items.filter(x => x.role === 'door').map(x => Math.round(x.x)), n); assert.equal(p.parts.reduce((a, d) => a + d.quantity, 0), b.parts.reduce((a, d) => a + d.quantity, 0));
});

const kitchen = () => {
  const o = Core.newOrder(); o.layout = { ...Core.DEFAULT_LAYOUT, wallLength: 5000 };
  const P = (k, q, n) => { const p = Core.templateProduct(o, k); Object.assign(p.params, q); p.name = n; return p; };
  const b = n => P('baseCabinet', { width: 600, height: 720, depth: 560, doors: 1, shelves: 1, drawers: 0 }, n), u = n => P('wallCabinet', { width: 600, height: 720, depth: 300, doors: 1, shelves: 1, drawers: 0 }, n);
  o.products = [b('н1'), b('н2'), b('н3'), u('в1'), u('в2'), u('в3')]; o.P = P; return o;
};
const cross = o => { const m = Core.scene(o, { noRoom: true }).modules, up = m.filter(q => q.kind === 'wallCabinet'); return m.filter(q => q.kind === 'wardrobe').some(t => up.some(q => q.ox < t.ox + t.W - 1 && t.ox < q.ox + q.W - 1)); };
test('пенал не врезается в верхние шкафы, куда бы его ни поставили', () => {
  for (const start of ['left', 'right']) for (const at of ['start', 'end', 0, 1]) {
    const o = kitchen(), P = o.P; delete o.P; o.layout.start = start;
    const n = P('wardrobe', { width: 680, height: 2228, depth: 700 }, 'Пенал'), r = Core.placeModule(o, n, typeof at === 'number' ? o.products[at].id : at);
    assert.equal(cross(o), false, `${start} ${at}`); assert.equal(r.over, 0);
    const m = Core.scene(o, { noRoom: true }).modules, x = q => m.find(z => z.productId === o.products.find(p => p.name === q).id).ox;
    for (const i of [1, 2, 3]) assert.equal(x('н' + i), x('в' + i), `${start} ${at}: верх над низом`);
  }
});
test('верхний ряд длиннее нижнего: пенал в конце встаёт за ним', () => {
  const o = kitchen(), P = o.P; delete o.P; o.products.splice(1, 2); Core.placeModule(o, P('wardrobe', { width: 600, height: 2228, depth: 560 }, 'Пенал'), 'end'); assert.equal(cross(o), false);
});
test('ряд длиннее стены: говорим на сколько', () => {
  const o = kitchen(), P = o.P; delete o.P; o.layout.wallLength = 2000; assert.equal(Core.placeModule(o, P('wardrobe', { width: 600, height: 2228, depth: 560 }, 'Пенал'), 'end').over, 400);
});
test('стиральная под столешницей: столешница сплошная, деталей нет, высота проверяется', () => {
  const o = kitchen(), P = o.P; delete o.P; const body = () => Core.estimate(o).parts.filter(d => d.productId && o.products.some(p => p.id === d.productId)).length, parts = body(), w = P('baseCabinet', { appl: 'wash', width: 620, height: 720, depth: 560, machW: 600, machH: 850, machD: 550 }, 'Стиральная');
  Core.placeModule(o, w, o.products[0].id); const s = Core.scene(o, { noRoom: true }), top = s.decor.filter(b => b.role === 'countertop');
  assert.equal(top.length, 1); assert.equal(top[0].dx, 2420); assert.equal(body(), parts);
  assert.deepEqual(Core.plinthRuns(o).map(r => r.length), [600, 1200], 'перед машиной цоколя нет');
  const mach = s.decor.filter(b => b.role === 'appl' && b.productId === w.id); assert.ok(Math.min(...mach.map(b => b.y)) >= 0 && Math.max(...mach.map(b => b.y + b.dy)) <= top[0].y);
  assert.ok(Core.applWarnings(o).some(q => q.productId === w.id && /снимите/.test(q.text))); w.params.machH = 815; assert.ok(!Core.applWarnings(o).some(q => q.productId === w.id));
  assert.deepEqual(Core.applianceList(o).map(q => q.name), ['Стиральная машина']); assert.equal(Core.stackPoints(w, o).length, 3);
});
