// Планировщик: звонки, оплаты, хватит ли на закупку, план и факт
const test = require('node:test'), assert = require('node:assert');
const Core = require('../core.js'), P = require('../planner.js');
const D = '2026-12-31';
const make = () => { const o = Core.newOrder(null, Core.defaultCatalog()); o.date = '2026-12-20'; o.materials.forEach(m => { m.pricePerSheet = 1500; }); o.edgeBands.forEach(b => { b.pricePerMeter = 15; }); Object.keys(Core.HW).forEach(k => { o.hardwarePrices[k] = 50; });
  o.layout.noTop = true; o.laborCost = 2000; o.markupPercent = 50; o.services = [{ id: 's', name: 'Порезка', unit: 'sheet', price: 200 }]; o.products = [Core.templateProduct(o, 'baseCabinet')]; return o; };
const sums = p => p.rows.map(r => r.due);

test('шаг берётся из графика, если на доске его не двигали', () => {
  const o = make(); assert.equal(P.stepOf(o, D), 1); assert.equal(P.stepOf({ ...o, products: [] }, D), 0);
  o.schedule = { done: { measure: true } }; assert.equal(P.stepOf(o, D), 2); o.schedule.done.prepay = true; assert.equal(P.stepOf(o, D), 4);
});
test('звонить пора, когда клиент молчит дольше срока шага', () => {
  const o = make(); o.crm = { step: 3, at: '2026-12-25' }; assert.equal(P.call(o, { today: D }).hot, false);
  o.crm.at = '2026-12-24'; const c = P.call(o, { today: D }); assert.ok(c.hot); assert.equal(c.why, 'молчит 7 дней');
  P.talked(o, D); assert.equal(P.call(o, { today: D }).hot, false);
});
test('договорённая дата звонка важнее молчания, отказ и закрытый заказ не беспокоят', () => {
  const o = make(); o.crm = { step: 0, at: '2026-12-01', next: '2027-01-05' }; assert.equal(P.call(o, { today: D }).hot, false); assert.ok(P.call(o, { today: '2027-01-05' }).hot);
  P.talked(o, D); assert.equal(o.crm.next, '2027-01-05'); P.talked(o, '2027-01-05'); assert.equal(o.crm.next, '');
  o.crm.lost = true; assert.equal(P.call(o, { today: D }), null);
  const q = make(); q.schedule = { done: { prepay: true, close: true } }; assert.equal(P.call(q, { today: D, debt: 5000 }), null);
  q.pay = {}; q.crm = { at: '2026-12-28' }; assert.ok(P.call(q, { today: D, debt: 5000 }).hot); assert.equal(P.call(q, { today: D, debt: 0 }), null);
});
test('назначенный замер не считается молчанием, ответ по ссылке зовёт звонить', () => {
  const o = make(); o.date = '2027-01-04'; assert.deepEqual([P.call(o, { today: D }).hot, P.call(o, { today: D }).why], [false, 'замер 04.01']);
  assert.match(P.message(o, 'uk', { today: D }), /^Добрий день! Нагадую про замір 04\.01/);
  o.crm = { step: 2, at: D }; o.share = { reply: { at: Date.parse('2027-01-02T10:00:00') } }; assert.ok(P.call(o, { today: '2027-01-02' }).hot); P.talked(o, '2027-01-02'); assert.equal(P.call(o, { today: '2027-01-02' }).hot, false);
});
test('шаги двигают отметку замера, на предоплату ведёт только платёж', () => {
  const o = make(); P.move(o, 1, D); assert.equal(P.stepOf(o, D), 2); assert.equal(o.schedule.done.measure, true);
  P.move(o, -1, D); assert.equal(P.stepOf(o, D), 1); assert.equal(o.schedule.done.measure, false);
  P.move(o, 1, D); P.move(o, 1, D); assert.equal(P.move(o, 1, D), false); assert.equal(P.stepOf(o, D), 3);
  P.receive(o, 'pre', 1000, D); assert.equal(P.stepOf(o, D), 4); assert.equal(P.move(o, -1, D), false);
});
test('сообщение: имя с заглавной, без имени фраза начинается правильно', () => {
  const o = make(); assert.match(P.message(o, 'ru', { today: D }), /^Добрый день!/); o.customer.name = 'Олена'; assert.match(P.message(o, 'uk', { today: D }), /^Олена, добрий день!/);
});

