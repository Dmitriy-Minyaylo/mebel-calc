const test = require('node:test');
const assert = require('node:assert');
const Share = require('../share.js');

const box = (color, x, extra = {}) => ({ role: 'door', color, partId: 'secret-1', name: 'Бок', x, y: 0, z: 0, dx: 100.04, dy: 200, dz: 18, ...extra });

test('ссылка: 3D упаковывается без имён деталей и восстанавливается, у комплектаций свои цвета', () => {
  const p = Share.packBoxes([box('#111111', 0), box('#222222', 100, { role: 'wall', partId: undefined })], [[box('#333333', 0), box('#222222', 100)], [box('#333333', 0)]]);
  assert.ok(!/secret|Бок/.test(JSON.stringify(p)));
  const a = Share.unpackBoxes(p), b = Share.unpackBoxes(p, 0);
  assert.deepStrictEqual([a[0].color, b[0].color, a[1].role, a[0].dx, !!a[0].partId, !!a[1].partId], ['#111111', '#333333', 'wall', 100, true, false]);
  assert.strictEqual(Share.unpackBoxes(p, 1)[0].color, '#111111', 'другое число деталей: остаются основные цвета');
});

test('ссылка: ответ клиента обрезается, лишние поля и чужие типы не проходят', () => {
  const r = Share.cleanReply({ tier: '1', name: ' Олена \n ', phone: 'x'.repeat(99), note: 5, uid: 'hack' });
  assert.deepStrictEqual(r, { tier: -1, tierName: '', price: '', name: 'Олена', phone: 'x'.repeat(40), note: '5' });
  assert.strictEqual(Share.cleanReply(null).tier, -1);
  assert.ok(Share.validPhone('+38 (095) 000-00-00') && !Share.validPhone('123'));
});

test('ссылка: адрес предложения и отпечаток', () => {
  assert.strictEqual(Share.parseHash('#k.AbCdEfGhIjKlMnOp1234'), 'AbCdEfGhIjKlMnOp1234');
  ['#k.short', '#p.a.b.1', '#k.AbCdEfGhIjKlMnOp/../x', ''].forEach(h => assert.strictEqual(Share.parseHash(h), null));
  assert.notStrictEqual(Share.sign({ p: 1 }), Share.sign({ p: 2 }));
  assert.strictEqual(Share.sign({ p: 1 }), Share.sign({ p: 1 }));
});
