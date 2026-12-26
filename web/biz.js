/* Мебель для бизнеса: ресепшен, шкафчики, лавки и столы. Шаблонами шкафа и тумбы такое не собрать,
   поэтому изделие строится деталями: у каждой свой размер, материал, кромка и место. Дальше его правят как «Своё изделие». */
const Biz = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');

  /** Сборщик изделия. v — стойка, h — полка или крышка, f — панель лицом вперёд; x, y, z — левый нижний задний угол. */
  function maker(o, name) {
    const [body, facade, back] = o.materials, front = facade || body, t = C.thicknessOf(o, body.id, 16), e1 = (o.edgeBands[0] || {}).id || null, e2 = (o.edgeBands[1] || {}).id || e1;
    const parts = [], hw = [];
    const put = (kind, name, x, y, z, length, width, q = {}) => parts.push({ id: C.uid(), name, role: q.role || 'other', length: Math.round(length), width: Math.round(width), quantity: 1,
      materialID: q.front ? front.id : q.role === 'back' && back ? back.id : body.id, edges: q.role === 'back' ? C.edges() : q.edge === 'all' ? C.allEdges(q.front ? e2 : e1) : kind === 'f' ? C.edges(e1) : C.edges(null, e1), pos: { o: kind, x: Math.round(x), y: Math.round(y), z: Math.round(z) } });
    const m = {
      t, tb: back ? C.thicknessOf(o, back.id, 3) : t, hw: (kind, quantity, name) => { if (quantity > 0) hw.push({ kind, name: name || C.HW[kind], quantity }); },
      v: (n, x, y, z, H, D, q) => put('v', n, x, y, z, H, D, q), h: (n, x, y, z, W, D, q) => put('h', n, x, y, z, W, D, q), f: (n, x, y, z, W, H, q) => put('f', n, x, y, z, H, W, q),
      /** Петли, конфирматы и полкодержатели считаются по той же присадке, что и у шаблонов. */
      done(hinges) {
        const p = { id: C.uid(), name, source: 'manual', quantity: 1, parts, hardware: [] }; if (hinges) p.hinges = hinges;
        const c = C.productDrill(p, o).plan.counts;
        p.hardware = ['hinge', 'shelfSupport', 'confirmat', 'minifix'].filter(k => c[k]).map(k => ({ kind: k, name: C.HW[k], quantity: c[k] })).concat(hw);
        return p;
      }
    };
    return m;
  }

  // Стойка ресепшена: спереди сплошная панель, со стороны администратора рабочий стол и полки. low — низкая часть, к ней удобно подойти сидя.
  function desk(o, W, { low } = {}) {
    const m = maker(o, low ? 'Ресепшен, низкая часть' : 'Ресепшен'), t = m.t, D = 600, H = low ? 760 : 1100, top = 740, side = H - t, x2 = W - t;
    m.v('Боковина левая', 0, 0, 0, side, D, { edge: 'all' }); m.v('Боковина правая', x2, 0, 0, side, D, { edge: 'all' });
    m.f('Фасадная панель', 0, 0, D, W, side, { front: true, edge: 'all' });
    if (low) m.h('Столешница', 0, side, 0, W, D + 60, { edge: 'all' });
    else {
      const s = W - 600; // слева место для ног, справа тумба с полками
      m.v('Стойка', s, 0, 0, top - t, D); m.h('Рабочая столешница', t, top - t, 0, W - 2 * t, D); m.h('Верхняя полка для клиента', 0, side, D - 260, W, 340, { edge: 'all' });
      m.h('Дно', s + t, 60, 0, x2 - s - t, D); m.h('Полка съёмная', s + t + 1, 400, 20, x2 - s - t - 2, D - 40, { role: 'shelf' });
    }
    m.f('Царга', t, low ? side - 200 : top - t - 200, D - t, (low ? W - t : W - 600) - t, 200);
    m.hw('minifix', low ? 6 : 9); m.hw('leg', low ? 4 : 6);
    return m.done();
  }

  // Шкафчики: cols колонок по rows ячеек, у каждой дверь с замком.
  function lockers(o, W, cols, rows, H = 1860, D = 500) {
    const m = maker(o, `Шкафчики, ${cols * rows} ячеек`), t = m.t, foot = 60, step = (W - t) / cols, cell = step - t, B = m.tb, d = D - B, y0 = foot + t, hh = (H - t - y0 - (rows - 1) * t) / rows, gap = 3;
    m.f('Задняя стенка', 2, foot, 0, W - 4, H - foot - 2, { role: 'back' });
    m.v('Боковина левая', 0, 0, B, H, d); m.v('Боковина правая', W - t, 0, B, H, d);
    m.h('Крыша', t, H - t, B, W - 2 * t, d); m.h('Дно', t, foot, B, W - 2 * t, d); m.f('Цоколь', t, 0, D - 40 - t, W - 2 * t, foot);
    for (let c = 1; c < cols; c++) m.v(`Стойка ${c}`, c * step, y0, B, H - t - y0, d);
    for (let c = 0; c < cols; c++) for (let r = 1; r < rows; r++) m.h(`Полка стационарная ${c * (rows - 1) + r}`, c * step + t, y0 + r * hh + (r - 1) * t, B, cell, d);
    // Дверь накладная: перекрывает стойки до середины, между дверями зазор.
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x0 = c ? c * step + t / 2 : 0, x1 = c < cols - 1 ? (c + 1) * step + t / 2 : W, b = r ? y0 + r * (hh + t) - t / 2 : foot, u = r < rows - 1 ? y0 + (r + 1) * (hh + t) - t / 2 : H;
      m.f(`Дверь ${c * rows + r + 1}`, x0 + gap / 2, b + gap / 2, D, x1 - x0 - gap, u - b - gap, { role: 'door', front: true, edge: 'all' });
    }
    m.hw('other', cols * rows, 'Замок для шкафчика'); m.hw('handle', cols * rows); m.hw('leg', 2 * (cols + 1));
    return m.done(Array(cols * rows).fill('l'));
  }

  // Лавка: сиденье на стойках, под ним царга и полка для обуви.
  function bench(o, W, { H = 450, D = 400 } = {}) {
    const m = maker(o, 'Лавка'), t = m.t, n = Math.max(1, Math.ceil((W - 80) / 900)), a = 30, step = (W - 2 * a - t) / n;
    m.h('Сиденье', 0, H - t, 0, W, D, { edge: 'all' });
    for (let i = 0; i <= n; i++) m.v(`Опорная стойка ${i + 1}`, a + i * step, 0, 20, H - t, D - 40, { edge: 'all' });
    for (let i = 0; i < n; i++) { const x = a + i * step + t; m.f(`Царга ${i + 1}`, x, H - t - 100, D / 2 - t / 2, step - t, 100); m.h(`Полка для обуви ${i + 1} (стационарная)`, x, 120, 20, step - t, D - 40, { edge: 'all' }); }
    m.hw('leg', 2 * (n + 1)); return m.done();
  }

  // Рабочий стол: слева опора, справа тумба с дверью, сзади царга закрывает ноги.
  function table(o, W, { D = 700, H = 750, box = 400 } = {}) {
    const m = maker(o, 'Рабочий стол с тумбой'), t = m.t, u = H - t, z = 30, d = D - 60, x1 = W - t, x0 = x1 - box;
    m.h('Столешница', 0, u, 0, W, D, { edge: 'all' }); m.v('Опора левая', 0, 0, z, u, d, { edge: 'all' });
    m.v('Стойка тумбы', x0, 0, z, u, d); m.v('Боковина тумбы', x1, 0, z, u, d); m.h('Дно тумбы', x0 + t, 60, z, box - t, d);
    m.h('Полка съёмная', x0 + t + 1, 360, z + 20, box - t - 2, d - 50, { role: 'shelf' }); m.f('Царга', t, u - 400, 100, x0 - t, 400, { edge: 'all' });
    m.f('Задняя панель тумбы', x0 + t, 60 + t, z, box - t, u - 60 - t); m.f('Дверь', x0 + 1.5, 60, z + d, box + t - 3, u - 63, { role: 'door', front: true, edge: 'all' });
    m.hw('handle', 1); m.hw('leg', 6); return m.done(['r']);
  }

  const RACK = { name: 'Стеллаж', doors: 0, height: 2000, depth: 400 }, FLOOR = { legs: 0, noTop: true };
  const middle = (W, H, levels) => ({ partitions: [{ x: W / 2 - 8, y0: null, y1: null }], shelves: levels.flatMap(y => [{ x: W / 4, y }, { x: W * 3 / 4, y }]), rods: [] });
  // Модуль набора такой же, как в остальных группах; make — изделие деталями, q — тираж.
  const SET = { k: 'biz', t: 'Для бизнеса', items: [
    { n: 'Ресепшен 1,6 м', d: 'рабочий стол и полки внутри', L: { wallLength: 1600, ...FLOOR }, m: [{ make: o => desk(o, 1600) }] },
    { n: 'Ресепшен 2,4 м', d: 'с низкой частью для гостей', L: { wallLength: 2400, ...FLOOR }, m: [{ make: o => desk(o, 1600) }, { make: o => desk(o, 800, { low: true }) }] },
    { n: 'Шкафчики, 12 ячеек', d: '1200 мм, замок на каждой', L: { wallLength: 1200, ...FLOOR }, m: [{ make: o => lockers(o, 1200, 4, 3) }] },
    { n: 'Раздевалка', d: '8 высоких ячеек и лавка', L: { wallLength: 2700, ...FLOOR }, m: [{ make: o => lockers(o, 1200, 4, 2) }, { make: o => bench(o, 1500) }] },
    { n: 'Лавка 1,5 м', d: 'с полкой для обуви', L: { wallLength: 1500, ...FLOOR }, m: [{ make: o => bench(o, 1500) }] },
    { n: 'Стеллаж 2 м', d: 'открытый, 5 ярусов', L: { wallLength: 2000, ...FLOOR }, m: [['p', 2000, { ...RACK, shelves: 0, inner: middle(2000, 2000, [450, 830, 1210, 1590]) }]] },
    { n: 'Стеллаж с тумбами, 2,4 м', d: 'внизу двери, сверху полки', L: { wallLength: 2400, ...FLOOR }, top: 720, m: [...[1, 2, 3].map(() => ['b', 800, { height: 720, depth: 400 }]), ...[1, 2, 3].map(() => ['w', 800, { name: 'Стеллаж навесной', height: 1280, depth: 350, doors: 0, shelves: 3 }])] },
{ n: 'Рабочие места, 4 стола', d: 'стол 1400 с тумбой, 4 шт.', L: { wallLength: 5600, ...FLOOR }, m: [{ make: o => table(o, 1400), q: 4 }] }
  ] };
  return { SET, desk, lockers, bench, table };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Biz;