test('платежи: части сходятся с ценой, недоплата уходит в последний', () => {
  const o = make(); assert.deepEqual(sums(P.payments(o, 55033)), [33020, 16510, 5503]);
  P.receive(o, 'pre', 20000, D); let p = P.payments(o, 55033); assert.deepEqual(sums(p), [20000, 16510, 18523]); assert.equal(p.debt, 35033); assert.equal(o.schedule.prepay, D);
  P.receive(o, 'mid', 16510, D); P.receive(o, 'end', 18000, D); p = P.payments(o, 55033); assert.equal(p.rows.at(-1).id, 'rest'); assert.equal(p.rows.at(-1).due, 523);
  P.receive(o, 'rest', 523, D); p = P.payments(o, 55033); assert.equal(p.debt, 0); assert.equal(p.rows.length, 4);
  P.unreceive(o, p.rows[3].id); assert.equal(P.payments(o, 55033).debt, 523);
});
test('заказ подорожал после оплаты: полученное не меняется', () => {
  const o = make(); P.receive(o, 'pre', 6000, D); assert.deepEqual(sums(P.payments(o, 10000)), [6000, 3000, 1000]); assert.deepEqual(sums(P.payments(o, 12000)), [6000, 3600, 2400]); assert.equal(P.payments(o, 5000).debt, -1000);
});
test('договорённая сумма и процент; процент из КП один на всех', () => {
  const o = make(); P.setSum(o, 'pre', 4000); assert.equal(P.payments(o, 10000).rows[0].due, 4000); P.setPct(o, 'pre', 70); assert.equal(P.payments(o, 10000).rows[0].due, 7000);
  o.company.prepay = 50; assert.equal(P.payments(o, 10000).rows[0].due, 5000); P.setPct(o, 'pre', 65); assert.equal(o.company.prepay, 65);
  P.setPct(o, 'mid', 80); assert.deepEqual(sums(P.payments(o, 10000)), [6500, 3500, 0]);
});
test('предоплата, отмеченная в «Клиенте» без суммы, видна как пробел', () => { const o = make(); o.schedule = { done: { prepay: true } }; const p = P.payments(o, 1000); assert.ok(p.blind); assert.equal(p.got, 0); });
test('хватит ли на закупку: до оплаты по плану, после по полученному', () => {
  const o = make(), e = Core.estimate(o), need = Math.round(Core.purchaseList(o, e).total); P.setSum(o, 'pre', need);
  let c = P.cover(o, e); assert.equal(c.need, need); assert.ok(c.ok); assert.equal(c.first, false);
  P.receive(o, 'pre', need - 100, D); c = P.cover(o, e); assert.equal(c.ok, false); assert.equal(c.left, -100); assert.ok(c.pct / 100 * e.total >= need && c.pct % 5 === 0);
});

test('факт: первый чек не рисует прибыль, закрытая статья считает по чекам', () => {
  const o = make(), e = Core.estimate(o); let f = P.fact(o, e); assert.ok(Math.abs(f.planned - e.markupAmount) <= 4); assert.equal(f.earned, f.planned); assert.equal(f.any, false);
  const mat = f.lines.find(l => l.key === 'mat').plan; P.spend(o, 'mat', 100, '', D); assert.equal(P.fact(o, e).earned, f.planned);
  P.shut(o, 'mat', true); assert.equal(P.fact(o, e).earned, f.planned + mat - 100);
  const x = P.spend(o, 'mat', mat, '', D); f = P.fact(o, e); assert.equal(f.worst.key, 'mat'); assert.equal(f.worst.diff, 100); P.unspend(o, x.id); assert.equal(P.fact(o, e).worst, null);
  P.spend(o, 'other', 700, 'бензин', D); assert.equal(P.fact(o, e).worst.key, 'other');
});
test('скидка поставщика входит в план трат', () => { const o = make(); o.discountPercent = 10; const e = Core.estimate(o), f = P.fact(o, e); assert.equal(f.lines[0].plan, Math.round(e.materialsCost * .9)); });
test('привычные ошибки: нужны два закрытых заказа и одна сторона', () => {
  const one = k => { const o = make(), e = Core.estimate(o), hw = P.fact(o, e).lines.find(l => l.key === 'hw').plan; P.spend(o, 'hw', hw * k, '', D); P.shut(o, 'hw', true); return P.fact(o, e); };
  assert.deepEqual(P.habits([one(1.2)]), []); const h = P.habits([one(1.2), one(1.1)]); assert.equal(h.length, 1); assert.equal(h[0].pct, 15); assert.equal(h[0].side, 2); assert.deepEqual(P.habits([one(1.2), one(.8)]), []);
});
test('копия заказа не наследует оплаты, чеки и разговоры', () => {
  const o = make(); P.receive(o, 'pre', 500, D); P.receive(o, 'rest', 10, D); P.spend(o, 'mat', 5); P.talked(o, D); const q = P.fresh(JSON.parse(JSON.stringify(o)));
  const p = P.payments(q, 1000); assert.equal(p.got, 0); assert.equal(p.rows.length, 3); assert.equal(q.crm, undefined); assert.equal(q.costs, undefined); assert.equal(P.payments(o, 1000).got, 510);
});
