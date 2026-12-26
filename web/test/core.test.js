const test = require('node:test');
const assert = require('node:assert');
const Core = require('../core.js');

const chip = { id: 'chip', name: 'ДСП 16 белый', thickness: 16, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 3500, hasGrain: false };
const mdf = { id: 'mdf', name: 'МДФ 18', thickness: 18, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 9000, hasGrain: false };
const hdf = { id: 'hdf', name: 'ХДФ 3', thickness: 3, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 900, hasGrain: false };
const edge = { id: 'e', name: 'ПВХ 0.8', pricePerMeter: 25 };
const order = (extra = {}) => ({ materials: [chip, mdf, hdf], edgeBands: [edge], hardwarePrices: {}, products: [],
  laborCost: 0, markupPercent: 0, cutting: { kerf: 4, trim: 10, edgeAllowance: 0.1 }, ...extra });
const wardrobe = { kind: 'wardrobe', width: 1000, height: 2200, depth: 580, shelves: 4, doors: 2, drawers: 0, plinthHeight: 70,
  bodyMaterialID: 'chip', facadeMaterialID: 'mdf', backMaterialID: 'hdf', bodyEdgeID: 'e' };
const role = (r, x) => r.parts.find(p => p.role === x);

test('шкаф из шаблона', () => {
  const r = Core.buildTemplate(wardrobe, order());
  assert.deepStrictEqual([role(r, 'side').length, role(r, 'side').width, role(r, 'side').quantity], [2200, 580, 2]);
  assert.strictEqual(role(r, 'top').length, 968);
  assert.strictEqual(role(r, 'shelf').width, 560);
  assert.deepStrictEqual([role(r, 'door').length, role(r, 'door').width], [2126, 496]);
  assert.strictEqual(r.hardware.find(h => h.kind === 'hinge').quantity, 10); // двери 2126 мм > 2000 → 5 петель
  assert.strictEqual(role(r, 'shelf').geo.length, 4);
});

test('тумба только с ящиками', () => {
  const r = Core.buildTemplate({ ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, shelves: 0, doors: 0, drawers: 3 }, order());
  assert.ok(!role(r, 'door') && !role(r, 'top'));
  assert.strictEqual(role(r, 'rail').quantity, 2);
  assert.strictEqual(role(r, 'drawerFront').length, 236);
  assert.strictEqual(r.hardware.find(h => h.kind === 'leg').quantity, 4);
});

test('раскрой без наложений и в пределах листа', () => {
  const parts = Core.buildTemplate(wardrobe, order()).parts.filter(p => p.materialID === 'chip');
  const r = Core.optimize(parts, [chip], { kerf: 4, trim: 10 });
  assert.strictEqual(r.unplaced.length, 0);
  const all = r.sheets.flatMap(s => s.placements);
  assert.strictEqual(all.length, parts.reduce((a, p) => a + p.quantity, 0));
  for (const s of r.sheets) {
    const ps = s.placements;
    for (const p of ps) assert.ok(p.x >= 10 && p.y >= 10 && p.x + p.sizeX <= 2790 && p.y + p.sizeY <= 2060);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      assert.ok(!(a.x < b.x + b.sizeX && b.x < a.x + a.sizeX && a.y < b.y + b.sizeY && b.y < a.y + a.sizeY), a.name + ' / ' + b.name);
    }
  }
});

test('текстура запрещает поворот', () => {
  const oak = { ...chip, hasGrain: true };
  const r = Core.optimize([{ id: 'p', name: 'Длинная', length: 2700, width: 300, quantity: 5, materialID: 'chip', edges: {} }], [oak], { kerf: 4, trim: 10 });
  assert.ok(r.sheets.flatMap(s => s.placements).every(p => !p.rotated));
  const r2 = Core.optimize([{ id: 'q', name: 'X', length: 2900, width: 300, quantity: 1, materialID: 'chip', edges: {} }], [oak], { kerf: 4, trim: 10 });
  assert.strictEqual(r2.unplaced.length, 1);
});

test('смета и цена', () => {
  const o = order({ hardwarePrices: { hinge: 150, shelfSupport: 5, handle: 300, confirmat: 3 }, laborCost: 5000, markupPercent: 30 });
  o.products.push({ id: 'w', name: 'Шкаф', source: 'template', params: wardrobe, quantity: 1, hardware: [] });
  const e = Core.estimate(o);
  assert.deepStrictEqual(e.warnings, []);
  assert.strictEqual(e.materials.find(m => m.material.id === 'chip').sheets, 2);
  assert.strictEqual(e.materials.find(m => m.material.id === 'mdf').sheets, 1);
  assert.strictEqual(e.hardware.find(h => h.kind === 'hinge').cost, 1500);
  assert.strictEqual(e.total, Math.round((e.materialsCost + e.edgesCost + e.hardwareCost + 5000) * 1.3));
});

test('ручной ввод и количество изделий', () => {
  const o = order({ materials: [chip] });
  o.products.push({ id: 's', name: 'Стол', source: 'manual', quantity: 2,
    parts: [{ id: 't', name: 'Столешница', length: 1200, width: 600, quantity: 1, materialID: 'chip', edges: Core.allEdges('e') }],
    hardware: [{ kind: 'leg', name: 'Опора', quantity: 4, unitPrice: 200 }] });
  const e = Core.estimate(o);
  assert.strictEqual(e.hardware[0].quantity, 8);
  assert.strictEqual(e.hardware[0].cost, 1600);
  assert.strictEqual(e.edges[0].meters, 8.0);
});

test('CSV', () => {
  const o = order({ materials: [chip] });
  o.products.push({ id: 'p', name: 'Полка', source: 'manual', quantity: 1, hardware: [],
    parts: [{ id: 'x', name: 'Полка', length: 800, width: 250, quantity: 3, materialID: 'chip', edges: Core.edges('e') }] });
  assert.ok(Core.partsCSV(o).includes('Полка: Полка;ДСП 16 белый;16;800;250;3;нет;ПВХ 0.8;;;'));
});

test('новый заказ переносит материалы и цены', () => {
  const a = Core.newOrder();
  a.materials[0].pricePerSheet = 4000; a.customer.name = 'Иванов';
  const b = Core.newOrder(a);
  assert.strictEqual(b.materials[0].pricePerSheet, 4000);
  assert.strictEqual(b.customer.name, '');
  assert.notStrictEqual(b.id, a.id);
});

test('номера деталей постоянны и уникальны', () => {
  const o = order();
  o.products.push({ id: 'w1', name: 'Шкаф', source: 'template', params: wardrobe, quantity: 1, hardware: [] });
  o.products.push({ id: 'w2', name: 'Шкаф 2', source: 'template', params: wardrobe, quantity: 1, hardware: [] });
  const a = Core.allParts(o).map(p => p.id), b = Core.allParts(o).map(p => p.id);
  assert.deepStrictEqual(a, b);
  assert.strictEqual(new Set(a).size, a.length);
});

test('сцена: модули в ряд, верхние на высоте', () => {
  const o = order();
  o.products.push({ id: 'b', name: 'Тумба', source: 'template', quantity: 2, hardware: [],
    params: { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, doors: 1, shelves: 1, plinthHeight: 0 } });
  o.products.push({ id: 'u', name: 'Верх', source: 'template', quantity: 1, hardware: [],
    params: { ...wardrobe, kind: 'wallCabinet', width: 600, height: 720, depth: 300, doors: 1, shelves: 1, plinthHeight: 0 } });
  const s = Core.scene(o);
  assert.strictEqual(s.width, 1200);
  const upSide = s.items.find(i => i.productId === 'u' && i.role === 'side');
  assert.strictEqual(upSide.y, 100 + 720 + 38 + 650);
  assert.ok(s.items.some(i => i.productId === 'b' && i.copy === 1 && i.x >= 600));
});

test('этикетки и QR', () => {
  const o = order({ id: 'ord1' });
  o.products.push({ id: 'w', name: 'Шкаф', source: 'template', params: wardrobe, quantity: 1, hardware: [] });
  const ls = Core.labels(o);
  const total = Core.allParts(o).reduce((a, p) => a + p.quantity, 0);
  assert.strictEqual(ls.length, total);
  assert.ok(ls.filter(l => l.materialID === 'chip').every(l => l.sheet >= 1 && l.sheets === 2));
  const code = Core.qrCode('https://x.github.io/mebel-calc/', 'ord1', ls[0].partId, 2);
  assert.deepStrictEqual(Core.parseQr(code), { orderId: 'ord1', partId: ls[0].partId, k: 2 });
  assert.strictEqual(Core.parseQr('hello'), null);
});

