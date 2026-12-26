const test = require('node:test');
const assert = require('node:assert');
const VERSIONS = require('../versions.js');

test('история версий: номера идут подряд, у каждой дата, название и пункты', () => {
  VERSIONS.forEach((x, i) => {
    assert.strictEqual(x.v, '1.' + (VERSIONS.length - 1 - i));
    assert.match(x.date, /^\d\d\.\d\d\.\d{4}$/);
    assert.ok(x.title && x.items.length);
  });
});
