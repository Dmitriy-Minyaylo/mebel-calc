// Комнаты: один заказ на всю квартиру.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');

const order = () => {
  const o = Core.newOrder(null, Core.defaultCatalog());
  o.materials.forEach(m => { m.pricePerSheet = 2000; }); o.edgeBands.forEach(b => { b.pricePerMeter = 20; });
  o.layout = Core.layoutOf(o); o.kitchen = {}; o.kitchenPrices = { countertop: 1500, sink: 3000 };
  Object.keys(Core.HW).forEach(k => { o.hardwarePrices[k] = 50; });
  return o;
};
const base = (o, x = {}) => { const p = Core.templateProduct(o, 'baseCabinet'); Object.assign(p.params, { width: 600, height: 720, depth: 560 }, x); return p; };
const flat = () => {
  const o = order(); o.products = [base(o), base(o, { width: 800, sink: true, shelves: 0 })];
  const k = o.layout; Core.addRoom(o, 'Спальня', 'Кухня'); o.products = [Core.templateProduct(o, 'wardrobe')]; o.layout.noTop = true;
  return [o, k];
};

test('заказ без комнат считается как раньше', () => {
  const o = order(); o.products = [base(o)];
  assert.strictEqual(Core.roomsOf(o)[0], o); assert.equal(Core.manyRooms(o), false);
  assert.deepEqual(Core.allParts(o).map(p => p.name), Core.estimate(o).parts.map(p => p.name));
});

test('новая комната: прежняя мебель остаётся в первой, у второй свои стены', () => {
  const [o, kitchen] = flat();
  assert.deepEqual(o.rooms.map(r => r.name), ['Кухня', 'Спальня']);
  assert.equal(o.products.length, 1); assert.notStrictEqual(o.layout, kitchen);
  assert.equal(o.layout.wallHeight, kitchen.wallHeight);
  Core.openRoom(o, o.rooms[0].id);
  assert.equal(o.products.length, 2); assert.strictEqual(o.layout, kitchen);
  assert.equal(o.rooms[0].products, undefined); assert.equal(o.rooms[1].products.length, 1);
  assert.equal(Core.openRoom(o, 'нет'), false);
});

test('итог не зависит от того, какая комната открыта', () => {
  const [o] = flat(), a = Core.estimate(o); Core.openRoom(o, o.rooms[0].id); const b = Core.estimate(o);
  assert.equal(a.total, b.total); assert.ok(a.total > 0);
  assert.deepEqual(a.parts.map(p => p.id), b.parts.map(p => p.id));
});

test('раскрой общий: листов не больше, чем по отдельности, деталей столько же', () => {
  const [o] = flat(), e = Core.estimate(o), each = Core.roomsOf(o).map(r => Core.estimate(r)), sum = f => each.reduce((a, x) => a + f(x), 0);
  assert.equal(e.parts.reduce((a, p) => a + p.quantity, 0), sum(x => x.parts.reduce((a, p) => a + p.quantity, 0)));
  assert.ok(e.materials.reduce((a, m) => a + m.sheets, 0) <= sum(x => x.materials.reduce((a, m) => a + m.sheets, 0)));
  const hinge = x => (x.hardware.find(h => h.kind === 'hinge') || {}).quantity || 0; assert.equal(hinge(e), sum(hinge));
});

test('коды деталей не повторяются, деталь находится в своей комнате', () => {
  const o = order(); o.layout.plinth = true; o.products = [base(o)];
  Core.addRoom(o, 'Офис', 'Кухня'); o.layout.plinth = true; o.products = [base(o)];
  const ids = Core.allParts(o).map(p => p.id); assert.equal(new Set(ids).size, ids.length);
  Core.allParts(o).forEach(p => { const f = Core.findPart(o, p.id); assert.equal(f.roomId, p.roomId); assert.equal(Core.parseQr(Core.qrCode('x', 'a1', p.id, 1)).partId, p.id); });
  assert.ok(Core.labels(o).every(l => l.sheet)); assert.equal(Core.findPart(o, 'нет'), null);
});

test('столешница складывается, «у клиента» остаётся отдельной строкой', () => {
  const o = order(); o.products = [base(o)]; Core.addRoom(o, 'Санузел', 'Кухня'); o.products = [base(o)];
  const top = () => Core.estimate(o).kitchen.filter(k => k.key === 'countertop');
  assert.equal(top().length, 1); assert.equal(top()[0].quantity, Core.roomsOf(o).reduce((a, r) => a + Core.kitchenLines(r).find(k => k.key === 'countertop').quantity, 0));
  o.kitchen = { countertop: { off: true } }; const t = top();
  assert.equal(t.length, 2); assert.match(t.find(k => k.off).name, /Санузел/); assert.equal(t.find(k => k.off).cost, 0);
});

test('проверка называет комнату и умеет её открыть', () => {
  const [o] = flat(); Core.openRoom(o, o.rooms[1].id);
  const w = o.rooms[0].products[0]; w.params.doors = 1; w.params.width = 900;
  const q = Core.checkOrder(o).find(x => x.go && x.go.productId === w.id);
  assert.ok(q, 'замечание найдено'); assert.match(q.text, /Кухня/); assert.equal(q.go.roomId, o.rooms[0].id);
});

test('комплектация меняет материалы во всех комнатах', () => {
  const [o] = flat(); o.materials.push({ ...o.materials[0], id: 'mdf', name: 'МДФ' });
  const n = Core.tierOrder(o, { name: 'П', facadeID: 'mdf', bodyID: '', extra: 0 });
  assert.ok(Core.allProducts(n).every(p => p.params.facadeMaterialID === 'mdf'));
  assert.ok(Core.allProducts(o).every(p => p.params.facadeMaterialID !== 'mdf'));
});

test('номера модулей общие на заказ и совпадают с файлом Viyar', () => {
  const [o] = flat(), no = Core.modNumbers(o); assert.deepEqual(Object.values(no), [1, 2, 3]);
  const f = Core.viyarFile(o, o.materials[0].id); assert.match(f.text, /;3 /);
});

test('последняя оставшаяся комната снова становится обычным заказом', () => {
  const [o] = flat(); assert.equal(Core.dropRoom(o, o.roomId), true);
  assert.equal(o.rooms, undefined); assert.equal(o.roomId, undefined); assert.equal(o.products.length, 2);
  assert.equal(Core.dropRoom(o, 'x'), false);
});

test('имена комнат не повторяются и не ломают коды', () => {
  const [o] = flat(); Core.addRoom(o, 'Спальня'); assert.equal(o.rooms[2].name, 'Спальня 2');
  assert.equal(Core.roomName(o, ' Дет: «ская» '), 'Дет ская');
});

test('новый заказ по прежнему не берёт его комнаты', () => { const [o] = flat(), n = Core.newOrder(o, null); assert.equal(n.rooms, undefined); assert.equal(n.products.length, 0); });