test('сцена: столешница над рядом тумб, мойка, открытые двери', () => {
  const o = order();
  const base = { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, doors: 2, shelves: 1, plinthHeight: 0 };
  o.products.push({ id: 'm', name: 'Мойка', source: 'template', quantity: 1, hardware: [], params: { ...base, width: 800 } });
  o.products.push({ id: 'b', name: 'Тумба', source: 'template', quantity: 1, hardware: [], params: base });
  const s = Core.scene(o);
  const tops = s.decor.filter(d => d.role === 'countertop');
  assert.strictEqual(tops.length, 1);
  assert.deepStrictEqual([tops[0].x, tops[0].dx, tops[0].y], [0, 1400, 820]);
  assert.ok(s.decor.some(d => d.role === 'sink'));
  assert.strictEqual(s.decor.filter(d => d.role === 'handle').length, 4);
  const open = Core.scene(o, { open: true });
  const door = open.items.find(i => i.role === 'door');
  assert.ok(door.dz > door.dx, 'открытая дверь развёрнута вперёд');
  assert.strictEqual(open.decor.filter(d => d.role === 'handle').length, 0);
});

test('старт от правой стены: модули идут влево, верх над столешницей', () => {
  const o = order({ layout: { wallLength: 3000, start: 'right', legs: 100, countertop: 38, upperGap: 650 } });
  const base = { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, doors: 1, shelves: 1, plinthHeight: 0 };
  o.products.push({ id: 'a', name: 'A', source: 'template', quantity: 1, hardware: [], params: base });
  o.products.push({ id: 'b', name: 'B', source: 'template', quantity: 1, hardware: [], params: { ...base, width: 800 } });
  o.products.push({ id: 'u', name: 'U', source: 'template', quantity: 1, hardware: [], params: { ...base, kind: 'wallCabinet', depth: 300 } });
  const s = Core.scene(o);
  const side = id => s.items.filter(i => i.productId === id && i.role === 'side');
  assert.strictEqual(Math.max(...side('a').map(i => i.x + i.dx)), 3000);
  assert.strictEqual(Math.max(...side('b').map(i => i.x + i.dx)), 2400);
  assert.strictEqual(side('u')[0].y, 100 + 720 + 38 + 650);
});

test('услуги в смете', () => {
  const o = order({ services: [{ name: 'Порезка', unit: 'sheet', price: 100 }, { name: 'Кромкование', unit: 'edge_m', price: 10 }, { name: 'Сборка', unit: 'module', price: 300 }, { name: 'Доставка', unit: 'order', price: 500 }] });
  o.products.push({ id: 'w', name: 'Шкаф', source: 'template', params: wardrobe, quantity: 2, hardware: [] });
  const e = Core.estimate(o);
  const by = n => e.services.find(s => s.name === n);
  const sheets = e.materials.reduce((a, m) => a + m.sheets, 0);
  assert.strictEqual(by('Порезка').cost, sheets * 100);
  assert.strictEqual(by('Сборка').cost, 600);
  assert.strictEqual(by('Доставка').cost, 500);
  assert.ok(by('Кромкование').quantity > 0);
  assert.strictEqual(e.costPrice, e.materialsCost + e.edgesCost + e.hardwareCost + e.servicesCost + e.laborCost);
});

test('новый заказ из справочника', () => {
  const c = Core.defaultCatalog();
  c.materials[0].pricePerSheet = 1500;
  const o = Core.newOrder(null, c);
  assert.strictEqual(o.materials[0].name, 'ДСП 16 белый');
  assert.strictEqual(o.materials[0].pricePerSheet, 1500);
  assert.strictEqual(o.services.length, 5);
  assert.strictEqual(o.layout.start, 'left');
});

test('график: срок в рабочих днях и события', () => {
  assert.strictEqual(Core.addWorkdays('2026-12-11', 1), '2026-12-14'); // пт + 1 = пн
  assert.strictEqual(Core.addWorkdays('2026-12-14', 52), '2027-02-24');
  assert.strictEqual(Core.workdaysBetween('2026-12-14', '2027-02-24'), 52);
  assert.strictEqual(Core.workdaysBetween('2026-12-14', '2026-12-11'), -1);
  const o = order({ date: '2026-12-10', schedule: { termDays: 52, prepay: '2026-12-14', install: '2027-02-20', done: { measure: true } } });
  assert.strictEqual(Core.deadline(o), '2027-02-24');
  const ev = Core.orderEvents(o);
  assert.deepStrictEqual(ev.map(e => e.type), ['measure', 'prepay', 'install', 'deadline']);
  assert.strictEqual(Core.orderStage(o).key, 'prepay');
  o.schedule.done = { measure: true, prepay: true, install: true, close: true };
  assert.strictEqual(Core.orderStage(o).key, 'closed');
  assert.ok(!Core.orderEvents(o).some(e => e.type === 'deadline'));
});

test('конструктор: стойка делит полки, штанга, купе', () => {
  const o = order();
  const p = { ...wardrobe, width: 1200, height: 2200, depth: 600, doors: 2, drawers: 0, shelves: 0, plinthHeight: 70, doorType: 'sliding',
    inner: { partitions: [{ x: 592 }], shelves: [{ x: 300, y: 1800 }, { x: 900, y: 1800 }, { x: 300, y: 1000, fixed: true }], rods: [{ x: 900, y: 1650 }] } };
  const b = Core.buildTemplate(p, o, 'w');
  const part = b.parts.find(x => x.role === 'partition');
  assert.strictEqual(part.quantity, 1);
  assert.strictEqual(part.length, 2200 - 16 - 70 - 16);
  const sh = b.parts.filter(x => x.role === 'shelf');
  // левая секция 16..592 = 576-2, правая 608..1184 = 576-2
  assert.deepStrictEqual(sh.map(x => [x.name, x.length, x.quantity]).sort((a, b) => a[0].localeCompare(b[0])), [['Полка', 574, 2], ['Полка стационарная', 576, 1]]);
  assert.ok(b.hardware.some(h => h.kind === 'rod' && h.quantity === 0.57));
  assert.ok(b.hardware.some(h => h.kind === 'slidingSet' && h.quantity === 2));
  assert.ok(!b.hardware.some(h => h.kind === 'hinge' || h.kind === 'handle'));
  assert.strictEqual(b.extras.length, 1);
  o.products.push({ id: 'w', name: 'Купе', source: 'template', quantity: 1, hardware: [], params: p });
  const s = Core.scene(o);
  assert.ok(s.decor.some(d => d.role === 'rod' && d.productId === 'w'));
  assert.ok(!s.decor.some(d => d.role === 'handle'));
  assert.ok(!Core.scene(o, { open: true }).items.some(i => i.role === 'door'));
});

test('угол кухни: модули второй стены повёрнуты и не пересекают первую', () => {
  const o = order({ layout: { wallLength: 3000, start: 'left', corner: true, wall2Length: 2000, baseDepth: 560, upperDepth: 300 } });
  const base = { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, doors: 1, shelves: 1, plinthHeight: 0 };
  o.products.push({ id: 'a', name: 'A', source: 'template', quantity: 1, hardware: [], params: { ...base, width: 1000, blind: 550 } });
  o.products.push({ id: 'b', name: 'B', source: 'template', quantity: 1, hardware: [], wall: 2, params: base });
  const s = Core.scene(o);
  const a = s.items.filter(i => i.productId === 'a'), b = s.items.filter(i => i.productId === 'b');
  const bb = l => ({ x0: Math.min(...l.map(i => i.x)), x1: Math.max(...l.map(i => i.x + i.dx)), z0: Math.min(...l.map(i => i.z)), z1: Math.max(...l.map(i => i.z + i.dz)) });
  const A = bb(a), B = bb(b);
  assert.ok(B.x0 >= -5 && B.x1 <= 620, 'вторая стена слева, глубина вдоль x');
  assert.ok(B.z0 >= A.z1 - 1, 'модуль второй стены начинается за первым рядом');
  assert.ok(a.some(i => i.role === 'blind'));
  const door = Core.buildTemplate(o.products[0].params, o).parts.find(p => p.role === 'door');
  assert.strictEqual(door.width, 1000 - 4 - 550 - 3);
  assert.ok(s.decor.filter(d => d.role === 'wall').length === 2);
  assert.ok(s.decor.some(d => d.role === 'apron') && s.decor.some(d => d.role === 'shadow'));
});

