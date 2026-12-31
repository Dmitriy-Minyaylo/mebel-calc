/* «Было и стало»: согласованный с клиентом вариант, список правок после него и цена каждой. Без экрана, чтобы проверять тестами. */
const Changes = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const copy = x => JSON.parse(JSON.stringify(x));
  // Что не относится к мебели и цене: в согласованную версию не кладём, чтобы заказ не разрастался.
  const DROP = ['agreed', 'share', 'survey', 'customer', 'company', 'schedule', 'offer', 'bought', 'checkOk', 'bazis', 'crm', 'pay', 'costs', 'number', 'date', 'updatedAt'];
  function strip(order) {
    const o = copy(order); DROP.forEach(k => delete o[k]);
    (o.rooms || []).forEach(r => delete r.survey); return o;
  }
  /** Закрепить нынешний вариант. data хранится строкой: другой код заказа её не трогает. */
  const agree = (order, at = Date.now()) => ({ at, total: C.estimate(order).total, data: JSON.stringify(strip(order)) });
  let memo = { s: '', o: null };
  /** Согласованный заказ. Только для чтения: ответ общий на все вызовы. */
  const base = agreed => { if (memo.s !== agreed.data) memo = { s: agreed.data, o: JSON.parse(agreed.data) }; return memo.o; };

  // Пусто, null и false — одно и то же; порядок полей и число строкой значения не имеют.
  const norm = v => v == null || v === false || v === '' ? null : Array.isArray(v) ? (v.length ? v.map(norm) : null)
    : typeof v === 'object' ? (() => { const r = Object.keys(v).sort().map(k => [k, norm(v[k])]).filter(q => q[1] !== null); return r.length ? { r } : null; })() : String(v);
  const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
  const diffKeys = (a = {}, b = {}) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter(k => !same((a || {})[k], (b || {})[k]));

  const MAT = [['facadeMaterialID', 'Фасады', 'Фасади'], ['bodyMaterialID', 'Корпус', 'Корпус'], ['backMaterialID', 'Задняя стенка', 'Задня стінка']];
  const EDGE = [['facadeEdgeID', 'Кромка фасадов', 'Крайка фасадів'], ['bodyEdgeID', 'Кромка корпуса', 'Крайка корпусу']];
  const SWAP = new Set(MAT.concat(EDGE).map(q => q[0]));
  // Размер: подпись и слова «больше» и «меньше». Слова идут в КП «под ключ», где размеров клиенту не показываем.
  const SIZE = { width: [['ширина', 'ширина'], ['шире', 'ширше'], ['уже', 'вужче']], height: [['высота', 'висота'], ['выше', 'вище'], ['ниже', 'нижче']], depth: [['глубина', 'глибина'], ['глубже', 'глибше'], ['мельче', 'мілкіше']] };
  const COUNT = { shelves: ['полок', 'полиць'], doors: ['дверей', 'дверей'], drawers: ['ящиков', 'шухляд'] };
  const FILL = ['наполнение', 'наповнення'], DOOR = ['двери', 'двері'], TECH = ['техника и мойка', 'техніка та мийка'], LIGHT = ['подсветка', 'підсвітка'], PARTS = ['детали', 'деталі'];
  const WORD = { inner: FILL, stack: FILL, innerDrawers: FILL, drawerHeights: FILL, niche: FILL, ovenAt: FILL, split: FILL, shelvesUp: FILL, doorType: DOOR, blind: DOOR, blindSide: DOOR, slideDoors: DOOR,
    appl: TECH, sink: TECH, hob: TECH, hoodIn: TECH, vent: TECH, pantry: ['кладовая', 'комора'], lid: ['крышка', 'кришка'], plinthHeight: ['цоколь', 'цоколь'], bodyEdgeAll: ['кромка', 'крайка'],
    slope: ['скос', 'скіс'], slats: ['рейки', 'рейки'], ledUnder: LIGHT, ledShelves: LIGHT, on: ['место на стене', 'місце на стіні'], onY: ['высота над полом', 'висота над підлогою'] };
  const PWORD = { hardware: ['фурнитура', 'фурнітура'], gapBefore: ['место в ряду', 'місце в ряду'], wall: ['другая стена', 'інша стіна'] };
  const KIND = { wallCabinet: ['Верхние модули', 'Верхні модулі'], baseCabinet: ['Нижние модули', 'Нижні модулі'], wardrobe: ['Шкафы и пеналы', 'Шафи та пенали'] };
  const LAY = { wallLength: ['длина стены', 'довжина стіни'], wall2Length: ['вторая стена', 'друга стіна'], wallHeight: ['высота потолка', 'висота стелі'], upperGap: ['зазор до верхних', 'відстань до верхніх'], corner: ['угол', 'кут'],
    start: ['с какой стороны начинается ряд', 'з якого боку починається ряд'], points: ['выводы воды и розетки', 'виводи води та розетки'], legs: ['цоколь', 'цоколь'], countertop: ['толщина столешницы', 'товщина стільниці'], openings: ['окна и батареи', 'вікна та батареї'], island: ['остров', 'острів'] };
  // Место за тумбой под батарею ставится само по плану: отдельной правкой не считается.
  const AUTO = new Set(['heat']);
  const LAY_SKIP = new Set(['tops', 'noTop', 'highSet', 'want1', 'want2']);
  const PRICE_KEYS = ['hardwarePrices', 'kitchenPrices', 'services', 'markupPercent', 'price', 'discountPercent', 'cutting'], SHEET = ['pricePerSheet', 'sheetLength', 'sheetWidth', 'hasGrain', 'kind'];

  // Комнаты: [{id, name, d}], d — место, где лежат её стены и мебель (сам заказ или строка order.rooms).
  const rooms = o => (o.rooms || []).length ? o.rooms.map(r => ({ id: r.id, name: r.name, d: r.id === o.roomId ? o : r })) : [{ id: null, name: '', d: o }];
  function pairs(A, B) {
    const a = rooms(A), b = rooms(B), out = [];
    const left = new Set(b), ids = r => new Set((r.d.products || []).map(p => p.id));
    a.forEach(x => {
      let y = b.find(q => q.id === x.id);
      // Заказ стал из одной комнаты несколькими или наоборот: узнаём комнату по её мебели.
      if (!y) { const s = ids(x), hit = q => (q.d.products || []).filter(p => s.has(p.id)).length; y = [...left].sort((p, q) => hit(q) - hit(p))[0]; if (y && !hit(y) && (x.id != null && y.id != null)) y = null; }
      if (y && left.has(y)) left.delete(y); else y = null;
      out.push([x, y]);
    });
    left.forEach(y => out.push([null, y])); return out;
  }
  /** Комната в рабочей копии по id из нынешнего заказа. */
  const at = (o, id) => (rooms(o).find(r => r.id === id) || rooms(o)[0]).d;

  /** Список правок между согласованным и нынешним. L: {t(ru, uk), n(название), sizes — писать размеры числами}.
   *  undo(заказ) возвращает одну правку назад; quiet — правка, о которой молчим, если цена из-за неё не изменилась. */
  function list(order, agreed, L = {}) {
    const t = L.t || (ru => ru), n0 = L.n || (s => String(s ?? '')), n = s => n0(String(s ?? '').trim()), pn = s => n(s.trim() === 'Мойка' ? 'Тумба под мойку' : s), w = q => t(q[0], q[1]), A = base(agreed), B = order, out = [];
    const add = (id, title, sub, undo, more) => out.push({ id, title, sub, undo, ...more });
    const P = pairs(A, B), many = rooms(A).length > 1 || rooms(B).length > 1;
    const find = (o, k, id) => ((o[k] || []).find(m => m.id === id) || (A[k] || []).find(m => m.id === id) || {}).name;
    const swaps = new Map();
    // Материал заменили прямо в строке «Цен»: декор другой, а код прежний.
    for (const [k, roles, word] of [['materials', MAT, ['Материал', 'Матеріал']], ['edgeBands', EDGE, ['Кромка', 'Крайка']]]) for (const m of A[k] || []) {
      const x = (B[k] || []).find(q => q.id === m.id); if (!x || same([m.name, m.color, m.thickness], [x.name, x.color, x.thickness])) continue;
      const all = C.allProducts(B), used = roles.filter(([f]) => all.some(p => p.source === 'template' && p.params[f] === m.id));
      if (!used.length && !JSON.stringify(all).includes(m.id)) continue;
      add(`${k}:${m.id}`, used.length ? used.map(q => t(q[1], q[2])).join(', ') : w(word), m.name === x.name ? `${n(x.name)}: ${t('другой цвет или толщина', 'інший колір або товщина')}` : `${n(m.name)} → ${n(x.name)}`,
        o => { const i = o[k].findIndex(q => q.id === m.id); if (i >= 0) o[k][i] = copy(m); });
    }
    for (const [ra, rb] of P) {
      const room = many ? n((rb || ra).name || (ra && ra.name) || '') : '', id = rb ? rb.id : null, tag = `${rb ? rb.id : ra.id}`, r = { room };
      if (!ra) { if ((rb.d.products || []).length) add('room+' + tag, room, t('добавлена комната', 'додано кімнату'), o => { const d = at(o, id); d.products = []; d.kitchen = {}; d.layout = { ...d.layout, tops: undefined, points: [] }; }, { room: '' }); continue; }
      if (!rb) { if ((ra.d.products || []).length) add('room-' + tag, room, t('комната убрана', 'кімнату прибрано'), o => {
        if (!(o.rooms || []).length) { o.roomId = 'now'; o.rooms = [{ id: 'now', name: t('Комната', 'Кімната') }]; }
        o.rooms.push({ id: ra.id || 'was', name: ra.name || t('Комната', 'Кімната'), ...copy({ layout: ra.d.layout, products: ra.d.products, kitchen: ra.d.kitchen || {} }) }); }, { room: '' }); continue; }
      const pa = ra.d.products || [], pb = rb.d.products || [], inA = new Map(pa.map(p => [p.id, p])), inB = new Map(pb.map(p => [p.id, p]));
      const gone = pa.filter(p => !inB.has(p.id)), came = pb.filter(p => !inA.has(p.id)), both = pb.filter(p => inA.has(p.id));
      const back = (o, ps) => { const d = at(o, id); ps.forEach(p => { if (d.products.some(q => q.id === p.id)) return; // на прежнее место: после того же соседа
        let i = pa.indexOf(p) - 1; while (i >= 0 && !d.products.some(q => q.id === pa[i].id)) i--; d.products.splice(i < 0 ? 0 : d.products.findIndex(q => q.id === pa[i].id) + 1, 0, copy(p)); }); };
      const away = (o, ps) => { const d = at(o, id), s = new Set(ps.map(p => p.id)); d.products = d.products.filter(p => !s.has(p.id)); };
      const cnt = ps => { const m = new Map(); ps.forEach(p => { const k = p.name.trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(p); }); return [...m]; };
      if (!both.length && gone.length && came.length) add('set' + tag, t('Мебель', 'Меблі'), `${t('другой набор, модулей', 'інший набір, модулів')} ${gone.length} → ${came.length}`, o => { away(o, came); back(o, gone); }, r);
      else {
        cnt(came).forEach(([k, ps]) => add(`+${tag}:${ps[0].id}`, pn(k) + (ps.length > 1 ? `, ${ps.length} шт.` : ''), t('добавлено', 'додано'), o => away(o, ps), r));
        cnt(gone).forEach(([k, ps]) => add(`-${tag}:${ps[0].id}`, pn(k) + (ps.length > 1 ? `, ${ps.length} шт.` : ''), t('убрано', 'прибрано'), o => back(o, ps), r));
      }
      // Правки одного модуля. Одинаковые правки нескольких модулей идут одной строкой.
      const groups = new Map();
      for (const b of both) {
        const a = inA.get(b.id), tpl = a.source === 'template' && b.source === 'template', words = [], put = x => { if (!words.includes(x)) words.push(x); };
        if (tpl) for (const [f, ru, uk] of MAT.concat(EDGE)) { const v = a.params[f] || null, x = b.params[f] || null; if (v === x) continue;
          const key = `${f}:${v}:${x}`, list = f.endsWith('EdgeID') ? 'edgeBands' : 'materials', none = t('нет', 'немає');
          if (!swaps.has(key)) swaps.set(key, { title: t(ru, uk), sub: `${v ? n(find(A, list, v)) : none} → ${x ? n(find(B, list, x)) : none}`, f, v, ids: [] }); swaps.get(key).ids.push(b.id); }
        if (tpl) for (const k of diffKeys(a.params, b.params)) { if (SWAP.has(k) || AUTO.has(k)) continue; const v = +a.params[k] || 0, x = +b.params[k] || 0;
          if (SIZE[k]) put(L.sizes === false ? w(SIZE[k][x > v ? 1 : 2]) : `${w(SIZE[k][0])} ${v} → ${x}`); else if (COUNT[k]) put(`${w(COUNT[k])} ${v} → ${x}`); else put(w(WORD[k] || PARTS)); }
        for (const k of diffKeys(a, b)) { if (k === 'name' || k === 'id' || tpl && k === 'params') continue; if (k === 'quantity') put(`${t('количество', 'кількість')} ${+a.quantity || 1} → ${+b.quantity || 1}`); else put(w(PWORD[k] || PARTS)); }
        if (!words.length) continue;
        const sub = words.join(', '), key = sub + '|' + C.kindOf(b); if (!groups.has(key)) groups.set(key, { sub, ps: [] }); groups.get(key).ps.push(b);
      }
      groups.forEach(({ sub, ps }) => {
        const names = [...new Set(ps.map(p => pn(p.name)))], title = (names.length > 1 ? w(KIND[C.kindOf(ps[0])] || ['Модули', 'Модулі']) : names[0]) + (ps.length > 1 ? `, ${ps.length} шт.` : '');
        add(`~${tag}:${ps[0].id}`, title, sub, o => { const d = at(o, id); ps.forEach(p => { const i = d.products.findIndex(q => q.id === p.id), a = copy(inA.get(p.id)), now = d.products[i]; if (i < 0) return;
          // Смена материала отдельная правка: её здесь не трогаем.
          if (a.source === 'template' && now.source === 'template') SWAP.forEach(f => { a.params[f] = now.params[f]; });
          a.name = now.name; d.products[i] = a; }); }, r);
      });
      if (both.length > 1) { const s = pa.filter(p => inB.has(p.id)).map(p => p.id); if (s.join() !== both.map(p => p.id).join())
        add('ord' + tag, t('Порядок модулей', 'Порядок модулів'), t('переставлены', 'переставлено'), o => { const d = at(o, id), set = new Set(s), q = s.map(x => d.products.find(p => p.id === x)).filter(Boolean); d.products = d.products.map(p => set.has(p.id) ? q.shift() : p); }, r); }
      const la = C.layoutOf(ra.d), lb = C.layoutOf(rb.d), lk = diffKeys(la, lb).filter(k => !LAY_SKIP.has(k));
      if (lk.length) { const known = lk.filter(k => LAY[k]), num = k => L.sizes !== false && /Length|Height|Gap/.test(k);
        add('lay' + tag, t('Стена и расстановка', 'Стіна та розміщення'), known.map(k => w(LAY[k]) + (num(k) ? ` ${+la[k] || 0} → ${+lb[k] || 0}` : '')).join(', ') || t('уточнены', 'уточнено'),
          o => { const d = at(o, id), now = C.layoutOf(d); d.layout = { ...copy(ra.d.layout || {}), tops: now.tops, noTop: now.noTop }; }, { ...r, quiet: !known.length }); }
      if (!same([la.tops, la.noTop], [lb.tops, lb.noTop])) add('top' + tag, t('Столешница', 'Стільниця'), !la.noTop === !lb.noTop ? t('изменена', 'змінено') : lb.noTop ? t('убрана', 'прибрано') : t('добавлена', 'додано'),
        o => { const d = at(o, id); d.layout = { ...C.layoutOf(d), tops: la.tops && copy(la.tops), noTop: la.noTop }; }, r);
      for (const k of Object.keys(C.KITCHEN)) { const a = (ra.d.kitchen || {})[k] || {}, b = (rb.d.kitchen || {})[k] || {}; if (same(a, b)) continue;
        add(`kit${tag}:${k}`, n(C.KITCHEN[k].name), !a.off === !b.off ? t('изменено количество', 'змінено кількість') : b.off ? t('покупает клиент', 'купує клієнт') : t('входит в цену', 'входить у ціну'), o => { const d = at(o, id); d.kitchen ||= {}; d.kitchen[k] = copy(a); }, r); }
    }
    let i = 0; swaps.forEach((s, key) => out.splice(i++, 0, { id: 'mat:' + key, title: s.title, sub: s.sub, room: '', undo: o => { const ids = new Set(s.ids); C.allProducts(o).forEach(p => { if (ids.has(p.id) && p.source === 'template') p.params[s.f] = s.v; }); } }));
    if (!same(+A.laborCost || 0, +B.laborCost || 0)) add('labor', t('Монтаж и доставка', 'Монтаж і доставка'), t('изменена цена', 'змінено ціну'), o => { o.laborCost = A.laborCost; });
    // Цены, наценка и услуги: клиенту одной строкой, без подробностей.
    const pk = PRICE_KEYS.filter(k => !same(A[k], B[k])), rows = [['materials', SHEET], ['edgeBands', ['pricePerMeter']]].flatMap(([k, fs]) => (A[k] || []).filter(m => { const x = (B[k] || []).find(q => q.id === m.id); return x && fs.some(f => !same(m[f], x[f])); }).map(m => [k, fs, m]));
    if (pk.length || rows.length) add('price', t('Цены материалов и работы', 'Ціни матеріалів і роботи'), t('пересчитаны', 'перераховано'), o => { pk.forEach(k => { if (A[k] === undefined) delete o[k]; else o[k] = copy(A[k]); });
      rows.forEach(([k, fs, m]) => { const x = o[k].find(q => q.id === m.id); if (x) fs.forEach(f => { x[f] = m[f]; }); }); }, { quiet: true });
    return out;
  }

  /** Заказ, в котором правки из off возвращены назад. Без off ответ равен нынешнему заказу. */
  function state(order, agreed, changes, off) {
    const o = copy(order); delete o.agreed; const back = changes.filter(c => off.has(c.id)); if (!back.length) return o;
    const A = base(agreed), extra = [];
    for (const k of ['materials', 'edgeBands']) for (const m of A[k] || []) if (!o[k].some(x => x.id === m.id)) { o[k].push(copy(m)); extra.push([k, m.id]); }
    back.forEach(c => c.undo(o)); C.roomsOf(o).forEach(C.heatSync);
    const used = JSON.stringify(C.allProducts(o)); extra.forEach(([k, id]) => { if (!used.includes(id)) o[k] = o[k].filter(m => m.id !== id); });
    return o;
  }

  /** Правки с доплатой за каждую. Доплаты отмеченных вместе с rest дают ровно now − was.
   *  rest — разница, которую нельзя отнести к правкам: согласованный вариант сегодня считается иначе, чем в день согласования. */
  function price(order, agreed, L, off = new Set()) {
    const all = list(order, agreed, L), cost = set => C.estimate(state(order, agreed, all, set)).total;
    const none = cost(new Set(all.map(c => c.id))), keep = new Set(all.map(c => c.id)); let run = none;
    const items = all.map(c => { const s = new Set(keep); s.delete(c.id); const v = cost(s), d = v - run, on = !off.has(c.id); if (on) { run = v; keep.delete(c.id); } return { ...c, on, delta: d }; }).filter(c => !c.quiet || Math.abs(c.delta) >= 1);
    return { items, was: agreed.total, now: run, diff: run - agreed.total, rest: none - agreed.total };
  }
  /** Комнаты для картинок: было и стало, каждая отдельным заказом. Пустая сторона — та же комната без мебели. */
  function views(order, agreed) {
    const A = base(agreed), get = (o, r) => C.roomsOf(o).find(q => !q.room || q.room.id === r.id), bare = o => ({ ...o, products: [], layout: { ...o.layout, tops: undefined }, kitchen: {} });
    return pairs(A, order).map(([a, b]) => { const x = a && get(A, a), y = b && get(order, b); return { id: String((b || a).id), name: (b || a).name || '', was: x || bare(y), now: y || bare(x) }; })
      .filter(v => v.was.products.length || v.now.products.length).map(v => ({ ...v, changed: !same([v.was.products, v.was.layout, v.was.materials], [v.now.products, v.now.layout, v.now.materials]) }));
  }
  /** Есть ли что согласовывать: правка в мебели или другая цена. */
  const dirty = (order, agreed, total) => Math.abs(total - agreed.total) >= 1 || list(order, agreed).some(c => !c.quiet);
  /** Старый заказ в долларах пересчитали в гривны: согласованную версию тоже. */
  const toUAH = (agreed, k) => { const o = JSON.parse(agreed.data); return C.toUAH(o, k) ? { ...agreed, total: Math.round(agreed.total * k), data: JSON.stringify(o) } : agreed; };
  return { agree, base, list, state, price, views, dirty, toUAH };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Changes;
