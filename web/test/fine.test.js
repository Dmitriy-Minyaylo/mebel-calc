// Черновой и чистовой замер.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const order = (wall = 1200) => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.layoutOf(o), wallLength: wall, wallHeight: 2700 }; o.kitchen = {}; o.materials.forEach(m => { m.pricePerSheet = 2000; });
  o.products = [1, 2].map(i => { const p = Core.templateProduct(o, 'baseCabinet'); p.name = 'Тумба ' + i; Object.assign(p.params, { width: 600, height: 720, depth: 560 }); return p; }); return o; };
const texts = o => Core.fineEffects(o).map(q => q.text).join('\n');

test('до переноса чистовые размеры заказ не меняют', () => {
  const o = order(); Core.fineStart(o); assert.deepEqual(Core.fineRows(o).map(q => [q.key, q.was, q.now]), [['wallLength', 1200, null], ['wallHeight', 2700, null]]);
  o.survey.fine.v = { wallLength: 1165 }; assert.equal(o.layout.wallLength, 1200); assert.equal(Core.fineRows(o)[0].diff, -35);
  assert.match(texts(o), /Не помещается: «Тумба 2»\. Не хватает 35 мм/); assert.doesNotMatch(texts(o), /Тумба 1/);
});
test('от правой стены не помещается тоже последний модуль', () => { const o = order(); o.layout.start = 'right'; Core.fineStart(o); o.survey.fine.v = { wallLength: 1165 }; assert.match(texts(o), /Тумба 2/); assert.doesNotMatch(texts(o), /Тумба 1/); });
test('стена стала длиннее: ряд был вплотную, появилась щель', () => { const o = order(); Core.fineStart(o); o.survey.fine.v = { wallLength: 1240 }; assert.match(texts(o), /щель 40 мм/); assert.ok(Core.fineEffects(o).every(q => !q.bad)); });
test('размеры совпали: последствий нет', () => { const o = order(); Core.fineStart(o); o.survey.fine.v = { wallLength: 1200, wallHeight: 2700 }; assert.deepEqual(Core.fineEffects(o), []); });
test('потолок ниже: называет шкаф', () => { const o = order(3000); const p = Core.templateProduct(o, 'wardrobe'); p.name = 'Шкаф'; p.params.height = 2650; o.products.push(p); Core.fineStart(o); o.survey.fine.v = { wallHeight: 2600 }; assert.match(texts(o), /Выше потолка: «Шкаф»/); });
test('точка вывода переносится, удалённая уходит из списка', () => {
  const o = order(); o.layout.points = [{ id: 'w1', kind: 'water', x: 300, y: 400, wall: 1 }, { id: 'w2', kind: 'power', x: '', y: '', wall: 1 }]; Core.fineStart(o);
  assert.equal(Core.fineRows(o).length, 4); o.survey.fine.v['pt:w1:x'] = 350; Core.fineApply(o); assert.equal(o.layout.points[0].x, 350); assert.equal(o.layout.points[0].y, 400); assert.ok(o.survey.fine.done);
  o.layout.points = []; assert.equal(Core.fineRows(o).length, 2);
});
test('проверка напоминает о чистовом замере, пока он не снят', () => {
  const o = order(), has = () => Core.checkOrder(o).filter(q => q.level === 'fine'); assert.equal(has().length, 1); Core.fineStart(o); assert.equal(has().length, 1); Core.fineApply(o); assert.equal(has().length, 0);
});
test('в квартире у каждой комнаты свой замер', () => {
  const o = order(); Core.addRoom(o, 'Спальня', 'Кухня'); assert.match(Core.checkOrder(o).find(q => q.level === 'fine').text, /: Кухня$/);
  o.products = order().products; assert.match(Core.checkOrder(o).find(q => q.level === 'fine').text, /Кухня, Спальня/); Core.fineStart(o); const f = o.survey.fine; Core.fineApply(o);
  const q = Core.checkOrder(o).find(x => x.level === 'fine'); assert.match(q.text, /: Кухня$/); assert.equal(q.go.roomId, o.rooms[0].id);
  assert.ok(f.price > 0 && f.price < Core.estimate(o).total); Core.openRoom(o, o.rooms[0].id); assert.equal(o.survey, undefined);
});
test('замер не переходит в новый заказ', () => { const o = order(); Core.fineStart(o); assert.equal((Core.newOrder(o, null).survey || {}).fine, undefined); });
