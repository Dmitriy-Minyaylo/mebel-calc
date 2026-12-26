// Точность: случайные модули. Детали внутри габарита, не пересекаются, отверстия внутри деталей, фурнитура совпадает с присадкой.
// Если модуль сделать нельзя, об этом должно быть предупреждение.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, ri = (a, b) => Math.round(a + (b - a) * rnd()), pick = a => a[Math.floor(rnd() * a.length)];
const make = () => {
  const o = Core.newOrder(null, Core.defaultCatalog()), kind = pick(['wardrobe', 'baseCabinet', 'wallCabinet']), pr = Core.templateProduct(o, kind), p = pr.params;
  p.width = ri(250, kind === 'wardrobe' ? 2600 : 1200); p.height = kind === 'wardrobe' ? ri(400, 2750) : ri(300, 1000); p.depth = kind === 'wallCabinet' ? ri(200, 400) : ri(280, 650);
  p.shelves = ri(0, 5); p.doors = ri(0, 4); p.drawers = kind === 'wallCabinet' ? 0 : ri(0, 5); p.plinthHeight = kind === 'wardrobe' ? pick([0, 70, 100]) : 0;
  if (rnd() < 0.2 && p.doors > 1) p.doorType = 'sliding';
  if (kind === 'wallCabinet' && rnd() < 0.3) p.doorType = 'lift';
  if (rnd() < 0.2 && p.drawers) p.drawerHeights = Array.from({ length: p.drawers }, () => pick([0, 140, 180, 250]));
  if (kind === 'baseCabinet' && rnd() < 0.15) p.appl = 'oven';
  if (kind === 'wardrobe' && rnd() < 0.1) p.appl = pick(['ovenTall', 'fridgeIn']);
  if (rnd() < 0.3) o.drill = { joint: 'minifix' };
  if (rnd() < 0.3) o.materials.find(m => m.id === p.bodyMaterialID).thickness = 18;
  return [o, pr];
};
test('1500 случайных модулей собираются без ошибок', () => {
  let good = 0;
  for (let i = 0; i < 1500; i++) {
    const [o, pr] = make(), say = JSON.stringify(pr.params);
    const warn = [...Core.sizeWarnings(pr, o), ...Core.insideWarnings(pr, o)], { geo, plan } = Core.productDrill(pr, o), hw = {};
    Core.productHardware(pr, o).forEach(h => { hw[h.kind] = (hw[h.kind] || 0) + h.quantity; });
    for (const k of ['hinge', 'leg', 'shelfSupport']) assert.equal(hw[k] || 0, plan.counts[k], `${k}: ${say}`);
    if (warn.length) continue;
    good++;
    const { width: W, height: H } = pr.params;
    geo.forEach(({ d, g }) => { assert.ok(d.length > 0 && d.width > 0, `${d.name}: ${say}`); assert.ok(g.x > -0.1 && g.y > -0.1 && g.x + g.dx < W + 0.1 && g.y + g.dy < H + 0.1, `${d.name} за габаритом: ${say}`); });
    geo.forEach((a, k) => geo.slice(k + 1).forEach(b => { if (a.d.role === 'door' && b.d.role === 'door' && pr.params.doorType === 'sliding') return;
      assert.ok(!['x', 'y', 'z'].every(q => Math.min(a.g[q] + a.g['d' + q], b.g[q] + b.g['d' + q]) - Math.max(a.g[q], b.g[q]) > 0.6), `${a.d.name} и ${b.d.name}: ${say}`); }));
    plan.holes.forEach(h => { const { g, d } = geo.find(x => x.d.id === h.partId && x.k === h.k);
      for (const q of ['x', 'y', 'z']) if (q !== h.ax) { const r = ['confEnd', 'mfBolt', 'mfEnd'].includes(h.kind) ? 2 : h.d / 2; assert.ok(h[q] >= g[q] + r - 0.6 && h[q] <= g[q] + g['d' + q] - r + 0.6, `${h.kind} за краем, ${d.name}: ${say}`); } });
  }
  assert.ok(good > 300, String(good));
});
test('итог не зависит от порядка изделий, количество равно копиям', () => {
  for (let i = 0; i < 40; i++) {
    const [o, a] = make(), b = Core.templateProduct(o, 'baseCabinet'); Object.assign(b.params, { width: ri(300, 900), drawers: ri(0, 4), doors: 0 }); o.layout.noTop = true;
    o.materials.forEach(m => { m.pricePerSheet = 1000; });
    const t = ps => Core.estimate({ ...o, products: ps }).total, x = t([a, b]);
    assert.equal(t([b, a]), x); assert.equal(t([{ ...a, quantity: 2 }, b]), t([a, b, { ...a, id: 'копия' }]));
  }
});