test('проверка расстановки: верхний над пеналом и длина стены', () => {
  const o = Core.newOrder(null, Core.defaultCatalog());
  o.layout = { ...Core.layoutOf(o), wallLength: 1500 };
  const pen = Core.templateProduct(o, 'wardrobe'); Object.assign(pen.params, { width: 600, height: 2100 }); pen.name = 'Пенал';
  const base = Core.templateProduct(o, 'baseCabinet'); Object.assign(base.params, { width: 1000 });
  const up = Core.templateProduct(o, 'wallCabinet'); Object.assign(up.params, { width: 800 }); up.name = 'Верхний';
  o.products = [pen, base, up];
  const w = Core.layoutWarnings(o);
  assert.ok(w.some(x => /длиннее стены на 100/.test(x)), w.join('; '));
  assert.ok(w.some(x => /«Верхний» залезает на «Пенал» на 600/.test(x)), w.join('; '));
  up.gapBefore = 600; o.layout.wallLength = 1600;
  assert.deepStrictEqual(Core.layoutWarnings(o), []);
});

test('скидка мебельщика и стартовые цены из Базиса', () => {
  const Bz = require('../bazis.js');
  const c = Core.defaultCatalog(); const n = Bz.seedPrices(c, Core.uid);
  assert.ok(n > 10);
  assert.ok(c.materials.find(m => m.name === 'ДСП 16 белый').pricePerSheet > 3000);
  assert.equal(c.hardwarePrices.hinge, 70);
  assert.equal(Bz.seedPrices(c, Core.uid), 0);
  c.materials[0].pricePerSheet = 1234; Bz.seedPrices(c, Core.uid); assert.equal(c.materials[0].pricePerSheet, 1234);
  const o = Core.newOrder(null, c);
  o.products.push({ id: 'p', name: 'Тумба', source: 'template', quantity: 1, params: { kind: 'baseCabinet', width: 600, height: 720, depth: 560, doors: 2, shelves: 1, drawers: 0 } });
  const a = Core.estimate(o); o.discountPercent = 10; const b = Core.estimate(o);
  assert.ok(Math.abs(b.discountAmount - (a.materialsCost + a.edgesCost + a.hardwareCost) * 0.1) < 0.01);
  assert.ok(Math.abs(a.costPrice - b.costPrice - b.discountAmount) < 0.01);
});

test('перевод шаблона в «Деталями»: свои id, позиции и та же геометрия', () => {
  const o = Core.newOrder(null, Core.defaultCatalog());
  const a = Core.templateProduct(o, 'baseCabinet'), b = Core.templateProduct(o, 'wardrobe');
  o.products.push(a, b);
  const key = i => [i.x, i.y, i.z, i.dx, i.dy, i.dz].map(Math.round).join(',');
  const before = Core.scene(o, {}).items.map(key).sort();
  for (const p of o.products) { const t = Core.buildTemplate(p.params, o); p.source = 'manual'; p.parts = Core.manualize(t.parts); p.fromParams = p.params; }
  const ids = o.products.flatMap(p => p.parts.map(d => d.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(o.products.every(p => p.parts.every(d => d.pos && !d.geo)));
  assert.deepEqual(Core.scene(o, {}).items.map(key).sort(), before);
  assert.equal(o.products[1].parts.filter(d => /^Боковина/.test(d.name)).every(d => d.pos.o === 'v'), true);
});

test('присадка по правилам', () => {
  assert.deepStrictEqual([700, 900, 1500, 1900, 2100].map(h => Core.hingeCount(h, Core.DRILL)), [2, 2, 3, 4, 5]);
  const base = { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, shelves: 1, doors: 2, drawers: 0 };
  const r = Core.buildTemplate(base, order());
  const q = k => (r.hardware.find(h => h.kind === k) || {}).quantity;
  assert.strictEqual(q('hinge'), 4);
  assert.strictEqual(q('leg'), 4);
  assert.ok(q('confirmat') > 0);
  assert.ok(r.drill.holes.some(h => h.kind === 'cup') && r.drill.holes.some(h => h.kind === 'confirmat'));
  const m = Core.buildTemplate(base, order({ drill: { joint: 'minifix' } }));
  assert.strictEqual((m.hardware.find(h => h.kind === 'minifix') || {}).quantity, q('confirmat'));
  assert.ok(!m.hardware.find(h => h.kind === 'confirmat' && h.quantity > 0));
});

test('правка деталей шаблона: размер, кол-во, кромка, удаление', () => {
  const o = order(), eid = 'e';
  const params = { ...wardrobe };
  const pid = 'x';
  const base = Core.buildTemplate(params, o, pid);
  const shelf = base.parts.find(d => d.role === 'shelf');
  params.over = { [shelf.id]: { role: 'shelf', length: 700, quantity: 2, edges: { l1: eid, l2: eid } }, [pid + '-plinth']: { role: 'plinth', removed: true } };
  const b = Core.buildTemplate(params, o, pid);
  const s2 = b.parts.find(d => d.id === shelf.id);
  assert.equal(s2.length, 700); assert.equal(s2.quantity, 2); assert.equal(s2.geo.length, 2);
  assert.ok(s2.geo.every(g => g.dx === 700));
  assert.equal(s2.edges.l2, eid);
  assert.ok(!b.parts.some(d => d.role === 'plinth'));
  // Правка не прилипает к чужой детали, если id сменил роль.
  params.over = { [shelf.id]: { role: 'door', length: 1 } };
  assert.equal(Core.buildTemplate(params, o, pid).parts.find(d => d.id === shelf.id).length, shelf.length);
  // Удалённая деталь пропадает из сметы.
  params.over = { [shelf.id]: { role: 'shelf', removed: true } };
  assert.ok(!Core.buildTemplate(params, o, pid).parts.some(d => d.id === shelf.id));
});

test('замер: вывод воды попадает в заднюю стенку и полку тумбы', () => {
  const base = { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, shelves: 1, doors: 2, drawers: 0, plinthHeight: 0 };
  const o = order({ products: [{ id: 'p1', name: 'Тумба', source: 'template', quantity: 1, params: base, hardware: [], parts: [] }],
    layout: { ...Core.DEFAULT_LAYOUT, wallLength: 1600, points: [{ id: 'w1', kind: 'water', x: 300, y: 525 }, { id: 'pw', kind: 'power', x: 1200, y: 900 }] } });
  const hits = Core.pointHits(o);
  assert.ok(hits.some(h => h.role === 'back' && h.pointId === 'w1'));
  assert.ok(!hits.some(h => h.pointId === 'pw'));
  const back = hits.find(h => h.role === 'back');
  assert.strictEqual(back.cw, 44);
  assert.ok(Core.layoutWarnings(o).some(t => /Вода.*заднюю стенку/.test(t)));
  const sc = Core.scene(o);
  assert.strictEqual(sc.decor.filter(b => b.role === 'point').length, 2);
});

test('Viyar: пильные размеры, индексы кромки, cp1251 и zip', () => {
  const thin = { id: 'e', name: 'ПВХ 0,8 мм', pricePerMeter: 25 }, thick = { id: 'f', name: 'ПВХ 2 мм', pricePerMeter: 40 };
  assert.strictEqual(Core.bandThickness(thin), 0.8);
  assert.strictEqual(Core.bandThickness({ name: 'Кромка ABS шоколад 23x0,8мм' }), 0.8);
  const o = order({ edgeBands: [thin, thick], products: [{ id: 'p', name: 'Полки', source: 'manual', quantity: 1, hardware: [], parts: [
    { id: 'a', name: 'Полка', length: 800, width: 300, quantity: 2, materialID: 'chip', edges: { l1: 'f', l2: null, w1: 'e', w2: 'e' } },
    { id: 'b', name: 'Полка', length: 800, width: 300, quantity: 1, materialID: 'chip', edges: { l1: 'f', l2: null, w1: 'e', w2: 'e' } }] }] });
  const v = Core.viyarFile(o, 'chip');
  const lines = v.text.trim().split('\r\n');
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[1], '800;298;3;2;0;1;1;-;1 Полка');
  assert.deepStrictEqual(v.bands.map(b => b.index + ':' + b.thickness), ['1:0.8', '2:2']);
  assert.deepStrictEqual([...Core.cp1251('Дно і')], [0xC4, 0xED, 0xEE, 0x20, 0xB3]);
  const z = Core.zip([{ name: 'а.csv', data: 'x' }]);
  assert.strictEqual(z[0], 0x50); assert.strictEqual(z.length, 30 + 6 + 1 + 46 + 6 + 22);
});

const kitchen = (extra = {}) => order({ layout: { ...Core.DEFAULT_LAYOUT, wallLength: 2000 }, products: [
  { id: 'a', name: 'Мойка', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, kind: 'baseCabinet', width: 800, height: 720, depth: 560, shelves: 0, sink: true } },
  { id: 'b', name: 'Тумба', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, kind: 'baseCabinet', width: 600, height: 720, depth: 560, shelves: 1 } }], ...extra });

