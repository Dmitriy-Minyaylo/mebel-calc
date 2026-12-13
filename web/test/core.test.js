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
  assert.strictEqual(r.hardware.find(h => h.kind === 'hinge').quantity, 8);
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
  assert.strictEqual(e.hardware.find(h => h.kind === 'hinge').cost, 1200);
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
  assert.strictEqual(upSide.y, 1450);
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
