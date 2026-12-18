/* Импорт спецификации Базис-Мебельщика (XML «Специфікації»): заказ, сверка, цены. Работает в браузере и в Node. */
(function (root) {
  'use strict';

  // ---------- минимальный разбор XML (без зависимостей) ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));
  function parseXml(text) {
    const rootN = { tag: '#root', attrs: {}, kids: [], text: '' }, st = [rootN];
    const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const top = st[st.length - 1];
      if (m[1] != null) top.text += m[1];
      else if (m[2]) { if (st.length > 1) st.pop(); }
      else if (m[3]) {
        const attrs = {}; (m[4] || '').replace(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k] = dec(a ?? b); });
        const n = { tag: m[3], attrs, kids: [], text: '' }; top.kids.push(n);
        if (!m[5]) st.push(n);
      } else if (m[6]) top.text += dec(m[6]);
    }
    return rootN.kids[0] || null;
  }
  const kid = (n, t) => n && n.kids.find(k => k.tag === t);
  const kids = (n, t) => n ? n.kids.filter(k => k.tag === t) : [];
  const txt = (n, t) => { const k = kid(n, t); return k ? k.text.trim() : ''; };
  const numv = (n, t) => { const v = parseFloat(txt(n, t).replace(',', '.')); return isNaN(v) ? 0 : v; };
  function* walk(n) { for (const k of n.kids) { yield k; yield* walk(k); } }

  const TOOLS = /^(насадка|пила|фреза|сверло|бита)/i;
  const r1 = v => Math.round(v * 10) / 10;

  /** Разбор файла: блоки верхнего уровня, панели, фурнитура, операции, цены. */
  function readBazis(text) {
    const pr = parseXml(String(text).replace(/^﻿/, ''));
    if (!pr || pr.tag !== 'Проект') throw new Error('Это не спецификация Базиса');
    const izd = kid(pr, 'Изделие');
    const out = { project: pr.attrs['Наименование'] || '', version: pr.attrs['Версия'] || '', name: txt(izd, 'Наименование'), price: numv(izd, 'Цена'),
      blocks: [], materials: new Map(), edges: new Map(), hardwarePrices: new Map(), ops: new Map() };
    const layers = kids(kid(izd, 'СписокЭлементов'), 'Слой');
    // Слой «Приміщення»/«Помещение» со стенами и полом пропускаем.
    const furn = layers.filter(l => !/приміщ|помещ/i.test(txt(l, 'Наименование')));
    for (const L of furn) for (const b of kids(kid(L, 'СписокЭлементов'), 'Блок')) {
      const blk = { name: txt(b, 'Наименование'), quantity: numv(b, 'Количество') || 1, width: numv(b, 'Ширина'), height: numv(b, 'Высота'), depth: numv(b, 'Глубина'), price: numv(b, 'Цена'), panels: [], hardware: [] };
      for (const o of walk(b)) {
        if (o.tag !== 'Объект') continue;
        const type = txt(o, 'ТипОбъекта'), qty = numv(o, 'Количество') || 1, m = kid(o, 'ОсновнойМатериал');
        for (const op of walk(o)) if (op.tag === 'СдельнаяОперация') {
          const k = txt(op, 'Наименование'), e = out.ops.get(k) || { name: k, unit: txt(op, 'ЕдИзм'), price: numv(op, 'Цена'), quantity: 0, cost: 0 };
          e.quantity += numv(op, 'Количество'); e.cost += numv(op, 'Стоимость'); out.ops.set(k, e);
        }
        for (const s of walk(o)) if (s.tag === 'СопутствующийМатериал') {
          const nm = txt(s, 'Наименование'); if (!nm || TOOLS.test(nm)) continue;
          if (txt(s, 'ЕдИзм') === 'м') { const e = out.edges.get(nm) || { name: nm, price: numv(s, 'Цена'), meters: 0 }; e.meters += numv(s, 'Количество'); out.edges.set(nm, e); }
          else { blk.hardware.push({ name: nm, quantity: numv(s, 'Количество') || 1, unitPrice: numv(s, 'Цена'), unit: txt(s, 'ЕдИзм') }); out.hardwarePrices.set(nm, numv(s, 'Цена')); }
        }
        if (type === 'Панель') {
          const mn = txt(m, 'Наименование'); if (/^(стена|пол|стеля|стіна|підлога|потолок)$/i.test(mn)) continue;
          const th = numv(o, 'ОбщаяТолщина') || numv(m, 'Толщина');
          if (!out.materials.has(mn)) out.materials.set(mn, { name: mn, thickness: th, unit: txt(m, 'ЕдИзм'), price: numv(m, 'Цена'), area: 0, cost: 0, parts: 0 });
          const mat = out.materials.get(mn);
          let L = numv(o, 'Длина'), W = numv(o, 'Ширина');
          const grain = txt(o, 'ОриентацияТекстуры');
          const edgesRaw = [];
          for (const k of ['СписокКромок1', 'СписокКромок2', 'СписокКромок3', 'СписокКромок4']) for (const e of kids(kid(o, k), 'Кромка')) edgesRaw.push({ name: txt(e, 'Наименование'), len: numv(e, 'Длина') });
          // Длину детали ведём вдоль текстуры, как в нашем раскрое.
          if (/вертик/i.test(grain)) [L, W] = [W, L];
          const ed = { l1: null, l2: null, w1: null, w2: null };
          for (const e of edgesRaw) {
            if (!out.edges.has(e.name)) out.edges.set(e.name, { name: e.name, price: 0, meters: 0 });
            const slot = Math.abs(e.len - L) <= Math.abs(e.len - W) ? (ed.l1 ? 'l2' : 'l1') : (ed.w1 ? 'w2' : 'w1');
            if (!ed[slot]) ed[slot] = e.name;
          }
          const holes = kids(kid(o, 'Отверстия'), 'Отверстие').length;
          const raw = txt(o, 'Наименование');
          blk.panels.push({ name: raw.replace(/^[^.]{1,12}\./, '') || raw, code: txt(o, 'КодДетали'), length: r1(L), width: r1(W), thickness: th, quantity: qty, material: mn, grain, edges: ed, holes });
          mat.area += L * W / 1e6 * qty; mat.cost += numv(m, 'Стоимость'); mat.parts += qty;
        } else {
          const nm = txt(o, 'Наименование') || txt(m, 'Наименование');
          blk.hardware.push({ name: nm, quantity: qty, unitPrice: m ? numv(m, 'Цена') : 0, unit: m ? txt(m, 'ЕдИзм') : 'шт' });
          if (m) out.hardwarePrices.set(nm, numv(m, 'Цена'));
        }
      }
      out.blocks.push(blk);
    }
    return out;
  }

  const guessKind = n => /хдф|двп|hdf/i.test(n) ? 'ХДФ' : /мдф|mdf/i.test(n) ? 'МДФ' : /дсп|лдсп|двтп|chip|krono|egger/i.test(n) ? 'ДСП' : 'Другое';
  const sheetOf = n => { const m = String(n).match(/(\d{4})\s*[хx×]\s*(\d{4})/i); return m ? [+m[1], +m[2]] : [2800, 2070]; };
  const COLORS = { ДСП: '#f1ece4', МДФ: '#d6b994', ХДФ: '#f4f2ee', Другое: '#d9d4c8' };

  /** Материалы с ценой за лист: цена Базиса за м² × площадь листа. */
  function materialsFrom(b, uid) {
    return [...b.materials.values()].map(m => {
      const [sl, sw] = sheetOf(m.name), kind = guessKind(m.name);
      const perSheet = /кв|м2|м²/i.test(m.unit) ? Math.round(m.price * sl * sw / 1e6 * 100) / 100 : m.price;
      return { id: uid(), name: m.name, kind, thickness: m.thickness, sheetLength: sl, sheetWidth: sw, pricePerSheet: perSheet, hasGrain: false, color: COLORS[kind], bazisPricePerM2: /кв|м2|м²/i.test(m.unit) ? m.price : null };
    });
  }

  const UNIT_OF_OP = op => /резк|раскро|порізк|розкр/i.test(op.name) && op.unit === 'м' ? 'cut_m' : /облицов.*кромк|кромкув/i.test(op.name) && op.unit === 'м' ? 'edge_m' : 'qty';

  /** Новый заказ из файла: блоки → изделия «деталями», фурнитура и операции Базиса с их ценами. */
  function orderFromBazis(b, Core, base) {
    const o = Core.newOrder(null, base && base.catalog);
    o.customer.name = b.project || ''; o.number = base && base.number || '';
    o.materials = materialsFrom(b, Core.uid);
    o.edgeBands = [...b.edges.values()].map(e => ({ id: Core.uid(), name: e.name, pricePerMeter: e.price }));
    const mid = new Map(o.materials.map(m => [m.name, m.id])), eid = new Map(o.edgeBands.map(e => [e.name, e.id]));
    o.products = b.blocks.filter(bl => bl.panels.length || bl.hardware.length).map(bl => {
      const parts = new Map();
      for (const p of bl.panels) {
        const ed = Core.edges(...['l1', 'l2', 'w1', 'w2'].map(s => p.edges[s] ? eid.get(p.edges[s]) : null));
        const key = [p.name, p.length, p.width, p.material, JSON.stringify(ed)].join('|');
        if (parts.has(key)) { parts.get(key).quantity += p.quantity; continue; }
        parts.set(key, { id: Core.uid(), name: p.name, role: 'other', length: p.length, width: p.width, quantity: p.quantity, materialID: mid.get(p.material), edges: ed, holes: p.holes });
      }
      const hw = new Map();
      for (const h of bl.hardware) { const e = hw.get(h.name) || { kind: 'other', name: h.name, quantity: 0, unitPrice: h.unitPrice }; e.quantity += h.quantity; hw.set(h.name, e); }
      return { id: Core.uid(), name: bl.name, source: 'manual', quantity: bl.quantity, parts: [...parts.values()], hardware: [...hw.values()].map(h => ({ ...h, quantity: r1(h.quantity) })),
        fromBazis: { width: bl.width, height: bl.height, depth: bl.depth } };
    });
    // Низкие блоки при наличии высоких шкафов — антресоли над ними (координат в спецификации нет).
    const tall = Math.max(0, ...o.products.map(p => p.fromBazis.height));
    o.products.forEach(p => { if (tall >= 1800 && p.fromBazis.height < 900 && !/цокол/i.test(p.name)) p.fromBazis.onTop = true; });
    o.services = [...b.ops.values()].map(op => {
      const unit = UNIT_OF_OP(op);
      return { id: Core.uid(), name: op.name, unit, price: op.price, ...(unit === 'qty' ? { qty: r1(op.quantity) } : {}) };
    });
    o.bazis = summary(b);
    return o;
  }

  /** Короткая сводка файла для сверки. */
  function summary(b) {
    const hw = new Map();
    b.blocks.forEach(bl => bl.hardware.forEach(h => hw.set(h.name, r1((hw.get(h.name) || 0) + h.quantity * bl.quantity))));
    return {
      project: b.project, name: b.name, price: b.price, version: b.version,
      blocks: b.blocks.map(x => ({ name: x.name, width: x.width, height: x.height, depth: x.depth, panels: x.panels.reduce((a, p) => a + p.quantity, 0) })),
      materials: [...b.materials.values()].map(m => ({ name: m.name, area: r1(m.area * 100) / 100, parts: m.parts, cost: Math.round(m.cost) })),
      edges: [...b.edges.values()].map(e => ({ name: e.name, meters: r1(e.meters), price: e.price })),
      hardware: [...hw].map(([name, quantity]) => ({ name, quantity, unitPrice: b.hardwarePrices.get(name) || 0 })),
      ops: [...b.ops.values()].map(op => ({ name: op.name, unit: op.unit, quantity: r1(op.quantity), price: op.price, cost: Math.round(op.cost) }))
    };
  }

  /** Сверка: площадь по материалам, метры кромки, количество фурнитуры, себестоимость. */
  function compare(order, Core) {
    const s = order.bazis; if (!s) return null;
    const e = Core.estimate(order), parts = Core.allParts(order);
    const norm = x => String(x).toLowerCase().replace(/\s+/g, ' ').trim();
    const area = id => parts.filter(p => p.materialID === id).reduce((a, p) => a + p.length * p.width / 1e6 * p.quantity, 0);
    const mats = s.materials.map(m => {
      const mine = order.materials.find(x => norm(x.name) === norm(m.name)) || order.materials.find(x => norm(x.name).includes(norm(m.name).split(' ')[0]));
      return { name: m.name, bazis: m.area, app: mine ? Math.round(area(mine.id) * 100) / 100 : null, sheets: mine ? ((e.materials.find(x => x.material.id === mine.id) || {}).sheets || 0) : null };
    });
    const bEdge = s.edges.reduce((a, x) => a + x.meters, 0), aEdge = e.edges.reduce((a, x) => a + x.meters, 0);
    const hwApp = new Map(); e.hardware.forEach(h => hwApp.set(norm(h.name), h.quantity));
    const hw = s.hardware.map(h => ({ name: h.name, bazis: h.quantity, app: hwApp.get(norm(h.name)) ?? null }));
    const opsCost = s.ops.reduce((a, x) => a + x.cost, 0);
    return { mats, edges: { bazis: r1(bEdge), app: r1(aEdge) }, hw, costs: { bazisMaterials: s.materials.reduce((a, m) => a + m.cost, 0), bazisOps: opsCost, bazisTotal: s.price, appCost: Math.round(e.costPrice) },
      parts: { bazis: s.blocks.reduce((a, b) => a + b.panels, 0), app: parts.reduce((a, p) => a + p.quantity, 0) } };
  }

  /** Цены из файла в справочник: материалы (за лист), кромка, фурнитура по названию, операции как услуги. */
  function pricesToCatalog(b, catalog, uid) {
    let n = 0;
    for (const m of materialsFrom(b, uid)) {
      if (!+m.pricePerSheet) continue;
      const c = catalog.materials.find(x => x.name === m.name);
      if (c) { c.pricePerSheet = m.pricePerSheet; c.thickness = m.thickness; n++; } else { catalog.materials.push(m); n++; }
    }
    for (const e of b.edges.values()) { if (!e.price) continue; const c = catalog.edgeBands.find(x => x.name === e.name); if (c) c.pricePerMeter = e.price; else catalog.edgeBands.push({ id: uid(), name: e.name, pricePerMeter: e.price }); n++; }
    catalog.hardwareList ||= [];
    for (const [name, price] of b.hardwarePrices) { if (!price) continue; const c = catalog.hardwareList.find(x => x.name === name); if (c) c.price = price; else catalog.hardwareList.push({ id: uid(), name, price }); n++; }
    for (const op of b.ops.values()) {
      const unit = UNIT_OF_OP(op); const c = catalog.services.find(x => x.name === op.name);
      if (c) c.price = op.price; else catalog.services.push({ id: uid(), name: op.name, unit: unit === 'qty' ? 'part' : unit, price: op.price }); n++;
    }
    return n;
  }

  /** Цены из спецификации Базиса, которую прислал мебельщик 16.12 (прайс Viyar, грн). */
  const BAZIS_PRICES = {
    materials: [
      { name: 'ДСП SWISS KRONO К300 SM Білий кремовий', kind: 'ДСП', thickness: 18, perM2: 570, color: '#f1ece4' },
      { name: 'ЛХДФ Kronospan 0110 Білий 2800х2070х3 мм', kind: 'ХДФ', thickness: 3, perM2: 200, color: '#f4f2ee' }],
    edge: { name: '77000 Крайка ABS Біла кремова 23х0,8мм REHAU', price: 35 },
    hardware: [['Завіса Clip-On 105° накладна з дотягувачем Muller', 70], ['Завіса Clip-On 105 ° полунакладна з дотягувачем 1/2 Muller profi line', 75],
      ['Завіса Clip-On 105 накладна без пружини 3D Muller profi line', 55], ['Tip-On врізний', 120], ['K-LINE полицетримач д/плити без фіксації, нікель, Italiana Ferramenta', 4],
      ['Конфірмат Muller (стяжка) оцинков. 6,4 на 50 мм під шестигранник', 1.5], ['Шкант деревяний Бук 8х30 Muller', 0.5], ['Саморізи оцинковані 3, 0х16мм Muller', 0.4]],
    services: [['Резка прямолинейная', 'cut_m', 30], ['Облицовывание прямолинейной кромки', 'edge_m', 70]],
    // Наши обобщённые позиции получают цены из тех же строк Базиса.
    kinds: { hinge: 70, shelfSupport: 4, confirmat: 1.5 }, generic: { 'ДСП': 570, 'ХДФ': 200 }, edgeGeneric: { 'ПВХ 0,8 мм': 35 }, svcUnits: { cut_m: 30, edge_m: 70 }
  };

  /** Заполняет справочник ценами из Базиса. Цены, которые мебельщик уже ввёл (не ноль), не трогает. */
  function seedPrices(catalog, uid) {
    const P = BAZIS_PRICES, sheet = m => Math.round(m.perM2 * 2.8 * 2.07 * 100) / 100; let n = 0;
    for (const m of P.materials) if (!catalog.materials.some(x => x.name === m.name)) {
      catalog.materials.push({ id: uid(), name: m.name, kind: m.kind, thickness: m.thickness, sheetLength: 2800, sheetWidth: 2070, pricePerSheet: sheet(m), hasGrain: false, color: m.color, bazisPricePerM2: m.perM2 }); n++; }
    for (const m of catalog.materials) { const v = P.generic[m.kind]; if (v && !+m.pricePerSheet && m.kind !== 'МДФ') { m.pricePerSheet = sheet({ perM2: v }); n++; } }
    if (!catalog.edgeBands.some(x => x.name === P.edge.name)) { catalog.edgeBands.push({ id: uid(), name: P.edge.name, pricePerMeter: P.edge.price }); n++; }
    for (const e of catalog.edgeBands) { const v = P.edgeGeneric[e.name]; if (v && !+e.pricePerMeter) { e.pricePerMeter = v; n++; } }
    catalog.hardwareList ||= [];
    for (const [name, price] of P.hardware) if (!catalog.hardwareList.some(x => x.name === name)) { catalog.hardwareList.push({ id: uid(), name, price }); n++; }
    catalog.hardwarePrices ||= {};
    for (const [k, v] of Object.entries(P.kinds)) if (!+catalog.hardwarePrices[k]) { catalog.hardwarePrices[k] = v; n++; }
    for (const s of catalog.services) { const v = P.svcUnits[s.unit]; if (v && !+s.price) { s.price = v; n++; } }
    for (const [name, unit, price] of P.services) if (!catalog.services.some(x => x.name === name || (x.unit === unit && unit !== 'part'))) { catalog.services.push({ id: uid(), name, unit, price }); n++; }
    return n;
  }

  const api = { seedPrices, BAZIS_PRICES, parseXml, readBazis, orderFromBazis, summary, compare, pricesToCatalog };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Bazis = api;
})(typeof self !== 'undefined' ? self : this);
