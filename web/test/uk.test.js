const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../core.js');
const Uk = require('../uk.js');

const RU = /[ыэёъ]/i;
const html = fs.readFileSync(path.join(__dirname, '../index.src.html'), 'utf8');

test('украинский: названия модулей каталога и техники переводятся целиком', () => {
  const src = html.slice(html.indexOf('const PRESETS = ['), html.indexOf('const isApplPreset'));
  const names = [...src.matchAll(/^\s*\['([^']+)'/gm)].map(m => m[1]).concat(Object.values(Core.APPL).map(a => a.name), Object.values(Core.KITCHEN).map(k => k.name), Object.values(Core.HW));
  assert.ok(names.length > 30);
  const auto = ['Под посудомойку', 'Тумба под духовку', 'Пенал с духовкой', 'Пенал под холодильник', 'Верхний, вытяжка', 'Шкаф-купе', 'Верхний', 'Мойка', 'Тумба, ящики', 'Тумба под мойку', 'Шкаф'];
  names.concat(auto).forEach(n => { const u = Uk.name(n); assert.ok(!RU.test(u), `${n} → ${u}`); });
  // Слова без «ы, э, ё»: перевод должен отличаться.
  assert.strictEqual(Uk.name('Шкаф, 2 двери'), 'Шафа, 2 двері');
  assert.strictEqual(Uk.name('Тумба под мойку'), 'Тумба під мийку');
  assert.strictEqual(Uk.name('Верхний, открывается вверх'), 'Верхня, відкривається вгору');
});

test('украинский: незнакомое слово оставляет название как написано, регистр сохраняется', () => {
  assert.strictEqual(Uk.name('Шкаф для Ивановых'), 'Шкаф для Ивановых');
  assert.strictEqual(Uk.name('ДСП 16 белый'), 'ДСП 16 білий');
  assert.strictEqual(Uk.name('Egger W1100 ST9 Білий альпійський'), 'Egger W1100 ST9 Білий альпійський');
  assert.strictEqual(Uk.name(null), '');
});

test('украинский: у каждого обещания в КП есть перевод, язык по умолчанию русский', () => {
  Core.OFFER_INC.forEach(x => assert.ok(x.uk && !RU.test(x.uk), x.t));
  const o = { materials: [], company: { lang: 'de' } };
  assert.strictEqual(Core.offerOf(o).lang, 'ru');
  o.company.lang = 'uk'; assert.strictEqual(Core.offerOf(o).lang, 'uk');
});