test('кухня: столешница, фартук, мойка и смеситель входят в цену', () => {
  const zero = Core.estimate(kitchen());
  assert.deepStrictEqual(zero.kitchen.map(k => [k.key, k.quantity]), [['countertop', 1.4], ['apron', 1.4], ['sink', 1], ['tap', 1]]);
  assert.ok(zero.warnings.includes('Не указана цена: Столешница'));
  const kitchenPrices = { countertop: 1000, apron: 500, sink: 2000, tap: 1500 };
  const full = Core.estimate(kitchen({ kitchenPrices, markupPercent: 50 }));
  assert.strictEqual(full.kitchenCost, 1400 + 700 + 2000 + 1500);
  assert.strictEqual(full.total, Math.round((zero.costPrice + 5600) * 1.5));
  // Свои метры и «у клиента».
  const own = Core.estimate(kitchen({ kitchenPrices, kitchen: { countertop: { qty: 3 }, sink: { off: true }, tap: { off: true } } }));
  assert.strictEqual(own.kitchenCost, 3000 + 700);
  assert.ok(!Core.estimate(kitchen({ kitchen: { sink: { off: true } } })).warnings.some(w => /Мойка/.test(w)));
  assert.deepStrictEqual(Core.estimate(kitchen({ layout: { ...Core.DEFAULT_LAYOUT, noTop: true } })).kitchen, []);
});

test('навесы верхних шкафов и конфирматы ящиков', () => {
  const q = (p, kind, o = order()) => (Core.buildTemplate({ ...wardrobe, ...p }, o).hardware.find(h => h.kind === kind) || {}).quantity || 0;
  assert.strictEqual(q({ kind: 'wallCabinet', height: 720, depth: 300 }, 'hanger'), 2);
  assert.strictEqual(q({ kind: 'baseCabinet', height: 720 }, 'hanger'), 0);
  const base = { kind: 'baseCabinet', width: 600, height: 720, depth: 560, shelves: 0, doors: 0 };
  assert.strictEqual(q({ ...base, drawers: 3 }, 'confirmat') - q({ ...base, drawers: 0 }, 'confirmat'), 24);
  assert.strictEqual(q({ ...base, drawers: 3 }, 'confirmat', order({ drill: Core.DRILL_PROFILES()[1] })), 24);
});

test('сторона петель: по умолчанию, у глухого угла и по выбору', () => {
  assert.deepStrictEqual(Core.hingeSides({}, 1), [true]);
  assert.deepStrictEqual(Core.hingeSides({}, 3), [true, false, false]);
  assert.deepStrictEqual(Core.hingeSides({ blind: 550 }, 1), [false]);
  const params = { ...wardrobe, kind: 'baseCabinet', width: 400, height: 720, depth: 560, shelves: 0, doors: 1, hinges: ['r'] };
  const o = order({ products: [{ id: 'p', name: 'Тумба', source: 'template', quantity: 1, hardware: [], params }] });
  const handle = Core.scene(o).decor.find(b => b.role === 'handle');
  assert.ok(handle.x < 100, 'петли справа — ручка слева');
  assert.ok(Core.productDrill(o.products[0], o).plan.holes.filter(h => h.kind === 'cup').every(h => h.x > 300));
});

test('проверка размеров', () => {
  const w = p => { const pr = { id: 'p', name: 'М', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, ...p } }; return Core.sizeWarnings(pr, order({ products: [pr] })); };
  assert.deepStrictEqual(w({}), []);
  const big = w({ width: 1500, height: 2700, doors: 1 });
  assert.ok(big.some(t => /дверь 1496 × 2626 шире 600/.test(t)));
  assert.ok(big.some(t => /полка 1466 мм прогнётся/.test(t)));
  assert.ok(w({ width: 1500, doors: 3 }).some(t => /двери 2 не на что повесить петли справа/.test(t)));
  assert.ok(w({ kind: 'baseCabinet', width: 600, height: 720, doors: 0, shelves: 0, drawers: 6 }).some(t => /ниже короба/.test(t)));
  assert.ok(Core.layoutWarnings(order({ products: [{ id: 'p', name: 'М', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, width: 1500, doors: 1 } }] })).some(t => /шире 600/.test(t)));
});

test('цоколь тумб: в деталях, раскрое и цене', () => {
  const one = Core.estimate(kitchen());
  const p = one.parts.find(x => x.role === 'plinth');
  assert.deepStrictEqual([p.length, p.width, p.quantity, p.materialID, p.edges.l1], [1400, 100, 1, 'chip', 'e']);
  assert.ok(one.cutting.sheets.some(s => s.placements.some(q => q.partID === p.id)));
  assert.ok(Core.labels(kitchen()).some(l => l.partId === p.id));
  // Длиннее листа — равными частями; зазор между тумбами делит цоколь.
  const long = kitchen(); long.products = long.products.concat({ ...long.products[1], id: 'c', params: { ...long.products[1].params, width: 1600 } });
  assert.deepStrictEqual(Core.plinthParts(long).map(x => [x.length, x.quantity]), [[1500, 2]]);
  const gap = kitchen(); gap.products = [gap.products[0], { ...gap.products[1], gapBefore: 300 }];
  assert.deepStrictEqual(Core.plinthParts(gap).map(x => x.length), [800, 600]);
  // Готовый профиль — по метрам, без деталей; без столешницы цоколь тоже считается.
  const ready = Core.estimate(kitchen({ layout: { ...Core.DEFAULT_LAYOUT, plinthMat: 'ready', noTop: true }, kitchenPrices: { plinth: 100 } }));
  assert.ok(!ready.parts.some(x => x.role === 'plinth'));
  assert.deepStrictEqual(ready.kitchen.map(k => [k.key, k.quantity, k.cost]), [['plinth', 1.4, 140]]);
  assert.deepStrictEqual(Core.plinthParts(kitchen({ layout: { ...Core.DEFAULT_LAYOUT, legs: 0 } })), []);
  // Угол: цоколь второй стены доходит до первой.
  const c = kitchen({ layout: { ...Core.DEFAULT_LAYOUT, corner: true, wallLength: 2000, wall2Length: 2000 } }); c.products = [c.products[0], { ...c.products[1], wall: 2 }];
  assert.deepStrictEqual(Core.plinthParts(c).map(x => x.length), [800, 700]);
  // Узкий зазор у угла под планку: цоколь и столешница его накрывают.
  const m = () => Core.kitchenLines(c).find(k => k.key === 'countertop').auto; assert.strictEqual(m(), 1.4);
  c.products[1] = { ...c.products[1], gapBefore: 50 };
  assert.deepStrictEqual(Core.plinthParts(c).map(x => x.length), [800, 750]); assert.strictEqual(Math.round(m() * 100), 145);
});

