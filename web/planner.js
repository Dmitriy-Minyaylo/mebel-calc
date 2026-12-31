/* Планировщик: кому звонить, оплаты и хватит ли на закупку, план и факт трат. Только расчёты, чтобы проверять тестами.
   В заказе лежит:
   o.crm   = { step, at — день последнего разговора, next — когда перезвонить, note, lang, lost };
   o.pay   = { pre — % предоплаты, если в условиях КП её нет, rows: [{ id, name, pct, fix, ok, got, date }] } — платежи после предоплаты;
   o.costs = { list: [{ id, k, sum, note, date }], shut: { статья: true } } — траты по чекам.
   Сама предоплата живёт в o.schedule (done.prepay, prepay, prepayAmount): её же видно в окне «Клиент». */
const Planner = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const STEPS = ['Звонок', 'Замер', 'КП у клиента', 'Думает', 'Предоплата'];
  // Через сколько дней молчания пора звонить. После предоплаты молчание не считается.
  const LIMIT = [1, 2, 3, 7, Infinity];
  const n0 = v => +v || 0, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sched = o => (o.schedule = C.scheduleOf(o));
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const ddmm = s => s.split('-').reverse().slice(0, 2).join('.');
  const word = (n, a, b, c) => { const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d >= 2 && d <= 4 && (h < 10 || h >= 20) ? b : c; };

  // ——— Звонки ———
  /** Шаг заказа. Предоплата и замер, отмеченные в графике, важнее шага на доске. */
  function stepOf(o, today = C.today()) {
    const d = C.scheduleOf(o).done, c = o.crm || {};
    if (d.prepay) return 4;
    const s = Number.isInteger(c.step) ? clamp(c.step, 0, 3) : C.allProducts(o).length || (o.date && o.date > today) ? 1 : 0;
    return d.measure ? Math.max(2, s) : s;
  }
  /** Что с клиентом сегодня. null — звонить незачем: заказ закрыт или клиент отказался. debt — сколько клиент ещё должен. */
  function call(o, { today = C.today(), debt = 0 } = {}) {
    const c = o.crm || {}, s = C.scheduleOf(o), step = stepOf(o, today); if (c.lost) return null;
    const owes = !!o.pay && debt > 0; if (s.done.close && !owes) return null;
    const at = c.at || (o.date && o.date < today ? o.date : today), quiet = Math.max(0, days(at, today)), r = (hot, why, rank = 1) => ({ step, days: quiet, hot, why, rank });
    if (c.next) return c.next <= today ? r(true, c.next < today ? `обещали позвонить ${ddmm(c.next)}` : 'обещали позвонить сегодня', 3) : r(false, `звонок ${ddmm(c.next)}`);
    const reply = o.share && o.share.reply; // ответ по ссылке ждёт, пока с клиентом не поговорят
    if (reply && step < 4 && (!c.at || Date.parse(c.at + 'T23:59:59') < n0(reply.at))) return r(true, 'заказал по ссылке', 4);
    if (step === 4) {
      if (!(s.done.install || s.done.close) || !owes) return r(false, 'в работе');
      return quiet >= 2 || !c.at ? r(true, 'монтаж готов, ждём остаток', 2) : r(false, 'ждём остаток');
    }
    if (step === 1 && o.date && o.date >= today && !s.done.measure) return r(false, o.date === today ? 'замер сегодня' : `замер ${ddmm(o.date)}`);
    return r(quiet >= LIMIT[step], quiet ? `молчит ${quiet} ${word(quiet, 'день', 'дня', 'дней')}` : 'говорили сегодня');
  }
  const byHeat = (a, b) => (b.hot - a.hot) || (b.rank - a.rank) || (b.days - a.days);
  function talked(o, today = C.today()) { const c = o.crm || {}; o.crm = { ...c, at: today, next: c.next > today ? c.next : '' }; } // новая дата, поставленная в разговоре, остаётся
  /** Шаг вперёд или назад. На «Предоплату» ведёт только записанный платёж. */
  function move(o, d, today = C.today()) {
    const was = stepOf(o, today), to = clamp(was + d, 0, 3); if (was === 4 || to === was) return false;
    const s = sched(o); if (was < 2 && to >= 2) s.done.measure = true; if (to < 2) s.done.measure = false;
    talked(o, today); o.crm.step = to; return true;
  }
  const MSG = [
    ['{n}добрий день! Коли вам зручно, щоб я приїхав на замір?', '{n}добрый день! Когда вам удобно, чтобы я приехал на замер?'],
    ['{n}добрий день! Завтра надішлю розрахунок. Чи не змінилися побажання?', '{n}добрый день! Завтра пришлю расчёт. Ничего не поменялось?'],
    ['{n}добрий день! Чи встигли подивитися пропозицію? Можу показати дешевший варіант.', '{n}добрый день! Успели посмотреть предложение? Могу показать вариант дешевле.'],
    ['{n}добрий день! Тримаю для вас місце в графіку. Чи допомогти з вибором?', '{n}добрый день! Держу для вас место в графике. Помочь с выбором?'],
    ['{n}дякую за передоплату! Матеріал замовляю, про монтаж напишу заздалегідь.', '{n}спасибо за предоплату! Материал заказываю, о монтаже напишу заранее.']
  ], REMIND = ['{n}добрий день! Нагадую про замір {d}. Адреса та сама?', '{n}добрый день! Напоминаю о замере {d}. Адрес тот же?'],
    REST = ['{n}добрий день! Меблі встановлено, залишилося доплатити {s}. Коли вам зручно?', '{n}добрый день! Мебель установлена, осталось доплатить {s}. Когда вам удобно?'];
  function message(o, lang, { today = C.today(), debt = 0, money = String } = {}) {
    const st = stepOf(o, today), s = C.scheduleOf(o), i = lang === 'ru' ? 1 : 0, name = String((o.customer || {}).name || '').trim();
    const m = st === 4 && (s.done.install || s.done.close) && debt > 0 ? REST : st === 1 && !s.done.measure && o.date > today ? REMIND : MSG[st];
    const t = m[i].replace('{n}', () => name ? name + ', ' : '').replace('{d}', () => ddmm(o.date)).replace('{s}', () => money(debt));
    return t[0].toUpperCase() + t.slice(1);
  }

  // ——— Оплаты ———
  const ROWS = () => [{ id: 'mid', name: 'Перед монтажом', pct: 30 }, { id: 'end', name: 'После сдачи' }];
  const prePct = o => clamp(n0((o.company || {}).prepay) || n0((o.pay || {}).pre) || 60, 0, 100);
  /** Платежи заказа. Полученные суммы не меняются; остаток цены делится между остальными, последний забирает всё, что осталось. */
  function payments(o, total) {
    const s = C.scheduleOf(o), rows = [{ id: 'pre', name: 'Предоплата', pct: prePct(o), ok: !!s.done.prepay, got: n0(s.prepayAmount), fix: n0(s.prepayAmount), date: s.prepay || '' }, ...((o.pay || {}).rows || ROWS()).map(r => ({ ...r }))];
    rows.forEach(r => { r.ok = !!r.ok; r.got = r.ok ? n0(r.got) : 0; });
    const got = rows.reduce((a, r) => a + r.got, 0), open = rows.filter(r => !r.ok); let left = Math.max(0, total - got);
    open.forEach((r, i) => { r.last = i === open.length - 1; r.due = Math.min(left, n0(r.fix) || (r.last ? left : Math.round(total * n0(r.pct) / 100))); left -= r.due; });
    rows.forEach(r => { if (r.ok) r.due = r.got; });
    if (left > 0) rows.push({ id: 'rest', name: 'Остаток', ok: false, got: 0, due: left, last: true });
    return { rows, got, total, debt: total - got, blind: rows.some(r => r.ok && !r.got) };
  }
  function rowsOf(o) { o.pay ||= {}; return o.pay.rows ||= ROWS(); }
  /** Клиент заплатил. sum — сколько на самом деле; если меньше плана, разница уходит в следующие платежи. */
  function receive(o, id, sum, date = C.today()) {
    const v = Math.max(0, n0(sum)), s = sched(o); rowsOf(o);
    if (id === 'pre') { s.done.prepay = true; s.prepayAmount = v; s.prepay ||= date; return; }
    let r = o.pay.rows.find(x => x.id === id); if (!r) o.pay.rows.push(r = { id: C.uid(), name: 'Доплата' });
    Object.assign(r, { ok: true, got: v, date: r.date || date });
  }
  function unreceive(o, id) {
    const s = sched(o); if (id === 'pre') { s.done.prepay = false; s.prepayAmount = 0; s.prepay = ''; return; }
    const r = rowsOf(o).find(x => x.id === id); if (!r) return;
    if (['mid', 'end'].includes(id)) { r.ok = false; r.got = 0; r.date = ''; delete r.fix; } else o.pay.rows = o.pay.rows.filter(x => x !== r);
  }
  /** Сумма руками: у полученного платежа это сколько пришло, у будущего — сколько договорились. 0 — снова по проценту. */
  function setSum(o, id, v) {
    v = Math.max(0, n0(v)); if (id === 'pre') { sched(o).prepayAmount = v; return; }
    const r = rowsOf(o).find(x => x.id === id); if (r) { if (r.ok) r.got = v; else r.fix = v; }
  }
  function setDate(o, id, v) { if (id === 'pre') { sched(o).prepay = v || ''; return; } const r = rowsOf(o).find(x => x.id === id); if (r) r.date = v || ''; }
  function setPct(o, id, v) {
    v = clamp(Math.round(n0(v)), 0, 100); const rows = rowsOf(o);
    if (id !== 'pre') { const r = rows.find(x => x.id === id); if (r) { r.pct = v; delete r.fix; } return; }
    // Если предоплата печатается в КП, там должна стоять та же цифра.
    if (n0((o.company || {}).prepay)) o.company.prepay = Math.max(5, v); else o.pay.pre = Math.max(5, v);
    const s = sched(o); if (!s.done.prepay) s.prepayAmount = 0;
  }
  /** Хватит ли денег клиента на закупку. Считается весь список закупки и техника, которую продаём сами. */
  function cover(o, e, B = C.purchaseList(o, e), P = payments(o, e.total)) {
    const need = Math.round(B.total + e.appliancesCost), first = P.got > 0 || P.rows[0].ok, have = first ? P.got : P.rows[0].due, pct = e.total > 0 ? Math.ceil(need / e.total * 20 - 1e-9) * 5 : 0;
    return { need, have, got: P.got, first, ok: have >= need, left: have - need, pct, gaps: B.gaps + e.appliances.filter(a => !a.price).length + B.missing.length, bought: !!B.items.length && !B.open };
  }

  // ——— План и факт ———
  const KINDS = [['mat', 'Плиты'], ['edge', 'Кромка'], ['hw', 'Фурнитура'], ['kit', 'Столешница и мойка'], ['serv', 'Услуги'], ['work', 'Монтаж'], ['appl', 'Техника'], ['other', 'Прочее']];
  /** Траты по статьям. Пока статья не закрыта, недотраченное считается предстоящей тратой: первый чек не рисует лишнюю прибыль. */
  function fact(o, e) {
    const k = 1 - e.discountPercent / 100, plan = { mat: e.materialsCost * k, edge: e.edgesCost * k, hw: e.hardwareCost * k, kit: e.kitchenCost, serv: e.servicesCost, work: e.laborCost, appl: e.appliancesCost, other: 0 };
    const c = o.costs || {}, list = c.list || [], closed = !!C.scheduleOf(o).done.close;
    const lines = KINDS.map(([key, name]) => {
      const items = list.filter(x => x.k === key), spent = items.reduce((a, x) => a + n0(x.sum), 0), p = Math.round(plan[key]), mark = !!(c.shut || {})[key], shut = mark || (closed && items.length > 0);
      return { key, name, plan: p, items, spent, mark, shut, final: shut ? spent : Math.max(p, spent), diff: shut || spent > p ? spent - p : 0 };
    }).filter(l => l.plan || l.items.length || l.mark || l.key === 'other' || l.key === 'work');
    const sum = f => lines.reduce((a, l) => a + f(l), 0), planned = e.total - sum(l => l.plan), earned = e.total - sum(l => l.final);
    const need = lines.filter(l => l.plan > 0), worst = lines.reduce((a, l) => l.diff > (a ? a.diff : 0) ? l : a, null);
    return { lines, planned, earned, spent: sum(l => l.spent), any: lines.some(l => l.items.length || l.mark), open: need.filter(l => !l.shut).length, of: need.length, worst };
  }
  function costs(o) { o.costs ||= {}; o.costs.list ||= []; o.costs.shut ||= {}; return o.costs; }
  function spend(o, k, sum, note = '', date = C.today()) { const x = { id: C.uid(), k, sum: Math.round(n0(sum) * 100) / 100, note: String(note).trim().slice(0, 120), date }; costs(o).list.push(x); return x; }
  function unspend(o, id) { costs(o).list = o.costs.list.filter(x => x.id !== id); }
  function shut(o, k, on) { if (on) costs(o).shut[k] = true; else delete costs(o).shut[k]; }
  /** На чём ошибаемся раз за разом: статьи, закрытые хотя бы в двух заказах, где большинство ошиблось в одну сторону. facts — итоги fact(). */
  function habits(facts) {
    return KINDS.map(([key, name]) => {
      const a = facts.map(f => f.lines.find(l => l.key === key)).filter(l => l && l.shut && l.plan > 0); if (a.length < 2) return null;
      const plan = a.reduce((s, l) => s + l.plan, 0), pct = Math.round((a.reduce((s, l) => s + l.spent, 0) / plan - 1) * 100), side = a.filter(l => pct > 0 ? l.spent > l.plan : l.spent < l.plan).length;
      return Math.abs(pct) >= 3 && side * 2 > a.length ? { key, name, pct, side, of: a.length } : null;
    }).filter(Boolean).sort((a, b) => b.pct - a.pct);
  }

  /** Копия заказа — новая сделка: разговоры, платежи и чеки прошлой в неё не переходят. */
  function fresh(o) {
    delete o.crm; delete o.costs;
    if (o.pay) o.pay = { ...(o.pay.pre ? { pre: o.pay.pre } : {}), rows: (o.pay.rows || ROWS()).filter(r => ['mid', 'end'].includes(r.id)).map(({ id, name, pct }) => ({ id, name, ...(pct ? { pct } : {}) })) };
    if (o.schedule) o.schedule = { ...o.schedule, prepay: '', prepayAmount: 0, done: {} };
    return o;
  }
  return { STEPS, LIMIT, KINDS, stepOf, call, byHeat, talked, move, message, prePct, payments, receive, unreceive, setSum, setDate, setPct, cover, fact, spend, unspend, shut, habits, fresh };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Planner;
