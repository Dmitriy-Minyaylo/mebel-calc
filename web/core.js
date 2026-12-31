// Ядро расчёта корпусной мебели. Размеры в мм, цены в гривнах. Старый заказ может быть в долларах (currency: 'USD'), пока его не перевели через toUAH.
// Перенесено из Swift-пакета MebelCore; работает в браузере и в Node (для тестов).
const Core = (() => {
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  const KINDS = { wardrobe: 'Шкаф', baseCabinet: 'Тумба / нижний модуль', wallCabinet: 'Верхний модуль' };
  const HW = {
    hinge: 'Петля', hingeWide: 'Петля 155°', light: 'Подсветка, комплект', drawerSlides: 'Направляющие (пара)', handle: 'Ручка', leg: 'Опора',
    shelfSupport: 'Полкодержатель', confirmat: 'Конфирмат', minifix: 'Минификс (эксцентрик + шток)', rodHolder: 'Штангодержатель', rod: 'Штанга, п. м.', lift: 'Подъёмник (газлифт)', slidingSet: 'Комплект купе на дверь', hanger: 'Навес верхнего шкафа', slat: 'Рейка, п. м.', led: 'Лента подсветки с профилем, п. м.', ledPower: 'Блок питания для подсветки', stackKit: 'Комплект для колонны', grille: 'Решётка вентиляционная', slopeCorner: 'Уголок регулируемый, под скос', other: 'Другое'
  };
  const T = { outerGap: 2, innerGap: 3, shelfBack: 20, rail: 100, drawerFront: 180, drawerBox: 120, slide: 13, slidingProfile: 0 };

  /** Бытовая техника в ряду кухни. free — стоит сама, деталей не даёт; dish — под столешницей, нужен только фасад; oven — тумба с нишей;
   *  ovenTall и fridgeIn — пеналы с нишей.
   *  Варочная и встроенная вытяжка — отметки обычных модулей: params.hob, params.hoodIn.
   *  Размеры ниш — по схемам встраивания Bosch (HBJ558YW0Q, SMV6ECX51E, KIN86AFF0); точные мастер берёт из паспорта. */
  const APPL = {
    stove: { name: 'Плита', free: true }, fridge: { name: 'Холодильник', free: true }, hood: { name: 'Вытяжка', free: true },
    dish: { name: 'Посудомойка' }, wash: { name: 'Стиральная машина', free: true }, dry: { name: 'Сушильная машина', free: true }, oven: { name: 'Духовка' }, ovenTall: { name: 'Духовка' }, fridgeIn: { name: 'Холодильник' }, stack: { name: 'Техника' }
  };
  const NICHE = { ovenW: 560, ovenD: 550, ovenMin: 575, ovenMax: 597, oven: 590, dishMin: 815, dishMax: 875, dishD: 550, hobW: 590, hoodEl: 650, hoodGas: 750, ovenAt: 820, fridge: 1775, fridgeSplit: 700, vent: 50 };
  const isTallAppl = p => !!p && p.kind === 'wardrobe' && (p.appl === 'ovenTall' || p.appl === 'fridgeIn');
  const applOf = pr => pr && pr.source === 'template' && pr.params && APPL[pr.params.appl] ? pr.params.appl : '';
  /** Стиральная или сушка под общей столешницей: корпуса нет, машина стоит на полу. Размер самой машины — machW × machH × machD. */
  const isUnder = p => !!p && p.kind === 'baseCabinet' && (p.appl === 'wash' || p.appl === 'dry');
  const machOf = p => ({ w: +p.machW || 600, h: +p.machH || 850, d: +p.machD || 550 });
  const isFree = pr => !!(APPL[applOf(pr)] || {}).free;

  const hingesPerDoor = h => (h < 900 ? 2 : h < 1600 ? 3 : 4);
  const edges = (l1 = null, l2 = null, w1 = null, w2 = null) => ({ l1, l2, w1, w2 });
  const allEdges = b => edges(b, b, b, b);

  // Коробка для эскиза и 3D: x слева направо, y снизу вверх, z от задней стенки к фасаду.
  const box = (x, y, z, dx, dy, dz) => ({ x, y, z, dx, dy, dz });

  function thicknessOf(order, id, def) {
    const m = order && order.materials.find(m => m.id === id);
    return m ? +m.thickness : def;
  }

  /** С какой стороны петли у каждой из n дверей: true — слева. Выбор мебельщика — src.hinges[i] ('l' | 'r').
   *  Сами: двери парами, последняя нечётная — к боковине, у глухого угла — к боковине дальше от угла. */
  function hingeSides(src, n) {
    const s = src || {}, blindLeft = +s.blind > 0 && s.blindSide !== 'right';
    return Array.from({ length: n }, (_, i) => {
      const v = (s.hinges || [])[i];
      if (v === 'l' || v === 'r') return v === 'l';
      if (s.appl === 'stack') return isStack(s) ? stackSides(s)[i] !== false : true;
      if (isTallAppl(s)) return (s.hinges || [])[0] !== 'r'; // двери одна над другой: петли с одной стороны
      if (isSlope(s)) return (s.slope.side === 'right') !== (s.slope.hinge === 'lo'); // петли на высокой стороне, тогда скос не мешает
      if (n === 1) return !blindLeft;
      return n % 2 && i === n - 1 ? false : i % 2 === 0;
    });
  }
  /** Откуда брать стороны петель изделия: у шаблона из параметров, у «деталями» — из самого изделия. */
  const hingeSrc = pr => pr.source === 'template' ? pr.params : { ...(pr.fromParams || {}), hinges: pr.hinges || (pr.fromParams || {}).hinges };
  /** Ручка на фасаде b (вид спереди): одно место для 3D, чертежей и КП. */
  function handleBox(kind, b, hingeLeft) {
    if (b.role === 'drawerFront' || b.lift) { const w = Math.min(160, b.dx * 0.35); return { x: b.x + b.dx / 2 - w / 2, y: b.lift ? b.y + 32 : b.y + b.dy - 46, dx: w, dy: 14 }; }
    const dy = b.sk ? (hingeLeft ? b.sk[3] : b.sk[2]) : b.dy, h = Math.min(160, dy * 0.3); // у косой двери ручка по высоте свободного края
    // Двери одна над другой: ручка как можно ближе к метру от пола.
    const y = b.stack ? Math.max(b.y + 40, Math.min(1000 - h / 2, b.y + b.dy - 40 - h)) : kind === 'baseCabinet' ? b.y + b.dy - 50 - h : kind === 'wallCabinet' ? b.y + 40 : b.y + Math.min(1000, dy / 2) - h / 2;
    return { x: hingeLeft ? b.x + b.dx - 40 : b.x + 26, y, dx: 14, dy: h };
  }

  /** Фасады верхнего шкафа поднимаются вверх: они стоят друг над другом, петли у каждого по верхнему краю. */
  const isLift = p => !!p && p.kind === 'wallCabinet' && p.doorType === 'lift' && +p.doors > 0;
  // Петли по ширине поднимаемого фасада (практика Blum: от 1200 мм — 3, от 1800 — 4).
  const liftHinges = w => (w < 1200 ? 2 : w < 1800 ? 3 : 4);

  /** Высоты фасадов ящиков сверху вниз. want — желаемые (пусто — поровну или 180 мм под дверями), avail — место под фасады без зазоров.
   *  Без дверей нижний ящик занимает остаток, поэтому фасады всегда закрывают тумбу целиком. */
  function drawerSplit(n, avail, want, doors) {
    const out = []; let room = avail;
    for (let i = 0; i < n; i++) {
      const left = n - 1 - i, w = +(want || [])[i] || 0;
      const h = !left && !doors ? room : clamp(w > 0 ? w : doors ? T.drawerFront : room / (left + 1), 40, room - 40 * left);
      out.push(Math.floor(h)); room -= Math.floor(h);
    }
    return out;
  }
  /** Короб по высоте фасада: на 60 мм ниже, от 120 до 220 мм. Нужен, только когда высоты ящиков свои. */
  const drawerBoxH = fh => clamp(Math.floor((fh - 60) / 10) * 10, T.drawerBox, 220);
  /** Ящик в ящике: за одним фасадом нижний короб и над ним неглубокий внутренний на своих направляющих.
   *  Просветы, мм: low — под нижним коробом, mid — между коробами, top — от внутреннего до верха фасада (планка или крышка корпуса). */
  const INNER_DR = { h: 80, min: 60, max: 200, low: 24, mid: 20, top: 40 };
  const innerDrawerH = p => clamp(+p.innerDrawerH || INNER_DR.h, INNER_DR.min, INNER_DR.max);
  /** Какой фасад нужен, чтобы внутренний ящик поместился. */
  const innerDrawerNeed = p => INNER_DR.low + T.drawerBox + INNER_DR.mid + innerDrawerH(p) + INNER_DR.top;

  /** Кладовая за фасадами: params.pantry = { drawers, racks, light } у шкафа или пенала с распашными дверями.
   *  Внизу ящики без фасадов на своих направляющих, на дверцах стеллажи с бортиками, у боковин свет.
   *  Дверца со стеллажом под 90° стоит перед проёмом и не пускает ящики, поэтому петли здесь 155°.
   *  rack — глубина стеллажа, air — просвет за ним, bare — отступ ящиков от фасада без стеллажей (место для петель),
   *  hinge и free — отступы стеллажа от края дверцы у петель и у ручки, pitch — шаг ящиков, box — высота короба, lip — бортик. Всё в мм. */
  const PANTRY = { drawers: 3, maxDrawers: 5, pitch: 260, box: 160, rack: 90, air: 20, bare: 70, hinge: 50, free: 35, lip: 60, rackStep: 350, rackMin: 200, doorMin: 250, inner: 300, end: 15, led: 10 };
  function pantryPlan(p, q) {
    const v = p.pantry; if (!v || p.kind !== 'wardrobe' || APPL[p.appl]) return null;
    const doors = +p.doors || 0, no = why => ({ why, drawers: 0, racks: 0, light: false, inset: 0, top: 0 });
    if (doors < 1) return no('нужны распашные двери');
    if (p.doorType === 'sliding' && doors > 1) return no('с дверями-купе она не работает, нужны распашные');
    if (doors > 2) return no('дверей должно быть одна или две');
    if (+p.drawers > 0) return no('уберите обычные ящики, внутри будут свои');
    if (p.inner && (p.inner.partitions || []).length) return no('уберите стойки внутри');
    if (q.iw < PANTRY.inner) return no(`внутри нужно не меньше ${PANTRY.inner} мм по ширине`);
    const room = q.top - q.bottom, dw = Math.floor((q.fW - T.innerGap * (doors - 1)) / doors), n = (x, d) => Math.max(0, Math.round(x == null || x === '' ? d : +x || 0));
    const maxR = dw >= PANTRY.doorMin ? Math.max(0, Math.floor((room - 2 * PANTRY.end) / PANTRY.rackMin)) : 0;
    const racks = Math.min(maxR, n(v.racks, clamp(Math.round(room / PANTRY.rackStep), 1, 6))), inset = racks ? PANTRY.rack + PANTRY.air : PANTRY.bare;
    const slide = Math.floor((q.D - inset - 10) / 50) * 50, maxD = slide < 250 ? 0 : clamp(Math.floor((room - 100) / PANTRY.pitch), 0, PANTRY.maxDrawers), drawers = Math.min(maxD, n(v.drawers, PANTRY.drawers));
    const light = v.light !== false; if (!drawers && !racks && !light) return no('включите ящики, полки на дверцах или подсветку');
    return { drawers, racks, light, dw, slide, maxD, maxR, wide: !!(drawers || racks), inset: drawers || racks ? inset : 0, top: drawers ? q.bottom + drawers * PANTRY.pitch : 0 };
  }

  /** Правила присадки (профиль мебельщика). Размеры в мм. */
  const DRILL = {
    id: 'std', name: 'Стандарт: конфирмат',
    joint: 'confirmat', jointEdge: 50, jointStep: 320,          // крепёж корпуса: отступ от края и наибольший шаг
    confD: 7, confEndD: 5, confDepth: 50,                         // конфирмат 7×50: Ø7 сквозное в пласти, Ø5×50 в торце
    mfD: 15, mfDepth: 13, mfDist: 24, mfBoltD: 8, mfBoltDepth: 11, // минификс: эксцентрик Ø15 в 24 мм от торца, шток Ø8
    hingeEdge: 100, hingeCupD: 35, hingeCupDepth: 13, hingeCupOffset: 22, hingePlate: 37,
    hinge2: 900, hinge3: 1600, hinge4: 2000,                      // до 900 мм — 2 петли, до 1600 — 3, до 2000 — 4, выше — 5
    pinFront: 37, pinBack: 37, pinD: 5, pinDepth: 12, pinBelow: 6,
    legEdge: 50, legMidOver: 800, legD: 40
  };
  const DRILL_PROFILES = () => [{ ...DRILL }, { ...DRILL, id: 'mf', name: 'Невидимый крепёж: минификс', joint: 'minifix' }];
  // Числа из полей редактора приходят строками или пустыми: пустое и неверное значение берём из стандарта.
  const rulesOf = order => { const r = { ...DRILL, ...((order && order.drill) || {}) };
    for (const k of Object.keys(DRILL)) if (typeof DRILL[k] === 'number') r[k] = r[k] === '' || r[k] == null || !Number.isFinite(+r[k]) ? DRILL[k] : +r[k];
    return r; };
  // Отступ петли от края. У низкой двери и узкого подъёмного фасада он меньше, иначе петли встают друг на друга или за край.
  const hingeEdgeAt = (len, R) => (len < 2.5 * R.hingeEdge ? len / 4 : R.hingeEdge);
  const hingeCount = (h, R) => (h <= R.hinge2 ? 2 : h <= R.hinge3 ? 3 : h <= R.hinge4 ? 4 : 5);
  const AXD = { x: 'dx', y: 'dy', z: 'dz' };
  const thinAx = g => (g.dx <= g.dy && g.dx <= g.dz ? 'x' : g.dy <= g.dz ? 'y' : 'z');
  const near = (a, b, tol = 1.6) => Math.abs(a - b) <= tol;
  const ovl = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];
  const spots = (a0, a1, R) => { const len = a1 - a0; if (len <= 2 * R.jointEdge + 20) return [a0 + len / 2]; const n = Math.max(2, Math.ceil((len - 2 * R.jointEdge) / R.jointStep) + 1); return Array.from({ length: n }, (_, i) => a0 + R.jointEdge + (len - 2 * R.jointEdge) * i / (n - 1)); };

  /** Присадка модуля по геометрии деталей: соединения корпуса, петли, полкодержатели, опоры.
   *  geo — [{ d, g, k }] в координатах модуля. Отверстие: { partId, k, kind, d, depth, x, y, z, ax } — центр на поверхности, ax — ось сверления. */
  function drillPlan(geo, ctx, R) {
    const holes = [], cnt = { confirmat: 0, minifix: 0, hinge: 0, shelfSupport: 0, leg: 0 };
    const front = it => ['door', 'drawerFront', 'blind', 'applFront'].includes(it.d.role) || (it.d.role === 'other' && /фасад|двер/i.test(it.d.name || ''));
    const pinShelf = it => (it.d.role === 'shelf' || (it.d.role === 'other' && /полк/i.test(it.d.name || ''))) && !/стац/i.test(it.d.name || '');
    const skip = it => ['back', 'drawerBox', 'innerDrawer', 'doorRack', 'plinthDecor', 'slat', 'slatBase'].includes(it.d.role) || Math.min(it.g.dx, it.g.dy, it.g.dz) < 8 || (it.d.role === 'other' && /задн/i.test(it.d.name || ''));
    const boards = geo.filter(it => !skip(it) && !front(it) && !pinShelf(it) && !tilted(it.g)); // косая крыша держится на уголках, без отверстий
    const W = Math.max(0, ...geo.map(it => it.g.x + it.g.dx)), H = Math.max(0, ...geo.map(it => it.g.y + it.g.dy)), D = Math.max(0, ...geo.filter(it => !front(it)).map(it => it.g.z + it.g.dz));
    const mid = { x: W / 2, y: H / 2, z: D / 2 };
    const push = (it, kind, d, depth, p, ax) => holes.push({ partId: it.d.id, k: it.k, kind, d, depth, x: p.x, y: p.y, z: p.z, ax });
    // Соединения: торец детали A упирается в пласть детали B.
    for (const B of boards) {
      const a = thinAx(B.g);
      for (const A of boards) {
        if (A === B || thinAx(A.g) === a) continue;
        const ga = A.g, gb = B.g, da = AXD[a];
        const touchLo = near(ga[a] + ga[da], gb[a]), touchHi = near(ga[a], gb[a] + gb[da]);
        if (!touchLo && !touchHi) continue;
        const [b, c] = ['x', 'y', 'z'].filter(q => q !== a);
        const rb = ovl(ga[b], ga[b] + ga[AXD[b]], gb[b], gb[b] + gb[AXD[b]]), rc = ovl(ga[c], ga[c] + ga[AXD[c]], gb[c], gb[c] + gb[AXD[c]]);
        if (rb[1] - rb[0] < 5 || rc[1] - rc[0] < 5) continue;
        const tA = thinAx(ga), lenAx = tA === b ? c : b, r = lenAx === b ? rb : rc;
        const tc = ga[tA] + ga[AXD[tA]] / 2, face = touchLo ? gb[a] : gb[a] + gb[da], endA = touchLo ? ga[a] + ga[da] : ga[a], inward = touchLo ? -1 : 1;
        for (const u of spots(r[0], r[1], R)) {
          const p = { x: 0, y: 0, z: 0 }; p[a] = face; p[lenAx] = u; p[tA] = tc;
          if (R.joint === 'minifix') {
            push(B, 'mfBolt', R.mfBoltD, R.mfBoltDepth, p, a);
            const q = { ...p }; q[a] = endA + inward * R.mfDist;
            q[tA] = mid[tA] > tc ? ga[tA] + ga[AXD[tA]] : ga[tA];      // эксцентрик с внутренней стороны
            push(A, 'minifix', R.mfD, R.mfDepth, q, tA); push(A, 'mfEnd', R.mfBoltD, R.mfDist, p, a); cnt.minifix++; // канал штока в торце, до центра эксцентрика
          } else { push(B, 'confirmat', R.confD, gb[da], p, a); push(A, 'confEnd', R.confEndD, R.confDepth, p, a); cnt.confirmat++; }
        }
      }
    }
    // Полкодержатели: съёмная полка лежит на 4 штырях в соседних стойках или боковинах.
    const verts = geo.filter(it => !skip(it) && !front(it) && thinAx(it.g) === 'x');
    for (const S of geo.filter(pinShelf)) {
      const g = S.g;
      for (const V of verts) {
        const v = V.g, gl = g.x - (v.x + v.dx), gr = v.x - (g.x + g.dx), left = gl > -3 && gl < 40, right = gr > -3 && gr < 40; // полка короче секции (правка) тоже лежит на штырях
        if ((!left && !right) || v.y > g.y || v.y + v.dy < g.y) continue;
        for (const z of [g.z + g.dz - R.pinFront, g.z + R.pinBack]) { push(V, 'pin', R.pinD, R.pinDepth, { x: left ? v.x + v.dx : v.x, y: g.y - R.pinBelow, z }, 'x'); cnt.shelfSupport++; }
      }
    }
    // Петли: чашка в двери, планка на боковине или стойке у края петель.
    if (!ctx.sliding) {
      const isDoor = it => it.d.role === 'door' || (it.d.role === 'other' && /двер/i.test(it.d.name || ''));
      // Подъёмный фасад: чашки по верхнему краю, планки на крыше или стационарной полке над ним.
      for (const it of geo.filter(x => isDoor(x) && x.d.lift)) {
        const g = it.g, n = liftHinges(g.dx), top = g.y + g.dy;
        const V = boards.filter(v => thinAx(v.g) === 'y' && v.g.y > top - 40 && v.g.y < top + 40 && v.g.x < g.x + g.dx && v.g.x + v.g.dx > g.x).sort((p, q) => Math.abs(p.g.y - top) - Math.abs(q.g.y - top))[0];
        for (let j = 0; j < n; j++) {
          const e = hingeEdgeAt(g.dx, R), x = g.x + e + (g.dx - 2 * e) * j / (n - 1);
          push(it, 'cup', R.hingeCupD, R.hingeCupDepth, { x, y: top - R.hingeCupOffset, z: g.z }, 'z');
          if (V) for (const dx of [-16, 16]) push(V, 'plate', 5, 10, { x: x + dx, y: V.g.y, z: V.g.z + V.g.dz - R.hingePlate }, 'y');
          cnt.hinge++;
        }
      }
      const doors = geo.filter(it => isDoor(it) && !it.d.lift);
      const sides = hingeSides(ctx.hinge, doors.length);
      doors.forEach((it, i) => {
        if (it.d.noHinge) return; // фасад висит на двери самого прибора
        const g = it.g, hl = sides[i], dy = g.sk ? g.sk[hl ? 2 : 3] : g.dy, n = hingeCount(dy, R);
        const ex = hl ? g.x : g.x + g.dx, cx = hl ? g.x + R.hingeCupOffset : g.x + g.dx - R.hingeCupOffset;
        const V = verts.filter(v => v.g.y <= g.y + g.dy && v.g.y + v.g.dy >= g.y).sort((p, q) => Math.abs((hl ? p.g.x + p.g.dx : p.g.x) - ex) - Math.abs((hl ? q.g.x + q.g.dx : q.g.x) - ex))[0];
        for (let j = 0; j < n; j++) {
          const e = hingeEdgeAt(dy, R), y = g.y + e + (dy - 2 * e) * (n === 1 ? 0.5 : j / (n - 1));
          push(it, 'cup', R.hingeCupD, R.hingeCupDepth, { x: cx, y, z: g.z }, 'z');
          if (V) for (const s of [-16, 16]) push(V, 'plate', 5, 10, { x: hl ? V.g.x + V.g.dx : V.g.x, y: y + s, z: V.g.z + V.g.dz - R.hingePlate }, 'x');
          cnt.hinge++;
        }
      });
    }
    // Опоры тумбы: по углам дна и посередине у широких модулей.
    if (ctx.kind === 'baseCabinet') {
      const bot = geo.filter(it => thinAx(it.g) === 'y' && !front(it) && !pinShelf(it) && !skip(it)).sort((p, q) => p.g.y - q.g.y)[0];
      if (bot) {
        const xs = [R.legEdge, W - R.legEdge].concat(W > R.legMidOver ? [W / 2] : []);
        for (const x of xs) for (const z of [R.legEdge, D - R.legEdge]) { push(bot, 'leg', R.legD, 0, { x, y: bot.g.y, z }, 'y'); cnt.leg++; }
      }
    }
    return { holes, counts: cnt };
  }

  /** Присадка одного изделия в координатах модуля (шаблон или детали с положением). */
  function productDrill(pr, order) {
    const parts = productParts(pr, order), geo = parts.flatMap(d => partGeo(d, order).map((g, k) => ({ d, g, k })));
    const sliding = !!(pr.source === 'template' && pr.params && buildTemplate(pr.params, order, pr.id).sliding);
    return { geo, plan: drillPlan(geo, { kind: kindOf(pr), sliding, hinge: hingeSrc(pr) }, rulesOf(order)) };
  }

  /** Короб ящика без крышки для 3D: дно и четыре стенки. */
  const tray = (b, color = '#efe8dc', w = 16) => [[b.x, b.y, b.z, b.dx, 6, b.dz], [b.x, b.y + 6, b.z, w, b.dy - 6, b.dz], [b.x + b.dx - w, b.y + 6, b.z, w, b.dy - 6, b.dz],
    [b.x + w, b.y + 6, b.z, b.dx - 2 * w, b.dy - 6, w], [b.x + w, b.y + 6, b.z + b.dz - w, b.dx - 2 * w, b.dy - 6, w]].map(g => ({ role: 'drawerBox', color, ...box(...g) }));

  const STEEL = '#c3c8cc', BLACK = '#2b2d30', GLASS = '#45494e';
  /** Как выглядит техника в 3D и на чертежах: коробки в координатах модуля. */
  function applBoxes(p, pid, order) {
    const W = +p.width, H = +p.height, D = +p.depth, name = (APPL[p.appl] || { name: 'Вытяжка' }).name;
    const b = (color, ...g) => ({ role: 'appl', name, partId: `${pid}-appl`, n: 1, color, ...box(...g) });
    if (p.appl === 'stove') return [b(STEEL, 0, 0, 0, W, H - 12, D - 20), b(BLACK, 0, H - 12, 0, W, 12, D - 20),
      ...[[0.27, 0.28], [0.73, 0.28], [0.27, 0.7], [0.73, 0.7]].map(([x, z]) => b(GLASS, W * x - 80, H, (D - 20) * z - 80, 160, 8, 160)),
      b(BLACK, 15, 190, D - 20, W - 30, H - 330, 14), b(STEEL, 60, H - 175, D - 6, W - 120, 16, 24),
      ...[0.2, 0.4, 0.6, 0.8].map(x => b(BLACK, W * x - 18, H - 95, D - 20, 36, 36, 22))];
    if (isUnder(p)) { const m = machOf(p), low = +layoutOf(order).legs || 0; return machineBoxes(b, p.appl, (W - m.w) / 2, -low, Math.max(0, D - m.d + 30), m.w, Math.min(m.h, H + low - 2), m.d - 50); }
    if (p.appl === 'fridge') { const y = Math.round(H * 0.36);
      return [b('#dfe3e6', 0, 0, 0, W, H, D - 50), b('#e9ecee', 0, 30, D - 50, W, y - 34, 50), b('#e9ecee', 0, y, D - 50, W, H - y, 50),
        b('#8d9297', 26, y - 354, D, 16, 300, 22), b('#8d9297', 26, y + 50, D, 16, 400, 22)]; }
    if (p.appl === 'hood') { const ch = Math.min(260, W * 0.5), k = Math.min(250, H * 0.4);
      return [b(STEEL, 0, 0, 0, W, 50, D), b(STEEL, W * 0.12, 50, 0, W * 0.76, k / 2, D * 0.78), b(STEEL, (W - ch) / 2 - 40, 50 + k / 2, 0, ch + 80, k / 2, D * 0.62), b(STEEL, (W - ch) / 2, 50 + k, 0, ch, Math.max(10, H - 50 - k), Math.min(260, D * 0.55))]; }
    return [];
  }

  // ---------- техника внутри модуля: содержимое собирается снизу вверх ----------
  /** Что можно поставить в пенал. free — отдельностоящий прибор по своим габаритам, за дверью и с зазорами; floor — стоит на полу, дна под ним нет;
   *  face — встраиваемый, лицо видно, двери нет; flex — занимает свободную высоту (h: 0 — поровну с остальными).
   *  Габариты: Bosch WTH85204UA 598 × 842 × 665 с дверцей; зазоры: Samsung по 20 мм, Fisher & Paykel по 10; точные мастер берёт из паспорта. */
  const STACK = {
    wash: { name: 'Стиральная машина', w: 600, h: 850, d: 650, free: true, floor: true }, dry: { name: 'Сушильная машина', w: 600, h: 850, d: 650, free: true, floor: true },
    oven: { name: 'Духовка', h: 590, face: true }, mw: { name: 'Микроволновка', h: 380, face: true }, fridge: { name: 'Холодильник', h: 1775 },
    own: { name: 'Свой прибор', w: 450, h: 500, d: 450, free: true }, shelves: { name: 'Полки', flex: true }, drawers: { name: 'Ящики' }, empty: { name: 'Свободное место', flex: true }
  };
  const STACK_GAP = { side: 20, rear: 50, top: 20, pair: 5, face: 562, min: 400, leaf: 560, drawer: 200, maxW: 900 };
  const isAppl = k => !!STACK[k] && !['shelves', 'drawers', 'empty'].includes(k);
  const isStack = p => !!p && p.kind === 'wardrobe' && p.appl === 'stack' && !!p.stack && Array.isArray(p.stack.cols) && p.stack.cols.length > 0;
  const stackItem = (k, x = {}) => { const q = STACK[k]; return { k, ...(q.free ? { w: q.w, h: q.h, d: q.d } : q.face || k === 'fridge' ? { h: q.h } : k === 'empty' ? {} : { n: k === 'drawers' ? 2 : 1 }), ...x }; };
  /** Сушка прямо на стиральной: без полки между ними. */
  const stackPair = (items, i) => i > 0 && items[i].k === 'dry' && items[i - 1].k === 'wash' && !items[i].own;
  /** Ширина секций внутри. Лишнее место отдаётся секциям без техники, если их нет, то первой. */
  function stackCols(p, t) {
    const cols = p.stack.cols, side = p.stack.side ?? STACK_GAP.side, need = cols.map(c => Math.max(0, ...c.items.map(i => STACK[i.k].free ? (+i.w || 0) + 2 * side : isAppl(i.k) ? STACK_GAP.face : 0)));
    const base = need.map((w, i) => w || Math.max(+cols[i].w || 0, STACK_GAP.min)), spare = +p.width - (cols.length + 1) * t - base.reduce((a, b) => a + b, 0), plain = need.findIndex(w => !w), to = plain < 0 ? 0 : plain;
    return { need, base, spare, iw: base.map((w, i) => i === to ? w + spare : w) };
  }
  const stackLeaves = (p, w) => +p.stack.leaf === 1 || w < STACK_GAP.leaf - 32 ? 1 : 2;
  /** Участки секции снизу вверх с одинаковым фасадом: kind 'free' | 'plain' — двери, 'fridge' — два фасада холодильника, 'face' и 'drawers' — без дверей. */
  function stackRuns(items) {
    const kind = i => STACK[i.k].free ? 'free' : STACK[i.k].flex ? 'plain' : i.k === 'fridge' ? 'fridge' : STACK[i.k].face ? 'face' : 'drawers', out = [];
    items.forEach((it, i) => { const k = kind(it), r = out[out.length - 1]; if (r && r.k === k && (k === 'free' || k === 'plain')) r.b = i; else out.push({ k, a: i, b: i }); });
    return out;
  }
  /** Петли дверей в том же порядке, в каком двери идут в деталях: пара — от краёв, одна — к крайней боковине. Толщина плиты здесь условная. */
  function stackSides(p) {
    const n = p.stack.cols.length, { iw } = stackCols(p, 16);
    return p.stack.cols.flatMap((c, ci) => stackRuns(c.items).flatMap(r => { const one = !(ci && ci === n - 1);
      return r.k === 'fridge' ? [one, one] : r.k === 'plain' || (r.k === 'free' && +p.stack.leaf !== 0) ? (stackLeaves(p, iw[ci]) === 2 ? [true, false] : [one]) : []; }));
  }
  /** Ширина и глубина, которые нужны технике. Без техники — 0: размер модуля любой. */
  function stackNeed(p, order) {
    const t = thicknessOf(order, p.bodyMaterialID, 16), { base } = stackCols(p, t), all = p.stack.cols.flatMap(c => c.items), rear = p.stack.rear ?? STACK_GAP.rear;
    if (!all.some(i => isAppl(i.k))) return { W: 0, D: 0 };

    return { W: Math.ceil((base.reduce((a, b) => a + b, 0) + (base.length + 1) * t) / 10) * 10,
      D: Math.max(...all.filter(i => isAppl(i.k)).map(i => STACK[i.k].free ? (+i.d || 0) + rear + (i.k === 'own' ? 40 : 0) : NICHE.ovenD)) };
  }
  /** Меняет содержимое и подгоняет размер: стоял точно под технику — идёт за ней, был больше — остаётся, стал мал — растёт. */
  function stackEdit(p, order, fn) {
    const a = stackNeed(p, order); fn(p.stack.cols); stackResize(p, order, a); delete p.over; delete p.hinges;
  }
  function stackResize(p, order, was) {
    const b = stackNeed(p, order), fit = (now, a, need) => need && now === a ? need : Math.max(now, need); p.width = fit(+p.width, was.W, b.W); p.depth = fit(+p.depth, was.D, b.D);
  }
  /** Можно ли собрать наполнение этого модуля как стопку: '' — да, иначе почему нет. */
  function stackWhy(pr) {
    if (!pr || pr.source !== 'template') return 'модуль собран деталями'; const p = pr.params, inn = p.inner || {};
    if (isStack(p) || isTallAppl(p)) return ''; if (isSlope(p)) return 'шкаф под скос';
    if (p.kind !== 'wardrobe' || isFree(pr)) return 'не пенал';
    if ((inn.partitions || []).length || (inn.rods || []).length) return 'внутри стойки или штанги';
    if (p.doorType === 'sliding' && +p.doors > 1) return 'двери купе';
    if (p.pantry) return 'внутри кладовая';
    return +p.width > STACK_GAP.maxW ? `шире ${STACK_GAP.maxW} мм` : '';
  }
  /** Обычный пенал, пенал с духовкой или под холодильник → стопка с тем же наполнением. */
  function toStack(p, order) {
    if (isStack(p)) return p;
    const t = thicknessOf(order, p.bodyMaterialID, 16), low = (+p.plinthHeight || 0) + t, n = +p.shelves || 0, sh = (q, x) => q > 0 ? stackItem('shelves', { n: q, ...x }) : stackItem('empty', x); let items;
    if (p.appl === 'ovenTall') { const at = Math.max(100, (+p.ovenAt || NICHE.ovenAt) - t - low); items = [+p.drawers ? stackItem('drawers', { n: +p.drawers, h: at }) : sh(n, { h: at }), stackItem('oven', { h: +p.niche || NICHE.oven }), sh(+p.shelvesUp || 0)]; }
    else if (p.appl === 'fridgeIn') items = [stackItem('fridge', { h: +p.niche || NICHE.fridge, split: +p.split || NICHE.fridgeSplit, ...(p.slideDoors ? { slide: true } : {}) }), stackItem('empty')];
    else { const m = p.inner ? (p.inner.shelves || []).length : n; items = [...(+p.drawers ? [stackItem('drawers', { n: +p.drawers })] : []), sh(m)]; }
    const door = +p.doors === 1 && +p.width > STACK_GAP.leaf ? 1 : 2;
    ['ovenAt', 'niche', 'split', 'vent', 'slideDoors', 'shelvesUp', 'inner', 'over', 'hinges', 'drawerHeights', 'innerDrawers', 'innerDrawerH', 'doorType'].forEach(k => delete p[k]);
    return Object.assign(p, { appl: 'stack', shelves: 0, doors: 0, drawers: 0, stack: { cols: [{ items }], side: STACK_GAP.side, rear: STACK_GAP.rear, leaf: door } });
  }
  /** Ставит прибор в секцию на своё место: машины вниз, духовка на высоту рабочей зоны, микроволновка над ней. Возвращает номер строки. */
  function stackAdd(p, order, k, ci = 0) {
    let on = 0;
    stackEdit(p, order, cols => {
      const c = cols[ci].items, at = q => c.findIndex(i => i.k === q), flex = c.findIndex(i => STACK[i.k].flex), put = (q, i, x) => { const j = i < 0 ? c.length : i; c.splice(j, 0, stackItem(q, x)); on = j; };
      if (k === 'pair' || k === 'wash') put('wash', 0);
      if (k === 'pair' || k === 'dry') put('dry', at('wash') + 1);
      if (k === 'fridge') put(k, 0);
      if (k === 'own') put(k, flex);
      if (k === 'shelves' || k === 'empty') put(k, c.length);
      if (k === 'drawers') put(k, STACK[c[0].k].floor || c[0].k === 'fridge' ? c.length : 0);
      if (k === 'mw' && at('oven') >= 0) put(k, at('oven') + 1);
      else if (k === 'oven' || k === 'mw') {
        if (flex === 0) { const L = layoutOf(order), t = thicknessOf(order, p.bodyMaterialID, 16), low = c[0]; put(k, 1); if (c.length === 2) c.push(stackItem('shelves')); low.h = Math.max(200, (+L.legs || 100) + (+L.baseHeight || 720) - (+p.plinthHeight || 0) - 2 * t); }
        else put(k, flex);
      }
    });
    // Полок не больше, чем помещается: между ними остаётся хотя бы 250 мм.
    const z = stackZones(p, order)[ci]; z.list.forEach(q => { if (q.it.k === 'shelves' && (isAppl(k) || k === 'pair')) q.it.n = clamp(+q.it.n || 0, 0, Math.max(0, Math.floor(q.h / 266) - (q.h > 266 ? 0 : 1))) || (q.h > 500 ? 1 : 0); });
    return on;
  }
  /** Высоты по секциям: list — что где стоит (y, h, sep — толщина под ним), lack — сколько не хватает. */
  function stackZones(p, order) {
    const t = thicknessOf(order, p.bodyMaterialID, 16), plinth = +p.plinthHeight || 0, top = +p.height - t;
    return p.stack.cols.map(({ items }) => {
      const floor = !!items[0] && !!STACK[items[0].k].floor, y0 = floor ? 0 : plinth + t, sep = i => !i ? 0 : stackPair(items, i) ? STACK_GAP.pair : STACK[items[i].k].free ? 2 * t : t;
      const own = (it, i) => STACK[it.k].free ? (+it.h || 0) + (items[i + 1] && stackPair(items, i + 1) ? 0 : STACK_GAP.top) : STACK[it.k].flex ? +it.h || 0 : +it.h || (it.k === 'drawers' ? (+it.n || 1) * STACK_GAP.drawer : STACK[it.k].h);
      const hs = items.map(own), auto = items.map((it, i) => STACK[it.k].flex && !hs[i]), n = auto.filter(Boolean).length, room = top - y0 - items.reduce((a, _, i) => a + sep(i) + hs[i], 0);
      // Свободную высоту делят полки и пустые места. Если все высоты заданы, остаток берёт верхнее из них, без них верхняя ниша.
      const last = n ? -1 : Math.max(items.map(i => !!STACK[i.k].flex).lastIndexOf(true), -1), rest = n ? -1 : last < 0 ? items.length - 1 : last; let y = y0;
      const list = items.map((it, i) => { y += sep(i); const h = Math.max(20, auto[i] ? room / n : hs[i] + (i === rest ? Math.max(0, room) : 0)), q = { it, i, y, h, sep: sep(i), pair: stackPair(items, i) }; y += h; return q; });
      return { floor, list, lack: room < 0 ? -room : 0, tight: n && room >= 0 && room / n < 150 ? room / n : null };
    });
  }
  /** Машина в 3D: корпус, панель и круглый люк. deco — мелочи, которые на чертежах не нужны. */
  function machineBoxes(b, k, x, y, z, w, h, d) {
    const F = z + d, out = [b('#f4f5f6', x, y + 12, z, w, h - 12, d)], deco = (...a) => out.push({ ...b(...a), deco: true });
    for (const fx of [30, w - 80]) deco('#777777', x + fx, y, F - 90, 50, 12, 40);
    deco('#dfe3e6', x + 20, y + h - 120, F, w - 40, 95, 5); deco(BLACK, x + w * .55, y + h - 105, F + 5, w * .3, 60, 4); deco(k === 'dry' ? '#c0783a' : '#5c7f9a', x + w * .42, y + h - 100, F + 5, 50, 50, 12);
    const cx = x + w / 2, cy = y + h * .44, R = Math.min(w * .36, h * .28), disc = (r, z0, dz, c, n = 15) => { for (let i = 0; i < n; i++) { const a = -r + 2 * r * i / n, m = Math.sqrt(Math.max(0, r * r - (a + r / n) ** 2)); deco(c, cx - m, cy + a, z0, 2 * m, 2 * r / n, dz); } };
    disc(R, F, 24, '#8e959b'); disc(R * .74, F + 24, 20, k === 'dry' ? '#4a4038' : '#33424d'); return out;
  }
  // ---------- шкаф под скос (мансарда) ----------
  /** params.slope = { low, side, gap, front, hinge, secs } у шкафа с распашными дверями, params.height — высота самого шкафа у высокой стороны.
   *  low — высота шкафа у низкой стороны, side — где низко ('left' | 'right'), gap — зазор до скоса по вертикали (потолок = высота + gap),
   *  front — потолок перед шкафом: 'slope' (скос идёт и в комнату) или 'flat' (шкаф в нише), hinge: 'lo' — все петли на низкой стороне.
   *  secs[i] = { k: 'shelves' | 'rod' | 'empty', n } — наполнение секции, пусто — по высоте. Дверей столько же, сколько секций. */
  const SLOPE = { gap: 40, rod: 1900, rodMin: 1400, rodTop: 60, step: 500, lowMin: 300, max: 10 };
  const isSlope = p => !!p && p.kind === 'wardrobe' && !!p.slope && !APPL[p.appl];
  const slopeNum = v => String(Math.round(v * 10) / 10).replace('.', ',');
  /** Наклонная ли доска: низ слева и справа на разной высоте. sk = [низ слева, низ справа, верх слева, верх справа] от g.y. */
  const tilted = g => !!g.sk && Math.abs(g.sk[0] - g.sk[1]) > 0.01;
  /** Размеры скоса: hi и lo — высоты шкафа, left — низко слева, ang — угол в градусах, line(x) — верх шкафа на расстоянии x от левого края. */
  function slopeOf(p) {
    const s = p.slope, W = Math.max(1, +p.width || 0), hi = Math.max(1, +p.height || 0), lo = clamp(+s.low || 0, 1, hi), left = s.side !== 'right', n = clamp(Math.round(+p.doors || 1), 1, SLOPE.max), gap = Math.max(0, s.gap == null || s.gap === '' ? SLOPE.gap : +s.gap || 0);
    const a = Math.atan((hi - lo) / W);
    return { W, hi, lo, left, n, gap, a, ang: a * 180 / Math.PI, line: x => left ? lo + (hi - lo) * x / W : hi - (hi - lo) * x / W };
  }
  /** Дверь с петлями на низкой стороне упрётся в скос перед шкафом: её высокий край идёт туда, где потолок ниже.
   *  Возвращает угол, на котором дверь остановится, или 0, если открывается свободно. */
  function slopeStop(p, i) {
    const q = slopeOf(p); if (p.slope.front === 'flat' || hingeSides(p, q.n)[i] !== q.left) return 0;
    const rise = (q.hi - q.lo) * slopeDoor(q) / q.W, room = q.gap + T.outerGap;
    if (rise <= room) return 0; const at = Math.acos(1 - room / rise) * 180 / Math.PI; return at >= 90 ? 0 : at;
  }
  const slopeDoor = q => Math.floor((q.W - 2 * T.outerGap - T.innerGap * (q.n - 1)) / q.n);
  /** Низ и верх детали на отрезке x0…x1: у косой детали они зависят от места. */
  function skewSpan(b, x0, x1) {
    if (!b.sk) return [b.y, b.y + b.dy]; const at = (i, x) => b.sk[i] + (b.sk[i + 1] - b.sk[i]) * clamp((x - b.x) / b.dx, 0, 1);
    return [b.y + Math.min(at(0, x0), at(0, x1)), b.y + Math.max(at(2, x0), at(2, x1))];
  }
  /** Подпись косой детали. Слева и справа — как видно спереди, размер детали в списке — прямоугольная заготовка. */
  const slopeTail = d => d.skew ? `, скос ${Math.round(d.skew.l)} / ${Math.round(d.skew.r)}` : d.bevel ? `, ${d.bevel.ends > 1 ? 'торцы' : 'верх'} под ${slopeNum(d.bevel.ang)}°` : '';
  const slopeNote = d => d.skew ? `косой рез по верху: слева ${Math.round(d.skew.l)}, справа ${Math.round(d.skew.r)} мм, вид спереди` : d.bevel ? `${d.bevel.ends > 1 ? `оба торца под ${slopeNum(d.bevel.ang)}°, по пласти ${Math.round(d.bevel.face)} мм` : `верхний торец под ${slopeNum(d.bevel.ang)}°, длина по высокой стороне`}` : '';
  /** Что в секции: свой выбор или по высоте её низкого края. h — от дна до крыши у низкого края. */
  function slopeFill(p, i, h, door) {
    const v = ((p.slope.secs || [])[i]) || {}, k = v.k || (h >= SLOPE.rodMin ? 'rod' : 'shelves'), max = Math.max(0, Math.floor((k === 'rod' ? h / 2 : h) / 200));
    return { k, auto: !v.k, n: k === 'empty' ? 0 : clamp(Math.round(v.n == null || v.n === '' ? k === 'rod' ? 0 : Math.max(1, Math.floor(door / SLOPE.step)) : +v.n || 0), 0, max) };
  }
  function buildSlope(p, order, pid) {
    const q = slopeOf(p), { W, n, line, ang, a } = q, t = thicknessOf(order, p.bodyMaterialID, 16), ft = thicknessOf(order, p.facadeMaterialID, 18), bt = p.backMaterialID ? thicknessOf(order, p.backMaterialID, 3) : 0, H = q.hi, D = +p.depth, plinth = Math.max(0, +p.plinthHeight || 0);
    const body = p.bodyMaterialID, e = p.bodyEdgeID || null, be = () => p.bodyEdgeAll ? allEdges(e) : edges(null, e), be1 = () => p.bodyEdgeAll ? allEdges(e) : edges(e), R = rulesOf(order), tilt = ang > 0.05, tv = t / Math.cos(a);
    const parts = [], hw = [], extras = [], innerGeo = { partitions: [], shelves: [], rods: [] }, secs = [];
    const add = (name, role, length, width, materialID, ed, geo, x = {}) => {
      // Одинаковые прямые детали секций складываются в одну строку.
      const same = !x.skew && !x.bevel && parts.find(d => d.name === name && d.role === role && !d.skew && !d.bevel && d.length === length && d.width === width);
      if (same) { same.geo.push(...geo); same.quantity += geo.length; return; }
      parts.push({ id: `${pid}-${role}${parts.filter(d => d.role === role).length || ''}`, name, role, length, width, quantity: geo.length, materialID, edges: ed, geo, ...x });
    };
    // Коробка с косым верхом: низ ровный, верх идёт за скосом.
    const under = (x, y, z, dx, dz, l, r) => ({ ...box(x, y, z, dx, Math.max(l, r), dz), ...(tilt ? { sk: [0, 0, l, r] } : {}) });
    const dw = slopeDoor(q), fx = i => T.outerGap + i * (dw + T.innerGap), post = i => i === 0 ? 0 : i === n ? W - t : Math.round(fx(i) - T.innerGap / 2 - t / 2), bevel = tilt ? { bevel: { ang, ends: 1 } } : {};
    for (let i = 0; i <= n; i++) {
      const x = post(i), l = line(x), r = line(x + t), side = i === 0 || i === n, nm = side ? (tilt ? `Боковина ${(i === 0) === q.left ? 'низкая' : 'высокая'}` : 'Боковина') : tilt ? `Стойка ${i}` : 'Стойка';
      add(nm, side ? 'side' : 'partition', Math.ceil(Math.max(l, r) - 1e-6), D, body, be(), [under(x, 0, 0, t, D, l, r)], bevel);
      if (!side) innerGeo.partitions.push({ i: i - 1, ...parts[parts.length - 1].geo[0] });
    }
    const by = plinth, ib = by + t; let rodM = 0, handles = 0;
    for (let i = 0; i < n; i++) {
      const x0 = post(i) + t, x1 = post(i + 1), iw = x1 - x0, l = line(x0) - tv, r = line(x1) - tv, low = Math.min(l, r), h = Math.max(0, low - ib), dl = line(fx(i)), dr = line(fx(i) + dw), y0 = plinth + T.outerGap;
      const cap = box(x0, low, 0, iw, Math.max(l, r) - low + tv, D); if (tilt) cap.sk = [l - low, r - low, l - low + tv, r - low + tv];
      // Заготовка крыши длиннее пласти на срез торцов под угол.
      const face = iw / Math.cos(a);
      add(tilt ? 'Крыша наклонная' : 'Крыша', 'top', tilt ? Math.ceil(face + t * Math.tan(a)) : iw, D, body, be(), [cap], tilt ? { bevel: { ang, ends: 2, face } } : {});
      add('Дно', 'bottom', iw, D, body, be(), [box(x0, by, 0, iw, t, D)]);
      if (plinth > 0) add('Цоколь', 'plinth', iw, plinth, body, be1(), [box(x0, 0, D - t - 20, iw, plinth, t)]);
      if (p.backMaterialID) { const b0 = i ? post(i) + t / 2 : 2, b1 = i === n - 1 ? W - 2 : post(i + 1) + t / 2, bw = Math.floor(b1 - b0), bl = Math.floor(line(b0) - 4), br = Math.floor(line(b0 + bw) - 4);
        add(tilt ? `Задняя стенка ${i + 1}` : 'Задняя стенка', 'back', Math.max(bl, br), bw, p.backMaterialID, edges(), [under(b0, 2, -bt, bw, bt, bl, br)], tilt ? { skew: { l: bl, r: br } } : {}); }
      const hl = Math.floor(dl - T.outerGap - y0), hr = Math.floor(dr - T.outerGap - y0), door = under(fx(i), y0, D, dw, ft, hl, hr), left = hingeSides(p, n)[i];
      // Полки и штанга не выше низкого края секции и не на петлях.
      const f = slopeFill(p, i, h, Math.min(hl, hr) + y0), ys = [], hh = left ? hl : hr, ed = hingeEdgeAt(hh, R), hc = hingeCount(hh, R), hinge = hh > 0 ? Array.from({ length: hc }, (_, j) => y0 + ed + (hh - 2 * ed) * j / (hc - 1)) : [];
      const free = y => { const c = hinge.find(v => v > y - 31 && v < y + t + 31); if (c == null) return y; const dn = Math.floor(c - t - 31), up = Math.ceil(c + 31); return y - dn < up - y || up + t > low ? dn : up; };
      if (f.k === 'rod') {
        const y = Math.round(Math.min(SLOPE.rod, low - SLOPE.rodTop));
        if (y > ib + 300) { extras.push({ role: 'rod', name: `Штанга ${Math.round(iw - 4)} мм`, ...box(x0 + 2, y, D / 2 - 12, iw - 4, 25, 25) }); innerGeo.rods.push({ i, x: x0 + 2, y, dx: iw - 4, dy: 25 }); rodM += Math.round(iw - 4);
          if (low - y >= 300) ys.push(free(y + SLOPE.rodTop)); }
        for (let k = 1; k <= f.n; k++) ys.push(free(ib + 280 * k));
      } else for (let k = 1; k <= f.n; k++) ys.push(free(ib + h * k / (f.n + 1) - t / 2));
      if (h > 0) ys.forEach(y => { const g = box(x0 + 1, Math.round(y), 0, iw - 2, t, D - T.shelfBack); add('Полка', 'shelf', iw - 2, D - T.shelfBack, body, be(), [g]); innerGeo.shelves.push({ i, ...g }); });
      add(tilt ? `Дверь ${i + 1}` : 'Дверь', 'door', Math.max(hl, hr), dw, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), [door], tilt ? { skew: { l: hl, r: hr } } : {}); handles++;
      secs.push({ x0, iw, h, l: hl, r: hr, w: dw, fill: f, stop: slopeStop(p, i) });
    }
    if (tilt) hw.push({ kind: 'slopeCorner', name: HW.slopeCorner, quantity: 4 * n });
    if (rodM) hw.push({ kind: 'rod', name: HW.rod, quantity: Math.round(rodM / 10) / 100 }, { kind: 'rodHolder', name: HW.rodHolder, quantity: 2 * innerGeo.rods.length });
    hw.push({ kind: 'handle', name: HW.handle, quantity: handles });
    applyOver(parts, p.over);
    parts.forEach(d => { const v = (p.over || {})[d.id]; if (!(v && v.name && d.over)) d.name += slopeTail(d); });
    const plan = drillPlan(parts.flatMap(d => d.geo.map((g, k) => ({ d, g, k }))), { kind: p.kind, sliding: false, hinge: p }, R), c = plan.counts;
    for (const k of ['hinge', 'shelfSupport', R.joint === 'minifix' ? 'minifix' : 'confirmat']) if (c[k] > 0) hw.push({ kind: k, name: HW[k], quantity: c[k] });
    return { parts, hardware: hw, drill: plan, extras, sliding: false, innerBottom: ib, innerTop: q.lo - tv, drawersTop: 0, drawerFronts: [], innerDrawers: [], pantry: null, lift: false, t, innerGeo, slope: { ...q, secs, waste: tilt ? secs.reduce((s, d) => s + Math.abs(d.r - d.l) * d.w / 2e6, 0) : 0 }, W, H, D };
  }
  /** Что проверить у шкафа под скос до распила. */
  function slopeWarnings(pr, order) {
    if (pr.source !== 'template' || !isSlope(pr.params)) return []; const p = pr.params, s = buildTemplate(p, order, pr.id).slope, out = [], add = t => out.push(t), stop = s.secs.map((q, i) => [i + 1, q.stop]).filter(q => q[1]);
    if (stop.length) add(`${stop.length > 1 ? `двери ${stop.map(q => q[0]).join(', ')} упрутся` : `дверь ${stop[0][0]} упрётся`} в скос, открывшись на ${Math.floor(Math.min(...stop.map(q => q[1])))}°, переставьте петли на высокую сторону`);
    if (+p.slope.low > +p.height) add('низкая сторона выше высокой, поменяйте высоты местами');
    if (s.secs.some(q => q.h < SLOPE.lowMin)) add(`у низкой стороны внутри остаётся ${Math.max(0, Math.round(Math.min(...s.secs.map(q => q.h))))} мм по высоте, сдвиньте шкаф туда, где потолок выше`);
    return out;
  }
  function buildStack(p, order, pid) {
    const S = p.stack, t = thicknessOf(order, p.bodyMaterialID, 16), ft = thicknessOf(order, p.facadeMaterialID, 18), bt = p.backMaterialID ? thicknessOf(order, p.backMaterialID, 3) : 0, W = +p.width, H = +p.height, D = +p.depth, plinth = +p.plinthHeight || 0;
    const body = p.bodyMaterialID, fac = p.facadeMaterialID, e = p.bodyEdgeID || null, be = () => p.bodyEdgeAll ? allEdges(e) : edges(null, e), be1 = () => p.bodyEdgeAll ? allEdges(e) : edges(e), fe = () => allEdges(p.facadeEdgeID || null);
    const parts = [], hw = [], extras = [], boxEnds = [], { iw } = stackCols(p, t), zones = stackZones(p, order), n = S.cols.length, rear = clamp(S.rear ?? STACK_GAP.rear, 0, D / 3);
    const add = (name, role, length, width, materialID, ed, geo, x = {}) => parts.push({ id: `${pid}-${role}${parts.filter(q => q.role === role).length || ''}`, name, role, length, width, quantity: geo.length, materialID, edges: ed, geo, ...x });
    const vents = S.cols.map(c => c.items.some(i => STACK[i.k].free || i.k === 'fridge') ? rear : 0), vt = Math.max(...vents), count = (kind, name, q) => { const h = hw.find(x => x.name === name); if (h) h.quantity += q; else hw.push({ kind, name, quantity: q }); };
    add('Боковина', 'side', H, D, body, be(), [box(0, 0, 0, t, H, D), box(W - t, 0, 0, t, H, D)]);
    add('Крыша', 'top', W - 2 * t, D - vt, body, be(), [box(t, H - t, vt, W - 2 * t, t, D - vt)]);
    const xs = []; { let x = t; iw.forEach(w => { xs.push(x); x += w + t; }); }
    if (n > 1) add('Стойка', 'partition', H - t, D, body, be(), xs.slice(1).map(x => box(x - t, 0, 0, t, H - t, D)));
    const drawerFronts = []; let handles = 0;
    S.cols.forEach(({ items }, ci) => {
      const w = iw[ci], x = xs[ci], v = vents[ci], { floor, list: Z } = zones[ci], x0 = ci ? x - t / 2 + T.innerGap / 2 : T.outerGap, x1 = ci === n - 1 ? W - T.outerGap : x + w + t / 2 - T.innerGap / 2, fW = Math.floor(x1 - x0);
      const lo = i => i ? Z[i].y - Z[i].sep / 2 + T.innerGap / 2 : plinth + T.outerGap, hi = i => i === Z.length - 1 ? H - T.outerGap : Z[i + 1].y - Z[i + 1].sep / 2 - T.innerGap / 2;
      // Под машиной дна нет, она стоит на полу; цоколь снимается, чтобы добраться до фильтра.
      if (!floor) add('Дно', 'bottom', w, D - v, body, be(), [box(x, plinth, v, w, t, D - v)]);
      if (plinth > 0) add(floor ? 'Цоколь съёмный' : 'Цоколь', floor ? 'plinthDecor' : 'plinth', floor ? w - 4 : w, plinth, body, be1(), [box(x + (floor ? 2 : 0), 0, D - t - 20, floor ? w - 4 : w, plinth, t)]);
      const b = name => (color, ...g) => ({ role: 'appl', name, partId: `${pid}-appl`, n: 1, color, ...box(...g) });
      Z.forEach(({ it, i, y, h, sep, pair }) => {
        const K = STACK[it.k], B = b(K.name);
        if (i && !pair) { const two = K.free; add(two ? 'Полка под прибор, двойная, стационарная' : 'Полка стационарная', 'shelf', w, D - v, body, be(), two ? [box(x, y - 2 * t, v, w, t, D - v), box(x, y - t, v, w, t, D - v)] : [box(x, y - sep, v, w, t, D - v)]); }
        if (pair) count('stackKit', HW.stackKit, 1);
        if (it.k === 'own') { const back = Math.max(0, Math.min(rear, D - it.d - 40)); extras.push(B('#c9cdd0', x + (w - it.w) / 2, y, back, it.w, it.h, it.d)); }
        else if (K.free) {
          const bd = it.d - 50, z0 = D - 50 - bd; extras.push(...machineBoxes(B, it.k, x + (w - it.w) / 2, y, z0, it.w, it.h, bd));
          if (z0 >= t) add('Планка жёсткости, задняя', 'rail', w, T.rail, body, be1(), [box(x, y + it.h - T.rail - 40, 0, w, T.rail, t)]);
        } else if (K.face) {
          const a = lo(i), c = hi(i), fh = c - a; extras.push(B(GLASS, x + 4, y, 20, w - 8, h - 8, D - 22), B(BLACK, x0 + 1, a, D, fW - 2, fh, 20), { ...B(GLASS, x0 + 60, a + 45, D + 20, fW - (it.k === 'mw' ? 200 : 120), fh * (it.k === 'mw' ? .7 : .55), 2), deco: true });
          if (it.k === 'oven') extras.push({ ...B(STEEL, x0 + 50, c - 150, D + 20, fW - 100, 14, 26), deco: true });
          for (const q of [0, 1]) extras.push({ ...B(STEEL, it.k === 'mw' || q ? x1 - 94 : x0 + 60, it.k === 'mw' ? a + 60 + q * 90 : c - 72, D + 20, 34, 34, 14), deco: true });
        } else if (it.k === 'fridge') {
          const fw = Math.min(w - 4, 558), cut = clamp(+it.split || NICHE.fridgeSplit, 100, h - 100), z = rear, fx = x + (w - fw) / 2; extras.push(B('#dfe3e6', fx, y, z, fw, cut - 2, D - z - 4), B('#e9ecee', fx, y + cut, z, fw, h - cut - 4, D - z - 4));
          const a = lo(i), c = hi(i), m = y + cut, fl = !it.slide ? { noHinge: true } : {}; handles += 2;
          add('Фасад морозилки', 'door', Math.floor(m - a), fW, fac, fe(), [box(x0, a, D, fW, Math.floor(m - a), ft)], { stack: true, ...fl }); add('Фасад холодильника', 'door', Math.floor(c - m - T.innerGap), fW, fac, fe(), [box(x0, m + T.innerGap, D, fW, Math.floor(c - m - T.innerGap), ft)], { stack: true, ...fl });
        } else if (it.k === 'shelves' && +it.n > 0) {
          const k = Math.round(+it.n); add('Полка', 'shelf', w - 2, D - v - T.shelfBack, body, be(), Array.from({ length: k }, (_, q) => box(x + 1, y + h * (q + 1) / (k + 1) - t / 2, v, w - 2, t, D - v - T.shelfBack)));
        } else if (it.k === 'drawers') {
          const k = Math.max(1, Math.round(+it.n || 1)), a = lo(i), fh = Math.floor((hi(i) - a - T.innerGap * (k - 1)) / k), bh = drawerBoxH(fh), slide = clamp(Math.floor((D - 30) / 50) * 50, 250, 600), bw = w - 2 * T.slide;
          add('Фасад ящика', 'drawerFront', fh, fW, fac, fe(), Array.from({ length: k }, (_, q) => box(x0, a + q * (fh + T.innerGap), D, fW, fh, ft)), { boxH: bh }); for (let q = 0; q < k; q++) drawerFronts.push(fh); handles += k;
          const flat = (name, l, wd, q, m, ed) => { add(name, 'drawerBox', l, wd, m, ed, []); parts[parts.length - 1].quantity = q; };
          flat('Ящик: бок', slide, bh, 2 * k, body, be1()); flat('Ящик: перед/зад', bw - 2 * t, bh, 2 * k, body, be1()); boxEnds.push(parts[parts.length - 1].id); if (p.backMaterialID) flat('Ящик: дно', slide - 4, bw - 4, k, p.backMaterialID, edges());
          count('drawerSlides', `Направляющие ${slide} мм (пара)`, k);
        }
      });
      // Задняя стенка только за полками и ящиками, у техники сзади открыто.
      if (p.backMaterialID) for (let i = 0; i < Z.length; i++) { const plain = q => q && !isAppl(q.it.k); if (!plain(Z[i])) continue; let j = i; while (plain(Z[j + 1])) j++;
        const y0 = i ? Z[i].y - Z[i].sep / 2 : plinth + 2, y1 = j === Z.length - 1 ? H - 2 : Z[j + 1].y - Z[j + 1].sep / 2, bx0 = ci ? x - t / 2 : 2, bx1 = ci === n - 1 ? W - 2 : x + w + t / 2;
        add('Задняя стенка', 'back', Math.floor(y1 - y0), Math.floor(bx1 - bx0), p.backMaterialID, edges(), [box(bx0, y0, -bt, Math.floor(bx1 - bx0), Math.floor(y1 - y0), bt)]); i = j; }
      const lv = stackLeaves(p, stackCols(p, 16).iw[ci]);
      stackRuns(items).forEach(r => { if (r.k !== 'plain' && !(r.k === 'free' && +S.leaf !== 0)) return;
        const a = lo(r.a), h = Math.floor(hi(r.b) - a), lw = Math.floor((fW - T.innerGap * (lv - 1)) / lv); handles += lv;
        add(r.k === 'free' ? 'Дверь перед техникой' : 'Дверь', 'door', h, lw, fac, fe(), Array.from({ length: lv }, (_, q) => box(x0 + q * (lw + T.innerGap), a, D, lw, h, ft)), { stack: true }); });
      if (floor && +S.leaf !== 0) count('grille', HW.grille, 2);
    });
    if (handles) hw.push({ kind: 'handle', name: HW.handle, quantity: handles });
    applyOver(parts, p.over);
    const R = rulesOf(order), plan = drillPlan(parts.flatMap(d => d.geo.map((g, k) => ({ d, g, k }))), { kind: p.kind, sliding: false, hinge: p }, R), c = plan.counts, conf = parts.filter(d => boxEnds.includes(d.id)).reduce((q, d) => q + 4 * (+d.quantity || 0), 0);
    for (const [kind, q] of [['hinge', c.hinge], ['shelfSupport', c.shelfSupport], ['minifix', R.joint === 'minifix' ? c.minifix : 0], ['confirmat', (R.joint === 'minifix' ? 0 : c.confirmat) + conf]]) if (q > 0) hw.push({ kind, name: HW[kind], quantity: q });
    return { parts, hardware: hw, drill: plan, extras, sliding: false, innerBottom: zones[0].floor ? 0 : plinth + t, innerTop: H - t, drawersTop: 0, drawerFronts, innerDrawers: [], pantry: null, lift: false, t, innerGeo: { partitions: [], shelves: [], rods: [] }, stackZones: zones, W, H, D };
  }
  /** Приборы, которые продаёт мастер: цена клиенту как есть, отдельно от наценки на мебель. price 0 — ещё не вписана. */
  function applSales(order) {
    const out = [];
    allProducts(order).forEach(pr => { if (pr.source !== 'template' || !isStack(pr.params)) return; const q = Math.max(1, +pr.quantity || 1);
      pr.params.stack.cols.forEach(c => c.items.forEach(i => { if (isAppl(i.k) && i.sell) { const price = +i.price || 0, name = i.name || STACK[i.k].name, h = out.find(x => x.name === name && x.price === price); if (h) { h.quantity += q; h.cost += price * q; } else out.push({ name, price, quantity: q, cost: price * q, productId: pr.id }); } })); });
    return out;
  }

  // ——— Стена с рейками ———
  /** params.slats: w — ширина рейки, gap — желаемый зазор, t — толщина готовой рейки, from — 'ready' (готовая, цена за метр) или 'sheet' (режем из плиты фасада),
   *  color — цвет готовой рейки, top / bottom — подсветка, tv — диагональ телевизора в дюймах, tvY — центр экрана от низа реек.
   *  Основа под рейки — плита bodyMaterialID; пусто — рейки крепятся прямо на стену. */
  const SLATS = { w: 30, gap: 20, t: 20, color: '#c99d6c', tvY: 1200, onY: 280, glow: 1000, psu: 5 };
  /** Фурнитура, которую считают метрами. */
  const METRIC = new Set(['rod', 'slat', 'led']);
  const isSlats = p => !!p && p.kind === 'wardrobe' && !p.appl && !!p.slats;
  /** Сколько реек встанет и какой зазор, чтобы крайние стояли ровно по краям. */
  function slatPlan(p, order) {
    const s = p.slats, W = +p.width || 0, H = +p.height || 0, w = clamp(+s.w || SLATS.w, 5, 300), want = clamp(s.gap === '' || s.gap == null ? SLATS.gap : +s.gap || 0, 0, 300), sheet = s.from === 'sheet';
    const n = Math.max(1, Math.floor((W + want) / (w + want))), gap = n > 1 ? (W - n * w) / (n - 1) : 0;
    const t = sheet ? thicknessOf(order, p.facadeMaterialID, 18) : clamp(+s.t || SLATS.t, 3, 200), base = p.bodyMaterialID ? thicknessOf(order, p.bodyMaterialID, 16) : 0;
    const k = +s.tv > 0 ? +s.tv * 25.4 : 0, tv = k ? { w: Math.round(k * .8716 + 16), h: Math.round(k * .4903 + 16), y: s.tvY === '' || s.tvY == null ? SLATS.tvY : +s.tvY || 0 } : null;
    return { n, w, gap, t, base, sheet, tv, W, H, D: base + t, meters: Math.round(n * H / 10) / 100, xs: Array.from({ length: n }, (_, i) => i * (w + gap)) };
  }
  function buildSlats(p, order, pid) {
    const q = slatPlan(p, order), s = p.slats, { W, H, D } = q, parts = [], hw = [], extras = [], be = p.bodyEdgeID || null, fe = p.facadeEdgeID || null;
    const lim = id => { const m = (order.materials || []).find(x => x.id === id) || {}, trim = 2 * (+(order.cutting || {}).trim || 0); return [Math.max(100, (+m.sheetLength || 2800) - trim), Math.max(100, (+m.sheetWidth || 2070) - trim)]; };
    const add = (name, role, length, width, materialID, ed, geo) => parts.push({ id: `${pid}-${role}${parts.filter(x => x.role === role).length || ''}`, name, role, length, width, quantity: geo.length, materialID, edges: ed, geo });
    if (q.base) {
      // Основа шире листа делится под рейкой: стык не виден. Кромка только снаружи.
      const [mL, mW] = lim(p.bodyMaterialID), rows = Math.max(1, Math.ceil(H / mL)), mids = q.xs.map(x => Math.round(x + q.w / 2)), cut = [0]; let k = Math.max(1, Math.ceil(W / mW));
      for (; k > 1; k++) { cut.length = 1; for (let i = 1; i < k; i++) { const x = W * i / k; cut.push(mids.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a)); } if (k > 20 || cut.concat(W).every((x, i, a) => !i || x - a[i - 1] <= mW)) break; }
      cut.push(W); const cols = cut.length - 1, h = Math.floor(H / rows); let no = 0;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) add('Основа под рейки' + (cols * rows > 1 ? `, часть ${++no}` : ''), 'slatBase', h, cut[c + 1] - cut[c], p.bodyMaterialID,
        edges(c ? null : be, c === cols - 1 ? be : null, r ? null : be, r === rows - 1 ? be : null), [box(cut[c], r * h, 0, cut[c + 1] - cut[c], h, q.base)]);
    }
    if (q.sheet) {
      const rows = Math.max(1, Math.ceil(H / lim(p.facadeMaterialID)[0])), h = Math.floor(H / rows);
      add('Рейка', 'slat', h, q.w, p.facadeMaterialID, edges(fe, fe), q.xs.flatMap(x => Array.from({ length: rows }, (_, r) => box(x, r * h, q.base, q.w, h, q.t))));
    } else {
      q.xs.forEach((x, i) => extras.push({ role: 'slat', name: 'Рейка', partId: `${pid}-slatReady`, n: i + 1, color: s.color || SLATS.color, ...box(x, 0, q.base, q.w, H, q.t) }));
      hw.push({ kind: 'slat', name: `Рейка ${q.w} × ${q.t} мм, п. м.`, quantity: q.meters, pieces: Array(q.n).fill(Math.round(H)) });
    }
    const strips = [];
    for (const [on, y, gy, from] of [[s.top, H - 12, Math.max(0, H - SLATS.glow), 'top'], [s.bottom, 0, 0, 'bottom']]) if (on) {
      strips.push(W); extras.push(ledBox(0, y, D, W, 12, 14), { role: 'glow', from, a: .8, ...box(0, gy, D + 1, W, Math.min(H, SLATS.glow), 1) });
    }
    addLed(hw, strips);
    if (q.tv) { const { w, h, y } = q.tv, b = (color, ...g) => ({ role: 'appl', name: 'Телевизор', partId: `${pid}-tv`, n: 1, color, ...box(...g) });
      extras.push(b('#1b1d20', (W - w) / 2, y - h / 2, D + 20, w, h, 45), { ...b('#24282d', (W - w) / 2 + 8, y - h / 2 + 8, D + 65, w - 16, h - 16, 1), deco: true, lit: '#41687f' }); }
    applyOver(parts, p.over);
    return { parts, hardware: hw, drill: { holes: [], counts: { confirmat: 0, minifix: 0, hinge: 0, shelfSupport: 0, leg: 0 } }, extras, sliding: false, innerBottom: 0, innerTop: H, drawersTop: 0, drawerFronts: [], innerDrawers: [], pantry: null, lift: false, t: 0, innerGeo: { partitions: [], shelves: [], rods: [] }, slats: q, W, H, D };
  }
  const ledBox = (...g) => ({ role: 'led', name: 'Подсветка', color: '#ffd968', ...box(...g) });
  /** Лента считается метрами по отрезкам. Блок питания один на комнату, поэтому он в estimate. */
  const addLed = (hw, strips) => { if (strips.length) hw.push({ kind: 'led', name: HW.led, quantity: Math.round(strips.reduce((a, x) => a + x, 0) / 10) / 100, pieces: strips.map(x => Math.round(x)) }); };
  /** Открытый модуль без дверей и ящиков: его полки можно подсветить. */
  const isOpenRack = p => !!p && !p.appl && !p.slats && !(+p.doors > 0) && !(+p.drawers > 0);
  /** Подсветка обычного модуля: ledUnder — снизу навесного, ledShelves — под крышей и под каждой полкой открытого. */
  function moduleLeds(p, parts, extras, hw) {
    const strips = [], W = +p.width, D = +p.depth;
    if (p.ledUnder && p.kind === 'wallCabinet' && !p.appl) { strips.push(W); extras.push({ ...ledBox(0, -8, Math.max(0, D - 60), W, 8, 14), under: true }); }
    if (p.ledShelves && isOpenRack(p)) {
      const geo = r => parts.filter(d => r.includes(d.role)).flatMap(d => d.geo), posts = geo(['side', 'partition']), flat = geo(['top', 'shelf', 'bottom']);
      for (const b of geo(['top', 'shelf'])) {
        // Крыша лежит над всеми секциями: лента режется по стойкам.
        const cut = posts.filter(v => v.y < b.y - 1 && v.y + v.dy > b.y - 20 && v.x + v.dx > b.x + 1 && v.x < b.x + b.dx - 1).sort((a, c) => a.x - c.x); let x = b.x;
        for (const v of [...cut, { x: b.x + b.dx, dx: 0 }]) { const w = v.x - x; if (w > 60) {
          const low = Math.max(0, ...flat.filter(f => f !== b && f.y + f.dy <= b.y && f.x < x + w - 1 && f.x + f.dx > x + 1).map(f => f.y + f.dy)), h = b.y - low;
          if (h > 60) { strips.push(w); extras.push(ledBox(x, b.y - 8, 6, w, 8, 12), { role: 'glow', from: 'top', a: .9, ...box(x, b.y - Math.min(h, 450), 1, w, Math.min(h, 450), 1) }); } }
          x = v.x + v.dx; }
      }
    }
    addLed(hw, strips);
  }
  const ownParams = pr => (pr.source === 'template' ? pr.params : pr.fromParams) || {};
  /** Тумбы, которые висят на рейках (params.on): тумба → стена с рейками. Это ближайшая рейка перед ней в списке, иначе первая. */
  function hangOf(products) {
    const out = new Map(), first = products.find(p => p.source === 'template' && isSlats(p.params)); if (!first) return out; let last = first;
    for (const p of products) { if (p.source === 'template' && isSlats(p.params)) last = p; else if (ownParams(p).on && kindOf(p) === 'wallCabinet') out.set(p, last); }
    return out;
  }
  const copiesOf = pr => Math.max(1, Math.min(+pr.quantity || 1, 12)), hangY = p => p.onY === '' || p.onY == null ? SLATS.onY : +p.onY || 0;
  const hungOn = (order, panel) => [...hangOf(order.products)].filter(([, s]) => s === panel).map(([u]) => u);
  /** Рейки стали уже тумб под телевизором: тумбы сужаются вместе с ними. */
  function fitHung(order) {
    for (const s of new Set(hangOf(order.products).values())) { const us = hungOn(order, s).filter(u => u.source === 'template' && !u.fixW), sum = us.reduce((a, u) => a + +u.params.width * copiesOf(u), 0), W = +s.params.width;
      if (sum > W) us.forEach(u => { u.params = widen(u.params, Math.max(250, Math.floor(+u.params.width * W / sum))); }); }
  }
  /** Повесить на рейки ряд тумб под телевизор: одинаковые, с одним ящиком. */
  function hangUnit(order, panel) {
    const W = Math.min(+panel.params.width, 2400), n = Math.max(1, Math.round(W / 600)), p = templateProduct(order, 'wallCabinet');
    Object.assign(p.params, { width: Math.floor(W * .94 / n / 10) * 10, height: 340, depth: 400, shelves: 0, doors: 0, drawers: 1, on: true, onY: SLATS.onY, ledUnder: true });
    p.name = 'Тумба под ТВ'; p.quantity = n; if (+panel.wall === 2) p.wall = 2;
    order.products.splice(order.products.indexOf(panel) + 1, 0, p); return p;
  }
  function slatWarnings(pr, order) {
    const q = slatPlan(pr.params, order), out = [], n = v => Math.round(v), us = hungOn(order, pr), uw = us.reduce((a, u) => a + (+ownParams(u).width || 0) * copiesOf(u), 0), wide = q.gap - (+pr.params.slats.gap || 0);
    if (q.n < 2) out.push('помещается одна рейка: сделайте стену шире или рейку уже');
    else if (wide > 10) out.push(`зазор вышел ${n(q.gap)} мм вместо ${n(+pr.params.slats.gap || 0)}: реек мало, измените ширину рейки или зазор`);
    if (q.H > 0 && buildSlats(pr.params, order, pr.id).parts.some(d => d.role === 'slatBase' && d.length < q.H - 1)) out.push('основа выше листа: между рейками будет виден поперечный стык');
    if (q.tv) { const lo = q.tv.y - q.tv.h / 2, hi = q.tv.y + q.tv.h / 2;
      if (q.tv.w > q.W) out.push(`телевизор ${n(q.tv.w)} мм шире реек`);
      if (hi > q.H || lo < 0) out.push('телевизор выходит за рейки по высоте');
      const u = us.find(u => hangY(ownParams(u)) + +ownParams(u).height > lo && hangY(ownParams(u)) < hi); if (u) out.push(`телевизор заходит на «${u.name}»: поднимите его или опустите тумбу`); }
    if (uw > q.W + 1) out.push(`тумбы на рейках ${n(uw)} мм шире самих реек`);
    return out;
  }
  /** Есть ли в комнате свет, который видно вечером. */
  const hasGlow = order => order.products.some(p => p.source === 'template' && !!(isSlats(p.params) ? p.params.slats.top || p.params.slats.bottom : p.params.ledUnder && p.params.kind === 'wallCabinet' && !p.params.appl || p.params.ledShelves && isOpenRack(p.params)));

  /** Детали и фурнитура изделия из шаблона по габаритам. */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function buildTemplate(p, order, pid = 't') {
    if (isStack(p)) return buildStack(p, order, pid);
    if (isSlope(p)) return buildSlope(p, order, pid);
    if (isSlats(p)) return buildSlats(p, order, pid);
    const t = thicknessOf(order, p.bodyMaterialID, 16);
    const ft = thicknessOf(order, p.facadeMaterialID, 18);
    const bt = p.backMaterialID && p.appl !== 'oven' && p.appl !== 'fridgeIn' ? thicknessOf(order, p.backMaterialID, 3) : 0;
    const W = +p.width, H = +p.height, D = +p.depth;
    if ((APPL[p.appl] || {}).free) return { parts: [], hardware: [], drill: { holes: [], counts: { confirmat: 0, minifix: 0, hinge: 0, shelfSupport: 0, leg: 0 } }, extras: applBoxes(p, pid, order),
      sliding: false, innerBottom: 0, innerTop: H, drawersTop: 0, t: 0, innerGeo: { partitions: [], shelves: [], rods: [] }, W, H, D };
    if (p.appl === 'dish') {
      // Встроенная посудомойка: корпуса нет, на машину вешается фасад.
      const g = box(T.outerGap, T.outerGap, D, W - 2 * T.outerGap, H - 2 * T.outerGap, ft);
      const parts = applyOver([{ id: `${pid}-applFront`, name: 'Фасад посудомойки', role: 'applFront', length: g.dy, width: g.dx, quantity: 1, materialID: p.facadeMaterialID, edges: allEdges(p.facadeEdgeID || null), geo: [g] }], p.over);
      return { parts, hardware: parts.length ? [{ kind: 'handle', name: HW.handle, quantity: 1 }] : [], drill: { holes: [], counts: { confirmat: 0, minifix: 0, hinge: 0, shelfSupport: 0, leg: 0 } },
        extras: [{ role: 'appl', name: APPL.dish.name, partId: `${pid}-appl`, n: 1, color: STEEL, ...box(3, 0, 10, W - 6, H - 5, D - 14) }],
        sliding: false, innerBottom: 0, innerTop: H, drawersTop: 0, t: 0, innerGeo: { partitions: [], shelves: [], rods: [] }, W, H, D };
    }
    // Тумба под духовку: ниша без задней стенки, стационарная полка под прибором и панель снизу.
    // Пеналы: ovenTall — ниша под духовку между двумя секциями, fridgeIn — ниша под холодильник от дна.
    const oven = p.appl === 'oven' && p.kind === 'baseCabinet', tall = isTallAppl(p), tallOven = tall && p.appl === 'ovenTall', fridge = tall && !tallOven;
    // Батарея сзади: heat — сколько мм от стены оставить под неё. Боковины во всю глубину, остальное короче.
    const heat = p.kind === 'baseCabinet' && !p.appl ? clamp(+p.heat || 0, 0, Math.max(0, D - 250)) : 0;
    const backID = oven || fridge || heat ? null : p.backMaterialID, vent = fridge ? clamp(p.vent == null ? NICHE.vent : +p.vent || 0, 0, D / 3) : 0;
    const shelves = oven || tall ? 0 : +p.shelves || 0, doors = oven || tall ? 0 : +p.doors || 0, drawers = oven || fridge ? 0 : +p.drawers || 0;
    const plinth = p.kind === 'wardrobe' ? (+p.plinthHeight || 0) : 0;
    const iw = W - 2 * t, body = p.bodyMaterialID, e = p.bodyEdgeID || null;
    const lift = !oven && !tall && isLift(p);
    const parts = [], hw = [];
    // Кромка корпуса: по умолчанию передний торец, по галочке — все стороны.
    // Длина и глубина детали идут от заднего левого угла, поэтому передний торец у деталей во всю глубину — вторая длинная сторона (l2).
    const be = () => p.bodyEdgeAll ? allEdges(e) : edges(null, e), be1 = () => p.bodyEdgeAll ? allEdges(e) : edges(e);
    let fixedShelves = 0;
    // Номер детали постоянный, пока не меняется набор деталей: по нему находится деталь из QR-этикетки.
    const add = (name, role, length, width, qty, materialID, ed, geo) =>
      parts.push({ id: `${pid}-${role}${parts.filter(x => x.role === role).length || ''}`, name, role, length, width, quantity: qty, materialID, edges: ed || edges(), geo: geo || [] });

    // Крышка тумбы без столешницы (комод, обувница, ТВ-тумба) лежит на боковинах и закрывает фасады сверху.
    const lid = p.kind === 'baseCabinet' && p.lid && !p.appl, sideH = lid ? H - t : H;
    add('Боковина', 'side', sideH, D, 2, body, be(), [box(0, 0, 0, t, sideH, D), box(W - t, 0, 0, t, sideH, D)]);
    let innerBottom, innerTop;
    if (p.kind === 'baseCabinet') {
      add('Дно', 'bottom', iw, D - heat, 1, body, be(), [box(t, 0, heat, iw, t, D - heat)]);
      if (lid) add('Крышка', 'top', W, D + ft, 1, body, edges(p.bodyEdgeAll ? e : null, e, e, e), [box(0, H - t, 0, W, t, D + ft)]);
      else add('Планка', 'rail', iw, T.rail, 2, body, be(),
        [box(t, H - t, D - T.rail, iw, t, T.rail), box(t, H - t, 0, iw, t, T.rail)]);
      hw.push({ kind: 'leg', name: HW.leg, quantity: W > 800 ? 6 : 4 });
      innerBottom = t; innerTop = H - t;
    } else {
      const by = plinth > 0 ? plinth : 0;
      // У холодильника дно, полка и крыша короче сзади: по этому каналу уходит тёплый воздух.
      add('Крыша', 'top', iw, D - vent, 1, body, be(), [box(t, H - t, vent, iw, t, D - vent)]);
      add('Дно', 'bottom', iw, D - vent, 1, body, be(), [box(t, by, vent, iw, t, D - vent)]);
      if (plinth > 0) add('Цоколь', 'plinth', iw, plinth, 1, body, be1(), [box(t, 0, D - t - 20, iw, plinth, t)]);
      innerBottom = by + t; innerTop = H - t;
    }
    const inner = !oven && !tall && p.inner && (p.inner.partitions || p.inner.shelves || p.inner.rods) ? p.inner : null;
    const extras = [], innerGeo = { partitions: [], shelves: [], rods: [] };
    const pan = oven || tall ? null : pantryPlan(p, { iw, D, bottom: innerBottom, top: innerTop, fW: W - 2 * T.outerGap });
    // Полки и штанги, на месте которых стоят внутренние ящики, не делаются; над ними полки мельче на глубину стеллажа.
    const under = y => !!pan && pan.top > 0 && y < pan.top - 1, shD = D - Math.max(T.shelfBack + heat, pan ? pan.inset : 0);
    if (pan) pan.hidden = inner ? (inner.shelves || []).filter(q => under(+q.y || 0)).length + (inner.rods || []).filter(q => under(+q.y || 0)).length : 0;
    if (inner) {
      // Своё наполнение: стойки (x — левая грань), полки (x — точка внутри секции, y — низ полки), штанги.
      const parts_ = (inner.partitions || []).map(q => {
        const x = clamp(+q.x || 0, t, W - 2 * t), y0 = clamp(!+q.y0 ? innerBottom : +q.y0, innerBottom, innerTop - 50), y1 = clamp(!+q.y1 ? innerTop : +q.y1, y0 + 50, innerTop);
        return { x, y0, y1 };
      });
      const span = (x, y, h) => {
        let l = t, r = W - t;
        for (const q of parts_) if (q.y0 <= y + 1 && q.y1 >= y + h - 1) { if (q.x + t <= x + 0.5 && q.x + t > l) l = q.x + t; if (q.x >= x - 0.5 && q.x < r) r = q.x; }
        return [l, r];
      };
      if (parts_.length) {
        const groups = {};
        parts_.forEach((q, i) => { const k = Math.round(q.y1 - q.y0), g = box(q.x, q.y0, 0, t, q.y1 - q.y0, D); (groups[k] ||= []).push(g); innerGeo.partitions.push({ i, ...g }); });
        Object.entries(groups).forEach(([h, geo]) => add('Стойка', 'partition', +h, D, geo.length, body, be(), geo));
      }
      const sg = {}; let fixed = 0, removable = 0;
      (inner.shelves || []).forEach((q, i) => {
        if (under(+q.y || 0)) return;
        const y = clamp(+q.y || 0, innerBottom, innerTop - t);
        const [l, r] = span(clamp(+q.x || W / 2, t + 1, W - t - 1), y, t);
        // Съёмная полка короче секции на 2 мм, стационарная стоит вплотную: её стягивает крепёж.
        const gap = q.fixed ? 0 : 1, len = Math.round(r - l - 2 * gap), k = len + (q.fixed ? 'f' : ''), g = box(l + gap, y, heat, len, t, shD);
        (sg[k] ||= { len, fixed: !!q.fixed, geo: [] }).geo.push(g); innerGeo.shelves.push({ i, ...g });
        if (q.fixed) fixed++; else removable++;
      });
      Object.values(sg).forEach(g => add(g.fixed ? 'Полка стационарная' : 'Полка', 'shelf', g.len, shD, g.geo.length, body, be(), g.geo));
      if (removable) hw.push({ kind: 'shelfSupport', name: HW.shelfSupport, quantity: removable * 4 });
      const rods = (inner.rods || []).map((q, i) => ({ q, i })).filter(({ q }) => !under(+q.y || 0)).map(({ q, i }) => { const y = clamp(+q.y || 0, innerBottom + 100, innerTop - 20); const [l, r] = span(clamp(+q.x || W / 2, t + 1, W - t - 1), y, 20); return { i, l, r, y }; });
      rods.forEach(q => innerGeo.rods.push({ i: q.i, x: q.l + 2, y: q.y, dx: q.r - q.l - 4, dy: 25 }));
      rods.forEach(q => extras.push({ role: 'rod', name: `Штанга ${Math.round(q.r - q.l - 4)} мм`, x: q.l + 2, y: q.y, z: D / 2 - 12, dx: q.r - q.l - 4, dy: 25, dz: 25 }));
      // Штанга считается погонными метрами (длины всех штанг модуля вместе), цена — за метр.
      const rodM = rods.reduce((a, q) => a + Math.round(q.r - q.l - 4), 0) / 1000;
      if (rodM > 0) hw.push({ kind: 'rod', name: HW.rod, quantity: Math.round(rodM * 100) / 100 });
      if (rods.length) hw.push({ kind: 'rodHolder', name: HW.rodHolder, quantity: rods.length * 2 });
      fixedShelves = fixed;
    } else if (shelves > 0 && !(lift && doors > 1)) {
      const geo = [];
      for (let i = 1; i <= shelves; i++) {
        // Над внутренними ящиками: первая полка сразу над ними, остальные делят место до крыши.
        const y = pan && pan.top ? pan.top + (innerTop - pan.top) * (i - 1) / shelves : innerBottom + (innerTop - innerBottom) * i / (shelves + 1) - t / 2;
        geo.push(box(t + 1, y, heat, iw - 2, t, shD));
      }
      add('Полка', 'shelf', iw - 2, shD, shelves, body, be(), geo);
      hw.push({ kind: 'shelfSupport', name: HW.shelfSupport, quantity: shelves * 4 });
    }
    let ovenY = 0;
    // Духовка в нише: y — верх полки под ней, top — потолок ниши.
    const drawOven = (y, top) => {
      const ow = Math.min(595, W - 4), ox = (W - ow) / 2, y0 = y + 2, oh = Math.min(595, H - y0 - 2), b = (color, ...g) => extras.push({ role: 'appl', name: APPL.oven.name, partId: `${pid}-appl`, n: 1, color, ...box(...g) });
      b(GLASS, t + 4, y, 20, iw - 8, Math.max(10, top - y - 8), D - 22);
      b(BLACK, ox, y0, D, ow, oh, 20); b(GLASS, ox + 60, y0 + 70, D + 20, ow - 120, oh * 0.5, 2);
      b(STEEL, ox + 50, y0 + oh - 150, D + 20, ow - 100, 14, 26); b(STEEL, ox + 60, y0 + oh - 70, D + 20, 34, 34, 14); b(STEEL, ox + ow - 94, y0 + oh - 70, D + 20, 34, 34, 14);
    };
    if (oven) {
      ovenY = Math.max(innerBottom, innerTop - (+p.niche || NICHE.oven));
      if (ovenY - t > innerBottom + 20) add('Полка под духовку, стационарная', 'shelf', iw, D, 1, body, be(), [box(t, ovenY - t, 0, iw, t, D)]);
      else ovenY = innerBottom;
      drawOven(ovenY, innerTop);
    }
    // Пенал: stack — двери снизу вверх [название, низ, верх, на приборе], backs — где есть задняя стенка.
    const stack = [], backs = []; let lowTop = 0;
    if (tall) {
      const g0 = plinth + T.outerGap, end = H - T.outerGap, zones = [];
      const evenly = (a, b, n) => { for (let i = 1; i <= n; i++) zones.push(box(t + 1, a + (b - a) * i / (n + 1) - t / 2, 0, iw - 2, t, D - T.shelfBack)); };
      if (tallOven) {
        const N = +p.niche || NICHE.oven, y = clamp(+p.ovenAt || NICHE.ovenAt, innerBottom + t + 100, Math.max(innerBottom + t + 100, innerTop - N)), top = Math.min(innerTop, y + N), up = innerTop - top > t + 100;
        add('Полка под духовку, стационарная', 'shelf', iw, D, 1, body, be(), [box(t, y - t, 0, iw, t, D)]);
        if (up) add('Полка над духовкой, стационарная', 'shelf', iw, D, 1, body, be(), [box(t, top, 0, iw, t, D)]);
        ovenY = y; lowTop = y + 2 - T.innerGap; drawOven(y, top);
        const front = y + 2 + 595 + T.innerGap;
        if (!drawers) { stack.push(['Дверь нижняя', g0, lowTop]); evenly(innerBottom, y - t, +p.shelves || 0); }
        if (end - front >= 40) { stack.push([up ? 'Дверь верхняя' : 'Панель над духовкой', front, end, !up]); if (up) evenly(top + t, innerTop, +p.shelvesUp || 0); }
        backs.push(['низ', 2, y - t / 2]); if (up) backs.push(['верх', top + t / 2, H - 2]);
      } else {
        const N = +p.niche || NICHE.fridge, top = Math.min(innerTop, innerBottom + N), up = innerTop - top > t + 100, cut = g0 + clamp(+p.split || NICHE.fridgeSplit, 100, Math.max(100, top - g0 - 100)), flat = !p.slideDoors;
        if (up) add('Полка над холодильником, стационарная', 'shelf', iw, D - vent, 1, body, be(), [box(t, top, vent, iw, t, D - vent)]);
        const mid = up ? top + t / 2 - T.innerGap / 2 : end;
        stack.push(['Фасад морозилки', g0, cut, flat], ['Фасад холодильника', cut + T.innerGap, mid, flat]);
        if (up) stack.push(['Дверь верхняя', mid + T.innerGap, end]);
        const b = (color, ...g) => extras.push({ role: 'appl', name: APPL.fridge.name, partId: `${pid}-appl`, n: 1, color, ...box(...g) }), fw = Math.min(iw - 4, 558);
        b('#dfe3e6', (W - fw) / 2, innerBottom, vent, fw, cut - innerBottom - 1, D - vent - 4); b('#e9ecee', (W - fw) / 2, cut + 2, vent, fw, top - cut - 6, D - vent - 4);
      }
      if (zones.length) { add('Полка', 'shelf', iw - 2, D - T.shelfBack, zones.length, body, be(), zones); hw.push({ kind: 'shelfSupport', name: HW.shelfSupport, quantity: zones.length * 4 }); }
    }
    if (p.hoodIn && p.kind === 'wallCabinet') extras.push({ role: 'appl', name: 'Вытяжка', partId: `${pid}-appl`, n: 1, color: STEEL, ...box(3, -8, 20, W - 6, 8, D + ft - 20) });
    if (backID) {
      // Задняя стенка больше листа (широкие купе) делится по ширине на равные части.
      const bm = (order && order.materials.find(m => m.id === backID)) || {}, SL = +bm.sheetLength || 2800, SW = +bm.sheetWidth || 2070;
      const cut = 2 * (((order && order.cutting) || {}).trim ?? 10), bw = W - 4, big = Math.max(SL, SW) - cut, small = Math.min(SL, SW) - cut;
      const fits = (a, b) => (a <= big && b <= small) || (a <= small && b <= big);
      // За нишей духовки стенки нет: две отдельные, снизу и сверху.
      for (const [nm, y0, y1] of backs.length ? backs : [['', 2, H - 2]]) {
        const bl = Math.floor(y1 - y0);
        let n = 1; while (n < 8 && !fits(bl, bw / n)) n++;
        if (!fits(bl, bw / n)) n = 1; // выше листа: деление по ширине не поможет, это покажет проверка
        const pw = Math.floor(bw / n);
        add('Задняя стенка' + (nm ? `, ${nm}` : '') + (n > 1 ? ` (1/${n} ширины)` : ''), 'back', bl, pw, n, backID, edges(),
          Array.from({ length: n }, (_, k) => box(2 + k * pw, y0, -bt, k === n - 1 ? bw - k * pw : pw, bl, bt)));
      }
    }

    const fH = sideH - plinth - 2 * T.outerGap;
    // Глухой угол: часть фасада закрыта фальш-панелью, двери и ящики занимают остальное.
    const blind = oven || tall ? 0 : Math.max(0, Math.min(+p.blind || 0, W - 200)), blindRight = p.blindSide === 'right';
    const fW = W - 2 * T.outerGap - (blind ? blind + T.innerGap : 0), fx = T.outerGap + (blind && !blindRight ? blind + T.innerGap : 0);
    if (blind) add('Фальш-панель', 'blind', fH, blind, 1, p.facadeMaterialID, allEdges(p.facadeEdgeID || null),
      [box(blindRight ? W - T.outerGap - blind : T.outerGap, plinth + T.outerGap, D, blind, fH, ft)]);
    // Панель закрывает место под духовкой: между ней и прибором обычный зазор фасадов.
    if (oven && ovenY - T.innerGap >= 40) add('Панель под духовкой', 'blind', Math.floor(ovenY - T.innerGap), fW, 1, p.facadeMaterialID, allEdges(p.facadeEdgeID || null),
      [box(fx, T.outerGap, D, fW, Math.floor(ovenY - T.innerGap), ft)]);
    let drawersH = 0;
    const own = Array.isArray(p.drawerHeights) && p.drawerHeights.slice(0, drawers).some(v => +v > 0), boxEnds = [];
    // Фасады ящиков сверху вниз. Высоты без своих значений считаются как раньше: все одинаковые.
    let drawerFronts = []; const innerDrawers = [];
    if (drawers > 0) {
      const fh = tall ? (lowTop - plinth - T.outerGap - T.innerGap * (drawers - 1)) / drawers : doors === 0 ? (fH - T.innerGap * (drawers - 1)) / drawers : T.drawerFront;
      const gaps = T.innerGap * (drawers - 1);
      drawerFronts = own ? drawerSplit(drawers, Math.floor(tall ? lowTop - plinth - T.outerGap - gaps : doors ? fH - gaps - 100 : fH - gaps), p.drawerHeights, doors > 0) : Array(drawers).fill(Math.floor(fh));
      drawersH = own ? drawerFronts.reduce((q, h) => q + h + T.innerGap, 0) : fh * drawers + T.innerGap * drawers;
      // Одинаковые фасады и короба — одна строка деталей. Счёт снизу вверх.
      const up = [...drawerFronts].reverse(), fronts = new Map(), boxes = new Map(), boxHs = new Map(), inners = new Map(); let y = plinth + T.outerGap;
      const ih = innerDrawerH(p), need = innerDrawerNeed(p);
      up.forEach((h, i) => {
        const k = drawers - 1 - i, inn = !!(p.innerDrawers || [])[k];
        if (inn) innerDrawers.unshift({ k, front: h, h: ih, need, fits: h >= need });
        if (!fronts.has(h)) fronts.set(h, []); fronts.get(h).push(box(fx, own ? y : y + i * (fh + T.innerGap), D, fW, h, ft)); if (own) y += h + T.innerGap;
        // Под внутренним ящиком нижний короб ниже: место делится на два.
        const full = own ? drawerBoxH(h) : T.drawerBox, bh = inn ? clamp(Math.floor((h - need) / 10) * 10 + T.drawerBox, T.drawerBox, full) : full; boxes.set(bh, (boxes.get(bh) || 0) + 1);
        if (!boxHs.has(h)) { boxHs.set(h, []); inners.set(h, []); }
        boxHs.get(h).push(inn || own ? bh : 0); inners.get(h).push(inn ? { y: h - INNER_DR.top - ih, h: ih } : null);
      });
      for (const [h, geo] of fronts) { add('Фасад ящика', 'drawerFront', h, fW, geo.length, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo); if (own) parts[parts.length - 1].boxH = drawerBoxH(h);
        if (inners.get(h).some(Boolean)) Object.assign(parts[parts.length - 1], { boxHs: boxHs.get(h), inners: inners.get(h) }); }
      const slide = Math.max(250, Math.floor((D - heat - 30) / 50) * 50);
      const bw = iw - 2 * T.slide;
      [...boxes].forEach(([bh, n], i) => {
        add('Ящик: бок', 'drawerBox', slide, bh, 2 * n, body, be1());
        add('Ящик: перед/зад', 'drawerBox', bw - 2 * t, bh, 2 * n, body, be1()); boxEnds.push(parts[parts.length - 1].id);
        if (!i && p.backMaterialID) add('Ящик: дно', 'drawerBox', slide - 4, bw - 4, drawers, p.backMaterialID, edges());
      });
      const nIn = innerDrawers.length;
      if (nIn) {
        // Фасада и ручки у внутреннего ящика нет: его тянут за переднюю стенку, когда большой ящик выдвинут.
        add('Внутренний ящик: бок', 'drawerBox', slide, ih, 2 * nIn, body, be1());
        add('Внутренний ящик: перед/зад', 'drawerBox', bw - 2 * t, ih, 2 * nIn, body, be1()); boxEnds.push(parts[parts.length - 1].id);
        if (p.backMaterialID) add('Внутренний ящик: дно', 'drawerBox', slide - 4, bw - 4, nIn, p.backMaterialID, edges());
      }
      hw.push({ kind: 'drawerSlides', name: `Направляющие ${slide} мм (пара)`, quantity: drawers + nIn });
    }
    const sliding = p.doorType === 'sliding' && doors > 1;
    if (doors > 0 && sliding) {
      // Купе: створки в два ряда с перехлёстом 30 мм, без петель и ручек.
      const dh = Math.floor(fH - drawersH - T.slidingProfile), lap = 30;
      const dw = Math.floor((fW + lap * (doors - 1)) / doors);
      const y0 = plinth + T.outerGap + drawersH, geo = [];
      for (let i = 0; i < doors; i++) geo.push(box(fx + i * (dw - lap), y0, D + (i % 2 ? 0 : ft + 6), dw, dh, ft));
      add('Дверь купе', 'door', dh, dw, doors, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo);
      hw.push({ kind: 'slidingSet', name: HW.slidingSet, quantity: doors });
    } else if (doors > 0 && lift) {
      // Подъёмные фасады друг над другом на всю ширину. Над каждым — крыша или стационарная полка под петли.
      const h = Math.floor((fH - drawersH - T.innerGap * (doors - 1)) / doors), y0 = plinth + T.outerGap + drawersH, geo = [];
      for (let i = 0; i < doors; i++) geo.push(box(fx, y0 + i * (h + T.innerGap), D, fW, h, ft));
      add('Фасад подъёмный', 'door', h, fW, doors, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo);
      parts[parts.length - 1].lift = true;
      if (doors > 1 && !inner) {
        // Стационарная полка на каждом стыке фасадов входит в число полок, остальные съёмные делят секции поровну.
        const joints = Array.from({ length: doors - 1 }, (_, i) => y0 + (i + 1) * (h + T.innerGap) - T.innerGap / 2 - t / 2);
        add('Полка стационарная', 'shelf', iw, D, joints.length, body, be(), joints.map(y => box(t, y, 0, iw, t, D)));
        const more = Math.max(0, shelves - joints.length), lows = [innerBottom, ...joints.map(y => y + t)], tops = [...joints, innerTop], zones = [];
        lows.forEach((a, i) => { const n = Math.floor(more / doors) + (i < more % doors ? 1 : 0); for (let k = 1; k <= n; k++) zones.push(box(t + 1, a + (tops[i] - a) * k / (n + 1) - t / 2, 0, iw - 2, t, D - T.shelfBack)); });
        if (zones.length) { add('Полка', 'shelf', iw - 2, D - T.shelfBack, zones.length, body, be(), zones); hw.push({ kind: 'shelfSupport', name: HW.shelfSupport, quantity: zones.length * 4 }); }
      }
      hw.push({ kind: 'hinge', name: HW.hinge, quantity: liftHinges(fW) * doors }, { kind: 'lift', name: HW.lift, quantity: 2 * doors });
    } else if (doors > 0) {
      const dh = Math.floor(fH - drawersH);
      const dw = Math.floor((fW - T.innerGap * (doors - 1)) / doors);
      const y0 = plinth + T.outerGap + drawersH, geo = [];
      for (let i = 0; i < doors; i++) geo.push(box(fx + i * (dw + T.innerGap), y0, D, dw, dh, ft));
      add('Дверь', 'door', dh, dw, doors, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo);
      hw.push({ kind: 'hinge', name: HW.hinge, quantity: hingesPerDoor(dh) * doors });
    }
    for (const [nm, y0, y1, noHinge] of stack) {
      const panel = /^Панель/.test(nm), h = Math.floor(y1 - y0);
      add(nm, panel ? 'blind' : 'door', h, fW, 1, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), [box(fx, y0, D, fW, h, ft)]);
      if (!panel) Object.assign(parts[parts.length - 1], { stack: true, ...(noHinge ? { noHinge: true } : {}) });
    }
    const rackEnds = [];
    if (pan && !pan.why) {
      const P = PANTRY, last = () => parts[parts.length - 1], many = n => Array.from({ length: n }, (_, i) => i);
      if (pan.drawers) {
        const s = pan.slide, bw = iw - 2 * T.slide, x0 = t + T.slide, z0 = D - pan.inset - s, ys = many(pan.drawers).map(i => innerBottom + 14 + i * P.pitch), two = a => a.flatMap(v => [v, v]);
        add('Внутренний ящик: бок', 'innerDrawer', s, P.box, 2 * pan.drawers, body, be1(), ys.flatMap(y => [box(x0, y, z0, t, P.box, s), box(x0 + bw - t, y, z0, t, P.box, s)])); last().tiers = two(many(pan.drawers));
        add('Внутренний ящик: перед/зад', 'innerDrawer', bw - 2 * t, P.box, 2 * pan.drawers, body, be1(), ys.flatMap(y => [box(x0 + t, y, z0, bw - 2 * t, P.box, t), box(x0 + t, y, z0 + s - t, bw - 2 * t, P.box, t)])); last().tiers = two(many(pan.drawers)); boxEnds.push(last().id);
        if (p.backMaterialID) { const bb = thicknessOf(order, p.backMaterialID, 3); add('Внутренний ящик: дно', 'innerDrawer', s - 4, bw - 4, pan.drawers, p.backMaterialID, edges(), ys.map(y => box(x0 + 2, y - bb, z0 + 2, bw - 4, bb, s - 4))); last().tiers = many(pan.drawers); }
        hw.push({ kind: 'drawerSlides', name: `Направляющие ${s} мм (пара)`, quantity: pan.drawers });
      }
      if (pan.racks) {
        // Стеллаж на каждой дверце: два бока на всю высоту, между ними полки с бортиками. tiers — номер дверцы.
        const h = Math.floor(innerTop - innerBottom - 2 * P.end), y0 = innerBottom + P.end, rw = pan.dw - P.hinge - P.free, z = D - P.rack, step = Math.floor(h / pan.racks), sides = hingeSides(p, doors);
        const at = many(doors).map(i => fx + i * (pan.dw + T.innerGap) + (sides[i] ? P.hinge : P.free)), lv = at.flatMap((x, i) => many(pan.racks).map(k => ({ x: x + t, y: y0 + k * step, i })));
        add('Полки на дверце: бок', 'doorRack', h, P.rack, 2 * doors, body, be1(), at.flatMap(x => [box(x, y0, z, t, h, P.rack), box(x + rw - t, y0, z, t, h, P.rack)])); last().tiers = many(doors).flatMap(i => [i, i]);
        add('Полка на дверце', 'doorRack', rw - 2 * t, P.rack, lv.length, body, be1(), lv.map(q => box(q.x, q.y, z, rw - 2 * t, t, P.rack))); last().tiers = lv.map(q => q.i); rackEnds.push(last().id);
        add('Полка на дверце: бортик', 'doorRack', rw - 2 * t, P.lip, lv.length, body, be1(), lv.map(q => box(q.x, q.y + t, z, rw - 2 * t, P.lip, t))); last().tiers = lv.map(q => q.i); rackEnds.push(last().id);
      }
      if (pan.light) {
        // Две вертикальные полосы у боковин перед полками, включаются от дверцы. Цена за комплект: лента, профиль, блок питания, датчик.
        const h = Math.floor(innerTop - innerBottom - 20), z = pan.inset ? D - pan.inset + 4 : D - T.shelfBack + 4; pan.led = Math.ceil(2 * h / 100) / 10;
        for (const x of [t, W - t - P.led]) extras.push({ role: 'led', name: 'Подсветка', color: '#ffd968', ...box(x, innerBottom + 10, z, P.led, h, P.led) });
        hw.push({ kind: 'light', name: `${HW.light}, ${String(pan.led).replace('.', ',')} м`, quantity: 1 });
      }
    }
    const handles = (sliding ? 0 : doors) + drawers + parts.filter(d => d.stack).length;
    if (handles > 0) hw.push({ kind: 'handle', name: HW.handle, quantity: handles });
    applyOver(parts, p.over);
    // Количество петель, крепежа, полкодержателей и опор — из присадки по правилам профиля.
    const R = rulesOf(order), plan = drillPlan(parts.flatMap(d => d.geo.map((g, k) => ({ d, g, k }))), { kind: p.kind, sliding, hinge: p }, R);
    const setQ = (kind, q) => { const h = hw.find(x => x.kind === kind); if (h) { if (q > 0) h.quantity = q; else hw.splice(hw.indexOf(h), 1); } else if (q > 0) hw.push({ kind, name: HW[kind], quantity: q }); };
    setQ('hinge', plan.counts.hinge); setQ('shelfSupport', plan.counts.shelfSupport); setQ('leg', plan.counts.leg);
    // Короб ящика собирается на конфирматы при любом профиле: по 2 на угол, то есть 4 на каждую переднюю и заднюю стенку.
    const boxConf = parts.filter(d => boxEnds.includes(d.id)).reduce((q, d) => q + 4 * (+d.quantity || 0), 0);
    if (R.joint === 'minifix') setQ('minifix', plan.counts.minifix);
    setQ('confirmat', (R.joint === 'minifix' ? 0 : plan.counts.confirmat) + boxConf + parts.filter(d => rackEnds.includes(d.id)).reduce((q, d) => q + 2 * (+d.quantity || 0), 0));
    if (pan && pan.wide) { const h = hw.find(x => x.kind === 'hinge'); if (h) Object.assign(h, { kind: 'hingeWide', name: HW.hingeWide }); }
    if (p.kind === 'wallCabinet') hw.push({ kind: 'hanger', name: HW.hanger, quantity: 2 });
    moduleLeds(p, parts, extras, hw);
    void fixedShelves;
    // Верх ящиков за дверями: полки внутри делят место над ними.
    const drawersTop = drawers > 0 && doors > 0 ? plinth + T.outerGap + drawersH : 0;
    return { parts, hardware: hw, drill: plan, extras, sliding, innerBottom, innerTop, drawersTop, drawerFronts, innerDrawers, pantry: pan, lift, t, innerGeo, W, H, D };
  }

  /** Правка деталей шаблона: params.over = { [id детали]: { name, length, width, quantity, materialID, edges, removed, role } }.
   *  Шаблон остаётся живым: размеры модуля пересчитывают детали, а правки накладываются сверху.
   *  role запоминает, к какой детали правка: если набор деталей поменялся и id достался другой детали, правка не применяется. */
  const OVER_KEYS = ['name', 'length', 'width', 'quantity', 'materialID'];
  function applyOver(parts, over) {
    if (!over) return parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const d = parts[i], v = over[d.id];
      if (!v || (v.role && v.role !== d.role)) continue;
      if (v.removed) { parts.splice(i, 1); continue; }
      const L0 = d.length, W0 = d.width, skew = d.skew;
      // Пустое поле (или 0) — значение шаблона.
      for (const k of OVER_KEYS) { const x = v[k]; if (k === 'name' || k === 'materialID') { if (x) d[k] = x; } else if (+x > 0) d[k] = +x; }
      if (v.edges) d.edges = { ...d.edges, ...v.edges };
      d.over = true;
      if (skew && d.length !== L0) d.skew = { l: Math.max(1, skew.l + d.length - L0), r: Math.max(1, skew.r + d.length - L0) }; // косой рез сдвигается вместе с длиной
      // 3D: размеры коробок меняются вслед за деталью (длина и ширина ищутся среди сторон коробки), лишние копии убираются.
      const ax = ['dx', 'dy', 'dz'];
      d.geo = (d.geo || []).slice(0, Math.max(0, Math.round(d.quantity))).map(g => {
        const b = { ...g }, used = new Set();
        const fit = (from, to) => { if (from === to) return; const a = ax.find(k => !used.has(k) && Math.abs(b[k] - from) < 1.5); if (a) { if (a === 'dx') b.x += (from - to) / 2; if (a === 'dy' && b.sk) b.sk = b.sk.map((v, i) => i < 2 ? v : Math.max(1, v + to - from)); b[a] = to; used.add(a); } };
        fit(L0, d.length); fit(W0, d.width); return b;
      });
    }
    return parts;
  }
  /** Детали изделия: из шаблона (пересчитываются) или введённые вручную. */
  /** Где деталь в изделии: из шаблона (geo) или из положения, заданного вручную (pos). */
  function partGeo(d, order) {
    if (d.geo && d.geo.length) return d.geo;
    const q = d.pos; if (!q) return [];
    if (d.slant) { // косая деталь: форма из шаблона, правка длины сдвигает верх, правка ширины меняет ширину
      const s = d.slant, flat = tilted(s), up = flat ? 0 : (+d.length || 0) - s.L, w = (+d.width || 0) - s.W, g = box(+q.x || 0, +q.y || 0, +q.z || 0, s.dx + (flat ? ((+d.length || 0) - s.L) * s.dx / s.L : q.o === 'f' ? w : 0), s.dy + up, s.dz + (q.o === 'f' ? 0 : w));
      return [{ ...g, sk: s.sk.map((v, i) => i < 2 ? v : Math.max(1, v + up)) }];
    }
    const t = thicknessOf(order, d.materialID, 16), L0 = +d.length || 0, W0 = +d.width || 0, [L, W] = q.r ? [W0, L0] : [L0, W0], x = +q.x || 0, y = +q.y || 0, z = +q.z || 0;
    if (q.o === 'h') return [box(x, y, z, L, t, W)];
    if (q.o === 'f') return [box(x, y, z, W, L, t)];
    return [box(x, y, z, t, L, W)];
  }
  /** Детали шаблона → ручные детали: у каждой своя позиция (pos) и свой id.
   *  Деталь из нескольких одинаковых (боковины, полки) делится на отдельные, чтобы каждую можно было двигать. */
  function manualize(parts) {
    const out = [];
    for (const d of parts) {
      const geo = d.geo && d.geo.length ? d.geo : null;
      if (!geo) { out.push({ ...d, id: uid() }); continue; }
      const per = Math.max(1, Math.round((+d.quantity || 1) / geo.length));
      geo.forEach((g, k) => {
        const m = Math.min(g.dx, g.dy, g.dz), o = tilted(g) ? 'h' : m === g.dx ? 'v' : m === g.dy ? 'h' : 'f';
        const [L, W] = o === 'v' ? [g.dy, g.dz] : o === 'h' ? [g.dx, g.dz] : [g.dy, g.dx];
        const same = (Math.abs(L - d.length) < 1 && Math.abs(W - d.width) < 1) || (Math.abs(L - d.width) < 1 && Math.abs(W - d.length) < 1);
        const q = { ...d, id: uid(), name: geo.length > 1 ? `${d.name} ${k + 1}` : d.name, quantity: per, pos: { o, x: Math.round(g.x), y: Math.round(g.y), z: Math.round(g.z) } };
        if (g.sk) { q.slant = { dx: g.dx, dy: g.dy, dz: g.dz, sk: g.sk, L: +d.length, W: +d.width }; delete q.geo; out.push(q); return; }
        // Длина и ширина детали остаются как в шаблоне (важно для направления текстуры), поворот в плоскости — pos.r.
        if (!same) { q.length = Math.round(L); q.width = Math.round(W); } else if (Math.abs(L - d.length) >= 1) q.pos.r = 1;
        if (d.inners) { q.boxHs = [d.boxHs[k]]; q.inners = [d.inners[k]]; }
        if (d.tiers) q.tiers = [d.tiers[k]];
        delete q.geo; out.push(q);
      });
    }
    return out;
  }
  function productParts(product, order) {
    return product.source === 'template' ? buildTemplate(product.params, order, product.id).parts : product.parts;
  }
  // ——— Выравнивание полок и стоек: по центру просвета и на равные части ———
  // Доска на виде спереди: o — 'h' (полка, дно) или 'v' (стойка, бок), move — можно ли её двигать.
  const SPREAD_MIN = 20;
  /** Новые места досок вдоль оси: у полки соседи сверху и снизу, у стойки слева и справа.
   *  mode: 'center' — одна доска посередине между соседями, 'equal' — весь ряд с равными просветами. */
  function spreadBoards(boards, target, mode, floor = 0) {
    const horiz = target.o === 'h', near = (a, b) => Math.abs(a - b) <= 2;
    const ax = q => horiz ? [q.y, q.dy] : [q.x, q.dx], cr = q => horiz ? [q.x, q.dx] : [q.y, q.dy], mid = q => ax(q)[0] + ax(q)[1] / 2;
    const [c0, cl] = cr(target), c1 = c0 + cl;
    const row = boards.filter(q => q === target || (q.o === target.o && q.move && near(cr(q)[0], c0) && near(cr(q)[1], cl)));
    const hits = (a, b) => a.x < b.x + b.dx - 1 && b.x < a.x + a.dx - 1 && a.y < b.y + b.dy - 1 && b.y < a.y + a.dy - 1;
    const walls = boards.filter(q => {
      if (row.includes(q)) return false;
      const [a, l] = cr(q);
      if (Math.min(a + l, c1) - Math.max(a, c0) <= 2) return false;
      if (q.o === target.o) return horiz || l >= cl - 2; // стойка ниже этой её не ограничивает, а едет вместе с секцией
      return horiz && a >= c0 - 1 && a + l <= c1 + 1 && !row.some(r => hits(r, q)); // стойка не на всю высоту внутри секции
    });
    const m = mid(target), others = mode === 'center' ? walls.concat(row.filter(q => q !== target)) : walls;
    const below = others.filter(q => mid(q) <= m), above = others.filter(q => mid(q) > m);
    if (!below.length || !above.length) return { reason: 'open' };
    let lo = Math.max(...below.map(q => ax(q)[0] + ax(q)[1])); const hi = Math.min(...above.map(q => ax(q)[0]));
    if (horiz && floor > lo && floor < hi) lo = floor;
    const run = mode === 'center' ? [target] : row.filter(q => mid(q) > Math.max(...below.map(mid)) && mid(q) < Math.min(...above.map(mid))).sort((a, b) => ax(a)[0] - ax(b)[0]);
    const gap = (hi - lo - run.reduce((a, q) => a + ax(q)[1], 0)) / (run.length + 1);
    if (gap < SPREAD_MIN) return { reason: 'tight', run };
    const to = new Map(); let at = lo;
    run.forEach(q => { at += gap; to.set(q, Math.round(at)); at += ax(q)[1]; });
    return { run, to, gap };
  }
  // Полка, на которую опирается стойка (или под которой она кончается), остаётся на месте.
  const holdsPost = (s, boards) => boards.some(q => q.o === 'v' && q.x + q.dx / 2 > s.x && q.x + q.dx / 2 < s.x + s.dx && (Math.abs(q.y - s.y - s.dy) <= 2 || Math.abs(q.y + q.dy - s.y) <= 2));
  const SHELF_NOT = /дно|крыш|планк|столеш|цокол|царг|ящик|короб|низ|верх/i, POST_NOT = /бок|ящик|короб/i;
  /** Что можно выровнять среди ручных деталей: 'h' — полка, 'v' — стойка, иначе ''. */
  const alignKind = d => !d.pos || inPantry(d) ? '' : d.pos.o === 'h' && !SHELF_NOT.test(d.name || '') ? 'h' : d.pos.o === 'v' && !POST_NOT.test(d.name || '') ? 'v' : '';
  const inPantryRoles = ['innerDrawer', 'doorRack'], inPantry = d => inPantryRoles.includes(d.role);
  function alignBoardsOf(product, order) {
    if (product.source !== 'template') {
      const boards = product.parts.flatMap((d, i) => d.pos && d.pos.o !== 'f' ? partGeo(d, order).map(g => ({ ...g, o: d.pos.o === 'h' ? 'h' : 'v', i, move: !!alignKind(d) })) : []);
      return { boards, floor: 0 };
    }
    const b = buildTemplate(product.params, order, product.id), ig = b.innerGeo;
    const fixed = b.parts.filter(d => ['side', 'top', 'bottom', 'rail'].includes(d.role)).flatMap(d => d.geo.map(g => ({ ...g, o: d.role === 'side' ? 'v' : 'h', i: -1, move: false })));
    return { b, floor: b.drawersTop, boards: fixed.concat(ig.partitions.map(g => ({ ...g, o: 'v', move: true })), ig.shelves.map(g => ({ ...g, o: 'h', move: true }))) };
  }
  // Стойки сдвинулись: полки, штанги и низкие стойки остаются в своих секциях.
  function movePosts(product, order, st, to) {
    const { boards } = st, now = q => to.has(q) ? to.get(q) : q.x, posts = boards.filter(q => q.o === 'v');
    if (product.source !== 'template') {
      for (const s of boards.filter(q => q.o === 'h')) {
        let l = 0, r = 0;
        for (const [q, x] of to) if (q.y < s.y + s.dy - 1 && s.y < q.y + q.dy - 1) {
          if (Math.abs(s.x - q.x - q.dx) <= 3) l = x - q.x;
          if (Math.abs(s.x + s.dx - q.x) <= 3) r = x - q.x;
        }
        if (l || r) { const d = product.parts[s.i], k = d.pos.r ? 'width' : 'length'; d.pos.x = Math.round(s.x + l); d[k] = Math.round((+d[k] || 0) + r - l); }
      }
      to.forEach((x, q) => { product.parts[q.i].pos.x = x; });
      return;
    }
    const inn = product.params.inner, W = st.b.W;
    const carry = (cx, y0, y1, taller) => {
      const near = posts.filter(q => q.y < y1 - 1 && q.y + q.dy > y0 + 1 && (!taller || q.dy > y1 - y0 + 1));
      const L = near.filter(q => q.x + q.dx / 2 < cx).sort((a, b) => b.x - a.x)[0], R = near.filter(q => q.x + q.dx / 2 > cx).sort((a, b) => a.x - b.x)[0];
      const a = L ? L.x + L.dx : 0, c = R ? R.x : W, a1 = L ? now(L) + L.dx : 0, c1 = R ? now(R) : W;
      return a === a1 && c === c1 ? cx : a1 + (cx - a) * (c1 - a1) / Math.max(1, c - a);
    };
    posts.filter(q => q.move && !to.has(q)).sort((a, b) => b.dy - a.dy).forEach(q => { const c = q.x + q.dx / 2, n = carry(c, q.y, q.y + q.dy, true); if (n !== c) to.set(q, Math.round(n - q.dx / 2)); });
    boards.filter(q => q.o === 'h' && q.move).forEach(q => { inn.shelves[q.i].x = Math.round(carry(q.x + q.dx / 2, q.y, q.y + q.dy)); });
    st.b.innerGeo.rods.forEach(q => { inn.rods[q.i].x = Math.round(carry(q.x + q.dx / 2, q.y, q.y + 20)); });
    to.forEach((x, q) => { inn.partitions[q.i].x = x; });
  }
  function moveShelves(product, st, to) {
    if (product.source !== 'template') { to.forEach((y, q) => { product.parts[q.i].pos.y = y; }); return; }
    const inn = product.params.inner, sh = st.boards.filter(q => q.o === 'h' && q.move);
    // Штанга под полкой (до 200 мм) держится за неё и едет вместе с ней.
    st.b.innerGeo.rods.forEach(r => {
      const c = r.x + r.dx / 2, up = sh.filter(q => q.x < c && q.x + q.dx > c && q.y > r.y).sort((a, b) => a.y - b.y)[0];
      if (up && to.has(up) && up.y - r.y <= 200) inn.rods[r.i].y = Math.round(r.y + to.get(up) - up.y);
    });
    to.forEach((y, q) => { inn.shelves[q.i].y = y; });
  }
  /** Выровнять полки (what 'h') или стойки ('v') изделия. index — выбранная полка или стойка; без неё «поровну» идёт по всем секциям.
   *  Возвращает { moved, total, reason }: reason — почему не вышло ('pick', 'none', 'open', 'tight', 'post'). */
  function alignBoards(product, order, what, mode, index = null) {
    const all = () => { const st = alignBoardsOf(product, order); return { st, list: st.boards.filter(q => q.o === what && q.i >= 0 && q.move) }; };
    const first = all().list, done = new Set(), res = { moved: 0, total: 0, reason: '' };
    if (!first.length) return { ...res, reason: 'none' };
    if (index == null && mode === 'center') { if (first.length > 1) return { ...res, reason: 'pick' }; index = first[0].i; }
    // Высокие стойки раньше низких: низкие делят уже готовые секции.
    const queue = index != null ? [+index] : first.slice().sort((a, b) => what === 'v' ? b.dy - a.dy : 0).map(q => q.i);
    for (const i of queue) {
      if (done.has(i)) continue; done.add(i);
      const { st, list } = all(), target = list.find(q => q.i === i);
      if (!target) { res.reason = 'none'; continue; }
      if (what === 'h') st.boards.forEach(q => { if (q.o === 'h' && q.move && holdsPost(q, st.boards)) q.move = false; });
      if (!target.move) { res.reason = 'post'; continue; }
      const r = spreadBoards(st.boards, target, mode, st.floor);
      (r.run || []).forEach(q => done.add(q.i));
      if (r.reason) { res.reason = r.reason; continue; }
      const to = new Map([...r.to].filter(([q, v]) => Math.abs(v - (what === 'h' ? q.y : q.x)) >= 0.5));
      res.total += r.run.length; res.moved += to.size;
      if (to.size) what === 'h' ? moveShelves(product, st, to) : movePosts(product, order, st, to);
    }
    return res;
  }
  function productHardware(product, order) {
    const base = product.source === 'template' ? buildTemplate(product.params, order, product.id).hardware : [];
    return base.concat(product.hardware || []);
  }

  // ——— Комнаты: один заказ на всю квартиру ———
  // Открытая комната лежит прямо в заказе (layout, products, survey, kitchen), остальные — в order.rooms под своим именем.
  // Материалы, цены, наценка, услуги и клиент общие, раскрой тоже общий. Без order.rooms заказ состоит из одной комнаты.
  const ROOM_KEYS = ['layout', 'products', 'survey', 'kitchen'];
  const roomData = r => ({ layout: r.layout, products: r.products || [], survey: r.survey, kitchen: r.kitchen || {} });
  /** Только открытая комната, без остальных. */
  const roomHere = order => order.rooms ? { ...order, rooms: undefined } : order;
  /** Комнаты как отдельные заказы: каждую можно нарисовать и посчитать теми же функциями. */
  function roomsOf(order) {
    if (!(order.rooms || []).length) return [order];
    return order.rooms.map(r => ({ ...order, ...(r.id === order.roomId ? {} : roomData(r)), rooms: undefined, room: { id: r.id, name: r.name } }));
  }
  const manyRooms = order => (order.rooms || []).length > 1;
  const allProducts = order => roomsOf(order).flatMap(r => r.products);
  /** Открыть другую комнату: текущая убирается в список, выбранная ложится в заказ. */
  function openRoom(order, id) {
    const to = (order.rooms || []).find(r => r.id === id), from = (order.rooms || []).find(r => r.id === order.roomId);
    if (!to || to === from) return false;
    if (from) ROOM_KEYS.forEach(k => { from[k] = order[k]; });
    Object.assign(order, roomData(to)); ROOM_KEYS.forEach(k => { delete to[k]; });
    order.roomId = id; return true;
  }
  const roomName = (order, name, id) => {
    const base = String(name || '').replace(/[:«»]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Комната', has = n => (order.rooms || []).some(r => r.id !== id && r.name.toLowerCase() === n.toLowerCase());
    let n = base; for (let i = 2; has(n); i++) n = `${base} ${i}`; return n;
  };
  /** Новая комната открывается сразу. Первый вызов даёт имя и той комнате, что уже была в заказе. */
  function addRoom(order, name, firstName) {
    if (!(order.rooms || []).length) { order.roomId = uid(); order.rooms = [{ id: order.roomId, name: 'Комната' }]; order.rooms[0].name = roomName(order, firstName, order.roomId); }
    const L = layoutOf(order), r = { id: uid(), name: roomName(order, name), layout: { ...DEFAULT_LAYOUT, wallHeight: L.wallHeight, upperDepth: L.upperDepth }, products: [], kitchen: {} };
    order.rooms.push(r); openRoom(order, r.id); return r.id;
  }
  /** Удаляет комнату вместе с мебелью. Когда остаётся одна, заказ снова обычный. */
  function dropRoom(order, id) {
    const i = (order.rooms || []).findIndex(r => r.id === id); if (i < 0 || order.rooms.length < 2) return false;
    if (order.roomId === id) openRoom(order, order.rooms[i ? i - 1 : 1].id);
    order.rooms = order.rooms.filter(r => r.id !== id);
    if (order.rooms.length === 1) { delete order.rooms; delete order.roomId; }
    return true;
  }
  /** Номера модулей на весь заказ: одни и те же на сборочных листах, этикетках и в файле Viyar. */
  const modNumbers = order => Object.fromEntries(allProducts(order).map((p, i) => [p.id, i + 1]));
  /** Код детали на весь заказ: у цоколя и планок свои номера в каждой комнате, поэтому к ним добавляется комната. */
  const partKey = (order, roomId, p) => p.productId || !manyRooms(order) ? p.id : `${roomId}-${p.id}`;
  /** Где деталь: в какой комнате и под каким кодом внутри неё. */
  function findPart(order, key) {
    for (const r of roomsOf(order)) { const p = allParts(r).find(x => x.id === key || partKey(order, r.room && r.room.id, x) === key); if (p) return { roomId: r.room && r.room.id, part: p }; }
    return null;
  }

  function allParts(order) {
    const one = o => productsParts(o).concat(plinthParts(o), stripParts(o), islandParts(o));
    if (!manyRooms(order)) return one(roomsOf(order)[0]);
    return roomsOf(order).flatMap(r => one(r).map(p => ({ ...p, id: partKey(order, r.room.id, p), name: `${r.room.name}, ${p.name}`, roomId: r.room.id })));
  }
  /** Планка у угла: закрывает зазор между фасадами первой стены и первым модулем второй. Материал и кромка — как у фасадов этого модуля.
   *  Отключается в «Стена и угол» (layout.noStrip), если мебельщик ставит свою. */
  function cornerStrips(order) {
    const L = layoutOf(order); if (!L.corner || L.noStrip) return [];
    return sceneRow(wallOrder(order, 2), { noRoom: true, noPoints: true, wallY: upperY(order) }).strips;
  }
  function stripParts(order) {
    return cornerStrips(order).map(({ front, b }, i) => {
      const nm = `Планка у угла, ${b.upper ? 'верх' : 'низ'}`;
      return { id: `strip-${i + 1}`, name: `Угол: ${nm}`, partName: nm, role: 'strip', length: b.dy, width: b.dx, quantity: 1, materialID: front.materialID, edges: { ...front.edges }, productId: null };
    });
  }
  // Где у первой стены кончаются фасады: столько места у угла уже закрыто. row — 'wallCabinet' или напольные.
  function frontEdge(order, upper) {
    const pr = order.products.find(p => +p.wall !== 2 && !onIsland(p) && (kindOf(p) === 'wallCabinet') === upper && !p.fromBazis && !isFree(p)); if (!pr) return 0;
    return Math.max(0, ...productParts(pr, order).flatMap(d => partGeo(d, order)).map(g => g.z + g.dz));
  }
  /** Цоколь тумб: доски под непрерывными рядами, как нарисовано в 3D. Длиннее листа — равными частями.
   *  Материал — layout.plinthMat: пусто — как корпус первой тумбы, id материала, 'ready' — готовый профиль по метрам (в kitchenLines). */
  function plinthMaterial(order) {
    const v = layoutOf(order).plinthMat; if (v === 'ready') return null;
    const has = id => order.materials.some(m => m.id === id);
    if (v && has(v)) return v;
    const b = order.products.find(needsPlinth), pr = b && (b.params || b.fromParams), body = pr && pr.bodyMaterialID;
    return has(body) ? body : (order.materials[0] || {}).id || null;
  }
  // В файле Базиса цоколь уже есть отдельным блоком.
  const needsPlinth = p => kindOf(p) === 'baseCabinet' && !p.fromBazis && !isUnder(p.params);
  /** Ряд тумб второй стены начинается с узкого зазора у угла (планка, чтобы открывались ящики): столешница и цоколь его накрывают. */
  const CORNER_GAP = 150;
  function closeCorner(runs, L) {
    // У обшитого острова столешница накрывает боковые панели.
    if (L.wallN === ISLAND && L.wrapT && runs.length) { runs[0].x0 -= L.wrapT; runs[runs.length - 1].x1 += L.wrapT; }
    if (L.wallN !== 2) return;
    const off = +L.offsetFloor || 0, right = L.start === 'right', at = right ? (+L.wallLength || 0) - off : off;
    for (const r of runs) { const d = right ? at - r.x1 : r.x0 - at; if (d > 0 && d <= CORNER_GAP) { if (right) r.x1 = at; else r.x0 = at; } }
  }
  function plinthRuns(order) {
    const L = layoutOf(order), h = +L.legs || 0; if (!(h > 0) || !order.products.some(needsPlinth)) return [];
    const ids = new Set(order.products.filter(needsPlinth).map(p => p.id)), walls = wallNs(order), out = [];
    for (const n of walls) {
      const o = wallOrder(order, n), runs = [];
      const mods = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }).modules.filter(m => ids.has(m.productId)).sort((a, b) => a.ox - b.ox);
      mods.forEach(m => { const r = runs[runs.length - 1]; if (r && Math.abs(r.x1 - m.ox) < 1) r.x1 = m.ox + m.W; else runs.push({ x0: m.ox, x1: m.ox + m.W }); });
      if (n !== ISLAND) closeCorner(runs, layoutOf(o));
      // В углу цоколь второй стены доходит до цоколя первой: он утоплен под тумбой на 60 мм и ещё 40 мм зазора.
      if (n === 2 && out.length) { const lo = layoutOf(o), off = +lo.offsetFloor || 0, WL = +lo.wallLength || 0;
        runs.forEach(r => { if (lo.start === 'right' ? Math.abs(r.x1 - (WL - off)) < 1 : Math.abs(r.x0 - off) < 1) r.x1 += 100; }); }
      runs.forEach(r => out.push({ wall: n, length: Math.round(r.x1 - r.x0), height: h }));
    }
    return out;
  }
  function plinthParts(order) {
    const mid = plinthMaterial(order); if (!mid) return [];
    const m = order.materials.find(x => x.id === mid), max = Math.max(100, (+m.sheetLength || 2800) - 2 * (+(order.cutting || {}).trim || 0));
    const b = order.products.find(needsPlinth), pr = (b && (b.params || b.fromParams)) || {};
    return plinthRuns(order).map((r, i) => {
      const n = Math.ceil(r.length / max), nm = 'Цоколь' + (r.wall === ISLAND ? ', остров' : r.wall ? `, стена ${r.wall}` : '') + (n > 1 ? ` (1/${n} длины)` : '');
      return { id: `plinth-${i + 1}`, name: `Тумбы: ${nm}`, partName: nm, role: 'plinth', length: Math.floor(r.length / n), width: r.height, quantity: n, materialID: mid, edges: edges(pr.bodyEdgeID || null), productId: null };
    });
  }
  function productsParts(order) {
    return order.products.flatMap(pr => productParts(pr, order).map(p => ({
      ...p, quantity: p.quantity * (pr.quantity || 1), name: `${pr.name}: ${p.name}`, productId: pr.id, partName: p.name
    })));
  }

  /** Длина косого верха двери или задней стенки. */
  const skewTop = d => Math.hypot(+d.width || 0, d.skew.r - d.skew.l);
  function edgeMeters(part) {
    const out = {}, k = part.skew; // у косой двери стороны разные, а верх длиннее ширины
    [[part.edges.l1, k ? k.l : part.length], [part.edges.l2, k ? k.r : part.length], [part.edges.w1, part.width], [part.edges.w2, k ? skewTop(part) : part.width]]
      .forEach(([b, mm]) => { if (b) out[b] = (out[b] || 0) + mm / 1000 * part.quantity; });
    return out;
  }

  // ——— Раскрой: гильотина (сквозные резы пилой) ———
  // Порядок деталей, выбор участка и линия первого реза. Первый способ из каждого списка — основной.
  const NEST_ORDER = [
    (a, b) => (b.length * b.width - a.length * a.width) || (Math.max(b.length, b.width) - Math.max(a.length, a.width)),
    (a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width) || Math.min(b.length, b.width) - Math.min(a.length, a.width),
    (a, b) => Math.min(b.length, b.width) - Math.min(a.length, a.width) || Math.max(b.length, b.width) - Math.max(a.length, a.width),
    (a, b) => (+b.length + +b.width) - (+a.length + +a.width) || b.length - a.length,
    (a, b) => b.width - a.width || b.length - a.length, (a, b) => b.length - a.length || b.width - a.width];
  const NEST_FIT = [(r, x, y) => Math.min(r.w - x, r.h - y), (r, x, y) => r.w * r.h - x * y, (r, x, y) => Math.max(r.w - x, r.h - y)];
  const NEST_CUT = [(r, x, y) => r.w - x < r.h - y, (r, x, y) => r.w - x >= r.h - y, (r, x, y) => (r.w - x) * y <= x * (r.h - y), (r, x, y) => (r.w - x) * y > x * (r.h - y)];

  /** Одна раскладка. pieces — уже по порядку, limit — больше стольких листов не интересно (вернёт null). */
  function packSheets(pieces, m, s, fit, cut, limit = Infinity) {
    const kerf = +s.kerf, trim = +s.trim, ux = m.sheetLength - 2 * trim, uy = m.sheetWidth - 2 * trim, free = [], sheets = [];
    for (const p of pieces) {
      const L = +p.length, W = +p.width, turn = !m.hasGrain && L !== W; let si = -1, ri = -1, rot = false, best = Infinity;
      for (let i = 0; i < free.length; i++) for (let j = 0; j < free[i].length; j++) {
        const r = free[i][j];
        if (L <= r.w && W <= r.h) { const v = fit(r, L, W); if (v < best) { best = v; si = i; ri = j; rot = false; } }
        if (turn && W <= r.w && L <= r.h) { const v = fit(r, W, L); if (v < best) { best = v; si = i; ri = j; rot = true; } }
      }
      if (si < 0) {
        if (sheets.length >= limit) return null;
        free.push([{ x: trim, y: trim, w: ux, h: uy }]); si = free.length - 1; ri = 0; rot = !(L <= ux && W <= uy);
        sheets.push({ materialID: m.id, sheetLength: +m.sheetLength, sheetWidth: +m.sheetWidth, placements: [] });
      }
      const sx = rot ? W : L, sy = rot ? L : W, r = free[si].splice(ri, 1)[0];
      sheets[si].placements.push({ partID: p.id, name: p.name, x: r.x, y: r.y, sizeX: sx, sizeY: sy, rotated: rot });
      free[si].push(...split(r, sx, sy, kerf, cut(r, sx, sy)));
    }
    return sheets;
  }
  // Найденный способ для того же набора деталей: смета считается при каждой правке, заново перебирать не нужно.
  const nestMemo = new Map();
  /** Раскрой материала. Сначала основной способ; если листов больше, чем требует площадь, перебираются другие порядки
   *  и линии реза. Другой раскрой берётся, только когда он экономит лист: цена от перебора может лишь снизиться. */
  function layoutMaterial(parts, m, s) {
    const trim = +s.trim, ux = m.sheetLength - 2 * trim, uy = m.sheetWidth - 2 * trim, all = [], unplaced = new Map();
    parts.forEach(p => { if (p.quantity > 0 && p.length > 0 && p.width > 0) { if (p.length <= ux && p.width <= uy || !m.hasGrain && p.width <= ux && p.length <= uy) for (let i = 0; i < p.quantity; i++) all.push(p); else unplaced.set(p.id, p); } });
    all.sort((a, b) => NEST_ORDER[0](a, b) || b.length - a.length); // раскрой не зависит от того, в каком порядке детали лежат в заказе
    const run = ([o, f, c, seed], limit) => packSheets(nestOrder(all, o, seed), m, s, NEST_FIT[f], NEST_CUT[c], limit);
    const area = all.reduce((a, p) => a + p.length * p.width, 0), need = Math.ceil(area / (ux * uy) - 1e-9), base = run([0, 0, 0, 0]);
    let sheets = base;
    if (base.length > Math.max(1, need)) {
      const key = [m.sheetLength, m.sheetWidth, !!m.hasGrain, s.kerf, s.trim, ...all.map(p => `${p.length}x${p.width}`)].join('|');
      let way = nestMemo.get(key);
      if (way === undefined) {
        way = null; let n = base.length; const tries = Math.min(NEST_MAX, Math.ceil(NEST_WORK / (all.length * Math.max(4, base.length))));
        for (let i = 1; i < tries && n > need; i++) {
          const w = i < 72 ? [i % 6, (i / 6 | 0) % 3, i / 18 | 0, 0] : [i % 6, i % 3, i % 4, i], r = run(w, n - 1);
          if (r) { way = w; n = r.length; }
        }
        if (nestMemo.size > 200) nestMemo.delete(nestMemo.keys().next().value);
        nestMemo.set(key, way);
      }
      if (way) sheets = run(way);
    }
    return { sheets, unplaced: [...unplaced.values()] };
  }
  /** Сколько листов даёт один основной способ, без перебора. */
  const nestBase = (parts, m, s) => packSheets(nestOrder(parts.flatMap(p => Array(p.quantity).fill(p)).sort((a, b) => NEST_ORDER[0](a, b) || b.length - a.length), 0, 0), m, s, NEST_FIT[0], NEST_CUT[0]).length;
  const NEST_MAX = 150, NEST_WORK = 200000;
  // seed — небольшая перестановка соседей: размер детали умножается на случайное число от 0,75 до 1,25. Одинаковый seed даёт одинаковый раскрой.
  function nestOrder(pieces, o, seed) {
    if (!seed) return [...pieces].sort(NEST_ORDER[o]);
    let q = seed * 7919 % 2147483647; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647, by = new Map();
    const key = p => `${p.length}x${p.width}`;
    pieces.forEach(p => { if (!by.has(key(p))) by.set(key(p), 0.75 + rnd() / 2); });
    return pieces.map(p => ({ p, length: p.length * by.get(key(p)), width: p.width * by.get(key(p)) })).sort(NEST_ORDER[o]).map(x => x.p);
  }

  function split(r, sx, sy, kerf, across) {
    const rx = r.w - sx - kerf, ry = r.h - sy - kerf, out = [];
    if (across) {
      if (rx > 0) out.push({ x: r.x + sx + kerf, y: r.y, w: rx, h: sy });
      if (ry > 0) out.push({ x: r.x, y: r.y + sy + kerf, w: r.w, h: ry });
    } else {
      if (rx > 0) out.push({ x: r.x + sx + kerf, y: r.y, w: rx, h: r.h });
      if (ry > 0) out.push({ x: r.x, y: r.y + sy + kerf, w: sx, h: ry });
    }
    return out;
  }

  function optimize(parts, materials, settings) {
    const sheets = [], unplaced = [];
    for (const m of materials) {
      const group = parts.filter(p => p.materialID === m.id);
      if (!group.length) continue;
      const r = layoutMaterial(group, m, settings);
      sheets.push(...r.sheets); unplaced.push(...r.unplaced);
    }
    const known = new Set(materials.map(m => m.id));
    return { sheets, unplaced, missingMaterial: parts.filter(p => !known.has(p.materialID)) };
  }

  const used = s => s.placements.reduce((a, p) => a + p.sizeX * p.sizeY, 0);

  /** Погонные метры: длина ряда по всем стенам, как считают кухни и шкафы в цене за метр. */
  function runMeters(order) {
    if (order.rooms) return roomsOf(order).reduce((a, r) => a + runMeters(r), 0);
    return wallOrders(order).reduce((a, w) => { const sc = sceneRow(w, { noRoom: true, noPoints: true }); return a + Math.max(sc.floorWidth, sc.upperWidth) / 1000; }, 0);
  }
  /** Цена для клиента. Три способа: наценка на себестоимость, цена погонного метра, закупка × число.
   *  У метра и числа в цену входит всё, кроме монтажа: он прибавляется отдельно. Пока цифра не вписана, цена идёт по наценке (gap — чего не хватает).
   *  goods — во сколько раз цена изделий больше их себестоимости, labor — монтаж в цене клиента. */
  const PRICE_MODES = { markup: 'Наценка', meter: 'За метр', factor: 'Материал × число' };
  function priceBy(order, { costPrice, buyCost, laborCost }) {
    const q = order.price || {}, want = PRICE_MODES[q.mode] ? q.mode : 'markup', v = +q[want] || 0, k = 1 + (+order.markupPercent || 0) / 100;
    const meters = want === 'meter' ? runMeters(order) : 0, mode = want !== 'markup' && v > 0 && (want !== 'meter' || meters > 0) ? want : 'markup';
    const gap = mode === want ? '' : want === 'meter' ? 'цена погонного метра' : 'число для умножения';
    if (mode === 'markup') return { want, mode, gap, meters, sum: costPrice * k, goods: k, labor: laborCost * k };
    // Комплектация дороже или дешевле основной на разницу закупки с наценкой: метров в них поровну.
    const tier = mode === 'meter' && order.tierBase != null ? (costPrice - order.tierBase) * k : 0;
    const goods = Math.max(0, (mode === 'meter' ? v * meters + tier : buyCost * v)), own = costPrice - laborCost;
    return { want, mode, gap, meters, sum: goods + laborCost, goods: own > 0 ? goods / own : 1, labor: laborCost };
  }

  /** Смета: материалы, кромка, фурнитура, работа, наценка, итог. */
  function estimate(order) {
    const parts = allParts(order);
    const cut = optimize(parts, order.materials, order.cutting);
    const materials = order.materials.map(m => {
      const sh = cut.sheets.filter(s => s.materialID === m.id);
      if (!sh.length) return null;
      const area = sh.reduce((a, s) => a + s.sheetLength * s.sheetWidth, 0);
      return { material: m, sheets: sh.length, wastePercent: (1 - sh.reduce((a, s) => a + used(s), 0) / area) * 100, cost: sh.length * m.pricePerSheet };
    }).filter(Boolean);

    const meters = {};
    parts.forEach(p => Object.entries(edgeMeters(p)).forEach(([k, v]) => { meters[k] = (meters[k] || 0) + v; }));
    const edgesOut = order.edgeBands.map(b => {
      const m = meters[b.id];
      if (!m) return null;
      const mm = Math.ceil(m * (1 + +order.cutting.edgeAllowance) * 10 - 1e-9) / 10;
      return { edgeBand: b, meters: mm, cost: mm * b.pricePerMeter };
    }).filter(Boolean);

    const hwMap = new Map();
    const rooms = roomsOf(order);
    rooms.forEach(o => o.products.forEach(pr => productHardware(pr, o).forEach(h => {
      const price = +h.unitPrice > 0 ? +h.unitPrice : +(order.hardwarePrices[h.kind] || 0); // 0 или пусто — цена из прайса по виду
      const key = h.name + '|' + price;
      if (!hwMap.has(key)) hwMap.set(key, { name: h.name, kind: h.kind, quantity: 0, unitPrice: price });
      hwMap.get(key).quantity += h.quantity * (pr.quantity || 1);
    })));
    // Блок питания общий на комнату: один на каждые 5 м ленты.
    const psu = rooms.reduce((a, o) => a + Math.ceil(o.products.reduce((m, pr) => m + productHardware(pr, o).filter(h => h.kind === 'led').reduce((q, h) => q + h.quantity, 0) * (pr.quantity || 1), 0) / SLATS.psu - 1e-9), 0);
    if (psu > 0) hwMap.set('ledPower', { name: HW.ledPower, kind: 'ledPower', quantity: psu, unitPrice: +(order.hardwarePrices || {}).ledPower || 0 });
    const hardware = [...hwMap.values()].map(h => ({ ...h, cost: h.quantity * h.unitPrice }));

    const sum = (a) => a.reduce((s, x) => s + x.cost, 0);
    const materialsCost = sum(materials), edgesCost = sum(edgesOut), hardwareCost = sum(hardware);
    const laborCost = +order.laborCost || 0;
    const services = serviceLines(order, {
      sheets: materials.reduce((a, m) => a + m.sheets, 0), cutM: cutMeters(cut) + parts.reduce((a, p) => a + (p.skew ? skewTop(p) * p.quantity / 1000 : 0), 0),
      edgeM: edgesOut.reduce((a, x) => a + x.meters, 0), parts: parts.reduce((a, p) => a + p.quantity, 0),
      modules: allProducts(order).reduce((a, p) => a + (isFree(p) ? 0 : +p.quantity || 1), 0)
    });
    const servicesCost = sum(services);
    const kitchen = kitchenLines(order), kitchenCost = sum(kitchen);
    // Скидка мебельщика у поставщика: уменьшает закупку плит, кромки и фурнитуры.
    const discountPercent = Math.min(100, Math.max(0, +order.discountPercent || 0));
    const discountAmount = (materialsCost + edgesCost + hardwareCost) * discountPercent / 100;
    const costPrice = materialsCost + edgesCost + hardwareCost - discountAmount + kitchenCost + servicesCost + laborCost;
    const buyCost = materialsCost + edgesCost + hardwareCost - discountAmount + kitchenCost, price = priceBy(order, { costPrice, buyCost, laborCost }), markupAmount = price.sum - costPrice, appliances = applSales(order), appliancesCost = sum(appliances);
    const warnings = [
      ...cut.missingMaterial.map(p => `Нет материала для детали «${p.name}»`),
      ...cut.unplaced.map(p => `Деталь «${p.name}» ${p.length}×${p.width} не помещается на лист`),
      ...hardware.filter(h => !h.unitPrice).map(h => `Не указана цена: ${h.name}`),
      ...kitchen.filter(k => !k.off && !k.unitPrice).map(k => `Не указана цена: ${k.name}`),
      ...appliances.filter(a => !a.price).map(a => `Не указана цена: ${a.name}`)
    ];
    return { cutting: cut, parts, materials, edges: edgesOut, hardware, materialsCost, edgesCost, hardwareCost,
      kitchen, kitchenCost, services, servicesCost, laborCost, discountPercent, discountAmount, costPrice, buyCost, price, markupAmount, appliances, appliancesCost, total: Math.round(price.sum + appliancesCost), warnings };
  }

  /** Столешница, фартук, мойка и смеситель: то, что нарисовано над тумбами, должно быть и в цене.
   *  Количество берётся из 3D (или своё: order.kitchen[k].qty), цена — order.kitchenPrices[k].
   *  off — «у клиента своё»: в цену не входит, и КП говорит об этом прямо. */
  const KITCHEN = { countertop: { name: 'Столешница', unit: 'м' }, apron: { name: 'Фартук', unit: 'м' }, sink: { name: 'Мойка', unit: 'шт.' }, tap: { name: 'Смеситель', unit: 'шт.' }, plinth: { name: 'Цоколь готовый', unit: 'м' }, grille: { name: 'Решётка над батареей', unit: 'шт.' } };
  const topSize = (w, d, t, q) => `${Math.round(w)} × ${Math.round(d)} × ${Math.round(t * 10) / 10} мм${q && q.dec ? ', ' + q.dec : ''}`;
  function kitchenLines(order) {
    if (manyRooms(order)) return mergeKitchen(roomsOf(order));
    if (order.rooms) order = roomsOf(order)[0];
    const L = layoutOf(order); if (!order.products.length) return [];
    const auto = { countertop: 0, apron: 0, sink: 0, tap: 0, grille: 0, plinth: L.plinthMat === 'ready' ? plinthRuns(order).reduce((a, r) => a + r.length, 0) / 1000 : 0 };
    const pieces = { countertop: [], apron: [], plinth: auto.plinth ? plinthRuns(order).map(r => Math.round(r.length)) : [] }, sizes = [];
    if (!L.noTop || (L.tops || []).some(t => t.own)) for (const o of wallOrders(order)) {
      // Над батареей в столешнице решётка, иначе тепло остаётся в тумбах.
      const rads = wallOpenings(o, 'rad'); if (rads.length) { const s = wallScene(o, order); auto.grille += rads.filter(q => s.tops.some(t => !t.off && Math.min(t.x + t.w, q.x + q.w) - Math.max(t.x, q.x) > 1)).length; }
      sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }).decor.forEach(b => {
        if (b.role === 'countertop' || b.role === 'apron') { auto[b.role] += b.dx / 1000; pieces[b.role].push(Math.round(b.dx)); }
        if (b.role === 'countertop') sizes.push(topSize(b.dx, b.dz, b.dy, (L.tops || []).find(t => t.id === b.partId)));
        if (b.role === 'sink') { auto.sink++; auto.tap++; }
      });
    }
    return Object.entries(KITCHEN).filter(([k]) => auto[k] > 0).map(([k, d]) => {
      const st = (order.kitchen || {})[k] || {}, a = Math.round(auto[k] * 100) / 100, quantity = +st.qty > 0 ? +st.qty : a;
      const unitPrice = +(order.kitchenPrices || {})[k] || 0, off = !!st.off;
      return { key: k, name: d.name, unit: d.unit, auto: a, quantity, unitPrice, off, pieces: pieces[k] || [], ...(k === 'countertop' ? { sizes } : {}), cost: off ? 0 : quantity * unitPrice };
    });
  }

  // Несколько комнат: одинаковые позиции складываются. Если в одной комнате мойка своя, а в другой наша, это две строки.
  function mergeKitchen(rooms) {
    const out = [], all = rooms.flatMap(o => kitchenLines(o).map(k => ({ ...k, room: o.room.name })));
    Object.keys(KITCHEN).forEach(key => [false, true].forEach(off => {
      const ks = all.filter(k => k.key === key && k.off === off); if (!ks.length) return;
      const sum = f => Math.round(ks.reduce((a, k) => a + k[f], 0) * 100) / 100, mixed = off && all.some(k => k.key === key && !k.off);
      out.push({ ...ks[0], name: mixed ? `${ks[0].name} (${ks.map(k => k.room).join(', ')})` : ks[0].name, auto: sum('auto'), quantity: sum('quantity'), pieces: ks.flatMap(k => k.pieces), ...(ks[0].sizes ? { sizes: ks.flatMap(k => k.sizes) } : {}), cost: ks.reduce((a, k) => a + k.cost, 0) });
    }));
    return out;
  }

  /** Список закупки: что купить на заказ и что уже куплено.
   *  Метры округляются вверх до целых, штанга до 0,1 м, штуки до целых. order.bought[ключ] — сколько уже куплено:
   *  если заказ вырос, позиция снова открыта и показывает, сколько докупить. */
  function purchaseList(order, est = estimate(order)) {
    const bought = order.bought || {}, off = 1 - est.discountPercent / 100, r = v => Math.round(v * 100) / 100;
    const up = (v, step = 1) => r(Math.ceil(r(v) / step - 1e-9) * step);
    const cuts = a => { const m = new Map(); a.forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((x, y) => y[0] - x[0]).map(([v, n]) => n > 1 ? `${v} мм × ${n}` : `${v} мм`).join(', '); };
    const sizes = a => { const m = new Map(); a.forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].map(([v, n]) => n > 1 ? `${v} (${n} шт.)` : v).join('; '); };
    const item = (key, name, qty, unit, price, note, k = 1) => {
      const have = Math.min(qty, +bought[key] || 0);
      return { key, name, qty, unit, note, price, have, left: r(qty - have), done: have >= qty, cost: qty * price * k };
    };
    const rods = allProducts(order).flatMap(p => p.source !== 'template' ? [] : buildTemplate(p.params, order, p.id).extras.filter(x => x.role === 'rod')
      .flatMap(x => Array(+p.quantity || 1).fill(Math.round(x.dx))));
    const pieces = {}; roomsOf(order).forEach(o => o.products.forEach(p => productHardware(p, o).forEach(h => { if (h.pieces) (pieces[h.name] ||= []).push(...Array(+p.quantity || 1).fill(h.pieces).flat()); })));
    const hw = new Map();
    est.hardware.forEach(h => { const x = hw.get(h.name) || { name: h.name, kind: h.kind, quantity: 0, cost: 0, free: false }; x.quantity += h.quantity; x.cost += h.cost; x.free = x.free || !h.unitPrice; hw.set(h.name, x); });
    const kit = est.kitchen.filter(k => !k.off && k.quantity > 0);
    const groups = [
      { key: 'mat', title: 'Листовые материалы', items: est.materials.map(m => item('m:' + m.material.id, m.material.name, m.sheets, 'л.', +m.material.pricePerSheet || 0, `${m.material.sheetLength} × ${m.material.sheetWidth} мм`, off)) },
      { key: 'edge', title: 'Кромка', items: est.edges.map(x => item('e:' + x.edgeBand.id, x.edgeBand.name, up(x.meters), 'м', +x.edgeBand.pricePerMeter || 0, '', off)) },
      { key: 'hw', title: 'Фурнитура', items: [...hw.values()].filter(h => h.quantity > 0).map(h => {
        const rod = METRIC.has(h.kind), price = h.free ? 0 : h.cost / h.quantity;
        // Дробное количество бывает только у того, что меряют метрами (штанга, профиль из Базиса).
        const whole = Math.abs(h.quantity - Math.round(h.quantity)) < 1e-6;
        return item('h:' + h.name, h.name.replace(/, п\. м\.$/, ''), rod ? up(h.quantity, 0.1) : whole ? Math.round(h.quantity) : r(h.quantity), rod ? 'м' : whole ? 'шт.' : '', price, rod ? cuts(h.kind === 'rod' ? rods : pieces[h.name] || []) : '', off);
      }) },
      { key: 'kit', title: 'Столешница и мойка', items: kit.map(k => item('k:' + k.key, k.name, k.unit === 'м' ? up(k.quantity, 0.1) : up(k.quantity), k.unit, k.unitPrice, k.quantity !== k.auto ? '' : k.sizes ? sizes(k.sizes) : cuts(k.pieces))) }
    ].filter(g => g.items.length);
    const items = groups.flatMap(g => g.items);
    const client = [...est.kitchen.filter(k => k.off).map(k => k.name), ...new Set(applianceList(order).filter(q => !q.priced).map(q => q.name))];
    return { groups, items, client, open: items.filter(x => !x.done).length, gaps: items.filter(x => !x.price).length,
      total: items.reduce((a, x) => a + x.cost, 0), rest: items.reduce((a, x) => a + (x.qty ? x.cost * x.left / x.qty : 0), 0),
      missing: [...est.cutting.missingMaterial, ...est.cutting.unplaced].map(p => p.name) };
  }

  /** Общая 3D-сцена заказа: изделия стоят в ряд у стены, верхние модули на высоте 1450 мм.
   *  items — детали (их можно выбрать), decor — столешница, цоколь, ручки, мойка, пол и стена, dims — размеры. */
  const DEFAULT_LAYOUT = { wallLength: 3000, start: 'left', legs: 100, countertop: 38, upperGap: 650, wallHeight: 2700, baseHeight: 720, baseDepth: 560, upperHeight: 720, upperDepth: 300, corner: false, wall2Length: 2000 };
  const layoutOf = order => ({ ...DEFAULT_LAYOUT, ...(order.layout || {}) });
  const kindOf = pr => pr.source === 'template' ? pr.params.kind : ((pr.fromParams || {}).kind || pr.kind);

  /** Тумба со своей крышкой: столешница на неё не кладётся. */
  const hasLid = pr => pr.source === 'template' && pr.params.kind === 'baseCabinet' && !!pr.params.lid && !applOf(pr);
  /** Тумба, которой нужен верх: столешницы в комнате нет, своей крышки тоже. Под мойку и варочную верх даёт столешница. */
  const wantsLid = pr => pr.source === 'template' && pr.params.kind === 'baseCabinet' && !applOf(pr) && !pr.params.sink && !pr.params.hob && !pr.params.lid;
  /** Высота низа верхних модулей от пола: цоколь + самая высокая тумба + столешница + зазор. */
  function upperY(order) {
    const L = layoutOf(order);
    const baseH = Math.max(0, ...order.products.filter(p => kindOf(p) === 'baseCabinet' && p.params && !onIsland(p)).map(p => +p.params.height || 0));
    return +L.legs + (baseH || 720) + (L.noTop ? 0 : +L.countertop) + +L.upperGap;
  }

  // ——— План комнаты: окна, батареи, остров ———
  // layout.openings: { id, kind: 'window' | 'rad', wall, x — левый край от левого угла, y — низ от пола (у окна это подоконник), w, h, d — вылет батареи, gap — отступ верхних от окна }.
  // Остров — модули с wall: 3 и layout.island: { x, y — левый верхний угол на плане, turn — 0…3, bar, over — свес, wrap — обшивка }.
  const OPENINGS = { window: { name: 'Окно', w: 1200, h: 1400, y: 900, gap: 60, d: 0 }, rad: { name: 'Батарея', w: 1000, h: 500, y: 120, gap: 0, d: 100 } };
  const RAD_AIR = 50;
  const openingOf = q => { const k = OPENINGS[q.kind] || OPENINGS.window, v = (n, min = 1) => q[n] == null || q[n] === '' || !(+q[n] >= min) ? k[n] : +q[n];
    return { ...q, kind: OPENINGS[q.kind] ? q.kind : 'window', kindName: k.name, wall: +q.wall === 2 ? 2 : 1, x: +q.x || 0, y: v('y', 0), w: v('w'), h: v('h'), d: v('d'), gap: v('gap', 0) }; };
  /** Окна и батареи этой стены. У острова стены нет. */
  function wallOpenings(order, kind) {
    const L = layoutOf(order), wn = L.wallN || 1; if (wn === 3) return [];
    return (L.openings || []).filter(q => q && (!L.corner && !L.wallN && +q.wall === 2 ? false : (+q.wall === 2 ? 2 : 1) === wn) && (!kind || q.kind === kind)).map(openingOf);
  }
  /** Куда встанет верхний модуль: если на пути окно, он переходит на другую сторону. cursor — от стартовой стены. */
  function skipWindows(wins, right, WL, cursor, W, y0, y1) {
    const iv = wins.filter(w => w.y < y1 - 1 && w.y + w.h > y0 + 1).map(w => right ? [WL - w.x - w.w - w.gap, WL - w.x + w.gap] : [w.x - w.gap, w.x + w.w + w.gap]).sort((a, b) => a[0] - b[0]);
    for (const [a, b] of iv) if (cursor < b - 0.5 && cursor + W > a + 0.5) cursor = b;
    return cursor;
  }
  const ISLAND = 3, onIsland = p => +p.wall === ISLAND;
  /** На остров не ставятся верхние, рейки и шкаф под скос: им нужна стена. */
  const canIsland = p => kindOf(p) !== 'wallCabinet' && !isSlats(p.params) && !isSlope(p.params);
  const hasIsland = order => layoutOf(order).wallN !== ISLAND && order.products.some(onIsland);
  /** Номер стены модуля: 1, 2 или 3 — остров. */
  const wallOf = (order, p) => onIsland(p) ? ISLAND : layoutOf(order).corner && +p.wall === 2 ? 2 : 1;
  const roomWalls = order => layoutOf(order).corner ? [1, 2] : [0];
  /** Все ряды комнаты: стены и остров. 0 — стена одна. */
  const wallNs = order => roomWalls(order).concat(hasIsland(order) ? [ISLAND] : []);
  const wallOrders = order => wallNs(order).map(n => wallOrder(order, n));
  const islandOf = order => ({ x: 0, y: 0, turn: 0, bar: true, wrap: true, ...(layoutOf(order).island || {}) });
  const BAR_OVER = 300, SEAT_W = 600;
  const islandOver = I => I.bar ? posOr(I.over, BAR_OVER) : 0;
  /** Обшивка острова: спинка и две боковины из материала фасадов. Координаты — вдоль ряда, z от задней стенки. */
  function islandPanels(order, mods) {
    if (!islandOf(order).wrap) return [];
    const low = mods.filter(m => m.kind === 'baseCabinet'), p = order.products.find(q => q.source === 'template' && q.params.kind === 'baseCabinet' && q.params.facadeMaterialID); if (!low.length || !p) return [];
    const m = order.materials.find(x => x.id === p.params.facadeMaterialID); if (!m) return [];
    const t = thicknessOf(order, m.id, 18), x0 = Math.min(...low.map(c => c.ox)), x1 = Math.max(...low.map(c => c.ox + c.W)), H = Math.max(...low.map(c => c.oy + c.H)), D = Math.max(...low.map(c => c.D)), z0 = -4 - t, W = x1 - x0;
    const max = Math.max(100, (+m.sheetLength || 2800) - 2 * (+(order.cutting || {}).trim || 0)), n = Math.max(1, Math.ceil(W / max)), w = Math.floor(W / n);
    const mk = (id, name, b, length, width, quantity = 1) => ({ id, name, length: Math.round(length), width: Math.round(width), quantity, materialID: m.id, edges: allEdges(p.params.facadeEdgeID || null), color: m.color || '#cccccc', b });
    return [mk('isl-back', 'Спинка острова' + (n > 1 ? ` (1/${n} длины)` : ''), Array.from({ length: n }, (_, i) => box(x0 + i * w, 0, z0, w, H, t)), w, H, n),
      mk('isl-side', 'Боковина острова', [box(x0 - t, 0, z0, t, H, D + t - z0), box(x1, 0, z0, t, H, D + t - z0)], H, D + t - z0, 2)];
  }
  function islandParts(order) {
    if (!hasIsland(order)) return [];
    const o = wallOrder(order, ISLAND);
    return islandPanels(o, wallScene(o, order).modules).map(({ b, color, ...d }) => ({ ...d, name: `Остров: ${d.name}`, partName: d.name, role: 'strip', productId: null }));
  }
  /** Место острова на плане и перевод его ряда в координаты комнаты. */
  function islandPlace(order) {
    if (!hasIsland(order)) return null;
    const I = islandOf(order), s = wallScene(wallOrder(order, ISLAND), order), all = s.items.concat(s.decor.filter(b => b.role !== 'shadow' && b.role !== 'handle'));
    if (!all.length) return null;
    const lo = k => Math.min(...all.map(b => b[k])), hi = k => Math.max(...all.map(b => b[k] + b['d' + k])), x0 = lo('x'), z0 = lo('z'), W = hi('x') - x0, D = hi('z') - z0;
    const turn = ((+I.turn || 0) % 4 + 4) % 4, X = +I.x || 0, Y = +I.y || 0, side = turn % 2 === 1;
    const at = b => { const x = b.x - x0, z = b.z - z0, dx = b.dx || 0, dz = b.dz || 0;
      return turn === 0 ? { x: X + W - x - dx, z: Y + D - z - dz } : turn === 1 ? { x: X + z, z: Y + W - x - dx } : turn === 2 ? { x: X + x, z: Y + z } : { x: X + D - z - dz, z: Y + x }; };
    const AX = side ? { x: 'z', z: 'x', y: 'y' } : { x: 'x', y: 'y', z: 'z' };
    return { I, turn, scene: s, x: X, y: Y, w: side ? D : W, d: side ? W : D, len: W, dep: D,
      box: b => ({ ...b, ...at(b), ...(side ? { dx: b.dz, dz: b.dx } : {}), wall: ISLAND }), hole: h => ({ ...h, ...at(h), ax: AX[h.ax] }) };
  }
  /** Что стоит на полу у стен, в координатах плана (x вправо, y от стены 1). */
  function floorRects(order) {
    const L = layoutOf(order), WL = +L.wallLength || 3000, WL2 = +L.wall2Length || 2000, left = L.start !== 'right', out = [];
    for (const n of roomWalls(order)) {
      const o = wallOrder(order, n); if (!o.products.length) continue;
      const s = wallScene(o, order), put = (a, b, d, q) => { const r = n !== 2 ? { x0: a, x1: b, y0: 0, y1: d } : left ? { x0: 0, x1: d, y0: WL2 - b, y1: WL2 - a } : { x0: WL - d, x1: WL, y0: a, y1: b }; out.push({ ...r, wall: n || 1, ...q }); };
      s.modules.forEach(m => { const p = order.products.find(q => q.id === m.productId) || {}; put(m.ox, m.ox + m.W, m.kind === 'wallCabinet' ? (m.oz || 0) + m.D + 18 : Math.max(m.td || 0, m.D + 18), { name: p.name || 'Модуль', productId: m.productId, up: m.kind === 'wallCabinet' && !m.on, low: m.kind === 'baseCabinet' }); });
      s.tops.filter(t => t.own && !t.off).forEach(t => put(t.x, t.x + t.w, t.d, { name: 'столешница', low: true, top: true }));
    }
    return out;
  }
  const passOf = order => ({ walk: posOr((order.pass || {}).walk, 900), seat: posOr((order.pass || {}).seat, 1100) });
  /** Глубина комнаты от стены 1. 0 — не вписана. */
  const roomDepth = order => { const L = layoutOf(order); return +L.roomDepth > 0 ? +L.roomDepth : L.corner ? +L.wall2Length || 0 : 0; };
  const BACK_SIDE = ['down', 'left', 'up', 'right']; // где у острова спинка и стулья при повороте 0…3
  function gapsAt(order, r, turn, seats, rects) {
    const L = layoutOf(order), WL = +L.wallLength || 3000, RD = roomDepth(order), P = passOf(order), over = (a, b, c, d) => Math.min(b, d) - Math.max(a, c) > 1, x1 = r.x + r.w, y1 = r.y + r.d;
    const near = (side, wall, list, dist) => { let v = wall, to = null; for (const q of list) { const g = dist(q); if (v == null || g < v) { v = g; to = q; } }
      const seat = seats > 0 && BACK_SIDE[turn] === side; return { side, v: v == null ? null : Math.round(v), to, seat, need: seat ? P.seat : P.walk }; };
    // Сосед с той стороны, где его дальний край: если остров на него наехал, расстояние выйдет отрицательным.
    const v = rects.filter(q => over(q.x0, q.x1, r.x, x1)), h = rects.filter(q => over(q.y0, q.y1, r.y, y1)), cx = (r.x + x1) / 2, cy = (r.y + y1) / 2;
    return [near('up', r.y, v.filter(q => (q.y0 + q.y1) / 2 < cy), q => r.y - q.y1), near('left', r.x, h.filter(q => (q.x0 + q.x1) / 2 < cx), q => r.x - q.x1),
      near('right', WL - x1, h.filter(q => (q.x0 + q.x1) / 2 >= cx), q => q.x0 - x1), near('down', RD ? RD - y1 : null, v.filter(q => (q.y0 + q.y1) / 2 >= cy), q => q.y0 - y1)];
  }
  const GAP_RU = { up: 'спереди', left: 'слева', right: 'справа', down: 'сзади' };
  const gapName = g => (g.seat ? 'За стульями' : g.to ? (g.to.low ? (g.to.wall === 2 ? 'До тумб на стене 2' : 'До тумб') : `До «${g.to.name}»`) : { up: 'До стены 1', left: 'Слева до стены', right: 'Справа до стены', down: 'Сзади до стены' }[g.side]);
  /** Остров на плане: место, проходы вокруг и сколько человек сядет. Вплотную к стене или мебели (до 5 мм) — полуостров, это не ошибка. */
  function islandInfo(order) {
    const A = islandPlace(order); if (!A) return null;
    const bar = islandOver(A.I), seats = bar ? Math.floor((A.len + 1) / SEAT_W) : 0, rects = floorRects(order).filter(q => !q.up);
    const gaps = gapsAt(order, A, A.turn, seats, rects).map(g => ({ ...g, name: gapName(g), flush: g.v != null && Math.abs(g.v) <= 5 })).map(g => ({ ...g, ok: g.v == null || g.v >= g.need || g.flush && !g.seat }));
    return { x: A.x, y: A.y, w: A.w, d: A.d, len: A.len, dep: A.dep, turn: A.turn, bar, seats, gaps, place: A };
  }
  /** Поставить остров туда, где самый узкий проход шире всего. До кухни при этом держим 1000–1200: дальше неудобно работать. */
  function placeIsland(order) {
    const q = islandInfo(order); if (!q) return null;
    const L = order.layout, WL = +L.wallLength || 3000, rects = floorRects(order).filter(r => !r.up), front = Math.max(0, ...rects.filter(r => r.wall === 1).map(r => r.y1)), RD = roomDepth(order) || front + q.d + 2600;
    let best = null; const step = 50;
    for (let y = 0; y <= Math.max(0, RD - q.d); y += step) for (let x = 0; x <= Math.max(0, WL - q.w); x += step) {
      const g = gapsAt(order, { x, y, w: q.w, d: q.d }, q.turn, q.seats, rects), m = g.filter(k => k.v != null).map(k => k.v - k.need), [up, lf, rt] = g;
      const s = Math.min(150, ...m) - Math.abs(up.v - 1100) / 50 - Math.abs(lf.v - rt.v) / 500;
      if (!best || s > best.s) best = { s, x, y };
    }
    if (best) Object.assign(L.island ||= {}, { x: best.x, y: best.y });
    return islandInfo(order);
  }
  /** Новый остров: тумба с ящиками и тумбы с дверями, столешница со свесом под стулья. */
  function addIsland(order) {
    const L = layoutOf(order), side = Math.max(0, ...floorRects(order).filter(r => !r.up && r.wall === 2).map(r => r.x1 - r.x0)), free = (+L.wallLength || 3000) - side - 2 * passOf(order).walk;
    const n = clamp(Math.floor(free / 600), 2, 3);
    for (let i = 0; i < n; i++) { const p = templateProduct(order, 'baseCabinet'); p.wall = ISLAND; p.name = i ? 'Остров, тумба' : 'Остров, ящики';
      Object.assign(p.params, { width: 600, height: +L.baseHeight || 720, depth: +L.baseDepth || 560 }, i ? {} : { drawers: 3, doors: 0, shelves: 0 }); if (L.noTop) p.params.lid = true; order.products.push(p); }
    order.layout.island = { x: 0, y: 0, turn: 0, bar: !L.noTop, over: BAR_OVER, wrap: true };
    islandLen(order, clamp(Math.floor(free / 50) * 50, 1000, 1800));
    return placeIsland(order);
  }
  function dropIsland(order) { order.products = order.products.filter(p => !onIsland(p)); delete order.layout.island; }
  /** Длина острова по столешнице: ширины модулей делятся поровну по долям, шире 800 добавляется модуль, уже 300 убирается. */
  function islandLen(order, len) {
    const A = islandPlace(order); if (!A) return;
    const mine = () => order.products.filter(onIsland), wOf = p => (+p.params.width || 0) * Math.max(1, +p.quantity || 1), mv = () => mine().filter(canWiden); if (!mv().length) return;
    const extra = A.len - A.scene.floorWidth, fixed = A.scene.floorWidth - mv().reduce((a, p) => a + wOf(p), 0), room = Math.max(300, Math.round(clamp(+len || 0, 400, 6000) - extra - fixed));
    while (room / mv().length > 800) { const src = mv()[mv().length - 1], c = JSON.parse(JSON.stringify(src)); c.id = uid(); delete c.params.over; delete c.gapBefore; order.products.splice(order.products.indexOf(src) + 1, 0, c); }
    while (mv().length > 1 && room / mv().length < 300) order.products.splice(order.products.indexOf(mv()[mv().length - 1]), 1);
    const l = mv(), sum = l.reduce((a, p) => a + wOf(p), 0); let rest = room;
    let ws = l.map(p => room * wOf(p) / sum); if (ws.some(w => w > 800 || w < 300)) ws = l.map(() => room / l.length);
    l.forEach((p, i) => { const q = Math.max(1, +p.quantity || 1), w = i === l.length - 1 ? rest : Math.round(ws[i]); rest -= w; p.params = widen(p.params, Math.round(w / q)); });
  }
  // ——— Верхние по сторонам окна ———
  /** Свободные куски верхнего ряда от стартовой стены: между окнами и высокими шкафами. */
  function upperSpans(order, n, gap = 0) {
    const o = wallOrder(order, n), L = layoutOf(o), WL = +L.wallLength || 3000, right = L.start === 'right', sc = wallScene(o, order), y0 = sc.upperY, y1 = y0 + Math.max(+L.upperHeight || 0, ...sc.modules.filter(m => m.kind === 'wallCabinet' && !m.on).map(m => m.H));
    const cut = wallOpenings(o, 'window').filter(w => w.y < y1 - 1 && w.y + w.h > y0 + 1).map(w => [w.x - w.gap, w.x + w.w + w.gap]).concat(sc.modules.filter(m => m.kind !== 'wallCabinet' && m.oy + m.H > y0 + 1).map(m => [m.ox, m.ox + m.W]))
      .map(([a, b]) => right ? [WL - b, WL - a] : [a, b]).sort((a, b) => a[0] - b[0]);
    let x = +L.offsetUpper || 0; const end = WL - gap, out = [];
    for (const [a, b] of cut.concat([[end, end]])) { if (Math.min(a, end) - x > 0.5) out.push([x, Math.min(a, end)]); x = Math.max(x, b); }
    return out;
  }
  const hasUpperWindow = (order, n) => { const o = wallOrder(order, n), y0 = upperY(order), y1 = y0 + (+layoutOf(o).upperHeight || 720); return wallOpenings(o, 'window').some(w => w.y < y1 - 1 && w.y + w.h > y0 + 1); };
  const UPPER_MIN = 250;
  /** Разложить верхние по обе стороны окна: ширины подгоняются под куски стены, не хватило модулей — добавляются такие же, лишние убираются.
   *  Вытяжка, угловые и модули из деталей остаются своей ширины и никогда не удаляются. */
  function fitUppers(order, n, gap = 0) {
    const o = wallOrder(order, n), L = layoutOf(o), WL = +L.wallLength || 3000, right = L.start === 'right', hang = hangOf(o.products), isUp = p => kindOf(p) === 'wallCabinet' && !hang.has(p), ups = o.products.filter(isUp), spans = upperSpans(order, n, gap).filter(([a, b]) => b - a >= UPPER_MIN);
    const sc = wallScene(o, order), wOf = p => { const m = sc.modules.find(q => q.productId === p.id); return m ? m.W : +(p.params || {}).width || 600; }, was = ups.length;
    const plain = ups.filter(canWiden), src = plain.find(p => +(p.params || {}).doors > 0) || plain[0], queue = ups.flatMap(p => { const q = Math.max(1, Math.round(+p.quantity || 1)); if (q > 1 && canWiden(p)) { p.quantity = 1; return [p, ...Array.from({ length: q - 1 }, () => clone(p))]; } return [p]; });
    function clone(p) { const c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.quantity = 1; delete c.gapBefore; if (c.params) delete c.params.over; return c; }
    const fresh = () => { if (src) return clone(src); const p = templateProduct(order, 'wallCabinet'); p.name = 'Верхний'; Object.assign(p.params, { height: +L.upperHeight || 720, depth: +L.upperDepth || 300 }); if (n === 2) p.wall = 2; return p; };
    const wins = wallOpenings(o, 'window'), row = []; let cur = +L.offsetUpper || 0, left = 0;
    for (const [a, b] of spans) {
      const len = b - a, mine = []; let sum = 0;
      while (queue.length && (sum + wOf(queue[0]) <= len + 1 || canWiden(queue[0]) && (!mine.length || sum + wOf(queue[0]) * 0.5 <= len))) { const p = queue.shift(); mine.push(p); sum += wOf(p); }
      const fixed = mine.filter(p => !canWiden(p)).reduce((s, p) => s + wOf(p), 0); let mv = mine.filter(canWiden); const room = Math.floor(len - fixed);
      while (room > 0 && mv.length && room / mv.length < UPPER_MIN) { mine.splice(mine.indexOf(mv[mv.length - 1]), 1); mv.pop(); }
      while (room >= UPPER_MIN && room > mv.length * 800) { const p = fresh(); mine.push(p); mv.push(p); }
      const tot = mv.reduce((s, p) => s + wOf(p), 0); let ws = mv.map(p => room * wOf(p) / tot); if (ws.some(w => w > 900 || w < UPPER_MIN)) ws = mv.map(() => room / mv.length);
      let rest = room; mv.forEach((p, i) => { let w = i === mv.length - 1 ? rest : Math.round(ws[i]); rest -= w;
        // Дверь шире 600 провиснет, узкому шкафу вторая не нужна.
        if (p.params.doorType !== 'sliding' && !isLift(p.params) && +p.params.doors > 0) p.params = { ...p.params, doors: Math.max(1, Math.ceil(w / 550)) };
        const ok = widthOk(order, p), low = Math.min(+p.params.width, w); if (!ok(w) && low < w) { let lo = low, hi = w; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (ok(c)) lo = c; else hi = c; } left += w - lo; w = lo; } p.params = widen(p.params, w); });
      let x = a; for (const p of mine) { const W = mv.includes(p) ? +p.params.width : wOf(p), h = +(p.params || {}).height || +L.upperHeight; delete p.gapBefore; const to = skipWindows(wins, right, WL, cur, W, sc.upperY, sc.upperY + h); if (Math.abs(to - x) > 0.5) p.gapBefore = Math.round(x - cur); cur = x + W; x = cur; row.push(p); }
    }
    queue.filter(p => !canWiden(p)).forEach(p => row.push(p));
    const mineIds = new Set(ups.map(p => p.id)), first = order.products.findIndex(p => mineIds.has(p.id)), before = first < 0 ? order.products.length : order.products.slice(0, first).filter(p => !mineIds.has(p.id)).length, others = order.products.filter(p => !mineIds.has(p.id));
    order.products = [...others.slice(0, before), ...row, ...others.slice(before)];
    return { was, now: row.length, left: Math.round(left), spans: spans.map(([a, b]) => Math.round(b - a)) };
  }
  // ——— Батарея за тумбами ———
  /** Тумбы на батарее: задней стенки нет, дно, полки и ящики короче (params.heat — сколько места сзади). Держится само при любом сдвиге. */
  function heatSync(order) {
    if (order.rooms && !order.products) return;
    const has = (layoutOf(order).openings || []).some(q => q && q.kind === 'rad'); if (!has && !order.products.some(p => p.params && p.params.heat)) return;
    const need = new Map();
    if (has) for (const n of roomWalls(order)) { const o = wallOrder(order, n), R = wallOpenings(o, 'rad').filter(r => !r.keep); if (!R.length || !o.products.length) continue;
      for (const m of wallScene(o, order).modules) for (const r of R) if (overRad(m, r) && canHeat(order.products.find(p => p.id === m.productId))) need.set(m.productId, Math.max(need.get(m.productId) || 0, r.d + RAD_AIR)); }
    order.products.forEach(p => { if (!p.params) return; const v = need.get(p.id); if (v) { if (p.params.heat !== v) p.params.heat = v; } else if (p.params.heat) delete p.params.heat; });
  }
  const overRad = (m, r) => (m.kind !== 'wallCabinet' || m.on) && Math.min(m.ox + m.W, r.x + r.w) - Math.max(m.ox, r.x) > 1 && m.oy < r.y + r.h && m.oy + m.H > r.y;
  const canHeat = p => !!p && p.source === 'template' && p.params.kind === 'baseCabinet' && !applOf(p);
  /** Замечания по окнам, батареям и острову. level — как в checkOrder. */
  function placeIssues(order) {
    const out = [], n = Math.round, L = layoutOf(order), nm = id => `«${(order.products.find(p => p.id === id) || {}).name || 'Модуль'}»`, many = L.corner, add = (level, text, openId, productId) => { if (!out.some(q => q.text === text)) out.push({ level, text, openId, productId }); };
    for (const k of roomWalls(order)) {
      const o = wallOrder(order, k), WL = +layoutOf(o).wallLength || 0, ops = wallOpenings(o); if (!ops.length) continue;
      const s = wallScene(o, order), tops = s.tops.filter(t => !t.off), on = k ? ` на стене ${k}` : '';
      for (const w of ops) {
        const hit = (a, b) => Math.min(b, w.x + w.w) - Math.max(a, w.x), T = `${w.kindName} ${n(w.w)} × ${n(w.h)}${on}`;
        if (w.x < -1 || w.x + w.w > WL + 1) add('warn', `${T}: выходит за стену на ${n(Math.max(-w.x, w.x + w.w - WL))} мм`, w.id);
        if (w.y + w.h > +L.wallHeight + 1) add('warn', `${T}: выше потолка на ${n(w.y + w.h - L.wallHeight)} мм`, w.id);
        const over = s.modules.filter(m => hit(m.ox, m.ox + m.W) > 1);
        if (w.kind === 'window') {
          const t = tops.filter(t => hit(t.x, t.x + t.w) > 1).sort((a, b) => b.h - a.h)[0], lid = over.filter(m => m.kind === 'baseCabinet').map(m => m.oy + m.H + (m.tt || 0)), top = Math.max(t ? t.h : 0, ...lid);
          if (top > w.y + 1) add('warn', `Подоконник${on} на ${n(top - w.y)} мм ниже ${t ? 'столешницы' : 'верха тумб'} (${n(top)}): опустите ряд у окна или оставьте там разрыв`, w.id);
          over.filter(m => m.kind !== 'baseCabinet' && m.oy < w.y + w.h - 1 && m.oy + m.H > w.y + 1).forEach(m => add('warn', `${nm(m.productId)} закрывает окно${on} на ${n(hit(m.ox, m.ox + m.W))} мм`, w.id, m.productId));
          over.filter(m => m.sink && w.y >= top - 1 && w.y + 50 - top < TAP_H).forEach(m => add('use', `${nm(m.productId)} под окном${on}: от столешницы до створки около ${n(w.y + 50 - top)} мм, а смеситель обычно ${TAP_H} и выше. Окно может не открыться, нужен низкий или складной`, w.id, m.productId));
          over.filter(m => m.hob || m.appl === 'stove').forEach(m => add('use', `${nm(m.productId)} под окном${on}: вытяжку повесить некуда`, w.id, m.productId));
        } else {
          const low = over.filter(m => overRad(m, w)), cut = [];
          low.filter(m => !canHeat(order.products.find(p => p.id === m.productId))).forEach(m => add('warn', `${nm(m.productId)} закрывает батарею${on}: ${m.appl ? 'техника перед ней перегреется' : 'проверьте место сзади и выход тепла'}`, w.id, m.productId));
          low.filter(m => canHeat(order.products.find(p => p.id === m.productId))).forEach(m => { const t = thicknessOf(order, (order.products.find(p => p.id === m.productId).params || {}).bodyMaterialID, 16);
            if (w.keep) add('warn', `${nm(m.productId)} стоит на батарее${on} с задней стенкой`, w.id, m.productId);
            if (hit(m.ox, m.ox + t) > 1) cut.push([m.productId, 'левую']); if (hit(m.ox + m.W - t, m.ox + m.W) > 1) cut.push([m.productId, 'правую']);
            if (m.D - w.d - RAD_AIR < 280) add('warn', `${nm(m.productId)}: за батареей остаётся ${n(m.D - w.d - RAD_AIR)} мм глубины, ящики не поместятся`, w.id, m.productId); });
          if (cut.length) add('warn', `Батарея${on}: подрежьте сзади боковины на ${n(w.d + RAD_AIR)} мм, от пола ${n(Math.max(0, w.y - RAD_AIR))} до ${n(w.y + w.h + RAD_AIR)}: ${[...new Set(cut.map(c => c[0]))].map(id => `${nm(id)} ${cut.filter(c => c[0] === id).map(c => c[1]).join(' и ')}`).join(', ')}`, w.id, cut[0][0]);
        }
      }
    }
    const q = islandInfo(order);
    if (q) {
      const WL = +L.wallLength || 3000, RD = roomDepth(order), A = 'island';
      if (q.x < -5 || q.x + q.w > WL + 5 || q.y < -5 || RD && q.y + q.d > RD + 5) add('warn', 'Остров выходит за комнату', A);
      else q.gaps.filter(g => !g.ok).forEach(g => add('warn', g.v < -5 ? `Остров заходит на «${g.to ? g.to.name : 'стену'}» на ${n(-g.v)} мм` : `Проход у острова: ${gapName(g)[0].toLowerCase() + gapName(g).slice(1)} ${n(g.v)} мм, нужно от ${g.need}`, A));
      if (!RD) add('use', 'Остров: глубина комнаты не вписана, проход сзади не проверен', A);
      if (!q.place.I.wrap) add('use', 'Остров не обшит: сзади видна задняя стенка тумб', A);
    }
    return out;
  }
  const TAP_H = 300;

  // ——— Столешницы ———
  // Над каждым рядом тумб столешница появляется сама. layout.tops хранит только то, что мастер поменял или добавил:
  //  { id, at: [модули ряда], l, r — свес за тумбы слева и справа (минус — короче), d, t, color, dec, off } — правка столешницы ряда;
  //  { id, own: true, wall, x, w, d, h, t, color, dec } — своя: x — от левого угла стены, h — верх от пола.
  const TOP_COLOR = '#c99d6c', posOr = (v, d) => (+v > 0 ? +v : d);
  function topRow(L, TT, runs, color) {
    const list = L.tops || [], fix = list.filter(t => !t.own), used = new Set(), out = [];
    // Правка держится за модули ряда: ряд можно двигать, дополнять и менять. Если ряд разрезали, она остаётся у части с первым модулем.
    const first = r => r.ids[L.start === 'right' ? r.ids.length - 1 : 0], take = (r, ok) => { if (r.fix) return; const f = fix.find(t => !used.has(t) && ok(t)); if (f) { used.add(f); r.fix = f; } };
    if (TT) {
      runs.forEach(r => take(r, t => r.ids.includes((t.at || [])[0])));
      runs.forEach(r => take(r, t => (t.at || []).some(id => r.ids.includes(id))));
      runs.forEach(r => { const f = r.fix || {}, l = +f.l || 0, rr = +f.r || 0, t = posOr(f.t, TT);
        out.push({ id: f.id || 'top-' + first(r), own: false, edited: !!r.fix, off: !!f.off, name: 'Столешница', wall: L.wallN || 1, run: { x0: r.x0, x1: r.x1, ids: r.ids }, at: [first(r), ...r.ids.filter(id => id !== first(r))],
          l, r: rr, x: r.x0 - l, w: Math.max(10, r.x1 - r.x0 + l + rr), d: posOr(f.d, r.D + 40 + (L.backOver || 0)), ...(L.wallN === ISLAND ? { z: r.D + 40 - posOr(f.d, r.D + 40 + (L.backOver || 0)) } : {}), t, h: r.top + t, color: f.color || color || TOP_COLOR, dec: f.dec || '' }); });
    }
    list.filter(t => t.own && (!L.wallN || (+t.wall === 2 ? 2 : 1) === L.wallN)).forEach(t => { const th = posOr(t.t, TT || 38);
      out.push({ id: t.id, own: true, edited: true, off: false, name: 'Столешница', wall: +t.wall === 2 ? 2 : 1, x: +t.x || 0, w: posOr(t.w, 10), d: posOr(t.d, 600), t: th, h: Math.max(th, +t.h || 0), color: t.color || color || TOP_COLOR, dec: t.dec || '' }); });
    return out;
  }
  const topWalls = wallOrders;
  const wallScene = (o, order) => sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) });
  /** Все столешницы открытой комнаты, и убранные тоже (off). */
  const topsOf = order => topWalls(order).flatMap(o => wallScene(o, order).tops);
  /** Поменять у столешницы одно поле. Пустое или нулевое значение возвращает размер по тумбам. */
  function setTop(order, id, k, v) {
    const c = topsOf(order).find(t => t.id === id); if (!c) return null;
    order.layout.tops ||= []; let t = order.layout.tops.find(q => q.id === id);
    if (!t) order.layout.tops.push(t = { id });
    if (!c.own) { t.at = c.at; if (k === 'w') { k = 'r'; v = +v > 0 ? +v - (c.run.x1 - c.run.x0) - c.l : 0; } }
    t[k] = v; return t;
  }
  /** Убрать: своя удаляется, столешница ряда остаётся в списке как убранная, её можно вернуть. */
  function dropTop(order, id) {
    const c = topsOf(order).find(t => t.id === id); if (!c) return;
    if (c.own) order.layout.tops = order.layout.tops.filter(t => t.id !== id); else setTop(order, id, 'off', true);
  }
  /** Вернуть столешницу ряда такой, как она ложится по тумбам. */
  function resetTop(order, id) { order.layout.tops = (order.layout.tops || []).filter(t => t.id !== id); }
  /** Своя столешница: в самое широкое свободное место у стены. Места нет — выше рабочей, как барная стойка (raised). */
  function addTop(order, wall = 1) {
    const L = layoutOf(order), n = L.corner && +wall === 2 ? 2 : 1, o = wallOrder(order, n), lo = layoutOf(o), sc = wallScene(o, order), WL = +lo.wallLength || 3000, off = +lo.offsetFloor || 0;
    const busy = sc.modules.filter(m => m.kind !== 'wallCabinet').map(m => [m.ox, m.ox + m.W]).concat(sc.tops.filter(t => !t.off).map(t => [t.x, t.x + t.w]), off ? [lo.start === 'right' ? [WL - off, WL] : [0, off]] : []).sort((a, b) => a[0] - b[0]);
    let x = 0, best = [0, 0]; for (const [a, b] of busy.concat([[WL, WL]])) { if (a - x > best[1]) best = [x, a - x]; x = Math.max(x, b); }
    const T = +L.countertop || 38, near = sc.tops.find(t => !t.off && !t.own), raised = best[1] < 200, h = near ? near.h : +L.legs + +L.baseHeight + T;
    const at = raised ? [near ? near.x : 0, near ? near.w : WL] : best;
    const t = { id: 'top-' + uid(), own: true, ...(n === 2 ? { wall: 2 } : {}), x: Math.round(at[0]), w: Math.round(Math.min(at[1], raised ? 1200 : 2000)), d: raised ? 400 : near ? near.d : +L.baseDepth + 40, h: Math.round(raised ? h + 200 : h), t: near ? near.t : T, color: near ? near.color : TOP_COLOR, dec: near ? near.dec : '' };
    // Место справа от свободного промежутка ближе к мебели, если ряд идёт от правой стены.
    if (!raised && lo.start === 'right') t.x = Math.round(at[0] + at[1] - t.w);
    (order.layout.tops ||= []).push(t); return { id: t.id, raised };
  }
  /** Что не так с изменёнными столешницами. Нетронутые лежат ровно по тумбам, их не проверяем. */
  const TOP_HANG = 300;
  function topIssues(order) {
    const out = [], n = Math.round;
    for (const o of topWalls(order)) {
      const sc = wallScene(o, order), WL = +layoutOf(o).wallLength || 0, live = sc.tops.filter(t => !t.off), nm = t => `Столешница ${n(t.w)} мм`;
      for (const t of live.filter(t => t.edited)) {
        const x1 = t.x + t.w, y0 = t.h - t.t, add = text => out.push({ topId: t.id, text: `${nm(t)}: ${text}` }), over = (a, b) => Math.min(b, x1) - Math.max(a, t.x);
        const out0 = layoutOf(o).wallN === ISLAND ? 0 : Math.max(-t.x, x1 - WL); if (out0 > 1) add(`выходит за стену на ${n(out0)} мм`);
        for (const m of sc.modules) { const ov = over(m.ox, m.ox + m.W);
          if (ov > 1 && m.oy < t.h - 1 && m.oy + m.H > y0 + 1) add(`заходит на «${(order.products.find(p => p.id === m.productId) || {}).name || 'модуль'}» на ${n(ov)} мм`); }
        for (const q of live) if (q !== t && !(q.edited && live.indexOf(q) < live.indexOf(t)) && over(q.x, q.x + q.w) > 1 && q.h > y0 + 1 && q.h - q.t < t.h - 1) add(`накладывается на соседнюю на ${n(over(q.x, q.x + q.w))} мм`);
        // Опора — тумба прямо под столешницей или боковина модуля вплотную к её краю.
        const held = sc.modules.filter(m => m.kind !== 'wallCabinet' && !m.free && m.appl !== 'dish').flatMap(m => Math.abs(m.oy + m.H - y0) < 2 && over(m.ox, m.ox + m.W) > 1 ? [[Math.max(m.ox, t.x), Math.min(m.ox + m.W, x1)]]
          : m.oy + m.H > y0 - 2 ? [m.ox + m.W, m.ox].filter(x => Math.abs(x - t.x) < 2 || Math.abs(x - x1) < 2).map(x => [x, x]) : []);
        if (!held.length) { add('под ней нет тумб, нужны опоры или кронштейны'); continue; }
        const hang = Math.max(Math.min(...held.map(q => q[0])) - t.x, x1 - Math.max(...held.map(q => q[1])));
        if (hang > TOP_HANG) add(`край висит на ${n(hang)} мм, нужна опора`);
      }
    }
    return out;
  }

  function sceneRow(order, opts = {}) {
    const items = [], decor = [], copiesInfo = [], holes = [], strips = [];
    const plinthColor = (order.materials.find(m => m.id === plinthMaterial(order)) || {}).color || '#d8cfc2';
    const L = layoutOf(order);
    const LEGS = opts.legs ?? +L.legs, WALLY = opts.wallY || upperY(order);
    const fromRight = L.start === 'right', WL = +L.wallLength || 3000;
    let floorX = +L.offsetFloor || 0, wallX = +L.offsetUpper || 0, topX = 0, maxD = 0, maxH = 0;
    // Антресоли из Базиса ставим на высокие шкафы.
    const tallH = Math.max(0, ...order.products.filter(p => p.fromBazis && !p.fromBazis.onTop).map(p => +p.fromBazis.height || 0));
    // От стартовой стены модули идут вправо (старт слева) или влево (старт справа).
    const place = (cursor, W) => fromRight ? WL - cursor - W : cursor, isl = L.wallN === ISLAND, wins = wallOpenings(order, 'window');
    // Тумбы на рейках ставятся последними: им нужно место самих реек. at — где встанет следующая тумба этой стены.
    const hang = hangOf(order.products), at = new Map();
    for (const pr of hang.size ? order.products.filter(p => !hang.has(p)).concat([...hang.keys()]) : order.products) {
      const parts = productParts(pr, order);
      let geo = parts.flatMap(d => partGeo(d, order).map((g, k) => ({ d, g, k })));
      // Блок из Базиса без координат деталей показываем условным корпусом по габаритам.
      if (!geo.length && pr.fromBazis && parts.length && pr.fromBazis.width && !/цокол/i.test(pr.name)) {
        const fb = pr.fromBazis; geo = [{ d: { ...parts[0], role: 'side' }, g: box(0, 0, 0, fb.width, fb.height, fb.depth), k: 0 }];
      }
      const kind = kindOf(pr), appl = applOf(pr), free = isFree(pr), slats = pr.source === 'template' && isSlats(pr.params), panel = hang.has(pr) ? copiesInfo.find(m => m.productId === hang.get(pr).id) : null;
      if (!geo.length && !appl && !slats) continue;
      const built = pr.source === 'template' ? buildTemplate(pr.params, order, pr.id) : null;
      // У техники габарит из полей, а не из деталей: у посудомойки деталь одна, фасад.
      const W = appl || slats ? built.W : Math.max(...geo.map(x => x.g.x + x.g.dx)), D = free || slats ? built.D : Math.max(...geo.map(x => x.g.z + x.g.dz), appl ? built.D : 0);
      const H = appl || slats ? built.H : Math.max(...geo.map(x => x.g.y + x.g.dy));
      const sliding = !!(built && built.sliding), extras = built ? built.extras : [];
      const copies = copiesOf(pr);
      const per = {};
      geo.forEach(x => { per[x.d.id] = (per[x.d.id] || 0) + 1; });
      const bodyD = Math.max(...geo.filter(x => x.d.role === 'side').map(x => x.g.dz), 0) || (appl ? built.D : D);
      if (panel && !at.has(panel)) at.set(panel, panel.ox + (panel.W - [...hang].filter(([, s]) => s.id === panel.productId).reduce((a, [u]) => a + (+ownParams(u).width || 0) * copiesOf(u), 0)) / 2);
      for (let c = 0; c < copies; c++) {
        let ox, oy; const n0 = [items.length, decor.length, holes.length], oz = panel ? panel.D : 0;
        // Отступ перед модулем (только у первой копии): ниша, окно, место под технику.
        const gap = c ? 0 : Math.max(0, +pr.gapBefore || 0);
        if (panel) { ox = at.get(panel); oy = hangY(ownParams(pr)); at.set(panel, ox + W); }
        else if (pr.fromBazis && pr.fromBazis.onTop) { ox = place(topX, W); oy = tallH; topX += W; }
        else if (kind === 'wallCabinet') { wallX += gap; if (wins.length) wallX = skipWindows(wins, fromRight, WL, wallX, W, WALLY, WALLY + H); ox = place(wallX, W); oy = WALLY; wallX += W; }
        else { floorX += gap; ox = place(floorX, W); oy = kind === 'baseCabinet' ? LEGS : 0; floorX += W; }
        // Первый модуль второй стены с узким зазором у угла: зазор закрывает планка вровень с фасадами.
        const upper = kind === 'wallCabinet', fr = geo.find(x => ['door', 'drawerFront', 'blind', 'applFront'].includes(x.d.role));
        if (gap && gap <= CORNER_GAP && L.wallN === 2 && !L.noStrip && L.full && fr && !copiesInfo.some(m => (m.kind === 'wallCabinet') === upper)) {
          const edge = frontEdge(L.full, upper), w = Math.round((upper ? +L.offsetUpper : +L.offsetFloor) + gap - edge), base = kind === 'wardrobe' && pr.params ? +pr.params.plinthHeight || 0 : 0;
          if (edge && w >= 10) {
            const b = { role: 'strip', upper, productId: pr.id, partId: `strip-${strips.length + 1}`, k: 0, n: 1, copy: 0, name: 'Планка у угла', edges: {}, color: (order.materials.find(m => m.id === fr.d.materialID) || {}).color || '#cccccc',
              x: fromRight ? ox + W : ox - w, y: oy + base + T.outerGap, z: fr.g.z, dx: w, dy: Math.round(H - base - 2 * T.outerGap), dz: fr.g.dz };
            strips.push({ front: fr.d, b }); decor.push(b);
          }
        }
        const leafs = geo.filter(x => x.d.role === 'door' && !x.d.lift), hinges = hingeSides(hingeSrc(pr), leafs.length); let doorNo = 0;
        // Кладовая открыта: дверцы распахнуты настежь вместе со стеллажами, ящики выдвинуты лесенкой, нижний дальше всех.
        const pantry = geo.some(x => inPantry(x.d)), tiers = Math.max(1, ...geo.filter(x => x.d.role === 'innerDrawer').map(x => ((x.d.tiers || [])[x.k] || 0) + 1));
        const wide = (b, i) => { const q = (leafs[i] || {}).g; if (!q) return b; const px = ox + (hinges[i] ? q.x : q.x + q.dx), pz = q.z + q.dz + 1; return { ...b, x: 2 * px - b.x - b.dx, z: 2 * pz - b.z - b.dz }; };
        const isOpen = opts.open || !!(opts.openIds && opts.openIds.has(pr.id));
        for (const { d, g, k } of geo) {
          const m = order.materials.find(m => m.id === d.materialID) || {};
          let b = { productId: pr.id, partId: d.id, k, copy: c, n: c * per[d.id] + k + 1, role: d.role, name: d.name, stack: d.stack, lift: d.lift, edges: d.edges, pl: +d.length, pw: +d.width,
            color: m.color || '#cccccc', x: g.x + ox, y: g.y + oy, z: g.z, dx: g.dx, dy: g.dy, dz: g.dz, ...(g.sk ? { sk: g.sk } : {}) };
          if (d.role === 'door' && sliding) { if (isOpen) continue; }
          else if (d.role === 'door' && d.lift) {
            // Подъёмный фасад открыт: лежит горизонтально у своего верхнего края.
            if (isOpen) b = { ...b, y: b.y + b.dy - b.dz, dy: b.dz, z: bodyD, dz: g.dy };
            else decor.push({ role: 'handle', color: '#5c4a3a', ...handleBox(kind, b), z: b.z + b.dz, dz: 22 });
          }
          else if (d.role === 'door') {
            const handleRight = hinges[doorNo++];
            if (isOpen && pantry) b = wide(b, doorNo - 1);
            else if (isOpen) {
              // Дверь открыта на 90° вокруг петель.
              b = { ...b, x: handleRight ? b.x : b.x + b.dx - b.dz, dx: b.dz, z: bodyD, dz: g.dx };
              if (b.sk) { const [, , l, r] = b.sk; b.sk = handleRight ? [0, 0, l, r] : [0, 0, r, l]; b.ska = 'z'; } // косой верх поворачивается вместе с дверью
            } else {
              decor.push({ role: 'handle', color: '#5c4a3a', ...handleBox(kind, b, handleRight), z: b.z + b.dz, dz: 22 });
            }
          }
          if (isOpen && d.role === 'doorRack') b = wide(b, (d.tiers || [])[k] || 0);
          if (isOpen && d.role === 'innerDrawer') b = { ...b, z: b.z + Math.round(Math.min(g.z + 400, bodyD * 0.65) * (1 - 0.6 * ((d.tiers || [])[k] || 0) / tiers)) };
          if (d.role === 'drawerFront') {
            if (isOpen) {
              const out = Math.min(bodyD * 0.7, 400);
              b = { ...b, z: b.z + out };
              const inn = (d.inners || [])[k], bx = { x: b.x + 34, y: b.y + 24, z: b.z - (bodyD - 80), dx: b.dx - 68, dy: (d.boxHs || [])[k] || d.boxH || Math.min(b.dy - 48, 150), dz: bodyD - 80 };
              // Ящик в ящике: оба короба без крышки, внутренний выдвинут на половину большого, чтобы было видно оба.
              if (inn) decor.push(...tray(bx), ...tray({ ...bx, y: b.y + inn.y, dy: inn.h, z: bx.z - out / 2 }, '#dcc9a8'));
              else decor.push({ role: 'drawerBox', color: '#efe8dc', ...bx });
            } else {
              decor.push({ role: 'handle', color: '#5c4a3a', ...handleBox(kind, b), z: b.z + b.dz, dz: 22 });
            }
          }
          if (d.role === 'applFront') {
            // Дверца посудомойки откидывается вниз.
            if (isOpen) b = { ...b, dy: b.dz, z: bodyD, dz: g.dy };
            else decor.push({ role: 'handle', color: '#5c4a3a', ...handleBox(kind, { ...b, role: 'drawerFront' }), z: b.z + b.dz, dz: 22 });
          }
          items.push(b);
          maxH = Math.max(maxH, b.y + b.dy);
        }
        // Отверстия присадки выбранных модулей (у открытых дверей чашки петель не показываем).
        if (opts.holes && (opts.holes === 'all' || opts.holes.has(pr.id))) {
          const doorIds = new Set(geo.filter(x => x.d.role === 'door' || x.d.role === 'drawerFront').map(x => x.d.id));
          for (const h of drillPlan(geo, { kind, sliding, hinge: hingeSrc(pr) }, rulesOf(order)).holes) {
            if (isOpen && doorIds.has(h.partId)) continue;
            holes.push({ ...h, productId: pr.id, n: c * per[h.partId] + h.k + 1, x: h.x + ox, y: h.y + oy });
          }
        }
        if (kind === 'baseCabinet' && !isUnder(pr.params)) decor.push({ role: 'plinth', color: plinthColor, x: ox, y: 0, z: bodyD - 60, dx: W, dy: oy, dz: 16 });
        if (free) maxH = Math.max(maxH, oy + H);
        // Стена выше скоса: видно, где проходит потолок.
        const sl = built && built.slope, WH = +L.wallHeight || 2500;
        if (sl && sl.ang > 0.05) { const l = sl.line(0) + sl.gap, r = sl.line(W) + sl.gap, y = Math.min(l, r), top = Math.max(WH, l, r) - y; if (top > 1) decor.push({ role: 'slope', name: 'Скос', color: '#cdbca4', x: ox, y: oy + y, z: -16, dx: W, dy: top, dz: 12, sk: [l - y, r - y, top, top] }); }
        extras.forEach(x => { if (x.role !== 'glow' || opts.glow) decor.push({ color: '#9aa0a6', ...x, productId: pr.id, x: x.x + ox, y: x.y + oy }); });
        if (oz) [items, decor, holes].forEach((a, i) => { for (let j = n0[i]; j < a.length; j++) a[j].z += oz; });
        copiesInfo.push({ productId: pr.id, kind, ...(panel ? { on: panel.productId, oz } : {}), ox, oy, W, H, D: bodyD, ...(sl && sl.ang > 0.05 ? { slope: { l: sl.line(0), r: sl.line(W), gap: sl.gap } } : {}), sink: !!(pr.params && pr.params.sink) || (!appl && /мойк/i.test(pr.name)),
          appl, free, hob: !!(kind === 'baseCabinet' && appl !== 'dish' && pr.params && pr.params.hob), lid: hasLid(pr), hobW: +(pr.params || {}).hobW || NICHE.hobW, hood: appl === 'hood' || !!(kind === 'wallCabinet' && pr.params && pr.params.hoodIn) });
        maxD = Math.max(maxD, D + oz); if (slats) maxH = Math.max(maxH, oy + H);
      }
    }
    // Столешница над каждым непрерывным рядом тумб.
    const bases = copiesInfo.filter(c => c.kind === 'baseCabinet' && !c.lid).sort((a, b) => a.ox - b.ox);
    const runs = [];
    bases.forEach(c => { const r = runs[runs.length - 1]; if (r && Math.abs(r.x1 - c.ox) < 1) { r.x1 = c.ox + c.W; r.top = Math.max(r.top, c.oy + c.H); r.D = Math.max(r.D, c.D); r.ids.push(c.productId); } else runs.push({ x0: c.ox, x1: c.ox + c.W, top: c.oy + c.H, D: c.D, ids: [c.productId] }); });
    closeCorner(runs, L);
    if (isl) islandPanels(order, copiesInfo).forEach(d => d.b.forEach((g, i) => decor.push({ role: 'strip', productId: order.products[0].id, partId: d.id, k: i, n: i + 1, copy: 0, name: d.name, edges: d.edges, pl: d.length, pw: d.width, color: d.color, ...g })));
    const TT = L.noTop ? 0 : opts.topThickness || +L.countertop || 38;
    const tops = topRow(L, TT, runs, opts.topColor);
    tops.filter(t => !t.off).forEach(t => decor.push({ role: 'countertop', name: t.name, color: t.color, productId: t.id, partId: t.id, n: 1, x: t.x, y: t.h - t.t, z: t.z || 0, dx: t.w, dy: t.t, dz: t.d }));
    // Решётка в столешнице над батареей.
    wallOpenings(order, 'rad').forEach(q => tops.filter(t => !t.off && Math.min(t.x + t.w, q.x + q.w) - Math.max(t.x, q.x) > 1).slice(0, 1).forEach(t => { const a = Math.max(t.x + 40, q.x), w = Math.min(t.x + t.w - 40, q.x + q.w) - a; if (w > 60) for (let i = 0; i < 3; i++) decor.push({ role: 'grille', color: '#4b4641', x: a, y: t.h, z: 30 + i * 22, dx: w, dy: 3, dz: 12 }); }));
    // Толщина столешницы над каждой тумбой: убранная столешница ничего не добавляет.
    bases.forEach(c => { const t = tops.find(t => t.run && c.ox > t.run.x0 - 1 && c.ox < t.run.x1); c.tt = t && !t.off ? t.t : 0; if (c.tt) c.td = t.d; });
    bases.filter(c => c.sink && TT).forEach(c => {
      const top = c.oy + c.H + c.tt, cx = c.ox + c.W / 2, bw = Math.min(500, c.W - 140);
      decor.push({ role: 'sink', color: '#b8bcc0', x: cx - bw / 2, y: top, z: 90, dx: bw, dy: 3, dz: Math.min(430, c.D - 120) });
      decor.push({ role: 'tap', color: '#8d9297', x: cx - 15, y: top, z: 30, dx: 30, dy: 240, dz: 30 });
      decor.push({ role: 'tap', color: '#8d9297', x: cx - 15, y: top + 210, z: 60, dx: 30, dy: 30, dz: 150 });
    });
    // Варочная поверхность на столешнице.
    bases.filter(c => c.hob && TT).forEach(c => {
      const top = c.oy + c.H + c.tt, w = c.hobW, x = c.ox + (c.W - w) / 2, d = 520, z = Math.max(20, (c.D - d) / 2 + 30), n = w < 400 ? [0.5] : [0.27, 0.73];
      const b = (color, x, y, z, dx, dy, dz) => decor.push({ role: 'hob', name: 'Варочная', color, productId: c.productId, partId: `${c.productId}-hob`, n: 1, x, y, z, dx, dy, dz });
      b(BLACK, x, top, z, w, 6, d);
      for (const fx of n) for (const fz of [0.27, 0.73]) b(GLASS, x + w * fx - 75, top + 6, z + d * fz - 75, 150, 3, 150);
    });
    // Фартук над столешницей: до верхних модулей или 600 мм. За отдельной плитой он не прерывается.
    const aprons = [];
    copiesInfo.filter(c => c.kind === 'baseCabinet' && !c.lid || c.appl === 'stove').sort((a, b) => a.ox - b.ox).forEach(c => { const r = aprons[aprons.length - 1], top = c.kind === 'baseCabinet' ? c.oy + c.H + c.tt : 0;
      if (r && Math.abs(r.x1 - c.ox) < 1) { r.x1 = c.ox + c.W; r.top = Math.max(r.top, top); } else aprons.push({ x0: c.ox, x1: c.ox + c.W, top }); });
    closeCorner(aprons, L);
    const uppers = copiesInfo.filter(c => c.kind === 'wallCabinet' && !c.on);
    if (TT && !isl) aprons.filter(r => r.top).forEach(r => { const y0 = r.top, y1 = uppers.length ? WALLY : y0 + 600, put = (a, b, top) => { if (b - a > 1 && top - y0 > 50) decor.push({ role: 'apron', color: L.apronColor || '#e9d6b9', x: a, y: y0, z: -16, dx: b - a, dy: top - y0, dz: 12 }); };
      // Под окном фартук доходит только до подоконника.
      let x = r.x0; for (const w of wins.filter(w => w.y < y1 && w.y + w.h > y0).sort((a, b) => a.x - b.x)) { const a = Math.max(x, Math.min(r.x1, w.x)), b = Math.max(a, Math.min(r.x1, w.x + w.w)); put(x, a, y1); put(a, b, Math.min(y1, w.y)); x = b; }
      put(x, r.x1, y1); });
    // Мягкие тени: на полу перед модулями и на стене за ними.
    copiesInfo.forEach(c => {
      if (c.kind !== 'wallCabinet') decor.push({ role: 'shadow', x: c.ox - 20, y: 0.5, z: c.D - 40, dx: c.W + 70, dy: 1, dz: 140 });
      if (!isl && !c.on) decor.push({ role: 'shadow', x: c.ox + 25, y: Math.max(0, c.oy - 40), z: -40, dx: c.W + 30, dy: c.H + (c.kind === 'wallCabinet' ? 30 : 0), dz: 1, ...(c.slope ? { sk: [0, 0, c.slope.l, c.slope.r] } : {}) });
    });
    // Свет из-под навесного: на стену за ним и на столешницу или пол под ним.
    if (opts.glow) decor.filter(b => b.role === 'led' && b.under).forEach(b => {
      const m = copiesInfo.find(c => c.productId === b.productId && Math.abs(c.ox - b.x) < 1), z = m.oz || 0, y = m.oy;
      const low = Math.max(0, ...copiesInfo.filter(c => c !== m && c.oy + c.H + (c.tt || 0) <= y + 1 && c.ox < b.x + b.dx - 1 && c.ox + c.W > b.x + 1).map(c => c.oy + c.H + (c.tt || 0))), h = Math.min(500, y - low);
      if (h > 20) decor.push({ role: 'glow', from: 'top', a: .8, color: '#ffbe6e', x: b.x, y: y - h, z: z + 1, dx: b.dx, dy: h, dz: 1 });
      if (y - low < 900) decor.push({ role: 'glow', from: 'back', a: .55, color: '#ffbe6e', x: b.x, y: low + 1, z: z + 3, dx: b.dx, dy: 1, dz: m.D + (low ? 100 : 350) });
    });
    maxH = Math.max(maxH, ...tops.filter(t => !t.off).map(t => t.h), 0);
    // Выводы воды, канализация, розетки, бойлер — препятствия на стене из замера.
    if (!opts.noPoints) { wallPoints(order).forEach(pt => decor.push(pointBox(pt))); wallOpenings(order).forEach(q => decor.push(...openingBoxes(q))); }
    floorX -= +L.offsetFloor || 0; wallX -= +L.offsetUpper || 0;
    const width = Math.max(floorX, wallX);
    if (opts.noRoom) return { tops, strips, items, decor, holes, dims: [], width, depth: maxD, height: maxH, modules: copiesInfo, wallLength: WL, floorWidth: floorX, upperWidth: wallX, upperY: WALLY };
    const x0 = fromRight ? Math.min(WL - width, 0) : 0, span = Math.max(WL, width);
    // Пол из досок и стена по длине стены.
    const FW = Math.max(span, 1000) + 600, FD = Math.max(maxD + 1100, opts.minDepth || 0, 1700), plank = 190;
    const woods = ['#e2c8a2', '#dcc09a', '#e6cda8', '#d9bd95'];
    for (let z = -40, i = 0; z < FD - 40; z += plank, i++) decor.push({ role: 'floor', color: woods[i % woods.length], x: x0 - 300, y: -30, z, dx: FW, dy: 30, dz: Math.min(plank, FD - 40 - z) });
    decor.push({ role: 'wall', color: '#ece6de', x: x0 - 300, y: 0, z: -74, dx: FW, dy: Math.max(maxH + 350, +L.wallHeight || 2500), dz: 34 });
    const fx0 = fromRight ? WL - floorX : 0, dimX = fromRight ? WL + 170 : -170;
    // У шкафа под скос по краю ряда высота у этого края своя, а общая стоит с другой стороны.
    const low = copiesInfo.filter(c => c.kind !== 'wallCabinet').sort((a, b) => fromRight ? b.ox - a.ox : a.ox - b.ox)[0], sideH = low && low.slope ? (fromRight ? low.slope.r : low.slope.l) : maxH, dimO = fromRight ? fx0 - 170 : fx0 + floorX + 170;
    const dims = width ? [
      { a: [fx0, 0, maxD + 260], b: [fx0 + floorX, 0, maxD + 260], label: floorX },
      { a: [dimX, 0, maxD], b: [dimX, sideH, maxD], label: Math.round(sideH) },
      ...(sideH < maxH - 1 ? [{ a: [dimO, 0, maxD], b: [dimO, maxH, maxD], label: Math.round(maxH) }] : [])
    ].filter(d => d.label > 0) : [];
    return { tops, items, decor, holes, dims, width, depth: maxD, height: maxH, modules: copiesInfo, wallLength: WL, floorWidth: floorX, upperWidth: wallX, upperY: WALLY };
  }

  /** Окно и батарея для 3D. */
  function openingBoxes(q) {
    const b = (role, color, ...g) => ({ role, openId: q.id, color, ...box(...g) });
    if (q.kind === 'rad') { const n = Math.max(3, Math.round(q.w / 80)), s = q.w / n; return Array.from({ length: n }, (_, i) => b('rad', '#fbfaf7', q.x + i * s + 3, q.y, 30, s - 6, q.h, Math.max(20, q.d - 30))); }
    const f = 55, n = q.w > 900 ? 2 : 1, gw = (q.w - f * (n + 1)) / n;
    return [b('window', '#ffffff', q.x, q.y, -38, q.w, q.h, 8), ...Array.from({ length: n }, (_, i) => b('window', '#b9d6e6', q.x + f + i * (gw + f), q.y + f, -30, gw, Math.max(10, q.h - 2 * f), 3)), b('sill', '#ffffff', q.x - 40, q.y - 30, -40, q.w + 80, 30, 60)];
  }

  // ---------- замер: точки на стене ----------
  /** Виды точек: размер по умолчанию (ширина × высота × вылет от стены, мм) и цвет как на фото замера. */
  const POINT_KINDS = {
    water: { name: 'Вода', w: 24, h: 24, d: 70, color: '#2f6fd0' },
    sewer: { name: 'Канализация', w: 50, h: 50, d: 80, color: '#6f7780' },
    power: { name: 'Розетка', w: 80, h: 80, d: 20, color: '#d23c3c' },
    light: { name: 'Выключатель', w: 80, h: 80, d: 15, color: '#e07a3c' },
    boiler: { name: 'Бойлер / прибор', w: 460, h: 970, d: 460, color: '#f3f3f1' },
    pipe: { name: 'Труба / стояк', w: 110, h: 2700, d: 110, color: '#a9b0b8' },
    other: { name: 'Другое', w: 100, h: 100, d: 50, color: '#8a5a2b' }
  };
  /** Точка с размерами по умолчанию; x, y — центр точки от левого угла стены и от пола. */
  const pointOf = p => { const k = POINT_KINDS[p.kind] || POINT_KINDS.other;
    const n = v => (v === '' || v == null || !Number.isFinite(+v) || +v <= 0 ? null : +v);
    return { ...p, x: +p.x || 0, y: +p.y || 0, w: n(p.w) || k.w, h: n(p.h) || k.h, d: n(p.d) || k.d, color: k.color, kindName: k.name }; };
  /** Точки этой стены: у угловой кухни у каждой точки своя стена (1 или 2). */
  function wallPoints(order) {
    const L = layoutOf(order), wn = L.wallN || 1;
    return (L.points || []).filter(p => p && (+p.wall || 1) === wn).map(pointOf);
  }
  const pointBox = pt => ({ role: 'point', kind: pt.kind, pointId: pt.id, color: pt.color, x: pt.x - pt.w / 2, y: Math.max(0, pt.y - pt.h / 2), z: 0, dx: pt.w, dy: pt.h, dz: pt.d });
  const ROLE_RU = { side: 'боковину', partition: 'перегородку', shelf: 'полку', bottom: 'дно', top: 'крышу', back: 'заднюю стенку', rail: 'планку', plinth: 'цоколь',
    drawerBox: 'ящик', drawerFront: 'фасад ящика', door: 'дверь', rod: 'штангу', innerDrawer: 'внутренний ящик', slatBase: 'основу под рейки' };
  /** Что из мебели попадает на выводы и приборы на стене. Для каждой детали — где вырезать (от левого и нижнего края детали, мм). */
  function pointHits(order) {
    const L = layoutOf(order), out = [];
    for (const n of roomWalls(order)) {
      const o = wallOrder(order, n), pts = wallPoints(o);
      if (!pts.length || !o.products.length) continue;
      const sc = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) });
      for (const pt of pts) {
        const P = pointBox(pt);
        // Ящик за каждым фасадом ящика: по ширине корпуса, по высоте фасада, в глубину на длину направляющих.
        for (const b of sc.items.filter(b => b.role === 'drawerFront')) {
          const m = sc.modules.find(c => c.productId === b.productId && b.x >= c.ox - 2 && b.x <= c.ox + c.W + 2); if (!m) continue;
          const slide = Math.max(250, Math.floor((m.D - 30) / 50) * 50), z0 = (m.oz || 0) + m.D - slide;
          const ox = Math.min(P.x + P.dx, m.ox + m.W - 30) - Math.max(P.x, m.ox + 30), oy = Math.min(P.y + P.dy, b.y + b.dy - 25) - Math.max(P.y, b.y + 15);
          if (ox <= 0.5 || oy <= 0.5 || z0 >= P.z + P.dz) continue;
          const fit = Math.floor((m.D + (m.oz || 0) - P.dz - 20) / 50) * 50, pr = order.products.find(p => p.id === b.productId) || {};
          out.push({ pointId: pt.id, point: pt, wall: n, productId: b.productId, product: pr.name || 'Модуль', partId: b.partId, part: 'Ящик', role: 'drawerBox',
            slide, fit: fit >= 250 ? fit : 0, cx: 0, cy: 0, cw: 0, ch: 0, mx: Math.round(pt.x - m.ox), my: Math.round(pt.y - m.oy) });
        }
        for (const b of sc.items) {
          if (b.role === 'door' || b.role === 'drawerFront' || b.role === 'drawerBox' || b.role === 'applFront' || b.role === 'doorRack' || b.role === 'slat') continue;
          const ox = Math.min(P.x + P.dx, b.x + b.dx) - Math.max(P.x, b.x), [lo, hi] = ox > 0 ? skewSpan(b, P.x, P.x + P.dx) : [b.y, b.y + b.dy], oy = Math.min(P.y + P.dy, hi) - Math.max(P.y, lo);
          if (ox <= 0.5 || oy <= 0.5 || b.z >= P.z + P.dz) continue;
          const m = sc.modules.find(c => c.productId === b.productId && b.x >= c.ox - 1 && b.x <= c.ox + c.W + 1) || {};
          const pr = order.products.find(p => p.id === b.productId) || {};
          out.push({ pointId: pt.id, point: pt, wall: n, productId: b.productId, product: pr.name || 'Модуль', partId: b.partId, part: b.name, role: b.role,
            // Центр выреза в детали от её левого и нижнего края (вид спереди) и размер выреза с запасом 10 мм на сторону.
            cx: Math.round(pt.x - b.x), cy: Math.round(pt.y - b.y), cw: Math.round(pt.w + 20), ch: Math.round(pt.h + 20),
            mx: Math.round(pt.x - (m.ox || 0)), my: Math.round(pt.y - (m.oy || 0)) });
        }
      }
    }
    return out;
  }
  const CUTTABLE = ['slatBase', 'back', 'shelf', 'bottom', 'side', 'partition', 'top'];
  const hitText = h => h.role === 'drawerBox' ? `${h.point.kindName} (${Math.round(h.point.x)}/${Math.round(h.point.y)}) мешает ящику «${h.product}» — ${h.fit ? `направляющие ${h.fit} мм вместо ${h.slide}` : 'нужен П-образный ящик или полка вместо ящика'}` :
    `${h.point.name || h.point.kindName} (${Math.round(h.point.x)}/${Math.round(h.point.y)}) попадает в ${ROLE_RU[h.role] || 'деталь «' + h.part + '»'} «${h.product}»` +
    (CUTTABLE.includes(h.role)
      ? ` — вырез ${h.cw}×${h.ch} мм, центр ${h.cx} от левого и ${h.cy} от нижнего края детали` : ' — сдвиньте модуль или уберите деталь');

  /** Заказ одной стены угловой кухни (1 — стартовая, 2 — боковая) для чертежа и подсчёта места. */
  function wallOrder(order, n) {
    const L = layoutOf(order);
    if (L.wallN === ISLAND) return order;
    if (+n === ISLAND) {
      const o = { ...order, products: order.products.filter(onIsland), layout: { ...L, corner: false, start: 'left', wallN: ISLAND, offsetFloor: 0, offsetUpper: 0, island: islandOf(order), full: order } }, I = o.layout.island;
      const p = o.products.find(q => q.source === 'template' && q.params.kind === 'baseCabinet' && q.params.facadeMaterialID), t = I.wrap && p ? thicknessOf(order, p.params.facadeMaterialID, 18) : 0;
      Object.assign(o.layout, { wrapT: t, backOver: (t ? t + 4 : 0) + islandOver(I) }); o.layout.wallLength = sceneRow(o, { noRoom: true, noPoints: true }).floorWidth || 600; return o;
    }
    if (!L.corner) return order.products.some(onIsland) ? { ...order, products: order.products.filter(p => !onIsland(p)), layout: { ...L, full: order } } : order;
    if (+n !== 2) return { ...order, products: order.products.filter(p => +p.wall !== 2 && !onIsland(p)), layout: { ...L, corner: false, wallN: 1, full: order } };
    const left = L.start !== 'right';
    const lay2 = { ...L, corner: false, wallLength: +L.wall2Length || 2000, start: left ? 'right' : 'left', offsetFloor: +L.baseDepth + 40, offsetUpper: +L.upperDepth, wallN: 2, full: order };
    return { ...order, products: order.products.filter(p => +p.wall === 2), layout: lay2 };
  }
  /** Проверка размеров изделия: что нельзя сделать или что поведёт и провиснет. Границы — обычная практика для ДСП и МДФ 16–18 мм. */
  const ZERO_SIZE = 'у детали нулевой или отрицательный размер';
  const LIMITS = { doorW: 600, doorH: 2400, slideW: 1200, slideH: 2750, doorMin: 200, shelf16: 1000, shelf18: 1100, liftW: 1800, liftMin: 205, liftMax: 600, drawerW: 1000, drawerH: 140, inner: 200 };
  function sizeWarnings(pr, order) {
    const out = [], n = v => Math.round(v), parts = productParts(pr, order);
    const built = pr.source === 'template' ? buildTemplate(pr.params, order, pr.id) : null, sliding = !!(built && built.sliding);
    const add = t => out.push(`«${pr.name || 'Модуль'}»: ${t}`);
    for (const d of parts) {
      const nm = d.name || '', L = +d.length || 0, W = +d.width || 0;
      if (d.lift) {
        if (L > LIMITS.liftMax) add(`подъёмный фасад высотой ${n(L)} мм: обычному подъёмнику нужно не больше ${LIMITS.liftMax}, разделите на два`);
        if (L < LIMITS.liftMin) add(`подъёмный фасад высотой ${n(L)} мм: обычному подъёмнику нужно не меньше ${LIMITS.liftMin}`);
        if (W > LIMITS.liftW) add(`подъёмный фасад ${n(W)} мм шире ${LIMITS.liftW} — разделите шкаф на два`);
      } else if (d.role === 'door' || (d.role === 'other' && /^двер/i.test(nm))) {
        const slide = sliding || /купе/i.test(nm), mw = slide ? LIMITS.slideW : LIMITS.doorW, mh = slide ? LIMITS.slideH : LIMITS.doorH;
        if (W > mw) add(`дверь ${n(W)} × ${n(L)} шире ${mw} мм — ${slide ? 'тяжела для роликов' : 'провиснет на петлях'}, добавьте дверь`);
        if (!slide && !d.noHinge && L > 0 && L < LIMITS.doorMin) add(`дверь высотой ${n(L)} мм слишком низкая для двух петель, нужно не меньше ${LIMITS.doorMin}: уменьшите ящики или уберите дверь`);
        if (L > mh) add(`дверь высотой ${n(L)} мм, больше ${mh} — ${slide ? 'проверьте систему купе' : 'может повести, разделите или поставьте выпрямитель'}`);
      }
      if (d.role === 'shelf') { const t = thicknessOf(order, d.materialID, 16), mx = t < 18 ? LIMITS.shelf16 : LIMITS.shelf18;
        if (L > mx) add(`полка ${n(L)} мм прогнётся (для ${t} мм не больше ${mx}), поставьте стойку`); }
      if (d.role === 'drawerFront') {
        if (L < LIMITS.drawerH) add(`фасад ящика ${n(L)} мм ниже короба ${T.drawerBox} мм с зазором — ${built && built.drawerFronts && new Set(built.drawerFronts).size > 1 ? 'сделайте его выше' : 'уменьшите число ящиков'}`);
        if (W > LIMITS.drawerW) add(`ящик ${n(W)} мм шире ${LIMITS.drawerW} — разделите на два`);
      }
    }
    slopeWarnings(pr, order).forEach(add);
    if (built && isSlats(pr.params)) slatWarnings(pr, order).forEach(add);
    if (built) {
      if (built.pantry) { const q = built.pantry, w = pr.params.pantry, asks = (v, n) => v != null && +v > n;
        if (q.why) add(`кладовая не поставлена: ${q.why}`);
        else {
          if (asks(w.drawers, q.drawers)) add(`внутренних ящиков помещается ${q.drawers}, а не ${+w.drawers}`);
          if (asks(w.racks, q.racks)) add(q.maxR ? `полок на дверце помещается ${q.racks}, а не ${+w.racks}` : `дверца ${n(q.dw)} мм узкая для полок, нужно от ${PANTRY.doorMin}`);
          if (q.hidden) add(`на месте внутренних ящиков стояли полки или штанги: ${q.hidden} шт. не делаем, они есть в «Наполнении»`);
        } }
      (built.innerDrawers || []).filter(q => !q.fits).forEach(q => add(`внутренний ящик не поместится за фасадом ${n(q.front)} мм, нужен фасад от ${q.need} — уменьшите число ящиков или сделайте этот фасад выше`));
      if (built.W - 2 * built.t < LIMITS.inner && !applOf(pr) && +pr.params.drawers) add(`внутри ${n(built.W - 2 * built.t)} мм — слишком узко для ящика`);
      if (parts.some(d => !(+d.length > 0) || !(+d.width > 0))) add(ZERO_SIZE);
      // Петлям нужна боковина или стойка рядом с краем двери.
      if (!sliding) {
        const geo = parts.flatMap(d => partGeo(d, order).map(g => ({ d, g }))), doors = geo.filter(x => x.d.role === 'door' && !x.d.lift), sides = hingeSides(pr.params, doors.length);
        const verts = geo.filter(x => x.d.role === 'side' || x.d.role === 'partition');
        doors.forEach(({ g }, i) => { const ex = sides[i] ? g.x : g.x + g.dx;
          if (!verts.some(v => v.g.x - 25 <= ex && v.g.x + v.g.dx + 25 >= ex && v.g.y < g.y + g.dy && v.g.y + v.g.dy > g.y)) add(`двери ${i + 1} не на что повесить петли ${sides[i] ? 'слева' : 'справа'} — нужна стойка или другая сторона петель`); });
        const lids = geo.filter(x => x.d.role === 'top' || (x.d.role === 'shelf' && /стац/i.test(x.d.name || '')));
        geo.filter(x => x.d.lift).forEach(({ g }) => { const top = g.y + g.dy;
          if (!lids.some(v => Math.abs(v.g.y - top) < 40)) add(`нижнему подъёмному фасаду не на что повесить петли — нужна стационарная полка на высоте ${n(top - 7)} мм`); });
      }
    }
    return [...new Set(out)];
  }
  /** Проверка расстановки: модули длиннее стены, верхние над пеналами, выше потолка. */
  function layoutWarnings(order) { return [...new Set(layoutIssues(order).map(q => q.text))]; }
  /** То же с адресом: kind — 'wall' (расстановка), 'size' (размеры модуля), 'cut' (вырез под вывод), 'hit' (вывод мешает); productId — чей модуль. */
  function layoutIssues(order) {
    const L = layoutOf(order), out = [], add = (kind, text, productId) => out.push({ kind, text, productId });
    const walls = roomWalls(order).map(n => [n, wallOrder(order, n)]);
    for (const [n, o] of walls) {
      if (!o.products.length) continue;
      const sc = sceneRow(o, { noRoom: true, wallY: upperY(order) }), Lw = layoutOf(o), WL = +Lw.wallLength || 0, off = +Lw.offsetFloor || 0, offU = +Lw.offsetUpper || 0;
      const nm = n ? `стены ${n}` : 'стены';
      if (sc.floorWidth + off > WL + 1) add('wall', `Нижние модули ${nm} длиннее стены на ${Math.round(sc.floorWidth + off - WL)} мм`);
      if (sc.upperWidth + offU > WL + 1) add('wall', `Верхние модули ${nm} длиннее стены на ${Math.round(sc.upperWidth + offU - WL)} мм`);
      const tall = sc.modules.filter(c => c.kind !== 'wallCabinet' && c.kind !== 'baseCabinet');
      const up = sc.modules.filter(c => c.kind === 'wallCabinet' && !c.on);
      // Поднятый фасад уходит выше шкафа: при угле 107° примерно на 0,29 своей высоты (данные Blum для AVENTOS HK).
      const lifted = new Map();
      for (const b of sc.items) if (b.lift) { const c = lifted.get(b.productId); if (!c || b.y > c.y) lifted.set(b.productId, b); }
      for (const [id, b] of lifted) { const room = +Lw.wallHeight - b.y - b.dy, need = Math.ceil((b.dy * 0.29 - 15 + b.dz) / 10) * 10, p = order.products.find(q => q.id === id);
        if (room >= 0 && room < need) add('wall', `«${p ? p.name : 'Верхний'}»: над поднятым фасадом до потолка ${Math.round(room)} мм, для полного открывания нужно около ${need} — ограничьте угол подъёма или опустите шкаф`, id); }
      for (const u of up) for (const t of tall) {
        const ov = Math.min(u.ox + u.W, t.ox + t.W) - Math.max(u.ox, t.ox);
        if (ov > 1 && t.oy + t.H > u.oy + 1) { const pu = order.products.find(p => p.id === u.productId), pt = order.products.find(p => p.id === t.productId);
          add('wall', `«${pu ? pu.name : 'Верхний'}» залезает на «${pt ? pt.name : 'шкаф'}» на ${Math.round(ov)} мм по ширине`, u.productId); }
      }
      // Кладовой мало 90°: стеллаж на дверце должен уйти из проёма, это примерно 135°. Мешает стена или более глубокий сосед.
      for (const c of sc.modules) {
        const pr = o.products.find(p => p.id === c.productId), bi = sc.items.filter(b => b.productId === c.productId && b.x >= c.ox - 2 && b.x < c.ox + c.W), leafs = bi.filter(b => b.role === 'door');
        if (!pr || !bi.some(b => b.role === 'innerDrawer') || !bi.some(b => b.role === 'doorRack') || !leafs.length) continue;
        const sides = hingeSides(hingeSrc(pr), leafs.length), deep = sc.modules.filter(m => m !== c && m.kind !== 'wallCabinet' && m.D > c.D + 60);
        for (const left of [true, false]) {
          const leaf = leafs.find((b, i) => sides[i] === left); if (!leaf) continue;
          const need = Math.ceil(leaf.dx * 0.71 / 10) * 10, edge = left ? c.ox : c.ox + c.W;
          const dist = left ? edge - Math.max(0, ...deep.map(m => m.ox + m.W).filter(x => x <= edge + 1)) : Math.min(WL, ...deep.map(m => m.ox).filter(x => x >= edge - 1)) - edge;
          if (dist < need && dist > -1) add('wall', `«${pr.name}»: ${left ? 'слева' : 'справа'} до стены или глубокого соседа ${Math.round(dist)} мм, дверца откроется примерно на 90° и её полки не пустят внутренние ящики. Нужно ${need} мм: переставьте шкаф${leafs.length === 1 ? ', поменяйте сторону петель' : ''} или уберите полки на дверцах`, pr.id);
        }
      }
      const topU = Math.max(0, ...up.map(u => u.oy + u.H)), topT = Math.max(0, ...tall.map(t => t.oy + t.H));
      if (Math.max(topU, topT) > +L.wallHeight + 1) add('wall', `Модули ${nm} выше потолка на ${Math.round(Math.max(topU, topT) - L.wallHeight)} мм`);
    }
    if ((L.tops || []).length) topIssues(order).forEach(q => out.push({ kind: 'wall', text: q.text, topId: q.topId }));
    for (const pr of order.products) sizeWarnings(pr, order).forEach(t => add('size', t, pr.id));
    for (const h of pointHits(order)) add(CUTTABLE.includes(h.role) ? 'cut' : 'hit', hitText(h), h.productId);
    return out;
  }
  // ——— Черновой и чистовой замер ———
  // survey.fine: rough — размеры и цена до ремонта, v — чистовые размеры, done — дата, когда чистовые размеры взяты в заказ.
  // Пока done нет, чистовые размеры лежат отдельно и заказ не меняют: сначала видно, что из-за них изменится.
  const FINE_SIZES = [['wallLength', 'Длина стены'], ['wallHeight', 'Высота потолка'], ['wall2Length', 'Длина стены 2']];
  /** Цена комнаты сама по себе: монтаж и услуги за заказ целиком к замеру одной комнаты не относятся. */
  const roomPrice = o => estimate(o.room ? { ...o, laborCost: 0, services: (o.services || []).filter(v => v.unit !== 'order' && v.unit !== 'qty') } : o).total;
  const roomView = order => roomsOf(order).find(r => !r.room || r.room.id === order.roomId) || order;
  function fineStart(order) {
    const L = layoutOf(order), rough = {};
    FINE_SIZES.forEach(([k]) => { if (k !== 'wall2Length' || L.corner) rough[k] = +L[k] || 0; });
    (L.points || []).forEach(p => ['x', 'y'].forEach(a => { if (+p[a] > 0) rough[`pt:${p.id}:${a}`] = +p[a]; }));
    order.survey ||= { photos: [] }; order.survey.photos ||= [];
    // Кривизну после ремонта меряют заново: прежние числа ждут в bentWas, пока чистовой замер не отменят.
    const was = order.survey.bent; if (was) order.survey.bent = bentNew();
    order.survey.fine = { rough, price: roomPrice(roomView(order)), at: today(), v: {}, done: '', ...(was ? { bentWas: was } : {}) };
    return order.survey.fine;
  }
  function fineCancel(order) { const f = order.survey.fine; if (f.bentWas) order.survey.bent = f.bentWas; else delete order.survey.bent; delete order.survey.fine; }
  // ——— Кривые стены и углы ———
  // survey.bent: w[стена] — ширина у пола, по центру, у потолка; c[стена] — диагональ левого и правого угла между метками по 600 мм.
  const LEG = 600, SQUARE = 849, bentNew = () => ({ w: { 1: ['', '', ''], 2: ['', '', ''] }, c: { 1: ['', ''], 2: ['', ''] } });
  /** Общий угол двух стен — один замер: он хранится у первой стены. Возвращает [стена, сторона]. */
  function bentCorner(order, n, side) { const L = layoutOf(order), at1 = L.start === 'right' ? 1 : 0; return L.corner && +n === 2 && side === 1 - at1 ? [1, at1] : [+n || 1, side]; }
  /** Что вышло по замеру стены n (1 или 2). Мебель прямоугольная и встаёт от самого узкого места, а в остром углу стена ещё и подходит к фасаду.
   *  off — на сколько боковая стена у фасада ближе (плюс) или дальше (минус), чем у задней стены; size — размер в заказ, null, пока не хватает ширины или число похоже на опечатку. */
  function bentWall(order, n = 1) {
    const L = layoutOf(order), B = (order.survey || {}).bent || bentNew(), num = v => +v > 0 ? +v : 0;
    const w = B.w[n].map(num), c = [0, 1].map(s => { const [k, i] = bentCorner(order, n, s); return num(B.c[k][i]); }), have = w.filter(Boolean);
    const o = wallOrder(order, n), depth = o.products.length ? Math.round(sceneRow(o, { noRoom: true, noPoints: true }).depth) : (+L.baseDepth || 560) + 20;
    const min = have.length ? Math.min(...have) : 0, max = have.length ? Math.max(...have) : 0, spread = max - min;
    const badC = c.map(x => !!x && (x < 700 || x > 1000)), badW = spread > 150;
    const off = c.map((x, i) => { if (!x || badC[i]) return 0; const v = depth / Math.tan(Math.acos((2 * LEG * LEG - x * x) / (2 * LEG * LEG))); return Math.abs(v) < 1 ? 0 : v > 0 ? Math.ceil(v) : Math.round(v); });
    const missing = 3 - have.length, ready = !missing && !badW && !badC.some(Boolean), size = ready ? Math.floor(min - Math.max(0, off[0]) - Math.max(0, off[1])) : null;
    const now = +L[+n === 2 ? 'wall2Length' : 'wallLength'] || 0;
    // Самая широкая щель у фасада, в сумме с двух сторон.
    return { n: +n, w, c, min, max, spread, narrow: w.indexOf(min), off, badC, badW, depth, missing, size, gap: size == null ? null : Math.round(max - off[0] - off[1] - size), now };
  }
  const bentWalls = order => (order.survey || {}).bent ? (layoutOf(order).corner ? [1, 2] : [1]).map(n => bentWall(order, n)) : [];
  /** Размер по кривой стене — в заказ. Пока идёт чистовой замер, он встаёт в его таблицу, а заказ не меняется. */
  function bentApply(order, n) {
    const b = bentWall(order, n), key = +n === 2 ? 'wall2Length' : 'wallLength', f = order.survey.fine; if (b.size == null) return '';
    if (f && key in f.rough) f.v[key] = b.size;
    if (f && !f.done) return 'fine';
    order.layout[key] = b.size; order.layout[+n === 2 ? 'want2' : 'want1'] = b.size; return 'order';
  }
  /** Размеры парами: черновой, чистовой, разница. Удалённая точка из списка уходит. */
  function fineRows(order) {
    const f = (order.survey || {}).fine; if (!f) return [];
    const L = layoutOf(order), pts = L.points || [];
    return Object.entries(f.rough).map(([key, was]) => {
      const m = /^pt:([^:]+):([xy])$/.exec(key), i = m ? pts.findIndex(p => p.id === m[1]) : -1; if (m && i < 0 || key === 'wall2Length' && !L.corner) return null;
      const now = +f.v[key] > 0 ? +f.v[key] : null;
      return { key, name: m ? `${i + 1}. ${pointOf(pts[i]).kindName}: ${m[2] === 'x' ? 'от угла' : 'от пола'}` : key === 'wallLength' && L.corner ? 'Длина стены 1' : FINE_SIZES.find(q => q[0] === key)[1], was, now, diff: now == null ? null : now - was };
    }).filter(Boolean);
  }
  /** Заказ с чистовыми размерами. Незаполненные остаются черновыми. */
  function fineOrder(order) {
    const L = JSON.parse(JSON.stringify(layoutOf(order)));
    fineRows(order).forEach(q => { if (q.now == null) return; const m = /^pt:([^:]+):([xy])$/.exec(q.key); if (m) L.points.find(p => p.id === m[1])[m[2]] = q.now; else L[q.key] = q.now; });
    return { ...order, layout: L };
  }
  // Свободное место и модули, которые не помещаются по длине стены или под потолок.
  function wallFit(order) {
    const L = layoutOf(order);
    return (L.corner ? [1, 2] : [0]).map(n => {
      const o = wallOrder(order, n), l = layoutOf(o), WL = +l.wallLength || 0, sc = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }), name = id => (order.products.find(p => p.id === id) || {}).name;
      const names = f => [...new Set(sc.modules.filter(f).map(m => m.productId))].map(name).filter(Boolean);
      return { n, floor: sc.floorWidth ? WL - (+l.offsetFloor || 0) - sc.floorWidth : null, upper: sc.upperWidth ? WL - (+l.offsetUpper || 0) - sc.upperWidth : null, long: names(m => m.ox < -1 || m.ox + m.W > WL + 1), high: names(m => m.oy + m.H > +L.wallHeight + 1) };
    });
  }
  // ——— Подгонка ряда под стену ———
  /** Модуль новой ширины: стойки, полки и штанги внутри остаются на своих долях ширины. */
  function widen(p, w) {
    const k = w / +p.width, q = { ...p, width: w };
    if (p.inner) q.inner = Object.fromEntries(Object.entries(p.inner).map(([n, a]) => [n, Array.isArray(a) ? a.map(v => +v.x ? { ...v, x: Math.round(+v.x * k) } : v) : a]));
    return q;
  }
  /** Проверка новой ширины: не появится ли замечание, которого при нынешней ширине нет, и поместятся ли детали на лист. */
  function widthOk(order, p) { const ok = paramsOk(order, p); return w => ok(widen(p.params, w)); }
  function paramsOk(order, p) {
    const trim = +(order.cutting || {}).trim || 0;
    const warns = q => { const pr = { ...p, params: q }, out = [...sizeWarnings(pr, order), ...insideWarnings(pr, order)].map(t => t.replace(/\d+/g, '#'));
      productParts(pr, order).forEach(d => { const m = order.materials.find(x => x.id === d.materialID); if (!m) return; const a = m.sheetLength - 2 * trim, b = m.sheetWidth - 2 * trim;
        if (!(d.length <= a && d.width <= b || !m.hasGrain && d.width <= a && d.length <= b)) out.push('лист ' + d.id); });
      return out; };
    const now = new Set(warns(p.params)); return q => warns(q).every(t => now.has(t));
  }
  // Шире одним корпусом шкаф не делаем: дно и крыша не войдут в лист 2800 с запасом на обрезку.
  const CASE_MAX = 2700;
  /** Сколько дверей и какие секции нужны шкафу шириной w. Распашные двери по две на секцию: у петель всегда есть боковина или стойка.
   *  need — сколько дверей и секций уже есть, меньше не станет. Возвращает двери и границы секций (координаты осей стоек с краями). */
  function wardrobePlan(w, slide, need = {}) {
    const doors = Math.max(slide ? 2 : 1, need.doors || 0, Math.ceil(w / (slide ? 1000 : 500)));
    const at = [0];
    if (slide) { const n = Math.max(need.sections || 1, Math.ceil(w / 1000)); for (let i = 1; i < n; i++) at.push(w * i / n); }
    else for (let i = 2; i < doors; i += 2) at.push(w * i / doors);
    return { doors, at: at.concat(w) };
  }
  /** Наполнение по секциям: fill(i) даёт { shelves: [{ y, fixed }], rods: [y] } для секции i. */
  function sectionsInner(at, t, fill) {
    const inner = { partitions: at.slice(1, -1).map(x => ({ x: Math.round(x - t / 2), y0: null, y1: null })), shelves: [], rods: [] };
    for (let i = 0; i + 1 < at.length; i++) { const x = Math.round((at[i] + at[i + 1]) / 2), f = fill(i);
      (f.shelves || []).forEach(q => inner.shelves.push(q.fixed ? { x, y: q.y, fixed: true } : { x, y: q.y })); (f.rods || []).forEach(y => inner.rods.push({ x, y })); }
    return inner;
  }
  /** Шкаф шириной w с добавленными дверями и секциями. Новые секции повторяют наполнение прежних по порядку.
   *  null — если шкаф так не вырастить: ящики, техника, правленые детали, стойки не во всю высоту. */
  function growWardrobe(order, p, w) {
    const q = p.params, inn = q.inner || {}, posts = [...(inn.partitions || [])].sort((a, b) => a.x - b.x);
    if (kindOf(p) !== 'wardrobe' || !canWiden(p) || !(+q.doors > 0) || +q.drawers > 0 || w > CASE_MAX || posts.some(x => +x.y0 || +x.y1) || Object.keys(q.over || {}).length) return null;
    const b = buildTemplate(q, order, p.id), t = b.t, W = +q.width, edge = [0, ...posts.map(x => +x.x + t / 2), W], slide = !!b.sliding;
    const shelves = q.inner ? inn.shelves || [] : b.parts.filter(d => d.role === 'shelf').flatMap(d => d.geo).map(g => ({ x: g.x + g.dx / 2, y: Math.round(g.y) }));
    const old = edge.slice(1).map((x, i) => { const here = v => { const c = +v.x || W / 2; return c >= edge[i] && c < x; }; return { shelves: shelves.filter(here).map(v => ({ y: +v.y, fixed: v.fixed })), rods: (inn.rods || []).filter(here).map(v => +v.y) }; });
    const plan = wardrobePlan(w, slide, { doors: +q.doors, sections: old.length }), out = { ...q, width: w, doors: plan.doors, shelves: 0, inner: sectionsInner(plan.at, t, i => old[i % old.length]) };
    delete out.hinges; return clearHinges(order, { ...p, params: out }).params;
  }
  /** Можно ли тянуть ширину: у техники, угловых модулей и модулей из деталей она своя. */
  const canWiden = pr => pr.source === 'template' && !applOf(pr) && !isSlope(pr.params) && !pr.params.on && !(+pr.params.blind > 0) && !pr.fixW;
  /** Подогнать ряд (upper — верхние) стены n (0 — стена одна) так, чтобы у стены осталось gap мм.
   *  Разница делится по ширине модулей, каждый остаётся в пределах, где двери не провиснут и полки не прогнутся.
   *  Возвращает { list: [{ id, name, was, now }], left } — left: сколько ещё свободно (или не хватает, если меньше нуля). */
  function fitRow(order, n, upper, gap = 0) {
    const o = wallOrder(order, n), L = layoutOf(o), sc = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }), isUp = k => k === 'wallCabinet';
    const hang = hangOf(o.products), row = o.products.filter(p => !hang.has(p) && isUp(kindOf(p)) === !!upper && sc.modules.some(m => m.productId === p.id)), used = upper ? sc.upperWidth : sc.floorWidth;
    let left = Math.round(+L.wallLength - (+(upper ? L.offsetUpper : L.offsetFloor) || 0) - gap - used);
    const mv = row.filter(canWiden).map(p => {
      const was = +p.params.width, fits = widthOk(order, p);
      const low = Math.max(200, p.params.hob ? 600 : p.params.sink ? 500 : was / 2), end = left > 0 ? Math.min(2 * was, was + left) : Math.min(was, Math.max(low, was + left)); let a = was, b = Math.round(end);
      if (!fits(b)) while (Math.abs(b - a) > 1) { const c = Math.round((a + b) / 2); if (fits(c)) a = c; else b = c; } else a = b;
      return { p, was, now: was, lim: a, q: Math.max(1, Math.round(+p.quantity || 1)) };
    });
    const dir = Math.sign(left), room = m => (m.lim - m.now) * dir;
    // Сначала доли по ширине, потом остаток по миллиметру самым широким.
    for (let k = 0; k < 30 && left * dir > 0; k++) {
      const open = mv.filter(m => room(m) > 0), sum = open.reduce((a, m) => a + m.was * m.q, 0), all = left * dir; if (!open.length) break;
      let moved = 0; for (const m of open) { const d = Math.min(room(m), Math.floor(all * m.was / sum)); m.now += d * dir; left -= d * dir * m.q; moved += d; }
      if (!moved) { for (const m of open.sort((a, b) => b.was - a.was)) if (left * dir >= m.q) { m.now += dir; left -= dir * m.q; moved++; } if (!moved) break; }
    }
    // Двери и полки упёрлись в предел, а место ещё есть: шкафу добавляются двери и секции.
    if (left > 0 && !upper) for (const m of mv.filter(m => m.q === 1).sort((a, b) => b.was - a.was)) {
      const w = Math.min(CASE_MAX, m.now + left), g = w > m.now ? growWardrobe(order, m.p, w) : null;
      if (!g || !paramsOk(order, m.p)(g)) continue;
      left -= w - m.now; m.now = w; m.params = g; if (left <= 0) break;
    }
    return { list: mv.filter(m => m.now !== m.was).map(m => ({ id: m.p.id, name: m.p.name, was: m.was, now: m.now, ...(m.params ? { params: m.params, doors: [+m.p.params.doors, m.params.doors] } : {}) })), left: left + 0, row: row.length, fixed: row.length - mv.length };
  }
  /** Подогнать всю стену: нижний ряд по стене, верхний едет за нижним. Швы, стоявшие друг над другом, там и остаются, вытяжка остаётся над плитой.
   *  len — новая длина стены (без неё — та, что в заказе). Меняет заказ. */
  function fitWall(order, n, gap, len) {
    const L = order.layout, key = n === 2 ? 'wall2Length' : 'wallLength', old = +layoutOf(order)[key], view = () => wallOrder(order, n), isUp = p => kindOf(p) === 'wallCabinet';
    const width = p => { const m = sceneRow(view(), { noRoom: true, noPoints: true }).modules.find(q => q.productId === p.id); return m ? m.W : 0; };
    const seams = up => { const o = view(), l = layoutOf(o); let x = +(up ? l.offsetUpper : l.offsetFloor) || 0; const hang = hangOf(o.products); return o.products.filter(p => !hang.has(p) && isUp(p) === up).map(p => { x += Math.max(0, +p.gapBefore || 0); const a = x, w = width(p), q = Math.max(1, Math.round(+p.quantity || 1)); x += w * q; return { p, a, b: x, w, q }; }); };
    const low0 = seams(false), up0 = seams(true); if (len > 0) L[key] = len;
    const f = fitRow(order, n, false, gap); fitApply(order, f); const low1 = seams(false), end = +layoutOf(order)[key];
    const pts = [[0, 0], ...low0.flatMap((m, i) => [[m.a, low1[i].a], [m.b, low1[i].b]])]; if (old > pts[pts.length - 1][0]) pts.push([old, Math.max(end, pts[pts.length - 1][1])]);
    const T = x => { for (let i = 1; i < pts.length; i++) { const [a, A] = pts[i - 1], [b, B] = pts[i]; if (x <= b && b > a) return Math.round(A + (x - a) * (B - A) / (b - a)); } const z = pts[pts.length - 1]; return Math.round(z[1] + x - z[0]); };
    if (up0.length && hasUpperWindow(order, n)) { const u = fitUppers(order, n, gap); return { grown: f.list.filter(q => q.doors), left: f.left, short: u.left > m1(up0) ? u.left : 0 }; }
    const keep = up0.map(m => ({ params: m.p.params, gap: m.p.gapBefore }));
    let x = +(layoutOf(view()).offsetUpper) || 0, short = 0;
    for (const m of up0) {
      let a = Math.max(x, T(m.a)), w = m.w; const b = Math.min(end, Math.max(a, T(m.b)));
      if (canWiden(m.p)) { const ok = widthOk(order, m.p); let hi = Math.floor((b - a) / m.q), lo = Math.min(w, hi); if (hi < 200) hi = lo = w; if (!ok(hi)) { while (hi - lo > 1) { const c = (lo + hi) >> 1; if (ok(c)) lo = c; else hi = c; } w = lo; } else w = hi; m.p.params = widen(m.p.params, w); }
      else a = Math.max(x, Math.round(a + (b - a - w * m.q) / 2));
      short += Math.max(0, b - a - w * m.q);
      const g = Math.round(a - x); if (g > 0) m.p.gapBefore = g; else delete m.p.gapBefore; x = a + w * m.q;
    }
    // Верхние упёрлись в предел ширины. Если под ними нет пенала и вытяжки, ставим их вплотную, а остаток оставляем у стены одним куском.
    if (short > m1(up0) && up0.every(m => canWiden(m.p)) && low0.every(m => kindOf(m.p) === 'baseCabinet')) {
      up0.forEach((m, i) => { m.p.params = keep[i].params; if (keep[i].gap == null) delete m.p.gapBefore; else m.p.gapBefore = keep[i].gap; });
      const u = fitRow(order, n, true, Math.max(gap, end - T(up0[up0.length - 1].b))); fitApply(order, u); short = Math.max(0, u.left);
    }
    return { grown: f.list.filter(q => q.doors), left: f.left, short: short > m1(up0) ? short : 0 };
  }
  const m1 = a => a.length + 1; // миллиметр на модуль уходит в округление
  /** Записать подогнанные ширины в заказ. */
  const fitApply = (order, fit) => { fit.list.forEach(q => { const p = order.products.find(x => x.id === q.id); if (p) p.params = q.params || widen(p.params, q.now); }); fitHung(order); };

  /** Что изменится от чистовых размеров: чего не было по черновым. bad — мешает поставить мебель, иначе подсказка. */
  function fineEffects(order) {
    order = roomView(order); const next = fineOrder(order), was = new Set(layoutIssues(order).map(q => q.text)), out = [];
    if (!order.products.length) return out;
    const a = wallFit(order), b = wallFit(next), q = l => l.map(n => `«${n}»`).join(', ');
    b.forEach((w, i) => {
      const wall = w.n ? ` на стене ${w.n}` : '', long = w.long.filter(n => !a[i].long.includes(n)), high = w.high.filter(n => !a[i].high.includes(n));
      if (long.length) out.push({ bad: true, text: `Не помещается${wall}: ${q(long)}. Не хватает ${Math.round(-Math.min(w.floor ?? 0, w.upper ?? 0))} мм` });
      if (high.length) out.push({ bad: true, text: `Выше потолка${wall}: ${q(high)}` });
      [['floor', 'внизу'], ['upper', 'вверху']].forEach(([k, t]) => { if (a[i][k] != null && Math.abs(a[i][k]) < 20 && w[k] >= 20) out.push({ text: `Ряд ${t}${wall} был вплотную, теперь останется щель ${Math.round(w[k])} мм. Закройте её планкой или сделайте модуль шире` }); });
    });
    layoutIssues(next).forEach(x => { if (!was.has(x.text) && !(x.kind === 'wall' && /длиннее стены|выше потолка/.test(x.text))) out.push({ bad: x.kind !== 'cut', text: x.text, productId: x.productId }); });
    return out;
  }
  function fineApply(order) { const f = order.survey.fine; order.layout = fineOrder(order).layout; Object.assign(order.layout, { want1: +order.layout.wallLength || 0, highSet: true }, order.layout.corner ? { want2: +order.layout.wall2Length || 0 } : {}); f.done = today(); }
  /** Комнаты с мебелью, где чистового замера ещё нет. */
  const fineMissing = order => roomsOf(order).filter(r => r.products.length && !((r.survey || {}).fine || {}).done);

  function hingePlates(plan) {
    const m = new Map(), n = Math.round;
    plan.holes.filter(h => h.kind === 'plate' && h.ax === 'x').forEach((h, i) => { if (i % 2 === 0) m.set(h.partId + h.k + n(h.y + 16) + n(h.x), { x: h.x, y: h.y + 16, z: h.z }); });
    return m;
  }
  /** Сдвинуть полки, которые попали на петлю, на ближайшее свободное место. Меняет модуль. */
  function clearHinges(order, pr) {
    if (isSlope(pr.params)) return pr; // полки под скосом сами обходят петли
    const b = buildTemplate(pr.params, order, pr.id), t = b.t; if (b.pantry && b.pantry.inset) return pr; // полки не доходят до петель
    const ys = [...hingePlates(productDrill(pr, order).plan).values()].map(h => h.y); if (!ys.length) return pr;
    const busy = y => ys.find(h => h > y - 31 && h < y + t + 31), inn = pr.params.inner;
    const shelves = inn ? inn.shelves || [] : b.parts.filter(d => d.role === 'shelf').flatMap(d => d.geo).map(g => ({ x: Math.round(g.x + g.dx / 2), y: Math.round(g.y) }));
    if (!shelves.some(q => busy(+q.y) != null)) return pr;
    pr.params.inner = { partitions: [], rods: [], ...(inn || {}), shelves: shelves.map(q => { const h = busy(+q.y); if (h == null) return q; const lo = Math.floor(h - t - 31), hi = Math.ceil(h + 31); return { ...q, y: q.y - lo < hi - q.y ? lo : hi }; }) };
    return pr;
  }
  /** Что внутри модуля мешает друг другу: полки, стойки, ящики, петли и штанга. */
  function insideWarnings(pr, order) {
    const out = [], n = v => Math.round(v), add = t => out.push(`«${pr.name || 'Модуль'}»: ${t}`), tpl = pr.source === 'template';
    const b = tpl ? buildTemplate(pr.params, order, pr.id) : null, { geo, plan } = productDrill(pr, order);
    const kind = d => tpl ? (d.role === 'shelf' ? 'h' : d.role === 'partition' ? 'v' : '') : alignKind(d);
    const own = geo.filter(x => kind(x.d)), solid = geo.filter(x => tpl ? ['side', 'top', 'bottom', 'rail', 'shelf', 'partition'].includes(x.d.role) : x.d.pos && x.d.pos.o !== 'f');
    const deep = (a, c) => ['x', 'y', 'z'].every(k => Math.min(a[k] + a['d' + k], c[k] + c['d' + k]) - Math.max(a[k], c[k]) > 2);
    const nm = x => `${(x.d.name || 'деталь').toLowerCase()}${kind(x.d) === 'h' ? ` на высоте ${n(x.g.y)}` : kind(x.d) === 'v' ? ` в ${n(x.g.x)} мм от левого края` : ''}`;
    own.forEach((a, i) => solid.forEach(c => { if (a !== c && !(own.indexOf(c) >= 0 && own.indexOf(c) < i) && deep(a.g, c.g)) add(`${nm(a)} и ${nm(c)} занимают одно место`); }));
    if (b && !applOf(pr) && +pr.params.drawers > 0) {
      const top = b.drawersTop || b.H;
      if (b.D < 270) add(`глубина ${n(b.D)} мм мала для ящика: нужно не меньше 270`);
      own.forEach(x => { if (kind(x.d) === 'h' ? x.g.y < top - 40 : x.g.y < top - 40 && x.g.y + x.g.dy > b.innerBottom + 1) add(`${nm(x)} мешает ящикам: они занимают место ${b.drawersTop ? `до ${n(top)} мм от низа` : 'на всю высоту'}`); });
    }
    // Планка петли (около 60 мм по высоте) и полка у той же боковины.
    const hinge = hingePlates(plan);
    own.filter(x => kind(x.d) === 'h').forEach(({ d, g }) => { for (const h of hinge.values()) { if (g.z + g.dz < h.z - 25) continue;
      if ((Math.abs(g.x - h.x) < 5 || Math.abs(g.x + g.dx - h.x) < 5) && h.y > g.y - 30 && h.y < g.y + g.dy + 30) { add(`${nm({ d, g })} попадает на петлю (${n(h.y)} мм от низа) — сдвиньте полку на ${n(h.y > g.y + g.dy / 2 ? g.y + g.dy + 30 - h.y : h.y - g.y + 30) + 1} мм ${h.y > g.y + g.dy / 2 ? 'ниже' : 'выше'}`); break; }
    } });
    if (b && b.innerGeo.rods.length && b.D < 480 && +pr.params.doors > 0) add(`глубина ${n(b.D)} мм: плечики на штанге вдоль шкафа не поместятся за дверью, обычно нужно от 500`);
    return [...new Set(out)];
  }
  /** Номера модулей на чертеже: Н1, Н2… — на полу, В1, В2… — навесные. */
  function modCodes(order) {
    const codes = {}; let nb = 0, nu = 0;
    order.products.forEach(p => { codes[p.id] = kindOf(p) === 'wallCabinet' ? 'В' + (++nu) : 'Н' + (++nb); });
    return codes;
  }
  // Пересечение выпуклых контуров в плане (вид сверху) глубже tol мм.
  function polyHit(A, B, tol = 0.5) {
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], len = Math.hypot(x1 - x0, y1 - y0); if (len < 1e-6) continue;
      const nx = (y1 - y0) / len, ny = (x0 - x1) / len, pr = Q => Q.map(([x, y]) => x * nx + y * ny), a = pr(A), b = pr(B);
      if (Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) <= tol) return false;
    }
    return true;
  }
  const HANDLE_OUT = 30;
  /** Что заденут двери и ящики в углу: на одной прямой стене соседние двери открываются каждая над своим местом.
   *  type 'block' — упрётся в закрытый модуль или его ручку, 'pair' — заденут друг друга, если открыть вместе. */
  function openingClashes(order) {
    const L = layoutOf(order); if (!L.corner) return [];
    const left = L.start !== 'right', WL = +L.wallLength || 3000, WL2 = +L.wall2Length || 2000, codes = modCodes(order), wy = upperY(order);
    const rect = b => [[b.x, b.z], [b.x + b.dx, b.z], [b.x + b.dx, b.z + b.dz], [b.x, b.z + b.dz]];
    // Стена 2 → общие координаты комнаты, как в 3D.
    const tr = n => ([x, z]) => n === 1 ? [x, z] : left ? [z, WL2 - x] : [WL - z, x];
    const sweep = (f, cut = 0) => {
      // cut — отступ от угла: с глухой частью фасад становится уже, с зазором сдвигается весь модуль.
      const near0 = (f.n === 1) === left, dx = f.dx - (f.blind ? cut : 0), x = f.x + (near0 ? cut : f.blind ? 0 : -cut);
      if (f.drawer) return rect({ x, dx, z: f.z, dz: f.dz + f.out });
      const hx = f.hl ? x : x + dx, k = f.hl ? 1 : -1;
      return [[hx, f.z], [hx + k * dx, f.z], ...Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 * i / 9; return [hx + k * dx * Math.cos(a), f.z + Math.max(f.dz, dx * Math.sin(a))]; })];
    };
    const walls = [1, 2].map(n => {
      const row = wallOrder(order, n), sc = sceneRow(row, { noRoom: true, noPoints: true, wallY: wy }), fronts = [], still = [], seen = {};
      for (const b of sc.items) {
        const pr = order.products.find(p => p.id === b.productId); if (!pr) continue;
        still.push({ b, y: b.y, dy: b.dy, poly: rect(b).map(tr(n)) });
        const door = b.role === 'door', dish = b.role === 'applFront', lift = !!b.lift, drawer = b.role === 'drawerFront' || dish || lift; if (!door && !drawer) continue;
        if (door && pr.source === 'template' && pr.params.doorType === 'sliding' && +pr.params.doors > 1) continue;
        const key = b.productId + ':' + b.copy + b.role, no = seen[key] = (seen[key] || 0) + 1;
        const count = sc.items.filter(q => q.productId === b.productId && q.copy === b.copy && q.role === b.role).length;
        const m = sc.modules.find(q => q.productId === b.productId) || { D: b.z }, hl = door && !lift && hingeSides(hingeSrc(pr), count)[no - 1];
        const f = { n, pr, b, blind: pr.source === 'template' && +pr.params.blind || 0, no, count, drawer, dish, lift, hl, x: b.x, y: b.y, z: b.z, dx: b.dx, dy: b.dy, dz: b.dz, out: dish || lift ? b.dy : Math.max(250, Math.floor((m.D - 30) / 50) * 50) };
        fronts.push(f);
        const h = handleBox(kindOf(pr), dish ? { ...b, role: 'drawerFront' } : b, hl);
        still.push({ b, handle: true, y: h.y, dy: h.dy, poly: rect({ x: h.x, dx: h.dx, z: b.z + b.dz, dz: HANDLE_OUT }).map(tr(n)) });
      }
      // Плита, холодильник и вытяжка: деталей у них нет, но дверь в них упрётся.
      sc.decor.filter(b => b.role === 'appl' && isFree(order.products.find(p => p.id === b.productId))).forEach(b => still.push({ b, y: b.y, dy: b.dy, poly: rect(b).map(tr(n)) }));
      sc.strips.forEach(({ b }) => still.push({ b, y: b.y, dy: b.dy, poly: rect(b).map(tr(n)) }));
      return { fronts, still };
    });
    const high = (a, b) => Math.min(a.y + a.dy, b.y + b.dy) - Math.max(a.y, b.y) > 5, nm = pr => `«${pr.name || 'Модуль'}» (${codes[pr.id]})`;
    const out = [], said = new Set();
    walls.forEach((w, wi) => { const other = walls[1 - wi]; for (const f of w.fronts) {
      const hit = cut => { const P = sweep(f, cut).map(tr(f.n)); return other.still.filter(q => high(f, q) && polyHit(P, q.poly)); };
      const now = hit(0); if (!now.length) continue;
      const body = now.find(q => !q.handle), q = body || now[0], opr = order.products.find(p => p.id === q.b.productId);
      const key = f.pr.id + (f.drawer ? 'd' : f.no); if (said.has(key)) continue; said.add(key);
      let need = 0; for (let k = 5; k < f.dx - 150; k += 5) if (!hit(k).length) { need = k; break; }
      const what = f.lift ? (f.count > 1 ? 'фасады не поднимутся' : 'фасад не поднимется') : f.dish ? 'дверца не откроется' : f.drawer ? (f.count > 1 ? 'ящики не выдвинутся' : 'ящик не выдвинется') : `${f.count > 1 ? `дверь ${f.no}` : 'дверь'} не откроется`;
      out.push({ type: 'block', productIds: [f.pr.id], text: `${nm(f.pr)}: ${what} до конца, ${f.drawer && f.count > 1 ? 'мешает' : 'упрётся в'} ${body ? `${nm(opr)}` : `${f.drawer && f.count > 1 ? 'ручка' : 'ручку'} ${nm(opr)}`}${need ? ` — ${f.blind ? `сделайте глухую часть ${Math.ceil((f.blind + need) / 10) * 10} мм` : `поставьте «Зазор перед» ${Math.ceil(((+f.pr.gapBefore || 0) + need) / 10) * 10} мм${f.n === 2 && (+f.pr.gapBefore || 0) + need <= CORNER_GAP - 10 && !L.noStrip ? ', планка добавится сама' : ' и закройте его планкой'}`}` : ''}` });
    } });
    for (const a of walls[0].fronts) for (const c of walls[1].fronts) {
      const key = a.pr.id + '|' + c.pr.id; if (said.has(key) || !high(a, c) || !polyHit(sweep(a).map(tr(1)), sweep(c).map(tr(2)))) continue;
      said.add(key);
      const w = f => f.lift ? 'подъёмный фасад' : f.dish ? 'дверца' : f.drawer ? 'ящик' : 'дверь';
      out.push({ type: 'pair', productIds: [a.pr.id, c.pr.id], text: `${nm(a.pr)} и ${nm(c.pr)}: ${a.lift || c.lift ? (a.lift && c.lift ? 'подъёмные фасады' : a.lift ? `${w(a)} и ${w(c)}` : `${w(c)} и ${w(a)}`) : w(a) === w(c) ? (a.dish ? 'дверцы' : a.drawer ? 'ящики' : 'двери') : a.dish || c.dish ? 'дверца посудомойки и ' + (a.dish ? w(c) : w(a)) : 'дверь и ящик'} заденут друг друга, если открыть вместе` });
    }
    return out;
  }
  /** Техника внутри модуля: высота, зазоры, на чём стоит. */
  function stackWarnings(pr, order) {
    const p = pr.params, S = p.stack, t = thicknessOf(order, p.bodyMaterialID, 16), { iw } = stackCols(p, t), n = v => Math.round(v), out = [], add = (l, x) => { if (!out.some(q => q[1] === x)) out.push([l, x]); }, low = s => s[0].toLowerCase() + s.slice(1);
    stackZones(p, order).forEach((z, ci) => {
      const items = S.cols[ci].items, w = iw[ci];
      if (z.lack) add('warn', `техника и ящики не помещаются по высоте, не хватает ${Math.ceil(z.lack)} мм: нужна высота ${Math.ceil((+p.height + z.lack) / 10) * 10} или уберите лишнее`);
      else if (z.tight != null) add('use', `на полки остаётся только ${n(z.tight)} мм по высоте`);
      if (w < 200) add('warn', `секция ${ci + 1} шириной ${n(w)} мм, слишком узко`);
      items.forEach((it, i) => { const K = STACK[it.k], nm = low(it.name || K.name);
        if (K.free) { const g = (w - it.w) / 2, back = +p.depth - it.d - (it.k === 'own' ? 40 : 0);
          if (g < 10) add('warn', `${nm}: по бокам ${n(g)} мм, нужно хотя бы 10, лучше 20`);
          if (back < 20) add('warn', `${nm}: сзади ${n(back)} мм, шланги и вилка не поместятся`); else if (back < 50 && it.k !== 'own') add('use', `${nm}: сзади ${n(back)} мм, для шлангов и вилки обычно нужно от 50`);
          if (it.k === 'wash' && i) add('warn', 'стиральная машина стоит не на полу: от отжима полка расшатается, поставьте её вниз');
          if (stackPair(items, i) && (+it.w !== +items[i - 1].w || +it.d !== +items[i - 1].d)) add('warn', 'машины разного размера, одна на другую не встанут: поставьте сушку на свою полку');
        } else if (isAppl(it.k)) {
          if (w < NICHE.ovenW) add('warn', `${nm}: внутри ${n(w)} мм, обычно нужно не меньше ${NICHE.ovenW}`);
          if (+p.depth < NICHE.ovenD) add('warn', `${nm}: глубина ${n(+p.depth)} мм, обычно нужно не меньше ${NICHE.ovenD}`);
          if (it.k === 'oven' && (it.h < NICHE.ovenMin || it.h > NICHE.ovenMax)) add('warn', `ниша духовки ${n(it.h)} мм по высоте, обычно нужно от ${NICHE.ovenMin} до ${NICHE.ovenMax}`);
        } });
    });
    return out;
  }
  /** Вода, слив и розетки для машин внутри модуля: место рядом с модулем, не за машиной. Возвращает точки для «Замера». */
  function stackPoints(pr, order) {
    if (!isStack(pr.params) && !isUnder(pr.params)) return []; const k = isUnder(pr.params) ? [pr.params.appl] : pr.params.stack.cols.flatMap(c => c.items.map(i => i.k)), wash = k.filter(q => q === 'wash').length, wet = wash + k.filter(q => q === 'dry').length; if (!wet) return [];
    const L = layoutOf(order), wall = wallOf(order, pr), o = wallOrder(order, wall), m = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }).modules.find(q => q.productId === pr.id); if (!m) return [];
    const WL = +layoutOf(o).wallLength || 0, right = m.ox + m.W + 220 <= WL || m.ox < 220, x = d => Math.round(right ? m.ox + m.W + d : m.ox - d), pt = (kind, d, y) => ({ kind, x: x(d), y, ...(L.corner ? { wall } : {}) });
    return [...(wash ? [pt('water', 60, 600)] : []), pt('sewer', 130, 600), ...Array.from({ length: wet }, (_, i) => pt('power', 100, 900 + i * 100))];
  }
  /** Ставит новый модуль нижнего ряда: at — 'start', 'end' или id модуля, после которого встать.
   *  Высокий модуль верхние шкафы не пересекает: те, что стоят дальше, сдвигаются вместе с нижними. Возвращает { over } — на сколько ряд длиннее стены. */
  function placeModule(order, pr, at = 'end') {
    const L = layoutOf(order), wall = wallOf(order, pr), mine = p => wallOf(order, p) === wall, low = p => kindOf(p) !== 'wallCabinet' && !(p.fromBazis && p.fromBazis.onTop);
    const row = () => { const o = wallOrder(order, wall), l = layoutOf(o), WL = +l.wallLength || 3000, m = new Map();
      sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }).modules.forEach(q => { const a = l.start === 'right' ? WL - q.ox - q.W : q.ox, c = m.get(q.productId); if (c) { c.a = Math.min(c.a, a); c.b = Math.max(c.b, a + q.W); } else m.set(q.productId, { a, b: a + q.W }); }); return { m, l, WL }; };
    const { m, l, WL } = row(), P = order.products, lows = P.filter(p => mine(p) && low(p) && m.has(p.id)), ups = P.filter(p => mine(p) && kindOf(p) === 'wallCabinet' && m.has(p.id)), W = +pr.params.width, tall = kindOf(pr) === 'wardrobe' && +pr.params.height > upperY(order);
    const after = lows.find(p => p.id === at), last = lows[lows.length - 1], upEnd = Math.max(0, ...ups.map(p => m.get(p.id).b)); let x;
    if (at === 'start' || !last) { x = +l.offsetFloor || 0; const i = lows.length ? P.indexOf(lows[0]) : P.length; if (lows[0] && +lows[0].gapBefore) { pr.gapBefore = lows[0].gapBefore; delete lows[0].gapBefore; x += +pr.gapBefore; } P.splice(i, 0, pr); }
    else { const q = after || last; x = m.get(q.id).b; P.splice(P.indexOf(q) + 1, 0, pr); if (q === last && tall && upEnd > x) { pr.gapBefore = Math.round(upEnd - x); x = upEnd; } }
    // Верхние сдвигаем, когда на пути высокий модуль или над плитой висит вытяжка: иначе она уедет от плиты.
    const hood = ups.some(p => m.get(p.id).a >= x - 1 && (applOf(p) === 'hood' || (p.params || {}).hoodIn));
    if (tall || hood) { let c = +l.offsetUpper || 0; ups.forEach(p => { const { a, b } = m.get(p.id), to = b <= x + 1 ? a : Math.max(x + W, a >= x - 1 ? a + W : 0, c), s = Math.max(c, to), g = Math.round(s - c); if (g > 0) p.gapBefore = g; else delete p.gapBefore; c = s + b - a; }); }
    return { over: wall === ISLAND ? 0 : Math.max(0, Math.round(Math.max(0, ...[...row().m.values()].map(q => q.b)) - WL)) };
  }
  /** Техника: влезет ли прибор в нишу и правильно ли стоит относительно соседей. level — как в checkOrder. */
  function applWarnings(order) {
    const L = layoutOf(order), out = [], n = v => Math.round(v);
    for (const w of wallNs(order)) {
      const o = wallOrder(order, w), lo = layoutOf(o), WL = +lo.wallLength || 0, off = +lo.offsetFloor || 0, right = lo.start === 'right';
      const mods = sceneRow(o, { noRoom: true, noPoints: true, wallY: upperY(order) }).modules, TT = L.noTop ? 0 : +L.countertop || 0;
      const cook = mods.filter(m => m.hob || m.appl === 'stove').map(m => ({ m, x: m.ox + m.W / 2, top: m.oy + m.H + (m.hob ? m.tt ?? TT : 0) })), said = new Set();
      for (const m of mods) {
        const pr = order.products.find(p => p.id === m.productId); if (!pr) continue;
        const add = (level, t) => { const text = `«${pr.name || 'Модуль'}»: ${t}`; if (!said.has(text)) { said.add(text); out.push({ level, text, productId: pr.id }); } };
        if (isUnder(pr.params)) {
          const h = m.oy + m.H, q = machOf(pr.params);
          if (TT && q.h > h - 3) add('warn', `под столешницей ${n(h)} мм, а машина ${n(q.h)}: снимите с неё верхнюю крышку, если это разрешает инструкция, или поднимите нижний ряд`);
          if (m.W < q.w + 10) add('warn', `ширина ${n(m.W)} мм: машине ${n(q.w)} мм нужны зазоры по бокам, хотя бы по 5 мм`);
          if (q.d + 50 > (m.td || m.D + 40)) add('warn', `машина глубиной ${n(q.d)} мм со шлангами выйдет за край столешницы — нужна столешница глубже или узкая машина`);
        }
        if (m.appl === 'dish' || isUnder(pr.params)) {
          const h = m.oy + m.H, dish = m.appl === 'dish';
          if (dish && (h < NICHE.dishMin || h > NICHE.dishMax)) add('warn', `под столешницей ${n(h)} мм, а посудомойке обычно нужно от ${NICHE.dishMin} до ${NICHE.dishMax} — измените цоколь или высоту тумб`);
          if (dish && m.W !== 450 && m.W < 600) add('warn', `ширина ${n(m.W)} мм: посудомойке нужна ниша 450 или 600`);
          if (dish && m.D < NICHE.dishD) add('warn', `глубина ${n(m.D)} мм: посудомойке нужно не меньше ${NICHE.dishD}`);
          // Машина столешницу не держит: с каждой стороны нужна тумба или стена.
          const held = left => mods.some(q => q.kind === 'baseCabinet' && !['dish', 'wash', 'dry'].includes(q.appl) && Math.abs(left ? q.ox + q.W - m.ox : m.ox + m.W - q.ox) < 1) ||
            !(w === ISLAND && !lo.wrapT) && (left ? m.ox - (right ? 0 : off) : WL - (right ? off : 0) - m.ox - m.W) <= (lo.wallN === 2 && left !== right ? CORNER_GAP : 20);
          if (TT && (!held(true) || !held(false))) add('warn', `${held(true) ? 'справа' : held(false) ? 'слева' : 'по бокам'} нет тумбы, столешнице не на что опереться — добавьте опорную боковину`);
        }
        if (m.appl === 'stack' && isStack(pr.params)) stackWarnings(pr, order).forEach(([level, t]) => add(level, t));
        if (m.appl === 'fridgeIn') {
          const q = pr.params, t = thicknessOf(order, q.bodyMaterialID, 16), iw = m.W - 2 * t, N = +q.niche || NICHE.fridge, h = m.H - (+q.plinthHeight || 0) - 2 * t;
          if (iw < NICHE.ovenW) add('warn', `внутри ${n(iw)} мм, а холодильнику обычно нужно не меньше ${NICHE.ovenW}`);
          if (m.D < NICHE.ovenD) add('warn', `глубина ${n(m.D)} мм: холодильнику обычно нужно не меньше ${NICHE.ovenD}`);
          if (h < N) add('warn', `ниша ${n(N)} мм не помещается: внутри пенала по высоте ${n(h)}`);
          if (q.vent != null && +q.vent < 40) add('warn', 'сзади нет канала для вентиляции: холодильник будет перегреваться');
        }
        if (m.appl === 'ovenTall') {
          const q = pr.params, t = thicknessOf(order, q.bodyMaterialID, 16), room = m.H - t - (+q.ovenAt || NICHE.ovenAt), low = (+q.plinthHeight || 0) + 2 * t + 100;
          if (room < (+q.niche || NICHE.oven)) add('warn', `над полкой ${n(room)} мм, духовка на этой высоте не помещается — опустите её`);
          if ((+q.ovenAt || NICHE.ovenAt) < low) add('warn', `духовка слишком низко: полку можно поставить не ниже ${n(low)} мм от пола`);
        }
        if (m.appl === 'oven' || m.appl === 'ovenTall') {
          const t = thicknessOf(order, pr.params.bodyMaterialID, 16), iw = m.W - 2 * t, h = Math.min(+pr.params.niche || NICHE.oven, m.H - 2 * t);
          if (iw < NICHE.ovenW) add('warn', `внутри ${n(iw)} мм, а духовке обычно нужно не меньше ${NICHE.ovenW}`);
          if (h < NICHE.ovenMin || h > NICHE.ovenMax) add('warn', `ниша ${n(h)} мм по высоте, обычно духовке нужно от ${NICHE.ovenMin} до ${NICHE.ovenMax}`);
          if (m.D < NICHE.ovenD) add('warn', `глубина ${n(m.D)} мм: духовке нужно не меньше ${NICHE.ovenD}`);
        }
        if (m.hob && TT) {
          const t = thicknessOf(order, pr.params.bodyMaterialID, 16);
          if (m.hobW - 30 > m.W - 2 * t) add('warn', `варочная ${n(m.hobW)} мм не встанет между боковинами: внутри ${n(m.W - 2 * t)}`);
          if (m.sink) add('warn', 'варочная и мойка стоят в одной тумбе');
        }
        if (m.hob || m.appl === 'stove') {
          const near = mods.find(q => q !== m && q.kind === 'wardrobe' && q.appl !== 'stove' && Math.min(Math.abs(q.ox - m.ox - m.W), Math.abs(m.ox - q.ox - q.W)) < 50);
          if (near) add('use', `${m.hob ? 'варочная' : 'плита'} вплотную к «${(order.products.find(p => p.id === near.productId) || {}).name || 'шкаф'}»: боковина греется и пачкается, лучше оставить между ними рабочее место`);
        }
        if (m.hood) {
          const x = m.ox + m.W / 2, c = cook.slice().sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; if (!c) continue;
          const d = Math.abs(c.x - x), gap = m.oy - c.top;
          if (d > 50) add('warn', `вытяжка смещена от плиты на ${n(d)} мм`);
          if (gap < NICHE.hoodEl) add('warn', `от плиты до вытяжки ${n(gap)} мм, обычно нужно не меньше ${NICHE.hoodEl} для электрической и ${NICHE.hoodGas} для газовой`);
          else if (gap < NICHE.hoodGas) add('use', `от плиты до вытяжки ${n(gap)} мм: для электрической подходит, для газовой обычно нужно ${NICHE.hoodGas}`);
        }
      }
    }
    return out;
  }
  /** Вся техника заказа. priced — мастер продаёт её сам: в фурнитуре модуля есть такая строка. */
  function applianceList(order) {
    if (order.rooms) return roomsOf(order).flatMap(applianceList);
    const out = [];
    for (const p of order.products) {
      if (p.source !== 'template') continue;
      const q = p.params, k = applOf(p), sold = re => (p.hardware || []).some(h => re.test(h.name || ''));
      const add = (name, re) => out.push({ name, productId: p.id, quantity: +p.quantity || 1, priced: sold(re) });
      if (isSlats(q)) { if (+q.slats.tv > 0) add('Телевизор', /телевиз/i); continue; }
      if (k === 'stack') { if (isStack(q)) q.stack.cols.forEach(c => c.items.forEach(i => { if (isAppl(i.k)) out.push({ name: i.name || STACK[i.k].name, productId: p.id, quantity: +p.quantity || 1, priced: !!i.sell }); })); continue; }
      if (k) add(APPL[k].name, { stove: /плит/i, fridge: /холод/i, hood: /вытяж/i, dish: /посудом/i, wash: /стирал/i, dry: /сушил|сушк/i, oven: /духов/i, ovenTall: /духов/i, fridgeIn: /холод/i }[k]);
      if (q.hob && q.kind === 'baseCabinet' && k !== 'dish' && !layoutOf(order).noTop) add('Варочная', /вароч/i);
      if (q.hoodIn && q.kind === 'wallCabinet' && !k) add('Вытяжка', /вытяж/i);
    }
    return out;
  }
  /** Проверка заказа перед распилом. level: 'stop' — распил выйдет неполным или неверным, 'warn' — нужно решение мастера,
   *  'use' — неудобство, на распил не влияет, 'price' — занижена цена, 'note' — просто знать. go — где исправить: { productId, partId } | { panel } | { tab }. */
  function checkOrder(order, est) {
    const out = [], put = (level, text, go) => { if (!out.some(q => q.text === text)) out.push({ level, text, go }); };
    let add = put; const rooms = roomsOf(order), many = rooms.length > 1;
    if (!rooms.some(o => o.products.length)) { add('stop', 'В заказе ещё нет изделий', { panel: 'add' }); return out; }
    const e = est || estimate(order), at = p => ({ ...(p.productId ? { productId: p.productId, partId: p.id } : { panel: 'room' }), ...(p.roomId ? { roomId: p.roomId } : {}) });
    const bad = p => !(+p.length > 0) || !(+p.width > 0) || !(+p.quantity > 0);
    e.parts.filter(bad).forEach(p => add('stop', `«${p.name}»: не задан размер или количество (${+p.length || 0} × ${+p.width || 0}, ${+p.quantity || 0} шт)`, at(p)));
    e.cutting.missingMaterial.forEach(p => add('stop', `«${p.name}»: материал не выбран, детали не будет в раскрое`, at(p)));
    e.cutting.unplaced.filter(p => !bad(p)).forEach(p => add('stop', `«${p.name}» ${p.length} × ${p.width} больше листа, в раскрой не попала`, at(p)));
    const bands = new Map(order.edgeBands.map(x => [x.id, x]));
    e.parts.filter(p => Object.values(p.edges || {}).some(id => id && !bands.has(id))).forEach(p => add('stop', `«${p.name}»: её кромки уже нет в списке материалов, выберите другую`, at(p)));
    // Дальше по комнатам: в тексте видно, о какой комнате речь, а go.roomId её открывает.
    const inRoom = o => many ? (level, text, go) => put(level, `${o.room.name}: ${text}`, { ...go, roomId: o.room.id }) : put;
    const notes = [];
    for (const o of rooms) {
      add = inRoom(o);
      const issues = layoutIssues(o).filter(q => !q.text.endsWith(ZERO_SIZE));
      issues.filter(q => q.kind === 'wall' || q.kind === 'size').forEach(q => add('warn', q.text, q.productId ? { productId: q.productId } : q.topId ? { panel: 'top', topId: q.topId } : { panel: 'room' }));
      o.products.forEach(pr => insideWarnings(pr, o).forEach(t => add('warn', t, { productId: pr.id })));
      openingClashes(o).forEach(q => { add(q.type === 'block' ? 'warn' : 'use', q.text, { productId: q.productIds[0] }); out[out.length - 1].productIds = q.productIds; });
      if (layoutOf(o).noTop) o.products.filter(wantsLid).forEach(pr => add('warn', `«${pr.name}»: сверху нет крышки, и в цену она не входит. Включите «Верхняя крышка» в окне модуля`, { productId: pr.id }));
      bentWalls(o).filter(b => b.size != null && b.now > b.size).forEach(b => add('warn', `Стена${layoutOf(o).corner ? ' ' + b.n : ''} кривая: по замеру мебели можно дать ${b.size} мм, а в заказе ${b.now} мм`, { panel: 'survey' }));
      placeIssues(o).forEach(q => add(q.level, q.text, { panel: 'place', openId: q.openId }));
      applWarnings(o).forEach(q => add(q.level, q.text, { productId: q.productId }));
      issues.filter(q => q.kind === 'hit').forEach(q => add('warn', q.text, { panel: 'survey' }));
      // Плиты совсем без кромки: по модулям, чтобы не забыть видимый торец. Полотна купе закрывает профиль.
      for (const pr of o.products) {
        const raw = e.parts.filter(p => p.productId === pr.id && !bad(p) && !/купе/i.test(p.partName || '') && thicknessOf(order, p.materialID, 16) >= 10 && !Object.values(p.edges || {}).some(Boolean));
        if (raw.length) add('warn', `«${pr.name}»: без кромки ${[...new Set(raw.map(p => (p.partName || p.name).toLowerCase()))].join(', ')}`, { productId: pr.id, partId: raw[0].id });
      }
      const pts = (layoutOf(o).points || []).filter(p => p && (p.x === '' || p.y === '' || p.x == null || p.y == null));
      if (pts.length) add('warn', `Точки замера без координат: ${pts.map(p => pointOf(p).kindName).join(', ')}. Вырезы под них не посчитаны`, { panel: 'survey' });
      notes.push(() => { add = inRoom(o);
        const built = applianceList(o).filter(q => { const p = o.products.find(p => p.id === q.productId); return !isFree(p) && !isSlats(p.params); });
        if (built.length) add('note', `Ниши и вырезы сверьте с паспортом: ${[...new Set(built.map(q => q.name.toLowerCase()))].join(', ')}. У разных марок они отличаются`, { productId: built[0].productId });
        issues.filter(q => q.kind === 'cut').forEach(q => add('note', q.text, { productId: q.productId }));
      });
    }
    add = put;
    for (const m of order.materials) {
      const used = new Set(e.parts.filter(p => p.materialID === m.id).flatMap(p => Object.values(p.edges || {})).filter(id => bands.has(id)));
      if (used.size > 2) add('warn', `${m.name}: на плите ${used.size} вида кромки, а в файле Viyar помечаются только два (${[...used].map(id => bands.get(id).name).join(', ')})`, { tab: 'materials' });
    }
    const gaps = [...e.materials.filter(m => !+m.material.pricePerSheet).map(m => m.material.name), ...e.edges.filter(x => !+x.edgeBand.pricePerMeter).map(x => x.edgeBand.name),
      ...e.hardware.filter(h => !+h.unitPrice).map(h => h.name), ...e.kitchen.filter(k => !k.off && !k.unitPrice).map(k => k.name), ...e.appliances.filter(a => !a.price).map(a => a.name)];
    if (e.price.gap) gaps.push(e.price.gap);
    if (gaps.length) add('price', `Нет цены: ${gaps.join(', ')}`, { tab: 'est' });
    const fm = fineMissing(order);
    if (fm.length) put('fine', `Чистовой замер не снят${many ? ': ' + fm.map(r => r.room.name).join(', ') : ''}`, { panel: 'survey', ...(many ? { roomId: fm[0].room.id } : {}) });
    notes.forEach(f => f());
    return out;
  }
  /** Сцена заказа. С углом модули второй стены строятся как отдельная стена и поворачиваются на 90°. */
  function scene(order, opts = {}) {
    const L = layoutOf(order);
    if (hasIsland(order)) {
      const A = islandPlace(order), rest = { ...order, products: order.products.filter(p => !onIsland(p)) }, s = scene(rest, { ...opts, minDepth: Math.max(roomDepth(order), A ? A.y + A.d + 900 : 0) }); if (!A) return s;
      const q = sceneRow(wallOrder(order, ISLAND), { ...opts, noRoom: true, noPoints: true, minDepth: 0 });
      return { ...s, items: s.items.concat(q.items.map(A.box)), decor: s.decor.concat(q.decor.map(A.box)), holes: s.holes.concat(q.holes.map(A.hole)), modules3: q.modules, height: Math.max(s.height, q.height) };
    }
    if (!L.corner) return sceneRow(order, opts);
    const left = L.start !== 'right', WL = +L.wallLength || 3000, WL2 = +L.wall2Length || 2000, wy = upperY(order);
    const s1 = sceneRow(wallOrder(order, 1), { ...opts, wallY: wy, minDepth: Math.max(WL2 + 200, opts.minDepth || 0) });
    const s2 = sceneRow(wallOrder(order, 2), { ...opts, wallY: wy, noRoom: true });
    // Вид стены 2 изнутри комнаты → мировые координаты.
    const turn = b => { if (!b.sk) return b; const z = b.ska === 'z', flip = left ? !z : z, [a, c, d, e] = b.sk; return { ...b, ska: z ? 'x' : 'z', sk: flip ? [c, a, e, d] : b.sk }; };
    const tr = q => { const b = turn(q); return left
      ? { ...b, x: b.z, dx: b.dz, z: WL2 - b.x - b.dx, dz: b.dx, wall: 2, ...(b.from === 'back' ? { from: 'left' } : {}) }
      : { ...b, x: WL - b.z - b.dz, dx: b.dz, z: b.x, dz: b.dx, wall: 2, ...(b.from === 'back' ? { from: 'right' } : {}) }; };
    const H = Math.max(s1.height + 350, +L.wallHeight || 2500);
    const wall2 = left ? { role: 'wall', color: '#e4ddd4', x: -34, y: 0, z: -74, dx: 34, dy: H, dz: WL2 + 74 }
      : { role: 'wall', color: '#e4ddd4', x: WL, y: 0, z: -74, dx: 34, dy: H, dz: WL2 + 74 };
    const AXS = { x: 'z', z: 'x', y: 'y' };
    const th = h => ({ ...h, x: left ? h.z : WL - h.z, z: left ? WL2 - h.x : h.x, ax: AXS[h.ax] });
    return { ...s1, holes: s1.holes.concat(s2.holes.map(th)), items: s1.items.concat(s2.items.map(tr)), decor: s1.decor.concat(s2.decor.map(tr), [wall2]),
      modules2: s2.modules, wall2Length: WL2, floor2Width: s2.floorWidth, upper2Width: s2.upperWidth, height: Math.max(s1.height, s2.height) };
  }

  /** Длина реза, м: периметр каждой детали, как считает Базис (резка прямолинейная). */
  function cutMeters(cut) {
    return cut.sheets.reduce((a, s) => a + s.placements.reduce((b, p) => b + 2 * (p.sizeX + p.sizeY), 0), 0) / 1000;
  }

  /** Предложение «под ключ»: что обещаем клиенту. need — по каким строкам сметы видно, что это посчитано в цене. */
  const OFFER_INC = [
    { k: 'measure', t: 'Замер', uk: 'Замір', on: true }, { k: 'design', t: 'Проект и 3D', uk: 'Проєкт і 3D', on: true }, { k: 'make', t: 'Изготовление', uk: 'Виготовлення', on: true },
    { k: 'delivery', t: 'Доставка', uk: 'Доставка', on: true, need: /достав/i }, { k: 'install', t: 'Сборка и монтаж', uk: 'Складання та монтаж', on: true, need: /монтаж|установк/i, labor: true },
    { k: 'lift', t: 'Подъём на этаж', uk: 'Підйом на поверх', need: /подъ[её]м на|занос|этаж/i }, { k: 'cut', t: 'Вырезы под мойку и технику', uk: 'Вирізи під мийку та техніку' },
    { k: 'appl', t: 'Установка встроенной техники', uk: 'Встановлення вбудованої техніки', need: /техник/i }, { k: 'clean', t: 'Вывоз упаковки и мусора', uk: 'Вивезення пакування та сміття' }
  ];
  const TIERS = () => [{ name: 'Эконом' }, { name: 'Стандарт' }, { name: 'Премиум' }].map(x => ({ ...x, facadeID: '', bodyID: '', extra: '', note: '' }));
  /** Дополняет заказ настройками КП. Условия мастерской лежат в company и переходят в следующие заказы, комплектации — только в этом. */
  function offerOf(order) {
    const c = order.company ||= { name: '', phone: '', note: 14 };
    c.offer = c.offer === 'full' ? 'full' : 'key'; c.lang = c.lang === 'uk' ? 'uk' : 'ru'; c.inc ||= {};
    OFFER_INC.forEach(x => { if (typeof c.inc[x.k] !== 'boolean') c.inc[x.k] = !!x.on; });
    order.offer ||= { tiersOn: false, tiers: TIERS() }; if (typeof order.offer.roomPrices !== 'boolean') order.offer.roomPrices = true;
    // Три варианта быстрого заказа: только «Под ключ» и одна комната. Вместе с комплектациями не печатаются.
    const three = c.offer === 'key' && !!order.offer.three && !!order.offer.quick && !manyRooms(order);
    return { mode: c.offer, lang: c.lang, three, inc: OFFER_INC.filter(x => c.inc[x.k]), tiers: order.offer.tiersOn && !three ? order.offer.tiers : [], prepay: clamp(+c.prepay || 0, 0, 100), warranty: +c.warranty || 0 };
  }
  /** Заказ в другой комплектации: свои фасады, корпус и добавка к закупке. Пустое поле — как в заказе. */
  function tierOrder(order, tier) {
    const has = id => id && order.materials.some(m => m.id === id), f = has(tier.facadeID) ? tier.facadeID : null, b = has(tier.bodyID) ? tier.bodyID : null;
    const swap = d => { if (/задн|дно ящ|: дно/i.test(d.name || '') || d.role === 'back') return d;
      const front = ['door', 'drawerFront', 'blind', 'applFront'].includes(d.role) || /фасад|двер/i.test(d.name || ''), id = front ? f : b; return id ? { ...d, materialID: id } : d; };
    const mix = list => (list || []).map(p => p.source === 'template' ? { ...p, params: { ...p.params, ...(f ? { facadeMaterialID: f } : {}), ...(b ? { bodyMaterialID: b } : {}) } } : { ...p, parts: (p.parts || []).map(swap) });
    const products = mix(order.products), rooms = order.rooms ? { rooms: order.rooms.map(r => r.products ? { ...r, products: mix(r.products) } : r) } : {};
    const extra = +tier.extra || 0;
    return { ...order, ...rooms, products, ...((order.price || {}).mode === 'meter' ? { tierBase: estimate(order).costPrice } : {}), services: (order.services || []).concat(extra > 0 ? [{ id: 'tier', name: tier.note || `Комплектация «${tier.name}»`, unit: 'order', price: extra }] : []) };
  }
  /** Обещано в КП, но в смете без цены: монтаж, доставка и другое. */
  function offerGaps(order, est) {
    const o = offerOf(order); if (o.mode !== 'key') return [];
    return o.inc.filter(x => x.need && !(x.labor && est.laborCost > 0) && !est.services.some(v => v.cost > 0 && x.need.test(v.name))).map(x => x.t);
  }

  /** Услуги по единицам: лист порезки, м реза, м кромкования, деталь, модуль, заказ. */
  const SERVICE_UNITS = { sheet: 'за лист', cut_m: 'за м реза', edge_m: 'за м кромки', part: 'за деталь', module: 'за модуль', order: 'за заказ', qty: 'по количеству' };
  function serviceLines(order, ctx) {
    return (order.services || []).filter(s => s && s.name).map(s => {
      const qty = ({ sheet: ctx.sheets, cut_m: ctx.cutM, edge_m: ctx.edgeM, part: ctx.parts, module: ctx.modules, order: 1, qty: +s.qty || 0 })[s.unit] ?? 0;
      const q = Math.round(qty * 10) / 10;
      return { name: s.name, unit: s.unit, quantity: q, unitPrice: +s.price || 0, cost: q * (+s.price || 0) };
    }).filter(l => l.quantity > 0);
  }

  /** Этикетки: по одной на каждую физическую деталь, с номером и листом раскроя. */
  function labels(order, est) {
    const e = est || estimate(order);
    const sheetOf = {};
    order.materials.forEach(m => e.cutting.sheets.filter(s => s.materialID === m.id).forEach((s, i, arr) => {
      s.placements.forEach(p => { (sheetOf[p.partID] ||= []).push({ sheet: i + 1, of: arr.length }); });
    }));
    const out = [];
    let no = 0;
    e.parts.forEach(p => {
      no++;
      for (let k = 0; k < p.quantity; k++) {
        const sh = (sheetOf[p.id] || [])[k];
        out.push({ no, k: k + 1, of: p.quantity, partId: p.id, productId: p.productId, name: p.partName || p.name, product: p.name.split(': ')[0],
          length: p.length, width: p.width, materialID: p.materialID, edges: p.edges, sheet: sh ? sh.sheet : null, sheets: sh ? sh.of : null });
      }
    });
    return out;
  }

  /** Код этикетки: адрес приложения + #p.<заказ>.<деталь>.<экземпляр>. Разбирается и из полного адреса. */
  const qrCode = (base, orderId, partId, k) => `${base}#p.${orderId}.${partId}.${k}`;
  function parseQr(text) {
    const m = /#p\.([A-Za-z0-9]+)\.([A-Za-z0-9-]+)\.(\d+)/.exec(String(text || ''));
    return m ? { orderId: m[1], partId: m[2], k: +m[3] } : null;
  }

  const fmtNum = v => (v === Math.round(v) ? String(v) : v.toFixed(1));
  const esc = s => /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;

  /** Список деталей в CSV для Базиса и Excel (разделитель «;»). */
  function partsCSV(order) {
    const band = id => (id && (order.edgeBands.find(b => b.id === id) || {}).name) || '';
    const lines = ['Изделие и деталь;Материал;Толщина;Длина;Ширина;Кол-во;Текстура;Кромка Д1;Кромка Д2;Кромка Ш1;Кромка Ш2'];
    allParts(order).forEach(p => {
      const m = order.materials.find(m => m.id === p.materialID);
      lines.push([p.name, m ? m.name : '?', m ? fmtNum(+m.thickness) : '', fmtNum(+p.length), fmtNum(+p.width), String(p.quantity),
        m && m.hasGrain ? 'да' : 'нет', band(p.edges.l1), band(p.edges.l2), band(p.edges.w1), band(p.edges.w2)].map(esc).join(';'));
    });
    return lines.join('\r\n') + '\r\n';
  }

  /** Справочник по умолчанию: форматы листов как у поставщиков плит (ДСП/МДФ/ХДФ 2800×2070). Цены вводит пользователь. */
  function defaultCatalog() {
    const m = (name, kind, thickness, color, hasGrain = false) => ({ id: uid(), name, kind, thickness, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain, color });
    return {
      materials: [m('ДСП 16 белый', 'ДСП', 16, '#f1ece4'), m('ДСП 16 дуб сонома', 'ДСП', 16, '#cfae84', true), m('ДСП 18 антрацит', 'ДСП', 18, '#5b5d60'),
        m('МДФ 18 фасад', 'МДФ', 18, '#d6b994'), m('МДФ 16 фасад крашеный', 'МДФ', 16, '#ebe4d8'), m('ХДФ 3 белый', 'ХДФ', 3, '#f4f2ee')],
      edgeBands: [{ id: uid(), name: 'ПВХ 0,4 мм', pricePerMeter: 0 }, { id: uid(), name: 'ПВХ 0,8 мм', pricePerMeter: 0 }, { id: uid(), name: 'ПВХ 2 мм', pricePerMeter: 0 }],
      hardwarePrices: { hinge: 0, drawerSlides: 0, handle: 0, leg: 0, shelfSupport: 0, confirmat: 0, hanger: 0 },
      kitchenPrices: { countertop: 0, apron: 0, sink: 0, tap: 0, plinth: 0, grille: 0 },
      services: [{ id: uid(), name: 'Порезка', unit: 'cut_m', price: 0 }, { id: uid(), name: 'Кромкование', unit: 'edge_m', price: 0 },
        { id: uid(), name: 'Присадка', unit: 'part', price: 0 }, { id: uid(), name: 'Сборка', unit: 'module', price: 0 }, { id: uid(), name: 'Доставка', unit: 'order', price: 0 }]
    };
  }

  /** Новый заказ: материалы, кромка, фурнитура и услуги берутся из справочника (или прошлого заказа). */
  function newOrder(prev, catalog) {
    if (catalog) {
      const c = JSON.parse(JSON.stringify(catalog));
      const keep = ['ДСП 16 белый', 'МДФ 18 фасад', 'ХДФ 3 белый'];
      const pick = c.materials.filter(m => keep.includes(m.name));
      const mats = pick.length >= 2 ? keep.map(n => pick.find(m => m.name === n)).filter(Boolean) : c.materials.slice(0, 3);
      // Стена прошлого клиента в новый заказ не переходит как своя.
      const base = prev ? JSON.parse(JSON.stringify(prev)) : {};
      return { id: uid(), number: '', date: today(), currency: 'UAH', customer: { name: '', phone: '', address: '' },
        company: base.company || { name: '', phone: '', note: 14 }, materials: mats, edgeBands: c.edgeBands.slice(1).concat(c.edgeBands.slice(0, 1)),
        hardwarePrices: c.hardwarePrices, kitchenPrices: c.kitchenPrices || {}, kitchen: {}, services: c.services, discountPercent: +c.discountPercent || 0, products: [], laborCost: 0, markupPercent: base.markupPercent ?? 30, ...(base.price && base.currency !== 'USD' ? { price: base.price } : {}),
        cutting: base.cutting || { kerf: 4, trim: 10, edgeAllowance: 0.1 }, layout: { ...DEFAULT_LAYOUT, ...(base.layout || {}), points: [], tops: undefined, openings: undefined, roomDepth: undefined, island: undefined, highSet: undefined, want1: undefined, want2: undefined } };
    }
    if (prev) {
      // Материалы и цены переносятся из прошлого заказа, чтобы не вводить заново.
      const o = JSON.parse(JSON.stringify(prev));
      delete o.rooms; delete o.roomId; delete o.survey; if (o.layout) { o.layout.points = []; ['openings', 'roomDepth', 'island', 'highSet', 'want1', 'want2'].forEach(k => delete o.layout[k]); }
      return { ...o, id: uid(), number: '', date: today(), customer: { name: '', phone: '', address: '' }, products: [], kitchen: {}, laborCost: 0 };
    }
    const chip = { id: uid(), name: 'ДСП 16 белый', kind: 'ДСП', thickness: 16, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain: false, color: '#f1ece4' };
    const mdf = { id: uid(), name: 'МДФ 18 фасад', kind: 'МДФ', thickness: 18, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain: false, color: '#d6b994' };
    const hdf = { id: uid(), name: 'ХДФ 3 белый', kind: 'ХДФ', thickness: 3, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain: false, color: '#f4f2ee' };
    const edge = { id: uid(), name: 'ПВХ 0,8 мм', pricePerMeter: 0 };
    const edgeF = { id: uid(), name: 'ПВХ 2 мм', pricePerMeter: 0 };
    return {
      id: uid(), number: '', date: today(), currency: 'UAH', customer: { name: '', phone: '', address: '' },
      materials: [chip, mdf, hdf], edgeBands: [edge, edgeF],
      hardwarePrices: { hinge: 0, drawerSlides: 0, handle: 0, leg: 0, shelfSupport: 0, confirmat: 0 },
      company: { name: '', phone: '', note: 14 }, products: [], laborCost: 0, markupPercent: 30, cutting: { kerf: 4, trim: 10, edgeAllowance: 0.1 }
    };
  }

  /** Старый заказ в долларах → в гривны. rate — гривен за доллар; 1, если числа и так в гривнах, а стоял только знак $. */
  function toUAH(order, rate) {
    const k = +rate; if (order.currency !== 'USD' || !(k > 0)) return false;
    const mul = (x, f) => { if (x && +x[f]) x[f] = Math.round(+x[f] * k * 100) / 100; };
    (order.materials || []).forEach(m => mul(m, 'pricePerSheet'));
    (order.edgeBands || []).forEach(b => mul(b, 'pricePerMeter'));
    [order.hardwarePrices, order.kitchenPrices].forEach(m => Object.keys(m || {}).forEach(f => mul(m, f)));
    (order.services || []).forEach(s => mul(s, 'price'));
    allProducts(order).forEach(p => (p.hardware || []).forEach(h => mul(h, 'unitPrice')));
    ((order.offer || {}).tiers || []).forEach(t => mul(t, 'extra'));
    mul(order.price, 'meter'); mul(order, 'laborCost'); mul(order.schedule, 'prepayAmount');
    order.currency = 'UAH'; return true;
  }

  function templateProduct(order, kind = 'wardrobe') {
    const [body, facade, back] = order.materials;
    const [e1, e2] = order.edgeBands;
    const dims = { wardrobe: [1000, 2200, 580, 4, 2, 0, 70], baseCabinet: [600, 720, 560, 1, 2, 0, 0], wallCabinet: [600, 720, 300, 1, 2, 0, 0] }[kind];
    return {
      id: uid(), name: KINDS[kind], source: 'template', quantity: 1, hardware: [], parts: [],
      params: { kind, width: dims[0], height: dims[1], depth: dims[2], shelves: dims[3], doors: dims[4], drawers: dims[5], plinthHeight: dims[6],
        bodyMaterialID: body && body.id, facadeMaterialID: (facade || body) && (facade || body).id, backMaterialID: back ? back.id : null,
        bodyEdgeID: e1 ? e1.id : null, facadeEdgeID: e2 ? e2.id : null }
    };
  }


  // ---------- порезка на Viyar ----------
  /** Толщина кромки, мм: из поля thickness или из названия («ПВХ 2 мм», «ABS 0,8»). */
  function bandThickness(b) {
    if (!b) return 0;
    if (+b.thickness > 0) return +b.thickness;
    const m = /(\d+(?:[.,]\d+)?)\s*(?:мм|mm)?\s*$/i.exec(String(b.name || '').replace(/(\d)\s*[хx×]\s*(\d)/g, '$1x$2').split(/\s+/).filter(t => /\d/.test(t)).pop() || '');
    const v = m ? parseFloat(m[1].replace(',', '.')) : 0;
    return v > 0 && v <= 3 ? v : 0;
  }
  /** Файл импорта деталей для онлайн-порезки Viyar (vp.viyar.ua → Деталі → Імпорт з текстового файлу), один файл на материал.
   *  Колонки: довжина; ширина; к-сть; кромка В, Н, Л, П (индекс 0/1/2…); текстура; назва. Размеры пильные: кромку толщиной от minSub мм вычитаем.
   *  В нашей детали длина (Д1, Д2 — стороны по длине) идёт вдоль текстуры, у Viyar «В/Н» — длинные стороны, «Л/П» — короткие. */
  function viyarFile(order, materialID, opts = {}) {
    const minSub = opts.minSub ?? 1, sep = opts.sep || ';';
    const mat = order.materials.find(m => m.id === materialID); if (!mat) return null;
    const parts = allParts(order).filter(p => p.materialID === materialID);
    if (!parts.length) return null;
    const bands = [...new Set(parts.flatMap(p => [p.edges.l1, p.edges.l2, p.edges.w1, p.edges.w2]).filter(Boolean))]
      .map(id => order.edgeBands.find(b => b.id === id)).filter(Boolean).sort((a, b) => bandThickness(a) - bandThickness(b));
    const idx = Object.fromEntries(bands.map((b, i) => [b.id, i + 1]));
    const codes = modNumbers(order);
    const sub = id => { const t = bandThickness(order.edgeBands.find(b => b.id === id)); return id && t >= minSub ? t : 0; };
    const clean = s => String(s || '').replace(/[;,"\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const f = v => { const r = Math.round(v * 10) / 10; return String(r); };
    const rows = new Map();
    for (const p of parts) {
      const e = p.edges, L = +p.length - sub(e.w1) - sub(e.w2), W = +p.width - sub(e.l1) - sub(e.l2);
      const name = clean(`${codes[p.productId] || ''} ${p.partName && (p.productId || !p.roomId) ? p.partName : p.name}`);
      const cells = [f(L), f(W), null, idx[e.l1] || 0, idx[e.l2] || 0, idx[e.w1] || 0, idx[e.w2] || 0, mat.hasGrain ? '+' : '-', name];
      const key = cells.filter((_, i) => i !== 2).join('|');
      if (rows.has(key)) rows.get(key)[2] += p.quantity; else rows.set(key, Object.assign(cells, { 2: p.quantity }));
    }
    const lines = ['Довжина', 'Ширина', 'К-сть', 'В', 'Н', 'Л', 'П', 'Текстура', 'Назва'].join(sep);
    const text = [lines, ...[...rows.values()].map(r => r.join(sep))].join('\r\n') + '\r\n';
    return { material: mat, text, rows: rows.size, pieces: parts.reduce((a, p) => a + p.quantity, 0),
      bands: bands.map((b, i) => ({ index: i + 1, name: b.name, thickness: bandThickness(b), sub: bandThickness(b) >= minSub })) };
  }
  /** Текст → байты Windows-1251 (так сохраняет CSV Excel в Украине); символы вне кодировки — «?». */
  function cp1251(text) {
    const out = new Uint8Array(text.length), extra = { 'Ё': 0xA8, 'ё': 0xB8, 'Є': 0xAA, 'є': 0xBA, 'І': 0xB2, 'і': 0xB3, 'Ї': 0xAF, 'ї': 0xBF, 'Ґ': 0xA5, 'ґ': 0xB4, '№': 0xB9, '«': 0xAB, '»': 0xBB, '–': 0x96, '—': 0x97, '×': 0x78 };
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i), ch = text[i];
      out[i] = c < 128 ? c : c >= 0x410 && c <= 0x44F ? c - 0x350 : extra[ch] ?? 63;
    }
    return out;
  }
  /** ZIP без сжатия: несколько файлов одной загрузкой (имена в UTF-8). */
  function zip(files) {
    const crcT = zip.t || (zip.t = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
    const crc = d => { let c = 0xFFFFFFFF; for (const b of d) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    const enc = s => new TextEncoder().encode(s);
    const chunks = [], central = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const name = enc(f.name), data = f.data instanceof Uint8Array ? f.data : enc(String(f.data)), c = crc(data);
      const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      const local = new Uint8Array([...u32(0x04034b50), ...common]);
      chunks.push(local, name, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += local.length + name.length + data.length;
    }
    const cSize = central.reduce((a, x) => a + x.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cSize), ...u32(off), ...u16(0)]);
    const all = [...chunks, ...central, end], out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0;
    all.forEach(x => { out.set(x, p); p += x.length; });
    return out;
  }

  // ---------- график заказа ----------
  // Срок считается в рабочих днях (пн–пт). Праздники не исключаются: при военном положении в Украине они рабочие.
  const STAGES = [['measure', 'Замер'], ['prepay', 'Предоплата'], ['install', 'Монтаж'], ['close', 'Сдача']];
  const pd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fd = d => d.toISOString().slice(0, 10);
  const isWork = d => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
  function addWorkdays(start, n) {
    const d = pd(start); let left = Math.max(0, Math.round(+n || 0));
    while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) left--; }
    return fd(d);
  }
  /** Рабочих дней после a до b включительно; отрицательно, если b раньше a. */
  function workdaysBetween(a, b) {
    if (!a || !b) return 0;
    const A = pd(a), B = pd(b), sign = B < A ? -1 : 1; let n = 0;
    const d = new Date(sign > 0 ? A : B), end = sign > 0 ? B : A;
    while (d < end) { d.setUTCDate(d.getUTCDate() + 1); if (isWork(d)) n++; }
    return n * sign;
  }
  function scheduleOf(o) {
    return { termDays: 52, prepay: '', prepayAmount: 0, install: '', close: '', done: {}, ...(o.schedule || {}) };
  }
  /** Срок готовности: от даты предоплаты (если её нет, от замера) плюс срок в рабочих днях. */
  function deadline(o) {
    const s = scheduleOf(o), base = s.prepay || o.date;
    return base && +s.termDays ? addWorkdays(base, s.termDays) : '';
  }
  function orderEvents(o) {
    const s = scheduleOf(o), ev = [];
    const dates = { measure: o.date, prepay: s.prepay, install: s.install, close: s.close };
    STAGES.forEach(([k, t]) => { if (dates[k]) ev.push({ type: k, title: t, date: dates[k], done: !!s.done[k], orderId: o.id, number: o.number }); });
    const dl = deadline(o);
    if (dl && !s.done.close) ev.push({ type: 'deadline', title: 'Срок готовности', date: dl, done: false, orderId: o.id, number: o.number });
    return ev;
  }
  /** Текущий этап: первый не отмеченный; после сдачи заказ закрыт. */
  function orderStage(o) {
    const s = scheduleOf(o);
    const k = STAGES.find(([k]) => !s.done[k]);
    return k ? { key: k[0], title: k[1] } : { key: 'closed', title: 'Закрыт' };
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  return { OPENINGS, openingOf, wallOpenings, upperSpans, hasUpperWindow, fitUppers, heatSync, placeIssues, ISLAND, onIsland, canIsland, hasIsland, wallOf, wallNs, islandOf, islandInfo, islandPlace, placeIsland, addIsland, dropIsland, islandLen, floorRects, passOf, roomDepth, GAP_RU,
    SLOPE, isSlope, slopeOf, slopeStop, slopeFill, slopeNote, slopeNum, slopeWarnings, tilted, skewTop, SLATS, METRIC, isSlats, slatPlan, hangOf, hungOn, hangUnit, fitHung, isOpenRack, hasGlow, topsOf, setTop, dropTop, resetTop, addTop, topIssues, TOP_COLOR, STACK, STACK_GAP, isAppl, isStack, stackItem, stackPair, stackCols, stackNeed, stackEdit, stackResize, stackWhy, toStack, stackAdd, stackZones, stackSides, stackWarnings, stackPoints, isUnder, machOf, placeModule, applSales, wantsLid, hasLid, clearHinges, wardrobePlan, sectionsInner, growWardrobe, CASE_MAX, fitWall, runMeters, PRICE_MODES, fitRow, fitApply, canWiden, nestBase, roomPrice, roomView, fineStart, fineCancel, bentNew, bentCorner, bentWall, bentWalls, bentApply, fineRows, fineOrder, fineEffects, fineApply, fineMissing, wallFit, roomsOf, roomHere, manyRooms, allProducts, openRoom, addRoom, dropRoom, roomName, modNumbers, partKey, findPart, uid, isTallAppl, APPL, NICHE, applOf, isFree, applWarnings, applianceList, checkOrder, openingClashes, modCodes, insideWarnings, layoutIssues, alignBoards, alignKind, hingeSides, hingeSrc, handleBox, KITCHEN, kitchenLines, purchaseList, plinthRuns, plinthParts, stripParts, LIMITS, sizeWarnings, applyOver, OFFER_INC, offerOf, tierOrder, offerGaps, isLift, liftHinges, drawerSplit, innerDrawerNeed, inPantry, manualize, DRILL, DRILL_PROFILES, rulesOf, drillPlan, productDrill, hingeCount, KINDS, HW, T, hingesPerDoor, edges, allEdges, buildTemplate, productParts, productHardware, allParts,
    edgeMeters, optimize, estimate, partsCSV, toUAH, newOrder, templateProduct, today, scene, labels, qrCode, parseQr,
    DEFAULT_LAYOUT, layoutOf, kindOf, upperY, wallOrder, layoutWarnings, partGeo, thicknessOf, cutMeters, SERVICE_UNITS, defaultCatalog,
    POINT_KINDS, pointOf, wallPoints, pointHits, hitText, bandThickness, viyarFile, cp1251, zip,
    STAGES, addWorkdays, workdaysBetween, scheduleOf, deadline, orderEvents, orderStage };
})();
if (typeof module !== 'undefined') module.exports = Core;