test('полки и стойки: по центру и на равные части', () => {
  // Шкаф с картинки Дмитрия: две стойки, в секциях 2, 4 и 3 полки.
  const inner = { partitions: [{ x: 555 }, { x: 1520 }], shelves: [[280, 954], [280, 1411], [1000, 498], [1000, 954], [1000, 1337], [1000, 1756], [2000, 727], [2000, 1064], [2000, 1598]].map(([x, y]) => ({ x, y })), rods: [{ x: 2000, y: 1500 }] };
  const make = inn => ({ id: 'p', name: 'Ш', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, width: 2500, height: 2200, shelves: 0, doors: 0, drawers: 0, plinthHeight: 70, inner: JSON.parse(JSON.stringify(inn)) } });
  const o = order({ products: [] }), geo = p => Core.buildTemplate(p.params, o, 'p');
  const gaps = (p, idx) => { const b = geo(p), ys = idx.map(i => b.innerGeo.shelves[i].y).sort((a, c) => a - c); return [...ys, b.innerTop].map((y, k) => y - (k ? ys[k - 1] + b.t : b.innerBottom)); };
  const even = (g, d = 1) => assert.ok(Math.max(...g) - Math.min(...g) <= d, g.join());
  let p = make(inner);
  // Выбрана полка второй секции: двигается только эта секция.
  assert.deepStrictEqual(Core.alignBoards(p, o, 'h', 'equal', 3).total, 4);
  even(gaps(p, [2, 3, 4, 5])); assert.strictEqual(p.params.inner.shelves[0].y, 954); assert.strictEqual(p.params.inner.shelves[6].y, 727);
  // Без выбора — все секции, штанга едет за своей полкой.
  assert.strictEqual(Core.alignBoards(p, o, 'h', 'equal').total, 9);
  even(gaps(p, [0, 1])); even(gaps(p, [6, 7, 8]));
  assert.strictEqual(p.params.inner.shelves[8].y - p.params.inner.rods[0].y, 98);
  assert.strictEqual(Core.alignBoards(p, o, 'h', 'equal').moved, 0);
  // По центру между соседними полками.
  p = make(inner); Core.alignBoards(p, o, 'h', 'center', 7);
  assert.strictEqual(p.params.inner.shelves[7].y, Math.round((727 + 16 + 1598 - 16) / 2));
  assert.strictEqual(Core.alignBoards(p, o, 'h', 'center').reason, 'pick');
  // Стойки: секции равны, полки остаются в своих секциях.
  p = make(inner); Core.alignBoards(p, o, 'v', 'equal');
  const g = geo(p).innerGeo; even([g.partitions[0].x - 16, g.partitions[1].x - g.partitions[0].x - 16, 2484 - g.partitions[1].x - 16]);
  assert.deepStrictEqual(g.shelves.map(q => q.x < 500 ? 1 : q.x < 1300 ? 2 : 3), [1, 1, 2, 2, 2, 2, 3, 3, 3]);
  // Полка, на которой стоит антресольная стойка, не двигается; остальные делят место под ней.
  p = make({ partitions: [{ x: 1200, y0: 1716 }], shelves: [{ x: 1250, y: 1700 }, { x: 1250, y: 300 }, { x: 1250, y: 400 }], rods: [] });
  assert.strictEqual(Core.alignBoards(p, o, 'h', 'center', 0).reason, 'post');
  Core.alignBoards(p, o, 'h', 'equal');
  assert.deepStrictEqual(p.params.inner.shelves.map(q => q.y), [1700, 613, 1157]);
  // Ящики за дверями: место делится над ними.
  p = make({ partitions: [], shelves: [{ x: 500, y: 900 }], rods: [] }); Object.assign(p.params, { width: 1000, doors: 2, drawers: 2 });
  Core.alignBoards(p, o, 'h', 'center'); const b = geo(p);
  assert.strictEqual(p.params.inner.shelves[0].y, Math.round((b.drawersTop + b.innerTop - 16) / 2)); assert.ok(b.drawersTop > 400);
});

test('выравнивание в изделии деталями', () => {
  const o = order({ products: [] }), t = { id: 'p', source: 'template', params: { ...wardrobe, width: 1000, height: 2000, shelves: 0, doors: 0, drawers: 0, plinthHeight: 0, inner: { partitions: [{ x: 300 }], shelves: [{ x: 100, y: 300 }, { x: 100, y: 500 }, { x: 700, y: 900 }], rods: [] } } };
  const p = { id: 'p', source: 'manual', parts: Core.manualize(Core.buildTemplate(t.params, o, 'p').parts) };
  const at = r => p.parts.findIndex(d => r.test(d.name)), post = at(/Стойка/), left = p.parts.findIndex(d => /Полка/.test(d.name) && d.pos.y === 300), right = p.parts.findIndex(d => /Полка/.test(d.name) && d.pos.y === 900);
  assert.strictEqual(Core.alignBoards(p, o, 'h', 'equal', left).total, 2);
  assert.deepStrictEqual(p.parts.filter(d => /Полка/.test(d.name)).map(d => d.pos.y).sort((a, b) => a - b), [661, 900, 1323]);
  // Стойка в центр: соседние полки меняют длину вместе с секцией.
  Core.alignBoards(p, o, 'v', 'center', post);
  assert.strictEqual(p.parts[post].pos.x, 492);
  assert.deepStrictEqual([p.parts[left].length, p.parts[right].length, p.parts[right].pos.x], [474, 474, 509]);
  assert.strictEqual(Core.alignKind(p.parts[at(/Дно/)]), ''); assert.strictEqual(Core.alignKind(p.parts[at(/Боковина/)]), '');
});

test('проверка перед распилом', () => {
  const pr = (params, x = {}) => ({ id: 'p', name: 'М', source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, facadeEdgeID: 'e', ...params }, ...x });
  const run = (p, x = {}) => Core.checkOrder(order({ products: [].concat(p), ...x })).filter(q => q.level !== 'price' && q.level !== 'fine'); // напоминание о чистовом замере проверяет fine.test.js
  const has = (l, level, re) => assert.ok(l.some(q => q.level === level && re.test(q.text)), JSON.stringify(l));
  const inner = (shelves, partitions = [], rods = []) => ({ inner: { shelves, partitions, rods } });
  assert.deepStrictEqual(run(pr({})), []);
  assert.deepStrictEqual(Core.checkOrder(order())[0].go, { panel: 'add' });
  // Распил неверный: нет материала, больше листа, нулевой размер, удалённая кромка.
  has(run(pr({ bodyMaterialID: 'нет' })), 'stop', /материал не выбран/);
  has(run(pr({ height: 3000 })), 'stop', /Боковина» 3000 × 580 больше листа/);
  has(run({ id: 'm', name: 'Р', source: 'manual', quantity: 1, hardware: [], parts: [{ id: 'd', name: 'Полка', role: 'other', length: 0, width: 300, quantity: 1, materialID: 'chip', edges: { l1: 'e' } }] }), 'stop', /не задан размер/);
  const lost = run(pr({ bodyEdgeID: 'старая' })); has(lost, 'stop', /кромки уже нет/); assert.strictEqual(lost[0].go.productId, 'p'); assert.ok(lost[0].go.partId);
  // Внутри модуля.
  has(run(pr(inner([{ x: 500, y: 1000 }, { x: 500, y: 1008 }]))), 'warn', /полка на высоте 1000 и полка на высоте 1008 занимают одно место/);
  has(run(pr({ drawers: 2, ...inner([{ x: 500, y: 300 }]) })), 'warn', /мешает ящикам: они занимают место до 438 мм/);
  has(run(pr({ drawers: 2, ...inner([], [{ x: 500 }]) })), 'warn', /стойка в 500 мм от левого края мешает ящикам/);
  has(run(pr({ depth: 250, drawers: 2, shelves: 0 })), 'warn', /мала для ящика/);
  has(run(pr({ depth: 400, ...inner([], [], [{ x: 500, y: 1700 }]) })), 'warn', /плечики/);
  // Петля: после сдвига по подсказке замечание уходит.
  const hinge = y => run(pr(inner([{ x: 500, y }]))).find(q => /петлю/.test(q.text)), h = hinge(1130); assert.ok(h);
  const [, by, dir] = h.text.match(/на (\d+) мм (ниже|выше)/); assert.ok(!hinge(1130 + (dir === 'выше' ? +by : -by)));
  // Кромка: ни одной стороны — замечание, у купе профиль; больше двух видов — предел файла Viyar.
  has(run(pr({ facadeEdgeID: null })), 'warn', /без кромки дверь$/);
  assert.deepStrictEqual(run(pr({ facadeEdgeID: null, doorType: 'sliding' })), []);
  // Цена и вырезы не считаются ошибками распила.
  assert.strictEqual(Core.checkOrder(order({ products: [pr({})] })).filter(q => q.level === 'price').length, 1);
  const pt = run(pr({}), { layout: { ...Core.DEFAULT_LAYOUT, points: [{ id: 't', kind: 'power', x: 500, y: 1500, w: 80, h: 80 }] } });
  assert.ok(pt.length && pt.every(q => q.level === 'note'), JSON.stringify(pt));
});

