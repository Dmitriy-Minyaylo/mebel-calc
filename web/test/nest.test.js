// Раскрой: детали внутри листа, не пересекаются, лист режется сквозными резами, лишних листов нет.
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const mat = (x = {}) => ({ id: 'm', name: 'М', sheetLength: 2800, sheetWidth: 2070, thickness: 16, ...x }), set = { kerf: 4, trim: 10 };
let seed = 11; const rnd = (a, b) => { seed = seed * 16807 % 2147483647; return Math.round(a + (b - a) * seed / 2147483647); };
const part = (i, l, w, q = 1) => ({ id: 'p' + i, name: 'Д' + i, length: l, width: w, quantity: q, materialID: 'm' });

// Делится ли участок сквозными резами до отдельных деталей: между деталями по обе стороны реза есть место для пилы.
function guillotine(ps) {
  if (ps.length < 2) return true;
  for (const [a, d] of [['x', 'sizeX'], ['y', 'sizeY']]) {
    const s = [...ps].sort((p, q) => p[a] - q[a]); let end = -1;
    for (let i = 0; i < s.length - 1; i++) { end = Math.max(end, s[i][a] + s[i][d]); if (s[i + 1][a] >= end + set.kerf - 0.01) return guillotine(s.slice(0, i + 1)) && guillotine(s.slice(i + 1)); }
  }
  return false;
}
test('случайные заказы: раскрой верный', () => {
  for (let k = 0; k < 60; k++) {
    const m = mat({ hasGrain: k % 3 === 0 }), parts = Array.from({ length: rnd(3, 25) }, (_, i) => part(i, rnd(80, 2400), rnd(60, 900), rnd(1, 4)));
    const { sheets, unplaced } = Core.optimize(parts, [m], set); assert.equal(unplaced.length, 0);
    const n = {}; sheets.forEach(s => s.placements.forEach(p => { n[p.partID] = (n[p.partID] || 0) + 1; })); parts.forEach(p => assert.equal(n[p.id], p.quantity));
    sheets.forEach(s => { s.placements.forEach(p => { const d = parts.find(x => x.id === p.partID);
      assert.ok(p.x >= 10 && p.y >= 10 && p.x + p.sizeX <= 2790.01 && p.y + p.sizeY <= 2060.01); assert.deepEqual([p.sizeX, p.sizeY], p.rotated ? [d.width, d.length] : [d.length, d.width]); if (m.hasGrain) assert.equal(p.rotated, false); });
      assert.ok(guillotine(s.placements), 'сквозные резы'); });
  }
});
test('перебор убирает лишний лист и каждый раз даёт одно и то же', () => {
  let saved = 0;
  for (let k = 0; k < 40; k++) {
    const parts = Array.from({ length: 12 }, (_, i) => part(i, rnd(300, 1400), rnd(200, 700), rnd(1, 3))), a = Core.optimize(parts, [mat()], set).sheets, b = Core.optimize(parts.map(p => ({ ...p })), [mat()], set).sheets;
    assert.deepEqual(a, b); saved += Core.nestBase(parts, mat(), set) - a.length; assert.ok(Core.nestBase(parts, mat(), set) >= a.length);
  }
  assert.ok(saved > 0);
});
test('деталь больше листа не теряется', () => { const r = Core.optimize([part(1, 2900, 300), part(2, 2100, 300), part(3, 300, 2400)], [mat({ hasGrain: true })], set); assert.deepEqual(r.unplaced.map(p => p.id), ['p1', 'p3']); assert.equal(r.sheets.length, 1); });
