/* Быстрый заказ: что нужно, длина стены и потолок. Модули строятся сразу под эти размеры, три варианта от простого к полному. */
const Quick = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const KINDS = [
    { k: 'kitchen', t: 'Кухня', min: 1200, max: 6000, high: 2100 },
    { k: 'kupe', t: 'Купе', min: 1100, max: 6000, high: 1900 },
    { k: 'shkaf', t: 'Распашной', min: 400, max: 6000, high: 1900 },
    { k: 'hall', t: 'Прихожая', min: 1100, max: 5000, high: 2100 }
  ];
  const GAP = 5, AIR = 50; // зазор у стены и под потолком
  const down = (v, s = 10) => Math.floor(v / s) * s;
  /** Самый высокий корпус, который можно собрать лёжа и поднять: диагональ боковины меньше потолка. */
  const liftMax = (ceil, depth) => down(Math.min(Math.sqrt(Math.max(0, (ceil - 10) ** 2 - depth ** 2)), ceil - AIR));
  const thick = o => C.thicknessOf(o, (o.materials[0] || {}).id, 16);

  // Наполнение секции. H — высота корпуса, low — верх дна.
  function fill(kind, H, low, step) {
    const top = down(Math.min(H - 330, 2050)), out = { shelves: [{ y: top }], rods: [] };
    if (kind === 'shelves') { const n = Math.max(1, Math.round((top - low) / step)); for (let i = 1; i < n; i++) out.shelves.push({ y: Math.round(low + (top - low) * i / n) }); }
    else { out.rods.push(top - 150); if (kind === 'rod2') out.rods.push(Math.round((top + low) / 2) - 100); if (kind === 'shoes' || kind === 'shoes2') out.shelves.push({ y: low + 220 }); if (kind === 'shoes2') out.shelves.push({ y: low + 440 }); }
    if (H - top > 520) out.shelves.push({ y: top + Math.round((H - top) / 2) });
    return out;
  }
  /** Ряд шкафов ровно на ширину W. Широкий делится на корпуса, двери и секции считаются по ширине. */
  function cases(o, W, H, q) {
    const t = thick(o), n = Math.max(1, Math.ceil(W / C.CASE_MAX)), out = []; let at = 0, sec = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.floor(W * (i + 1) / n) - at; at += w;
      const p = C.templateProduct(o, q.upper ? 'wallCabinet' : 'wardrobe'), plan = C.wardrobePlan(w, q.slide), plinth = q.upper ? 0 : q.slide ? 80 : 70, low = plinth + t;
      Object.assign(p.params, { width: w, height: H, depth: q.depth, shelves: 0, drawers: 0, doors: plan.doors, plinthHeight: plinth,
        inner: C.sectionsInner(plan.at, t, () => q.upper ? {} : fill(plan.at.length === 2 && w <= 600 ? 'shelves' : q.fill[sec++ % q.fill.length], H, low, q.step)) });
      if (q.slide) p.params.doorType = 'sliding';
      p.name = q.upper ? 'Антресоль' : q.slide ? 'Шкаф-купе' : w <= 600 ? 'Пенал' : 'Шкаф'; out.push(p);
    }
    return out;
  }
  const base = (o, L, w, x = {}, name = 'Тумба') => { const p = C.templateProduct(o, 'baseCabinet'); Object.assign(p.params, { height: +L.baseHeight, depth: +L.baseDepth, width: w, doors: w <= 500 ? 1 : 2, shelves: 1, drawers: 0 }, x); p.name = name; return p; };
  const DR = { drawers: 3, doors: 0, shelves: 0 };

  function kitchen(o, L, W, ceil, v) {
    const y = +L.legs + +L.baseHeight + +L.countertop + +L.upperGap, tall = v > 0 && W >= 2400 ? 600 : 0, R = W - tall, rich = v > 0;
    const topMax = tall ? Math.min(ceil - AIR, liftMax(ceil, +L.baseDepth), 2470) : ceil - AIR;
    L.upperHeight = down(Math.max(360, Math.min(v === 2 ? 1150 : 720, topMax - y)));
    const dish = rich && R >= 2350, fixed = (dish ? 600 : 0) + 600, oven = dish, flex = R - fixed, n = Math.max(tall ? (dish ? 2 : 3) : 1, Math.ceil(flex / 900));
    // Свободная ширина делится поровну шагом 50, мойка не уже 600, остаток уходит в последний модуль.
    const ws = Array(n).fill(0); let rest = flex; ws.forEach((_, i) => { ws[i] = i === n - 1 ? rest : down(rest / (n - i), 50); if (!i && n > 1) ws[i] = Math.max(600, ws[i]); rest -= ws[i]; });
    const low = [base(o, L, ws[0], { sink: true, shelves: 0 }, 'Мойка')];
    if (dish) low.push(base(o, L, 600, { appl: 'dish', doors: 1, shelves: 0 }, 'Под посудомойку'));
    // Между мойкой и плитой рабочая зона, между плитой и пеналом тоже модуль: вплотную к пеналу плиту не ставят.
    const first = dish && tall && n === 2 ? 1 : 2;
    if (n > 1 && first === 2) low.push(base(o, L, ws[1], DR, 'Тумба, ящики'));
    low.push(oven ? base(o, L, 600, { appl: 'oven', hob: true, doors: 0, shelves: 0 }, 'Тумба под духовку') : base(o, L, 600, { hob: true, ...(rich ? { ...DR, drawers: 2 } : {}) }, 'Тумба под плиту'));
    for (let i = first; i < n; i++) low.push(rich ? base(o, L, ws[i], DR, 'Тумба, ящики') : base(o, L, ws[i]));
    // Верхние стоят по швам нижних.
    const up = low.map(b => { const p = C.templateProduct(o, 'wallCabinet'), w = b.params.width; Object.assign(p.params, { width: w, height: L.upperHeight, depth: +L.upperDepth, doors: w <= 500 ? 1 : 2, shelves: L.upperHeight > 850 ? 2 : 1, drawers: 0 });
      p.name = 'Верхний'; if (rich && b.params.hob) { p.params.hoodIn = true; p.name = 'Верхний, вытяжка'; } return p; });
    if (tall) { const p = C.templateProduct(o, 'wardrobe'), h = y + +L.upperHeight; Object.assign(p.params, { width: tall, height: h, depth: +L.baseDepth, doors: 2, drawers: 0, shelves: 5, plinthHeight: +L.legs }); p.name = 'Пенал'; low.push(p); }
    const top = y + +L.upperHeight, full = ceil - top <= 130;
    return { products: low.concat(up), name: ['Простая', 'Удобная', full ? 'До потолка' : 'Высокие верхние'][v],
      note: [`мойка, плита${n > 1 ? ', тумба с ящиками' : ''}, верхние`, `${tall ? 'пенал, ' : ''}${dish ? 'ящики, место под духовку и посудомойку' : 'ящики под плитой, вытяжка'}`, `как «Удобная», верхние ${L.upperHeight} мм`][v] };
  }
  function wardrobes(o, L, W, ceil, v, slide) {
    const D = slide ? 600 : 580, max = Math.min(liftMax(ceil, D), slide ? 2700 : 2470), H = Math.min([2200, 2400, max][v], max);
    const q = { slide, depth: D, step: [450, 350, 300][v], fill: [['rod', 'shelves'], ['shoes', 'shelves', 'rod2'], ['shoes2', 'shelves', 'rod2']][v] };
    // Распашные под потолок: антресоль отдельным корпусом, иначе двери выше 2400 поведёт и шкаф не поднять.
    const over = ceil - AIR - 2050;
    if (v === 2 && over >= 260 && (!slide || max < 2300)) {
      const a = down(Math.min(over, 700));
      return { products: cases(o, W, 2050, q).concat(cases(o, W, a, { slide: false, upper: true, depth: D })), top: 2050, name: 'До потолка', note: `шкаф 2050 и антресоль ${a} мм` };
    }
    return { products: cases(o, W, H, q), name: ['Простой', 'Удобный', 'До потолка'][v], note: [`высота ${H}, штанга и полки`, `высота ${H}, больше полок${W > 1900 ? ', двойная штанга' : ', место для обуви'}`, `высота ${H}, полок больше всего`][v] };
  }
  function hall(o, L, W, ceil, v) {
    if (v === 2) { const r = wardrobes(o, L, W, ceil, 1, false); r.products.forEach(p => { p.params.depth = 500; }); return { ...r, name: 'Шкаф на всю стену', note: r.note }; }
    const w2 = Math.min(1000, Math.max(500, down(W * 0.4, 50))), w1 = W - w2, H = Math.min(2200, liftMax(ceil, 500)), ps = cases(o, w1, H, { slide: false, depth: 500, step: 400, fill: ['shoes', 'shelves'] });
    const shoe = C.templateProduct(o, 'wardrobe'); Object.assign(shoe.params, { width: w2, height: 500, depth: 350, doors: w2 <= 500 ? 1 : 2, shelves: 1, drawers: 0, plinthHeight: 70 }); shoe.name = 'Обувница'; ps.push(shoe); if (!v) return { products: ps, name: 'Простая', note: 'шкаф и обувница' };
    const h = 400, up = C.templateProduct(o, 'wallCabinet'); Object.assign(up.params, { width: w2, height: h, depth: 350, doors: w2 <= 500 ? 1 : 2, shelves: 0, drawers: 0 }); up.name = 'Навесной'; up.gapBefore = w1;
    return { products: ps.concat(up), top: H - h, name: 'Удобная', note: 'шкаф, обувница и навесной шкаф' };
  }
  /** Что не так с размерами, или пустая строка. */
  function wrong(k, wall, ceil) {
    const K = KINDS.find(x => x.k === k); if (!K || !(wall > 0)) return 'Впишите длину стены.';
    if (wall < K.min + GAP) return `Для этого нужна стена не короче ${K.min + GAP} мм.`;
    if (wall > K.max) return `Стена длиннее ${K.max} мм: соберите заказ из набора каталога.`;
    if (!(ceil > 0)) return 'Впишите высоту потолка.';
    return ceil < K.high ? `Потолок ниже ${K.high} мм: соберите заказ из отдельных модулей.` : ceil > 4500 ? 'Проверьте высоту потолка.' : '';
  }
  /** Три варианта заказа: { name, note, order }. Исходный заказ не меняется. facadeID — материал фасадов. */
  function variants(o, k, wall, ceil, facadeID) {
    if (wrong(k, wall, ceil)) return [];
    return [0, 1, 2].map(v => {
      const L = { ...C.layoutOf(o), tops: undefined, corner: false, wallLength: wall, wallHeight: ceil, want1: wall, highSet: true, offsetFloor: 0, offsetUpper: 0, noTop: k !== 'kitchen', fitGap: GAP };
      if (k === 'kitchen') Object.assign(L, { baseHeight: 720, baseDepth: 560, upperDepth: 300, upperGap: 650, legs: 100, countertop: 38 });
      const t = { ...o, layout: L, products: [] }, W = wall - GAP;
      const r = k === 'kitchen' ? kitchen(t, L, W, ceil, v) : k === 'hall' ? hall(t, L, W, ceil, v) : wardrobes(t, L, W, ceil, v, k === 'kupe');
      t.products = r.products; if (facadeID) t.products.forEach(p => { p.params.facadeMaterialID = facadeID; });
      t.products.forEach(p => { if (C.kindOf(p) === 'wardrobe') C.clearHinges(t, p); });
      if (r.top) L.upperGap = r.top - C.upperY({ ...t, layout: { ...L, upperGap: 0 } });
      return { name: r.name, note: r.note, order: t };
    });
  }
  return { KINDS, GAP, wrong, variants, liftMax };
})();
if (typeof module !== 'undefined') module.exports = Quick;