test('двери и ящики в углу: что они заденут', () => {
  const m = (id, kind, params, x = {}) => ({ id, name: id, source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, kind, height: 720, depth: 300, shelves: 1, doors: 1, ...params }, ...x });
  const L = { ...Core.DEFAULT_LAYOUT, corner: true, wallLength: 2800, wall2Length: 1800 };
  const run = (products, lay = {}) => Core.openingClashes(order({ layout: { ...L, ...lay }, products }));
  const A = x => m('а', 'wallCabinet', { width: 650, blind: 350, ...x }), B = x => m('б', 'wallCabinet', { width: 800, doors: 2 }, { wall: 2, ...x });
  // Глухая часть 300 при глубине 300: дверь закрыта фасадом второй стены; по подсказкам замечания уходят.
  const bad = run([A({ blind: 300 }), B()]);
  assert.deepStrictEqual(bad.map(q => q.type), ['block', 'block', 'pair']);
  assert.match(bad[0].text, /^«а» \(В1\): дверь не откроется до конца, упрётся в «б» \(В2\) — сделайте глухую часть \d+ мм$/);
  const blind = +bad[0].text.match(/часть (\d+)/)[1], gap = +bad[1].text.match(/перед» (\d+)/)[1];
  const good = run([A({ blind }), B({ gapBefore: gap })]);
  assert.deepStrictEqual(good.map(q => [q.type, q.productIds]), [['pair', ['а', 'б']]]);
  // Угол справа — то же самое зеркально.
  assert.deepStrictEqual(run([A({ blind: 300, blindSide: 'right' }), B()], { start: 'right' }).map(q => q.type), ['block', 'block', 'pair']);
  // Прямая стена, купе и модули на разной высоте друг другу не мешают.
  assert.deepStrictEqual(run([A(), B()], { corner: false }), []);
  assert.deepStrictEqual(run([A(), m('т', 'baseCabinet', { width: 600, depth: 560, doors: 0, drawers: 3 }, { wall: 2 })]), []);
  // В проверке: «упрётся» нужно решить до распила, «по очереди» — только знать.
  const lv = Core.checkOrder(order({ layout: L, products: [A({ blind: 300, facadeEdgeID: 'e' }), B()] })).filter(q => /заден|упр/.test(q.text)).map(q => q.level);
  assert.deepStrictEqual(lv, ['warn', 'warn', 'use']);
});

test('планка у угла: закрывает зазор, идёт в раскрой и цену', () => {
  const m = (id, kind, params, x = {}) => ({ id, name: id, source: 'template', quantity: 1, hardware: [], params: { ...wardrobe, kind, height: 720, shelves: 0, doors: 1, facadeEdgeID: 'e', ...params }, ...x });
  const make = (gap, lay = {}) => order({ layout: { ...Core.DEFAULT_LAYOUT, corner: true, wallLength: 2800, wall2Length: 1800, ...lay }, products: [
    m('н', 'baseCabinet', { width: 1000, depth: 560, blind: 620 }), m('в', 'wallCabinet', { width: 650, depth: 300, blind: 350 }),
    m('н2', 'baseCabinet', { width: 600, depth: 560, doors: 0, drawers: 3 }, { wall: 2, gapBefore: gap }), m('в2', 'wallCabinet', { width: 800, depth: 300, doors: 2 }, { wall: 2, gapBefore: gap })] });
  // Низ: ряд начинается в 600 + 50 мм от угла, фасады первой стены кончаются на 578. Верх: 300 + 50 − 318.
  const o = make(50), ps = Core.stripParts(o);
  assert.deepStrictEqual(ps.map(p => [p.length, p.width, p.materialID, p.edges.l1]), [[716, 72, 'mdf', 'e'], [716, 32, 'mdf', 'e']]);
  const e = Core.estimate(o);
  assert.ok(ps.every(p => e.cutting.sheets.some(s => s.placements.some(q => q.partID === p.id))) && Core.labels(o).some(l => l.partId === 'strip-1'));
  assert.ok(Core.viyarFile(o, 'mdf').text.split('\r\n').some(l => l.startsWith('716;72;1;')));
  // В 3D планка встаёт вплотную между фасадами обеих стен, слева и справа.
  for (const start of ['left', 'right']) {
    const s = Core.scene(make(50, { start })), b = s.decor.find(q => q.role === 'strip' && !q.upper), d = s.items.find(q => q.productId === 'н2' && q.role === 'side');
    assert.strictEqual(b.z, 578); assert.strictEqual(b.dz, 72); assert.ok(d);
    assert.strictEqual(Math.min(...s.items.filter(q => q.productId === 'н2').map(q => q.z)), 650);
  }
  // Без зазора, с широким проёмом, на прямой стене и при отключении планки нет.
  for (const x of [make(0), make(400), make(50, { corner: false }), make(50, { noStrip: true })]) assert.deepStrictEqual(Core.stripParts(x), []);
  assert.deepStrictEqual(Core.openingClashes(o).filter(q => q.type === 'block'), []);
});

