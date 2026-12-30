// ---------- страница ----------
const KEY = 'mebel.mock.ideas15', V = { yes: 'Берём', think: 'Подумать', no: 'Не надо' };
const fresh = () => ({ v: {}, n: {}, s: Object.fromEntries(IDEAS.map(i => [i.id, copy(i.st)])) });
let S = fresh();
const load = d => { if (!d || !d.s) return; S = { v: d.v || {}, n: d.n || {}, s: Object.fromEntries(IDEAS.map(i => [i.id, { ...copy(i.st), ...(d.s[i.id] || {}) }])) }; };
try { load(JSON.parse(localStorage.getItem(KEY))); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const el = id => document.getElementById('i-' + id);
const num = i => IDEAS.indexOf(i) + 1;

function shell() {
  $('#feed').innerHTML = IDEAS.map(i => `${i.g ? `<h2 class="grp">${i.g}</h2>` : ''}<section class="idea" id="i-${i.id}" data-id="${i.id}"><div class="txt">${i.best ? '<span class="pick">Я бы начал с этой</span>' : ''}<h3><b>${num(i)}</b>${i.t}</h3><p>${i.d}</p><p class="size">Работа: ${i.size.toLowerCase()}. ${i.need ? 'Нужно: ' + i.need : 'Можно делать сразу'}.</p><div class="vote" role="group" aria-label="Оценка">${Object.entries(V).map(([k, t]) => `<button data-v="${k}">${t}</button>`).join('')}</div><input class="note" id="n-${i.id}" autocomplete="off" placeholder="Что поменять" aria-label="Что поменять в идее ${num(i)}"></div><div class="app ${i.wide ? 'wide' : ''}"><div class="in"><div class="pic"></div><div class="side"><div class="ctl"></div><div class="res"></div></div></div></div></section>`).join('');
  IDEAS.forEach(i => { $('.note', el(i.id)).value = S.n[i.id] || ''; });
}
function render(i, full = true) {
  const e = el(i.id), s = S.s[i.id], p = $('.pic', e), w = p.clientWidth, sc = $('.board', p), at = sc ? sc.scrollLeft : 0; if (!w) return;
  if (full) $('.ctl', e).innerHTML = i.ctl(s); $('.ctl', e).hidden = !$('.ctl', e).innerHTML; $('.res', e).innerHTML = i.res(s);
  // Рисунок занимает всю высоту панели, когда она стоит рядом.
  const row = $('.side', e), beside = row.getBoundingClientRect().left > p.getBoundingClientRect().left + 10, last = $('.res', e), need = last.offsetTop + last.offsetHeight - row.offsetTop + 18, h = w > 460 ? Math.max(400, Math.min(480, w * .74)) : Math.max(290, w * .84);
  p.innerHTML = i.pic(s, w, beside ? Math.max(h, need) : h); if (sc) $('.board', p).scrollLeft = at; if (i.after) i.after(e, s, () => { save(); render(i); });
}
function votes() {
  IDEAS.forEach(i => el(i.id).querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', S.v[i.id] === b.dataset.v)));
  $('#idx').innerHTML = IDEAS.map(i => { const v = S.v[i.id]; return `<a href="#i-${i.id}"><i>${num(i)}</i><span>${i.t}</span><em style="color:${v === 'yes' ? 'var(--ok)' : 'var(--mute)'}">${v ? V[v] : ''}</em></a>`; }).join('');
  const c = k => IDEAS.filter(i => S.v[i.id] === k).length, done = c('yes') + c('think') + c('no'); $('#bar').innerHTML = `<span>${done ? `Берём ${c('yes')}, подумать ${c('think')}, не надо ${c('no')}` : 'Отметьте идеи, потом скопируйте выбор'}</span><button id="cp" ${done || Object.values(S.n).some(Boolean) ? '' : 'disabled'}>Скопировать выбор</button>`;
}
const text = () => ['yes', 'think', 'no'].map(k => { const l = IDEAS.filter(i => S.v[i.id] === k); return l.length ? `${V[k]}:\n` + l.map(i => `${num(i)}. ${i.t}${S.n[i.id] ? ' (' + S.n[i.id] + ')' : ''}`).join('\n') : ''; }).concat((l => l.length ? 'Заметки:\n' + l.map(i => `${num(i)}. ${i.t}: ${S.n[i.id]}`).join('\n') : '')(IDEAS.filter(i => !S.v[i.id] && S.n[i.id]))).filter(Boolean).join('\n\n');

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; if ('close' in b.dataset) return $('#dlg').close();
  if (b.id === 'cp') { const t = text(); $('#dtext').value = t; let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch {} $('#dmsg').textContent = ok ? 'Скопировано. Вставьте в чат.' : 'Выделите текст, скопируйте и вставьте в чат.'; $('#dlg').showModal(); if (!ok) $('#dtext').select(); return; }
  const q = b.closest('.idea'); if (!q) return; const i = IDEAS.find(x => x.id === q.dataset.id), s = S.s[i.id];
  if (b.dataset.v) { S.v[i.id] = S.v[i.id] === b.dataset.v ? undefined : b.dataset.v; save(); return votes(); }
  if (!b.dataset.a) return; const [a, x, y] = b.dataset.a.split(':'), same = b.dataset.a;
  if (a === 'set') s[x] = y; else if (a === 'tog') s[x] = +s[x] ? 0 : 1; else i.act(s, a, x, y);
  save(); render(i); const f = q.querySelector(`[data-a="${same}"]`); if (f && !f.disabled) f.focus({ preventScroll: true });
});
document.addEventListener('input', e => {
  const t = e.target, q = t.closest('.idea'); if (!q) return; const i = IDEAS.find(x => x.id === q.dataset.id);
  if (t.classList.contains('note')) { S.n[i.id] = t.value.trim(); save(); return votes(); }
  if (!t.dataset.k) return; S.s[i.id][t.dataset.k] = +t.value; $(`[data-o="${t.dataset.k}"]`, q).textContent = nf(+t.value) + t.dataset.u; save();
  if (t.dataset.k === 'cut') { $('.new', q).style.clipPath = `inset(0 0 0 ${t.value}%)`; $('hr', q).style.left = t.value + '%'; return; }
  render(i, false);
});
document.addEventListener('change', e => { const q = e.target.closest('.idea'), i = q && IDEAS.find(x => x.id === q.dataset.id); if (i && i.live && e.target.dataset.k) render(i); });
// Остров двигается пальцем: рисунок пересобирается на ходу, поэтому слушаем документ.
let drag = null;
document.addEventListener('pointerdown', e => { const g = e.target.closest('[data-drag]'); if (!g) return; const i = IDEAS.find(x => x.id === 'ostrov'), p = $('.pic', el('ostrov')), c = i.calc(S.s.ostrov), v = $('svg', p).viewBox.baseVal; drag = { i, k: i.geo(v.width, v.height).k, x: e.clientX, y: e.clientY, x0: c.x, y0: c.y }; e.preventDefault(); });
document.addEventListener('pointermove', e => { if (!drag) return; const s = S.s.ostrov, r = v => Math.round(v / 10) * 10; s.x = r(drag.x0 + (e.clientX - drag.x) / drag.k); s.y = r(drag.y0 + (e.clientY - drag.y) / drag.k); const c = drag.i.calc(s); s.x = c.x; s.y = c.y; render(drag.i, false); });
['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, () => { if (drag) { drag = null; save(); } }));
document.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });

const start = d => { if (d && d.s) load(d); shell(); votes(); IDEAS.forEach(i => render(i)); let w = innerWidth, t = 0; addEventListener('resize', () => { if (innerWidth === w) return; w = innerWidth; clearTimeout(t); t = setTimeout(() => IDEAS.forEach(i => render(i)), 120); }); const h = location.hash.slice(1); if (h && document.getElementById(h)) document.getElementById(h).scrollIntoView(); };
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => S);
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
