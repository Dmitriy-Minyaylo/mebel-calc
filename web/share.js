/* Ссылка клиенту: что уходит на сервер, правила доступа и разбор ответа. Без обращений к сети, чтобы проверять тестами. */
const Share = (() => {
  /** 3D без имён и цен деталей: роль, цвет, место. tiers — цвета тех же деталей в других комплектациях. */
  function packBoxes(boxes, tiers = []) {
    const roles = [], colors = [], idx = (arr, v) => { let i = arr.indexOf(v); if (i < 0) i = arr.push(v) - 1; return i; }, r1 = v => Math.round(v * 10) / 10;
    const b = boxes.map(q => [idx(roles, q.role || ''), idx(colors, q.color || '#cccccc'), q.partId ? 1 : 0, ...[q.x, q.y, q.z, q.dx, q.dy, q.dz].map(r1)]);
    const t = tiers.map(list => list.length === boxes.length ? list.map(q => idx(colors, q.color || '#cccccc')) : null);
    return { roles, colors, b, t };
  }
  function unpackBoxes(p, tier = -1) {
    const cs = tier >= 0 && p.t && p.t[tier];
    return p.b.map(([r, c, part, x, y, z, dx, dy, dz], i) => ({ role: p.roles[r], color: p.colors[cs ? cs[i] : c], partId: part ? 'p' + i : undefined, n: 1, x, y, z, dx, dy, dz }));
  }
  /** Отпечаток предложения: по нему видно, что заказ изменился после отправки ссылки. */
  function sign(data) {
    const s = JSON.stringify(data); let h = 5381;
    for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '-' + s.length;
  }
  const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  /** Ответ клиента: только ожидаемые поля и длина. Проверяется и при отправке, и при чтении. */
  const cleanReply = r => ({ tier: Number.isInteger(r && r.tier) && r.tier >= 0 && r.tier < 10 ? r.tier : -1, tierName: line(r && r.tierName, 60), price: line(r && r.price, 40), name: line(r && r.name, 80), phone: line(r && r.phone, 40), note: line(r && r.note, 500) });
  const validPhone = s => { const n = String(s || '').replace(/\D/g, '').length; return n >= 9 && n <= 15; };
  const parseHash = h => { const m = /^#k\.([A-Za-z0-9]{16,40})$/.exec(String(h || '')); return m ? m[1] : null; };

  // Блок для Firebase → Firestore → Rules. Предложение открывает тот, у кого есть ссылка; список предложений не виден никому.
  const RULES = `match /shares/{id} {
  allow get: if true;
  allow list: if false;
  allow create: if request.auth != null && request.resource.data.uid == request.auth.uid;
  allow update: if request.auth != null && resource.data.uid == request.auth.uid
    && request.resource.data.uid == request.auth.uid;
  allow delete: if request.auth != null && resource.data.uid == request.auth.uid;
  match /reply/order {
    allow create: if exists(/databases/$(database)/documents/shares/$(id))
      && request.resource.data.keys().hasOnly(['data', 'at'])
      && request.resource.data.data is string && request.resource.data.data.size() < 2000
      && request.resource.data.at == request.time;
    allow read, delete: if request.auth != null
      && get(/databases/$(database)/documents/shares/$(id)).data.uid == request.auth.uid;
  }
}`;
  return { packBoxes, unpackBoxes, sign, cleanReply, validPhone, parseHash, RULES };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Share;