const applRow = (list, layout = {}) => {
  const o = order({ layout: { ...Core.DEFAULT_LAYOUT, wallLength: 3600, ...layout } });
  o.products = list.map(([kind, q], i) => { const p = Core.templateProduct(o, kind); p.id = 'm' + i; p.name = 'М' + (i + 1); Object.assign(p.params, { height: 720, depth: kind === 'wallCabinet' ? 300 : 560, doors: 1, shelves: 0, drawers: 0 }, q); return p; });
  return o;
};
test('техника: приборы занимают место в ряду, но деталей и цены не дают', () => {
  const o = applRow([['baseCabinet', { width: 600 }], ['wardrobe', { appl: 'stove', width: 600, height: 850, depth: 600 }], ['baseCabinet', { width: 800 }], ['wardrobe', { appl: 'fridge', width: 600, height: 2000, depth: 650 }]]);
  const only = { ...o, products: o.products.filter(p => !p.params.appl) }, sc = Core.scene(o);
  assert.deepStrictEqual(sc.modules.map(m => [m.ox, m.W]), [[0, 600], [600, 600], [1200, 800], [2000, 600]]);
  assert.strictEqual(sc.floorWidth, 2600);
  assert.strictEqual(Core.allParts(o).filter(p => /М2|М4/.test(p.name)).length, 0);
  // Плита прерывает столешницу и цоколь, фартук за ней идёт дальше.
  assert.deepStrictEqual(sc.decor.filter(b => b.role === 'countertop').map(b => [b.x, b.dx]), [[0, 600], [1200, 800]]);
  assert.deepStrictEqual(sc.decor.filter(b => b.role === 'apron').map(b => [b.x, b.dx]), [[0, 2000]]);
  assert.deepStrictEqual(Core.plinthRuns(o).map(r => r.length), [600, 800]);
  const a = Core.estimate(o), b = Core.estimate(only);
  assert.strictEqual(a.parts.filter(p => p.productId).length, b.parts.filter(p => p.productId).length);
  assert.strictEqual(a.hardwareCost, b.hardwareCost);
  assert.deepStrictEqual(Core.applianceList(o).map(q => q.name), ['Плита', 'Холодильник']);
});
test('посудомойка: один фасад под общей столешницей и опора с двух сторон', () => {
  const o = applRow([['baseCabinet', { width: 600 }], ['baseCabinet', { appl: 'dish', width: 600 }], ['baseCabinet', { width: 600 }]]);
  assert.deepStrictEqual(Core.productParts(o.products[1], o).map(p => [p.name, p.length, p.width, p.quantity]), [['Фасад посудомойки', 716, 596, 1]]);
  assert.deepStrictEqual(Core.productHardware(o.products[1], o).map(h => h.kind), ['handle']);
  const sc = Core.scene(o);
  assert.deepStrictEqual(sc.decor.filter(b => b.role === 'countertop').map(b => [b.dx, b.dz]), [[1800, 600]]);
  assert.deepStrictEqual(Core.applWarnings(o), []);
  // Дверца откидывается вниз, а не вбок.
  const f = Core.scene(o, { open: true }).items.find(b => b.role === 'applFront'); assert.ok(f.dy < 30 && f.dz > 700);
  o.products.pop(); assert.match(Core.applWarnings(o)[0].text, /справа нет тумбы/);
  o.layout.legs = 80; assert.match(Core.applWarnings(o)[0].text, /под столешницей 800 мм/);
});
test('духовка: ниша, полка, панель снизу; детали не пересекаются с прибором', () => {
  const o = applRow([['baseCabinet', { width: 400 }], ['baseCabinet', { appl: 'oven', hob: true, width: 600, doors: 2, drawers: 3 }], ['wallCabinet', { width: 400 }], ['wallCabinet', { hoodIn: true, width: 600 }]]);
  const b = Core.buildTemplate(o.products[1].params, o, 'x'), by = r => b.parts.filter(p => p.role === r);
  assert.strictEqual(by('back').length + by('door').length + by('drawerFront').length, 0);
  const shelf = by('shelf')[0].geo[0], panel = by('blind')[0].geo[0], rail = by('rail')[0].geo[0], front = b.extras.find(x => x.dx === 595);
  assert.strictEqual(rail.y - shelf.y - shelf.dy, 590);
  assert.ok(front.y - panel.y - panel.dy >= 2 && front.y + front.dy <= 718);
  assert.ok(b.hardware.some(h => h.kind === 'confirmat') && !b.hardware.some(h => ['hinge', 'handle', 'shelfSupport'].includes(h.kind)));
  assert.deepStrictEqual(Core.insideWarnings(o.products[1], o), []);
  assert.deepStrictEqual(Core.applWarnings(o).map(q => q.level), ['use']); // 650 мм: для газовой мало
  o.products[1].params.width = 550; assert.ok(Core.applWarnings(o).some(q => /внутри 518 мм/.test(q.text)));
  o.products[1].params.width = 600; o.products[2].params.width = 700; assert.ok(Core.applWarnings(o).some(q => /смещена от плиты на 300/.test(q.text)));
  o.layout.upperGap = 600; assert.ok(Core.applWarnings(o).some(q => q.level === 'warn' && /до вытяжки 600/.test(q.text)));
});
const noClash = (b, o) => {
  // Доски корпуса и прибор не пересекаются, двери и панели не накладываются друг на друга.
  const all = b.parts.flatMap(d => d.geo.map(g => ({ n: d.name, ...g }))), hit = (a, c) => ['x', 'y', 'z'].every(k => Math.min(a[k] + a['d' + k], c[k] + c['d' + k]) - Math.max(a[k], c[k]) > 0.5);
  all.forEach((a, i) => all.slice(i + 1).forEach(c => assert.ok(!hit(a, c), `${a.n} / ${c.n}`)));
  b.extras.filter(x => x.role === 'appl').forEach(x => all.forEach(a => assert.ok(!hit(a, x), `прибор / ${a.n}`)));
};
test('пенал с духовкой: ниша, двери или ящики снизу, стенка только у закрытых секций', () => {
  const tall = { appl: 'ovenTall', width: 600, height: 2228, depth: 560, doors: 0, shelves: 1, shelvesUp: 2, plinthHeight: 100, ovenAt: 820 };
  const o = applRow([['wardrobe', tall], ['wardrobe', { ...tall, drawers: 2 }]]), [a, d] = o.products.map(p => Core.buildTemplate(p.params, o, p.id));
  noClash(a); noClash(d);
  const nm = (b, r) => b.parts.filter(p => p.role === r).map(p => p.name);
  assert.deepStrictEqual(nm(a, 'door'), ['Дверь нижняя', 'Дверь верхняя']); assert.deepStrictEqual(nm(d, 'door'), ['Дверь верхняя']);
  assert.deepStrictEqual(nm(a, 'back'), ['Задняя стенка, низ', 'Задняя стенка, верх']);
  const sh = a.parts.filter(p => /стационарная/.test(p.name)).map(p => p.geo[0]);
  assert.strictEqual(sh[1].y - sh[0].y - sh[0].dy, 590); assert.strictEqual(sh[0].y + sh[0].dy, 820);
  assert.strictEqual(a.parts.find(p => p.name === 'Полка').quantity, 3);
  // Верх нижней двери вровень с фасадами тумб (цоколь 100 + 720 − 2), зазоры фасадов 3 мм.
  const f = a.parts.filter(p => p.role === 'door').map(p => p.geo[0]); assert.ok(Math.abs(f[0].y + f[0].dy - 818) <= 1);
  assert.strictEqual(a.hardware.find(h => h.kind === 'handle').quantity, 2); assert.strictEqual(d.hardware.find(h => h.kind === 'handle').quantity, 3);
  assert.strictEqual(a.hardware.find(h => h.kind === 'hinge').quantity, 4); assert.strictEqual(d.hardware.find(h => h.kind === 'drawerSlides').quantity, 2);
  assert.deepStrictEqual(Core.applWarnings(o), []); o.products.forEach(p => { assert.deepStrictEqual(Core.insideWarnings(p, o), []); assert.deepStrictEqual(Core.sizeWarnings(p, o), []); });
  o.products[0].params.ovenAt = 1700; assert.match(Core.applWarnings(o)[0].text, /не помещается/);
});
test('пенал под встроенный холодильник: канал сзади, два фасада, петли по типу крепления', () => {
  const q = { appl: 'fridgeIn', width: 600, height: 2228, depth: 560, doors: 0, plinthHeight: 100 }, o = applRow([['wardrobe', q], ['wardrobe', { ...q, slideDoors: true }], ['wardrobe', { ...q, height: 1980 }]]);
  const [a, s, low] = o.products.map(p => Core.buildTemplate(p.params, o, p.id)); [a, s, low].forEach(b => noClash(b));
  assert.deepStrictEqual(a.parts.filter(p => p.role === 'door').map(p => p.name), ['Фасад морозилки', 'Фасад холодильника', 'Дверь верхняя']);
  assert.strictEqual(a.parts.filter(p => p.role === 'back').length, 0);
  for (const r of ['bottom', 'top', 'shelf']) assert.strictEqual(a.parts.find(p => p.role === r).width, 510);
  const shelf = a.parts.find(p => p.role === 'shelf').geo[0]; assert.strictEqual(shelf.y - 116, 1775);
  // Плоские шарниры: петли только у верхней двери. Скользящее крепление: петли у всех.
  assert.strictEqual(a.hardware.find(h => h.kind === 'hinge').quantity, 2); assert.ok(s.hardware.find(h => h.kind === 'hinge').quantity > 6);
  // Без секции сверху верхний фасад закрывает пенал до верха.
  const f = low.parts.filter(p => p.role === 'door'); assert.strictEqual(f.length, 2); assert.ok(1978 - f[1].geo[0].y - f[1].geo[0].dy < 1);
  assert.deepStrictEqual(Core.applWarnings(o), []); o.products.forEach(p => { assert.deepStrictEqual(Core.insideWarnings(p, o), []); assert.deepStrictEqual(Core.sizeWarnings(p, o), []); });
  assert.deepStrictEqual(Core.hingeSides({ ...q, kind: 'wardrobe', hinges: ['r'] }, 3), [false, false, false]);
  o.products[0].params.height = 1800; assert.match(Core.applWarnings(o)[0].text, /ниша 1775 мм не помещается/);
});

test('список закупки: целые листы и метры, отметки «куплено» и докупка после правки', () => {
  const o = order({ products: [{ id: 'a', name: 'Шкаф', quantity: 1, source: 'template', params: { ...wardrobe, inner: { partitions: [], shelves: [], rods: [{ x: 500, y: 1800 }] } }, hardware: [], parts: [] }] });
  const B = Core.purchaseList(o), e = Core.estimate(o), by = (l, k) => l.items.find(x => x.key === k);
  assert.strictEqual(by(B, 'm:chip').qty, e.materials.find(m => m.material.id === 'chip').sheets);
  assert.strictEqual(by(B, 'e:e').qty, Math.ceil(e.edges[0].meters));
  assert.match(B.items.find(x => x.unit === 'м' && x.key.startsWith('h:')).note, /^964 мм$/);
  assert.ok(B.items.every(x => x.unit === 'м' || Number.isInteger(x.qty)));
  o.bought = Object.fromEntries(B.items.map(x => [x.key, x.qty]));
  const all = Core.purchaseList(o); assert.strictEqual(all.open, 0); assert.strictEqual(all.rest, 0);
  o.products[0].quantity = 3;
  const more = by(Core.purchaseList(o), 'm:chip'); assert.ok(!more.done && more.left === more.qty - by(B, 'm:chip').qty && more.left > 0);
  o.discountPercent = 10; assert.ok(Math.abs(by(Core.purchaseList(o), 'm:chip').cost - more.cost * 0.9) < 0.01);
});

