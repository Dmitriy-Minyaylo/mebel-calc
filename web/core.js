// Ядро расчёта корпусной мебели. Размеры в мм, цены в валюте заказа (гривна или доллар).
// Перенесено из Swift-пакета MebelCore; работает в браузере и в Node (для тестов).
const Core = (() => {
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  const KINDS = { wardrobe: 'Шкаф', baseCabinet: 'Тумба / нижний модуль', wallCabinet: 'Верхний модуль' };
  const HW = {
    hinge: 'Петля', drawerSlides: 'Направляющие (пара)', handle: 'Ручка', leg: 'Опора',
    shelfSupport: 'Полкодержатель', confirmat: 'Конфирмат', other: 'Другое'
  };
  const T = { outerGap: 2, innerGap: 3, shelfBack: 20, rail: 100, drawerFront: 180, drawerBox: 120, slide: 13 };

  const hingesPerDoor = h => (h < 900 ? 2 : h < 1600 ? 3 : 4);
  const edges = (l1 = null, l2 = null, w1 = null, w2 = null) => ({ l1, l2, w1, w2 });
  const allEdges = b => edges(b, b, b, b);

  // Коробка для эскиза и 3D: x слева направо, y снизу вверх, z от задней стенки к фасаду.
  const box = (x, y, z, dx, dy, dz) => ({ x, y, z, dx, dy, dz });

  function thicknessOf(order, id, def) {
    const m = order && order.materials.find(m => m.id === id);
    return m ? +m.thickness : def;
  }

  /** Детали и фурнитура изделия из шаблона по габаритам. */
  function buildTemplate(p, order, pid = 't') {
    const t = thicknessOf(order, p.bodyMaterialID, 16);
    const ft = thicknessOf(order, p.facadeMaterialID, 18);
    const bt = p.backMaterialID ? thicknessOf(order, p.backMaterialID, 3) : 0;
    const W = +p.width, H = +p.height, D = +p.depth;
    const shelves = +p.shelves || 0, doors = +p.doors || 0, drawers = +p.drawers || 0;
    const plinth = p.kind === 'wardrobe' ? (+p.plinthHeight || 0) : 0;
    const iw = W - 2 * t, body = p.bodyMaterialID, e = p.bodyEdgeID || null;
    const parts = [], hw = [];
    // Номер детали постоянный, пока не меняется набор деталей: по нему находится деталь из QR-этикетки.
    const add = (name, role, length, width, qty, materialID, ed, geo) =>
      parts.push({ id: `${pid}-${role}${parts.filter(x => x.role === role).length || ''}`, name, role, length, width, quantity: qty, materialID, edges: ed || edges(), geo: geo || [] });

    add('Боковина', 'side', H, D, 2, body, edges(e), [box(0, 0, 0, t, H, D), box(W - t, 0, 0, t, H, D)]);
    let innerBottom, innerTop;
    if (p.kind === 'baseCabinet') {
      add('Дно', 'bottom', iw, D, 1, body, edges(e), [box(t, 0, 0, iw, t, D)]);
      add('Планка', 'rail', iw, T.rail, 2, body, edges(e),
        [box(t, H - t, D - T.rail, iw, t, T.rail), box(t, H - t, 0, iw, t, T.rail)]);
      hw.push({ kind: 'leg', name: HW.leg, quantity: W > 800 ? 6 : 4 });
      innerBottom = t; innerTop = H - t;
    } else {
      const by = plinth > 0 ? plinth : 0;
      add('Крыша', 'top', iw, D, 1, body, edges(e), [box(t, H - t, 0, iw, t, D)]);
      add('Дно', 'bottom', iw, D, 1, body, edges(e), [box(t, by, 0, iw, t, D)]);
      if (plinth > 0) add('Цоколь', 'plinth', iw, plinth, 1, body, edges(e), [box(t, 0, D - t - 20, iw, plinth, t)]);
      innerBottom = by + t; innerTop = H - t;
    }
    if (shelves > 0) {
      const geo = [];
      for (let i = 1; i <= shelves; i++) {
        const y = innerBottom + (innerTop - innerBottom) * i / (shelves + 1) - t / 2;
        geo.push(box(t + 1, y, 0, iw - 2, t, D - T.shelfBack));
      }
      add('Полка', 'shelf', iw - 2, D - T.shelfBack, shelves, body, edges(e), geo);
      hw.push({ kind: 'shelfSupport', name: HW.shelfSupport, quantity: shelves * 4 });
    }
    if (p.backMaterialID) add('Задняя стенка', 'back', H - 4, W - 4, 1, p.backMaterialID, edges(), [box(2, 2, -bt, W - 4, H - 4, bt)]);

    const fH = H - plinth - 2 * T.outerGap, fW = W - 2 * T.outerGap;
    let drawersH = 0;
    if (drawers > 0) {
      const fh = doors === 0 ? (fH - T.innerGap * (drawers - 1)) / drawers : T.drawerFront;
      const fhr = Math.floor(fh);
      drawersH = fh * drawers + T.innerGap * drawers;
      const geo = [];
      for (let i = 0; i < drawers; i++) geo.push(box(T.outerGap, plinth + T.outerGap + i * (fh + T.innerGap), D, fW, fhr, ft));
      add('Фасад ящика', 'drawerFront', fhr, fW, drawers, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo);
      const slide = Math.max(250, Math.floor((D - 30) / 50) * 50);
      const bw = iw - 2 * T.slide;
      add('Ящик: бок', 'drawerBox', slide, T.drawerBox, 2 * drawers, body, edges(e));
      add('Ящик: перед/зад', 'drawerBox', bw - 2 * t, T.drawerBox, 2 * drawers, body, edges(e));
      if (p.backMaterialID) add('Ящик: дно', 'drawerBox', slide - 4, bw - 4, drawers, p.backMaterialID, edges());
      hw.push({ kind: 'drawerSlides', name: `Направляющие ${slide} мм (пара)`, quantity: drawers });
    }
    if (doors > 0) {
      const dh = Math.floor(fH - drawersH);
      const dw = Math.floor((fW - T.innerGap * (doors - 1)) / doors);
      const y0 = plinth + T.outerGap + drawersH, geo = [];
      for (let i = 0; i < doors; i++) geo.push(box(T.outerGap + i * (dw + T.innerGap), y0, D, dw, dh, ft));
      add('Дверь', 'door', dh, dw, doors, p.facadeMaterialID, allEdges(p.facadeEdgeID || null), geo);
      hw.push({ kind: 'hinge', name: HW.hinge, quantity: hingesPerDoor(dh) * doors });
    }
    if (doors + drawers > 0) hw.push({ kind: 'handle', name: HW.handle, quantity: doors + drawers });
    const joints = parts.filter(x => ['top', 'bottom', 'rail', 'plinth'].includes(x.role)).reduce((s, x) => s + x.quantity, 0);
    hw.push({ kind: 'confirmat', name: HW.confirmat, quantity: joints * 4 });
    return { parts, hardware: hw };
  }

  /** Детали изделия: из шаблона (пересчитываются) или введённые вручную. */
  function productParts(product, order) {
    return product.source === 'template' ? buildTemplate(product.params, order, product.id).parts : product.parts;
  }
  function productHardware(product, order) {
    const base = product.source === 'template' ? buildTemplate(product.params, order, product.id).hardware : [];
    return base.concat(product.hardware || []);
  }

  function allParts(order) {
    return order.products.flatMap(pr => productParts(pr, order).map(p => ({
      ...p, quantity: p.quantity * (pr.quantity || 1), name: `${pr.name}: ${p.name}`, productId: pr.id, partName: p.name
    })));
  }

  function edgeMeters(part) {
    const out = {};
    [[part.edges.l1, part.length], [part.edges.l2, part.length], [part.edges.w1, part.width], [part.edges.w2, part.width]]
      .forEach(([b, mm]) => { if (b) out[b] = (out[b] || 0) + mm / 1000 * part.quantity; });
    return out;
  }

  /** Гильотинный раскрой: крупные детали первыми, лучший участок по короткой стороне. */
  function layoutMaterial(parts, m, s) {
    const kerf = +s.kerf, trim = +s.trim;
    const ux = m.sheetLength - 2 * trim, uy = m.sheetWidth - 2 * trim;
    const pieces = [];
    parts.forEach(p => { if (p.quantity > 0 && p.length > 0 && p.width > 0) for (let i = 0; i < p.quantity; i++) pieces.push(p); });
    pieces.sort((a, b) => (b.length * b.width - a.length * a.width) || (Math.max(b.length, b.width) - Math.max(a.length, a.width)));
    const orient = p => {
      const o = [[+p.length, +p.width, false]];
      if (!m.hasGrain && p.length !== p.width) o.push([+p.width, +p.length, true]);
      return o;
    };
    const free = [], sheets = [], unplaced = new Map();
    for (const p of pieces) {
      if (!orient(p).some(([a, b]) => a <= ux && b <= uy)) { unplaced.set(p.id, p); continue; }
      let best = null;
      free.forEach((rects, si) => rects.forEach((r, ri) => orient(p).forEach(([sx, sy, rot]) => {
        if (sx <= r.w && sy <= r.h) {
          const score = Math.min(r.w - sx, r.h - sy);
          if (!best || score < best.score) best = { si, ri, sx, sy, rot, score };
        }
      })));
      if (!best) {
        free.push([{ x: trim, y: trim, w: ux, h: uy }]);
        sheets.push({ materialID: m.id, sheetLength: +m.sheetLength, sheetWidth: +m.sheetWidth, placements: [] });
        const [sx, sy, rot] = orient(p).find(([a, b]) => a <= ux && b <= uy);
        best = { si: free.length - 1, ri: 0, sx, sy, rot };
      }
      const r = free[best.si].splice(best.ri, 1)[0];
      sheets[best.si].placements.push({ partID: p.id, name: p.name, x: r.x, y: r.y, sizeX: best.sx, sizeY: best.sy, rotated: best.rot });
      free[best.si].push(...split(r, best.sx, best.sy, kerf));
    }
    return { sheets, unplaced: [...unplaced.values()] };
  }

  function split(r, sx, sy, kerf) {
    const rx = r.w - sx - kerf, ry = r.h - sy - kerf, out = [];
    if (r.w - sx < r.h - sy) {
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
    order.products.forEach(pr => productHardware(pr, order).forEach(h => {
      const price = h.unitPrice != null && h.unitPrice !== '' ? +h.unitPrice : +(order.hardwarePrices[h.kind] || 0);
      const key = h.name + '|' + price;
      if (!hwMap.has(key)) hwMap.set(key, { name: h.name, kind: h.kind, quantity: 0, unitPrice: price });
      hwMap.get(key).quantity += h.quantity * (pr.quantity || 1);
    }));
    const hardware = [...hwMap.values()].map(h => ({ ...h, cost: h.quantity * h.unitPrice }));

    const sum = (a) => a.reduce((s, x) => s + x.cost, 0);
    const materialsCost = sum(materials), edgesCost = sum(edgesOut), hardwareCost = sum(hardware);
    const laborCost = +order.laborCost || 0;
    const costPrice = materialsCost + edgesCost + hardwareCost + laborCost;
    const markupAmount = costPrice * (+order.markupPercent || 0) / 100;
    const warnings = [
      ...cut.missingMaterial.map(p => `Нет материала для детали «${p.name}»`),
      ...cut.unplaced.map(p => `Деталь «${p.name}» ${p.length}×${p.width} не помещается на лист`),
      ...hardware.filter(h => !h.unitPrice).map(h => `Не указана цена: ${h.name}`)
    ];
    return { cutting: cut, parts, materials, edges: edgesOut, hardware, materialsCost, edgesCost, hardwareCost,
      laborCost, costPrice, markupAmount, total: Math.round(costPrice + markupAmount), warnings };
  }

  /** Общая 3D-сцена заказа: изделия стоят в ряд у стены, верхние модули на высоте 1450 мм. */
  function scene(order, opts = {}) {
    const items = [];
    let floorX = 0, wallX = 0, maxD = 0, maxH = 0;
    for (const pr of order.products) {
      const parts = productParts(pr, order);
      const geo = parts.flatMap(d => (d.geo || []).map((g, k) => ({ d, g, k })));
      if (!geo.length) continue;
      const W = Math.max(...geo.map(x => x.g.x + x.g.dx)), D = Math.max(...geo.map(x => x.g.z + x.g.dz));
      const kind = pr.source === 'template' ? pr.params.kind : (pr.fromParams || {}).kind;
      const copies = Math.max(1, Math.min(+pr.quantity || 1, 12));
      const per = {};
      geo.forEach(x => { per[x.d.id] = (per[x.d.id] || 0) + 1; });
      for (let c = 0; c < copies; c++) {
        let ox, oy;
        if (kind === 'wallCabinet') { ox = wallX; oy = opts.wallY || 1450; wallX += W; }
        else { ox = floorX; oy = kind === 'baseCabinet' ? (opts.legs ?? 100) : 0; floorX += W; }
        for (const { d, g, k } of geo) {
          const m = order.materials.find(m => m.id === d.materialID) || {};
          // n — номер экземпляра детали, как на этикетке (1..количество).
          items.push({ productId: pr.id, partId: d.id, k, copy: c, n: c * per[d.id] + k + 1, role: d.role, name: d.name, color: m.color || '#cccccc',
            x: g.x + ox, y: g.y + oy, z: g.z, dx: g.dx, dy: g.dy, dz: g.dz });
          maxH = Math.max(maxH, g.y + oy + g.dy);
        }
        maxD = Math.max(maxD, D);
      }
    }
    const width = Math.max(floorX, wallX);
    return { items, width, depth: maxD, height: maxH };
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

  /** Новый заказ с типовыми материалами; цены вводит пользователь. */
  function newOrder(prev) {
    if (prev) {
      // Материалы и цены переносятся из прошлого заказа, чтобы не вводить заново.
      const o = JSON.parse(JSON.stringify(prev));
      return { ...o, id: uid(), number: '', date: today(), customer: { name: '', phone: '', address: '' }, products: [], laborCost: 0 };
    }
    const chip = { id: uid(), name: 'ДСП 16 белый', kind: 'ДСП', thickness: 16, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain: false, color: '#ece8e0' };
    const mdf = { id: uid(), name: 'МДФ 18 фасад', kind: 'МДФ', thickness: 18, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: 0, hasGrain: false, color: '#c9b79c' };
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

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  return { uid, KINDS, HW, T, hingesPerDoor, edges, allEdges, buildTemplate, productParts, productHardware, allParts,
    edgeMeters, optimize, estimate, partsCSV, newOrder, templateProduct, today, scene, labels, qrCode, parseQr };
})();
if (typeof module !== 'undefined') module.exports = Core;
