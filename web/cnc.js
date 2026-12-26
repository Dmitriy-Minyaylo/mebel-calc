// Файлы для станка с ЧПУ: на каждую деталь DXF с контуром и отверстиями и общий список.
// Имена слоёв взяты из описания импорта DXF в woodWOP (HOMAG): Werkstk_<толщина>, V_BohrLS_<глубина>, V_BohrLSL (насквозь),
// U_Bohr_<глубина> (с нижней стороны), H_Bohr<высота от низа> (в торец). 1 единица чертежа = 1 мм, диаметр = диаметр окружности.
const Cnc = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const R1 = v => Math.round(v * 10) / 10, dot = v => String(R1(v)), under = v => dot(v).replace('.', '_');
  const AX = ['x', 'y', 'z'], KIND = { confirmat: 'конфирмат', confEnd: 'конфирмат в торец', minifix: 'эксцентрик', mfBolt: 'шток', mfEnd: 'канал штока в торец', cup: 'чашка петли', plate: 'планка петли', pin: 'полкодержатель' };

  /** Деталь на столе станка: начало внизу слева, X по длине, Y по ширине, вверх смотрит сторона, где больше глухих отверстий.
   *  Если на эту сторону деталь смотрит зеркально, ширина отсчитывается с другого края: снаружи и изнутри перепутать нельзя. */
  function table(g, L, holes) {
    const D = [g.dx, g.dy, g.dz], t = D.indexOf(Math.min(...D)), rest = [0, 1, 2].filter(a => a !== t);
    const la = Math.abs(D[rest[0]] - L) <= Math.abs(D[rest[1]] - L) ? rest[0] : rest[1], wa = rest.find(a => a !== la), T = D[t], W = D[wa];
    const list = holes.filter(h => h.kind !== 'leg').map(h => {
      const face = h.ax === AX[t], high = h[AX[t]] - g[AX[t]] > T / 2;
      return { kind: h.kind, d: h.d, depth: h.depth, u: h[AX[la]] - g[AX[la]], v: h[AX[wa]] - g[AX[wa]], h: h[AX[t]] - g[AX[t]], side: !face ? 'end' : h.depth >= T - 0.1 ? 'through' : high ? 'high' : 'low' };
    });
    const up = list.filter(h => h.side === 'high').length >= list.filter(h => h.side === 'low').length;
    const even = (wa - la + 3) % 3 === 1 && (t - wa + 3) % 3 === 1, flip = even !== up;
    // Куда смотрят длинные стороны: «перед» у детали во всю глубину там, где z больше.
    const zFront = wa === 2 ? (flip ? 'low' : 'high') : '';
    return { L: D[la], W, T, flip, zFront, holes: list.map(h => ({ kind: h.kind, d: h.d, depth: h.side === 'through' ? T : h.depth, x: R1(h.u), y: R1(flip ? W - h.v : h.v), z: h.side === 'end' ? R1(up ? h.h : T - h.h) : 0,
      side: h.side === 'end' || h.side === 'through' ? h.side : (h.side === 'high') === up ? 'top' : 'bottom' })).sort((a, b) => a.side.localeCompare(b.side) || a.x - b.x || a.y - b.y || a.d - b.d) };
  }
  const layerOf = h => h.side === 'end' ? `H_Bohr${under(h.z)}` : h.side === 'through' ? 'V_BohrLSL' : h.side === 'bottom' ? `U_Bohr_${under(h.depth)}` : `V_BohrLS_${under(h.depth)}`;

  /** DXF R12: его открывают woodWOP, CAD и программы раскроя. */
  function dxf(p) {
    const body = `Werkstk_${under(p.T)}`, layers = [...new Set([body, ...p.holes.map(layerOf)])], out = [], w = (...a) => { for (let i = 0; i < a.length; i += 2) out.push(String(a[i]).padStart(3), String(a[i + 1])); };
    w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$EXTMIN', 10, 0, 20, 0, 30, 0, 9, '$EXTMAX', 10, dot(p.L), 20, dot(p.W), 30, 0, 0, 'ENDSEC');
    w(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, '0.0', 0, 'ENDTAB', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
    layers.forEach((l, i) => w(0, 'LAYER', 2, l, 70, 0, 62, i % 6 + 1, 6, 'CONTINUOUS'));
    w(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', 0, 'POLYLINE', 8, body, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1);
    [[0, 0], [p.L, 0], [p.L, p.W], [0, p.W]].forEach(([x, y]) => w(0, 'VERTEX', 8, body, 10, dot(x), 20, dot(y), 30, 0));
    w(0, 'SEQEND', 8, body);
    p.holes.forEach(h => w(0, 'CIRCLE', 8, layerOf(h), 10, dot(h.x), 20, dot(h.y), 30, 0, 40, String(h.d / 2)));
    w(0, 'ENDSEC', 0, 'EOF');
    return out.join('\r\n') + '\r\n';
  }

  /** Все детали заказа. Одинаковые (размер, материал и отверстия) складываются. rest — детали, чьё место в изделии неизвестно: отверстий для них нет. */
  function parts(order) {
    const codes = C.modNumbers(order), out = new Map(), rest = [];
    for (const o of C.roomsOf(order)) {
      const cutAt = new Set(C.pointHits(o).filter(h => ['back', 'shelf', 'bottom', 'side', 'partition', 'top'].includes(h.role)).map(h => h.partId));
      for (const pr of o.products) {
        const { geo, plan } = C.productDrill(pr, o), q = Math.max(1, Math.round(+pr.quantity || 1)), room = C.manyRooms(order) ? o.room.name : '';
        for (const d of C.productParts(pr, o)) {
          const mine = geo.filter(x => x.d.id === d.id), m = order.materials.find(x => x.id === d.materialID); if (!(+d.quantity > 0)) continue;
          const base = { no: codes[pr.id], module: pr.name, room, name: d.name, material: m ? m.name : '', cut: cutAt.has(d.id) };
          if (!mine.length) { rest.push({ ...base, L: +d.length, W: +d.width, qty: d.quantity * q }); continue; }
          for (const it of mine) {
            const p = table(it.g, +d.length, plan.holes.filter(h => h.partId === d.id && h.k === it.k)), n = q * d.quantity / mine.length, e = d.edges || {};
            p.edge = [p.flip ? e.l2 : e.l1, p.flip ? e.l1 : e.l2, e.w1, e.w2].map(id => (order.edgeBands.find(b => b.id === id) || {}).name || '');
            const key = JSON.stringify([base.no, d.name, d.materialID, base.cut, p]);
            if (out.has(key)) out.get(key).qty += n; else out.set(key, { ...base, ...p, qty: n });
          }
        }
      }
    }
    const list = [...out.values()];
    list.forEach((p, i) => { p.file = `${String(i + 1).padStart(3, '0')}_M${p.no}_${dot(p.L)}x${dot(p.W)}x${dot(p.T)}_${dot(p.qty)}sht.dxf`; });
    return { list, rest };
  }
  const cell = v => { const s = String(v ?? '').replace(/[\r\n]+/g, ' '); return /[;"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows => rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';

  /** Архив: DXF на деталь, список деталей, таблица отверстий и памятка. */
  function files(order) {
    const { list, rest } = parts(order), n = p => String(R1(p)).replace('.', ',');
    const spisok = csv([['Файл', 'Модуль', 'Изделие', 'Деталь', 'Материал', 'Длина X', 'Ширина Y', 'Толщина', 'Кол-во', 'Отверстий', 'Кромка снизу (Y=0)', 'Кромка сверху', 'Кромка слева (X=0)', 'Кромка справа', 'Где перед', 'Вырез по замеру'],
      ...list.map(p => [p.file, p.no, (p.room ? p.room + ', ' : '') + p.module, p.name, p.material, n(p.L), n(p.W), n(p.T), n(p.qty), p.holes.length, ...p.edge, p.zFront === 'low' ? 'снизу' : p.zFront ? 'сверху' : '', p.cut ? 'да, в файле его нет' : '']),
      ...rest.map(p => ['без файла', p.no, (p.room ? p.room + ', ' : '') + p.module, p.name, p.material, n(p.L), n(p.W), '', n(p.qty), 'не рассчитаны', '', '', '', '', '', ''])]);
    const otv = csv([['Файл', 'Деталь', 'Сторона', 'X', 'Y', 'Диаметр', 'Глубина', 'Высота от низа (торец)', 'Для чего'],
      ...list.flatMap(p => p.holes.map(h => [p.file, p.name, { top: 'верх', bottom: 'низ', through: 'насквозь', end: 'торец' }[h.side], n(h.x), n(h.y), n(h.d), n(h.depth), h.side === 'end' ? n(h.z) : '', KIND[h.kind] || h.kind]))]);
    const memo = ['Файлы для станка с ЧПУ', '', 'Размеры деталей чистовые, вместе с кромкой. 1 единица = 1 мм. Ноль внизу слева, X по длине, Y по ширине.',
      'Слои: Werkstk_16 контур и толщина; V_BohrLS_12 сверху на глубину 12; V_BohrLSL насквозь; U_Bohr_13 с нижней стороны на 13; H_Bohr8 в торец, 8 мм от низа.',
      'Глубина отверстий в торец в DXF не записывается: возьмите её из файла otverstiya.csv.',
      'В файлах нет отверстий под ручки, направляющие и ящики, опоры и подвесы, нет пазов и вырезов под трубы и розетки.',
      'Перед партией проверьте на станке одну боковину и одну дверь.', ''].join('\r\n');
    const bom = '\uFEFF';
    return [{ name: 'PROCHTI.txt', data: bom + memo }, { name: 'spisok.csv', data: bom + spisok }, { name: 'otverstiya.csv', data: bom + otv }, ...list.map(p => ({ name: 'dxf/' + p.file, data: dxf(p) }))];
  }
  return { parts, files, dxf, table, layerOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Cnc;