// Модуль с материалами теста.
const modOrder = (kind, q) => { const o = applRow([[kind, q]]); return [o, Core.buildTemplate(o.products[0].params, o, o.products[0].id)]; };
test('ящики разной высоты: фасады закрывают тумбу, короб по высоте фасада, крепёж по всем коробам', () => {
  const q = { width: 600, height: 720, depth: 560, shelves: 0, doors: 0, drawers: 3 };
  const [, eq] = modOrder('baseCabinet', q), [o, b] = modOrder('baseCabinet', { ...q, drawerHeights: [140] });
  assert.deepStrictEqual(b.drawerFronts, [140, 285, 285]); assert.deepStrictEqual(eq.drawerFronts, [236, 236, 236]);
  const f = b.parts.filter(p => p.role === 'drawerFront'); assert.deepStrictEqual(f.map(p => [p.length, p.quantity]), [[285, 2], [140, 1]]);
  const g = f.flatMap(p => p.geo).sort((x, y) => x.y - y.y); assert.strictEqual(g[0].y, 2); assert.strictEqual(g[2].y + g[2].dy, 718);
  g.slice(1).forEach((x, i) => assert.strictEqual(x.y - g[i].y - g[i].dy, 3));
  const box = b.parts.filter(p => p.name === 'Ящик: перед/зад'); assert.deepStrictEqual(box.map(p => [p.width, p.quantity]), [[220, 4], [120, 2]]);
  assert.strictEqual(b.parts.find(p => p.name === 'Ящик: дно').quantity, 3);
  for (const k of ['confirmat', 'drawerSlides', 'handle']) assert.strictEqual(b.hardware.find(h => h.kind === k).quantity, eq.hardware.find(h => h.kind === k).quantity);
  assert.deepStrictEqual(Core.sizeWarnings(o.products[0], o), []); assert.deepStrictEqual(Core.insideWarnings(o.products[0], o), []);
  o.products[0].params.drawerHeights = [120]; assert.match(Core.sizeWarnings(o.products[0], o)[0], /120 мм ниже короба .* сделайте его выше/);
  // Больше места, чем есть, фасады не занимают; под дверями остаток забирает дверь.
  assert.strictEqual(Core.drawerSplit(3, 710, [900, 900], false).reduce((a, x) => a + x, 0), 710);
  const [, d] = modOrder('baseCabinet', { ...q, doors: 1, drawers: 2, drawerHeights: [140, 280] }); assert.deepStrictEqual(d.drawerFronts, [140, 280]);
  const door = d.parts.find(p => p.role === 'door').geo[0]; assert.strictEqual(door.y, 2 + 280 + 3 + 140 + 3); assert.strictEqual(door.y + door.dy, 718);
});
test('верхний шкаф с подъёмником: фасады друг над другом, полка на стыке, петли сверху, замечания', () => {
  const q = { width: 800, height: 720, depth: 300, shelves: 1, doors: 2, drawers: 0, doorType: 'lift' }, [o, b] = modOrder('wallCabinet', q), pr = o.products[0];
  noClash(b);
  const f = b.parts.find(p => p.role === 'door'); assert.deepStrictEqual([f.length, f.width, f.quantity, f.lift], [356, 796, 2, true]);
  const s = b.parts.filter(p => p.role === 'shelf'); assert.deepStrictEqual(s.map(p => [p.name, p.quantity]), [['Полка стационарная', 1]]);
  const n = k => (b.hardware.find(h => h.kind === k) || {}).quantity; assert.deepStrictEqual([n('lift'), n('hinge'), n('handle'), n('hanger')], [4, 4, 2, 2]);
  const plates = b.drill.holes.filter(h => h.kind === 'plate'); assert.strictEqual(plates.length, 8); assert.ok(plates.every(h => h.ax === 'y'));
  assert.deepStrictEqual([...new Set(plates.map(h => h.partId))].sort(), [`${pr.id}-shelf`, `${pr.id}-top`]);
  assert.deepStrictEqual(Core.sizeWarnings(pr, o), []); assert.deepStrictEqual(Core.insideWarnings(pr, o), []);
  // Открытый фасад лежит у верхнего края, ручка закрытого — снизу по центру.
  const open = Core.scene(o, { open: true }).items.filter(x => x.lift), shut = Core.scene(o).items.filter(x => x.lift);
  open.forEach((x, i) => { assert.ok(Math.abs(x.y + x.dy - shut[i].y - shut[i].dy) < 0.01); assert.strictEqual(x.dz, 356); });
  const h = Core.handleBox('wallCabinet', shut[0]); assert.strictEqual(h.x + h.dx / 2, shut[0].x + shut[0].dx / 2); assert.ok(h.y < shut[0].y + 60);
  // Лишние полки съёмные и не попадают на стык; один высокий фасад и узкий потолок — замечания.
  Object.assign(pr.params, { shelves: 3 }); const m = Core.buildTemplate(pr.params, o, pr.id); noClash(m); assert.strictEqual(m.parts.filter(p => p.role === 'shelf').reduce((a, p) => a + p.quantity, 0), 3);
  Object.assign(pr.params, { doors: 1, shelves: 1 }); assert.match(Core.sizeWarnings(pr, o)[0], /не больше 600, разделите на два/);
  Object.assign(pr.params, { doors: 2, inner: { partitions: [], shelves: [], rods: [] } }); assert.match(Core.sizeWarnings(pr, o)[0], /нужна стационарная полка на высоте 35\d мм/);
  delete pr.params.inner; o.layout = { ...Core.layoutOf(o), wallHeight: Core.upperY(o) + 740 }; assert.ok(Core.layoutWarnings(o).some(t => /над поднятым фасадом до потолка/.test(t)));
  // «Деталями» подъёмный фасад остаётся подъёмным.
  const man = Core.manualize(b.parts).filter(p => p.lift); assert.strictEqual(man.length, 2);
});

test('КП под ключ: обещанное без цены, комплектации меняют материалы, а заказ не трогают', () => {
  const o = order(); o.materials.push({ ...o.materials[0], id: 'lux', name: 'Премиум фасад', pricePerSheet: 9000 }); o.services = [{ id: 's', name: 'Доставка', unit: 'order', price: 0 }]; o.laborCost = 0;
  const of = Core.offerOf(o); assert.strictEqual(of.mode, 'key'); assert.strictEqual(of.tiers.length, 0); assert.strictEqual(o.offer.tiers.length, 3);
  assert.deepStrictEqual(Core.offerGaps(o, Core.estimate(o)), ['Доставка', 'Сборка и монтаж']);
  o.services[0].price = 500; o.laborCost = 2000; assert.deepStrictEqual(Core.offerGaps(o, Core.estimate(o)), []);
  o.company.inc.lift = true; assert.deepStrictEqual(Core.offerGaps(o, Core.estimate(o)), ['Подъём на этаж']);
  const was = JSON.stringify(o), base = Core.estimate(o).total, t = Core.tierOrder(o, { name: 'Премиум', facadeID: 'lux', bodyID: '', extra: 1000, note: 'Доводчики' });
  assert.strictEqual(JSON.stringify(o), was); assert.ok(t.products.filter(p => p.source === 'template').every(p => p.params.facadeMaterialID === 'lux'));
  assert.ok(Core.estimate(t).services.some(v => v.name === 'Доводчики' && v.cost === 1000)); assert.ok(Core.estimate(t).total > base);
  assert.strictEqual(Core.estimate(Core.tierOrder(o, { name: 'Как в заказе', facadeID: 'нет такого', bodyID: '', extra: '' })).total, base);
  // Изделие «деталями»: фасады и корпус меняются отдельно, задняя стенка и дно ящика остаются.
  const m = { ...o, products: [{ id: 'm', name: 'М', source: 'manual', quantity: 1, hardware: [], parts: [['Дверь', 'door'], ['Бок', 'side'], ['Задняя стенка', 'back'], ['Ящик: дно', 'drawerBox']].map(([name, role], i) => ({ id: 'p' + i, name, role, length: 500, width: 300, quantity: 1, materialID: 'chip', edges: Core.edges() })) }] };
  assert.deepStrictEqual(Core.tierOrder(m, { facadeID: 'lux', bodyID: 'chip' }).products[0].parts.map(d => d.materialID), ['lux', 'chip', 'chip', 'chip']);
  assert.deepStrictEqual(Core.tierOrder(m, { facadeID: '', bodyID: 'lux' }).products[0].parts.map(d => d.materialID), ['chip', 'lux', 'chip', 'chip']);
});
