// Ящик в ящике: за одним фасадом нижний короб и внутренний ящик над ним
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const one = (q = {}) => { const o = Core.newOrder(null, Core.defaultCatalog()), p = Core.templateProduct(o, 'baseCabinet'); Object.assign(p.params, { width: 600, height: 720, depth: 560, doors: 0, shelves: 0, drawers: 2 }, q); o.products = [p]; return { o, p, b: Core.buildTemplate(p.params, o, p.id) }; };
const hw = (b, k) => (b.hardware.find(h => h.kind === k) || {}).quantity || 0, inn = b => b.parts.filter(d => /^Внутренний/.test(d.name));
test('добавляются короб, направляющие и крепёж, а фасады, ручки и id прежних деталей те же', () => {
  const a = one().b, { o, p, b } = one({ innerDrawers: [true] });
  assert.deepEqual(inn(b).map(d => [d.length, d.width, d.quantity]), [[500, 80, 2], [600 - 32 - 26 - 32, 80, 2], [496, 538, 1]]);
  assert.equal(hw(b, 'drawerSlides'), hw(a, 'drawerSlides') + 1); assert.equal(hw(b, 'confirmat'), hw(a, 'confirmat') + 8); assert.equal(hw(b, 'handle'), hw(a, 'handle'));
  const strip = d => ({ id: d.id.split('-').pop(), name: d.name, length: d.length, width: d.width, quantity: d.quantity });
  assert.deepEqual(b.parts.filter(d => !inn(b).includes(d)).map(strip), a.parts.map(strip)); assert.deepEqual(Core.sizeWarnings(p, o), []);
});
test('короба не пересекаются и не выходят за фасад при любой высоте', () => {
  for (const drawerHeights of [undefined, [284], [300], [420], [500]]) for (const innerDrawerH of [undefined, 60, 120]) {
    const { b } = one({ innerDrawers: [true], drawerHeights, innerDrawerH }); if (!b.innerDrawers[0].fits) continue;
    const f = b.parts.find(d => d.inners && d.inners.some(Boolean)), k = f.inners.findIndex(Boolean), g = f.geo[k];
    assert.equal(g.dy, b.innerDrawers[0].front); assert.ok(f.boxHs[k] >= 120 && 24 + f.boxHs[k] + 20 <= f.inners[k].y, JSON.stringify([drawerHeights, innerDrawerH, f.boxHs, f.inners])); assert.ok(f.inners[k].y + f.inners[k].h <= g.dy - 40);
    const mains = b.parts.filter(d => d.name === 'Ящик: бок').flatMap(d => Array(d.quantity / 2).fill(d.width)).sort(), shown = b.parts.filter(d => d.boxHs).flatMap(d => d.boxHs).filter(Boolean);
    shown.forEach(h => assert.ok(mains.includes(h)));
  }
});
test('низкий фасад: есть замечание, лишний признак после уменьшения числа ящиков не считается', () => {
  const { o, p } = one({ drawers: 3, innerDrawers: [true] }); assert.ok(Core.sizeWarnings(p, o).some(t => /внутренний ящик не поместится/.test(t)));
  assert.equal(one({ drawers: 1, innerDrawers: [false, true] }).b.innerDrawers.length, 0);
});
test('3D: внутренний ящик виден только в открытом модуле, и после перевода в детали тоже', () => {
  const { o, p, b } = one({ innerDrawers: [true] }), boxes = open => Core.scene(o, { open }).decor.filter(d => d.role === 'drawerBox').length;
  assert.equal(boxes(false), 0); assert.equal(boxes(true), 11);
  p.source = 'manual'; p.parts = Core.manualize(b.parts); assert.equal(boxes(true), 11);
});
