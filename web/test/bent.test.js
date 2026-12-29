// Кривые стены: три ширины, диагонали углов и размер в заказ.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const order = (w, c = ['', '']) => { const o = Core.newOrder(null, Core.defaultCatalog()); o.layout = { ...Core.layoutOf(o), wallLength: 3000 }; o.survey = { photos: [], bent: Core.bentNew() }; o.survey.bent.w[1] = w; o.survey.bent.c[1] = c; return o; };
const tumba = (o, depth, wall = 1) => { const p = Core.templateProduct(o, 'baseCabinet'); Object.assign(p.params, { width: 600, depth }); p.wall = wall; o.products.push(p); return p; };

test('размер по самому узкому месту, без углов они прямые', () => { const b = Core.bentWall(order([3000, 2994, 2986])); assert.equal(b.size, 2986); assert.equal(b.spread, 14); assert.equal(b.narrow, 2); assert.equal(b.gap, 14); assert.deepEqual(b.off, [0, 0]); });
test('прямой угол даёт 849 и размер не меняет', () => { assert.equal(Core.bentWall(order([3000, 3000, 3000], [849, 849])).size, 3000); });
test('острый угол съедает ширину у фасада, тупой нет', () => {
  // Независимая проверка координатами: стена под углом a, метка в 600 мм от угла.
  const diag = deg => { const a = deg * Math.PI / 180; return Math.hypot(600 - 600 * Math.cos(a), 600 * Math.sin(a)); }, o = order([3000, 3000, 3000], [diag(88), diag(91)]); tumba(o, 560);
  const b = Core.bentWall(o), want = b.depth * Math.tan(2 * Math.PI / 180);
  assert.ok(b.depth >= 560 && b.depth <= 600, 'глубина ' + b.depth); assert.equal(b.off[0], Math.ceil(want - 1e-9)); assert.ok(b.off[1] < 0); assert.equal(b.size, 3000 - b.off[0]); assert.equal(b.gap, -b.off[1]);
});
test('глубже мебель, больше потеря в остром углу', () => { const off = d => { const o = order([3000, 3000, 3000], [830, '']); tumba(o, d); return Core.bentWall(o).off[0]; }; assert.ok(off(560) > off(300)); });
test('без трёх ширин и с опечаткой размера нет', () => { [[[3000, 2990, '']], [[3000, 300, 2990]], [[3000, 3000, 3000], [84, '']]].forEach(a => { const o = order(...a); assert.equal(Core.bentWall(o).size, null); assert.equal(Core.bentApply(o, 1), ''); assert.equal(o.layout.wallLength, 3000); }); });
test('размер встаёт в заказ, до этого проверка предупреждает', () => {
  const o = order([3000, 2994, 2986]); tumba(o, 560); const has = () => Core.checkOrder(o).some(q => /кривая.*2986 мм, а в заказе 3000/.test(q.text));
  assert.ok(has()); assert.equal(Core.bentApply(o, 1), 'order'); assert.equal(o.layout.wallLength, 2986); assert.equal(o.layout.want1, 2986); assert.ok(!has());
});
test('во время чистового замера размер идёт в его таблицу, отмена возвращает прежнее', () => {
  const o = order([3000, 2994, 2986]), was = o.survey.bent; Core.fineStart(o); assert.equal(Core.bentWall(o).missing, 3); o.survey.bent.w[1] = [2970, 2965, 2960];
  assert.equal(Core.bentApply(o, 1), 'fine'); assert.equal(o.layout.wallLength, 3000); assert.equal(Core.fineRows(o)[0].now, 2960); Core.fineCancel(o); assert.deepEqual(o.survey.bent, was); assert.ok(!o.survey.fine);
});
test('общий угол двух стен измеряется один раз', () => {
  for (const [start, s1] of [['left', 0], ['right', 1]]) { const o = order([3000, 3000, 3000]); Object.assign(o.layout, { corner: true, wall2Length: 2000, start }); o.survey.bent.w[2] = [2000, 2000, 2000]; o.survey.bent.c[1][s1] = 840;
    const a = Core.bentWall(o, 1), b = Core.bentWall(o, 2); assert.ok(a.off[s1] > 0); assert.ok(b.off[1 - s1] > 0); assert.equal(b.off[s1], 0); assert.equal(Core.bentApply(o, 2), 'order'); assert.equal(o.layout.wall2Length, b.size); }
});
