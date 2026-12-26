const test = require('node:test');
const assert = require('node:assert');
const VERSIONS = require('../versions.js');

const at = x => { const [d, m, y] = x.date.split('.'); return Date.UTC(y, m - 1, d, ...x.time.split(':')); };

test('история версий: номера растут, между версиями больше суток, у каждой есть описание', () => {
  VERSIONS.forEach((x, i) => {
    assert.match(x.v, /^\d+\.\d$/);
    assert.match(x.date + ' ' + x.time, /^\d\d\.\d\d\.\d{4} \d\d:\d\d$/);
    assert.ok(x.title && x.parts.length && x.parts.every(p => p.title && p.items.length));
    const prev = VERSIONS[i + 1]; if (!prev) return;
    assert.ok(+x.v > +prev.v, `${x.v} после ${prev.v}`);
    assert.ok(at(x) - at(prev) > 24 * 3600e3, `между ${prev.v} и ${x.v} меньше суток: допишите изменения в ${prev.v}`);
  });
});
