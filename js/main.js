import { WORKS } from './works.js';
import { CATS } from './themes.js';
import { createStage } from './stage.js';
import { createViewer } from './viewer.js';
import { buildAbout } from './about.js';
import { word, flat, logo, icon } from './word.js';

const $ = (id) => document.getElementById(id), root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
const nav = $('nav'), menu = $('menu'), tabs = $('tabs'), road = $('road'), map = $('map');
let stage, cat = -1, busy = false, lastTile = null, pushed = false;

const paint = (c) => root.style.setProperty('--a', c ? c.css : '#dfe6f5');
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c}`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// --- главный экран
$('logo').innerHTML = logo(); $('boot-logo').innerHTML = logo();
CATS.forEach((c, i) => {
  const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--c', c.css);
  b.innerHTML = `${icon(c.id)}${word(c.id)}<span class="sr">${c.name}</span>`;
  const on = () => { b.classList.add('hot'); stage?.hover(i); }, off = () => { b.classList.remove('hot'); if (!menu.querySelector('.hot')) stage?.hover(-1); };
  b.onpointerenter = (e) => e.pointerType !== 'touch' && on(); b.onpointerleave = off;
  b.onfocus = () => b.matches(':focus-visible') && on(); b.onblur = off; b.onclick = () => go(i);
  menu.append(b);
  const t = document.createElement('button'); t.type = 'button'; t.innerHTML = `${icon(c.id)}<span>${c.name}</span>`; t.style.setProperty('--c', c.css); t.onclick = () => go(i); tabs.append(t);
});
$('reset').onclick = () => stage?.reset(); $('logo').onclick = () => (me ? hideAbout() : stage?.reset());
const tools = [...document.querySelectorAll('[data-tool]')];
tools.forEach((b) => { b.onclick = () => { stage?.tool(b.dataset.tool); tools.forEach((x) => x.setAttribute('aria-pressed', x === b)); }; });
$('wide').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.()?.catch(() => {}));
$('wide').hidden = !document.fullscreenEnabled;
const contact = $('contact'); $('talk').onclick = () => contact.showModal(); contact.querySelector('.x').onclick = () => contact.close(); contact.onclick = (e) => { if (e.target === contact) contact.close(); };

// --- экран навигатора лежит ровно на экране приборки, пиксель в пиксель
let NW = 1000, NH = 600;
function sizeNav() {
  if (!stage) return; const [x, y, w, h] = stage.screenRect(); NW = w; NH = h;
  Object.assign(nav.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); if (cat >= 0) layoutRoad();
}

// --- карта: ряды работ, между рядами едет маршрут
let route = null;
function fill(i) {
  const c = CATS[i], list = WORKS[c.id];
  $('nav-title').innerHTML = `${flat(c.id)}<span class="sr">${c.name}</span>`; $('nav-meta').textContent = plural(list.length, 'работа', 'работы', 'работ');
  [...tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  road.replaceChildren(); map.scrollTop = 0;
  list.forEach((w, k) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'work';
    b.innerHTML = `<span class="pic"><img src="media/${w.id}_t.webp" alt="" loading="${k < 12 ? 'eager' : 'lazy'}" decoding="async">${w.d ? `<span class="len">${clock(w.d)}</span>` : ''}</span><span class="cap"></span>`;
    b.querySelector('.cap').textContent = w.t; b.setAttribute('aria-label', w.t + (w.d ? ', видео ' + clock(w.d) : ''));
    b.onclick = () => { lastTile = b; openWork(k); };
    if (w.d) {
      let v; b.onpointerenter = (e) => { if (e.pointerType === 'touch' || v) return; v = document.createElement('video'); v.muted = v.loop = v.playsInline = v.autoplay = true; v.src = `media/${w.id}_p.mp4`; v.style.opacity = 0; v.onplaying = () => { v.style.opacity = 1; }; b.querySelector('img').after(v); };
      b.onpointerleave = () => { v?.pause(); v?.removeAttribute('src'); v?.load(); v?.remove(); v = null; };
    }
    road.append(b);
  });
  layoutRoad();
}
function layoutRoad() {
  const list = WORKS[CATS[cat].id], tiles = [...road.querySelectorAll('.work')], W = map.clientWidth, narrow = W < 480;
  if (tiles.length !== list.length || !W) return;
  const side = narrow ? 20 : 36, gap = narrow ? 12 : 16, lane = narrow ? 50 : 58, inner = W - side * 2;
  const wide = list.every((w) => w.w / w.h > 3), target = wide ? inner / 5.4 : narrow ? 188 : Math.max(170, Math.min(300, NH * .47));
  const trio = !narrow && list.length === 3 && list.every((w) => w.w / w.h > 1.5 && w.w / w.h < 2.2);   // три широкие работы: одна крупно, две рядом
  const rows = []; let row = [], sum = 0;
  list.forEach((w, k) => { const r = Math.max(.52, Math.min(5.4, w.w / w.h)); row.push([k, r]); sum += r; if (wide || sum * target + gap * (row.length - 1) >= inner) { rows.push([row, (inner - gap * (row.length - 1)) / sum]); row = []; sum = 0; } });
  if (row.length) rows.push([row, Math.min(target * 1.06, (inner - gap * (row.length - 1)) / sum)]);
  let y = lane * .62; const lanes = [y - lane * .36];
  const put = (t, x, top, w, h) => Object.assign(t.style, { left: Math.round(x) + 'px', top: Math.round(top) + 'px', width: Math.round(w) + 'px', height: Math.round(h) + 'px' });
  if (trio) { const q = 16 / 9, g = 40, h = (inner - gap + q * g / 2) / (1.5 * q), s = (h - g) / 2, x = side + q * h + gap; put(tiles[0], side, y, q * h, h); put(tiles[1], x, y, q * s, s); put(tiles[2], x, y + s + g, q * s, s); y += h + lane; lanes.push(y - lane * .36 + 8); }
  else for (const [r, h] of rows) { let x = side; for (const [k, q] of r) { put(tiles[k], x, y, q * h, h); x += q * h + gap; } y += h + lane; lanes.push(y - lane * .36 + 8); }
  // мало работ: ставим их ближе к середине экрана, а не под самый верх
  const free = map.clientHeight - y - 6; if (free > 60) { const dy = Math.round(free * .36); for (const t of tiles) t.style.top = parseInt(t.style.top) + dy + 'px'; for (let k = 0; k < lanes.length; k++) lanes[k] += dy; }
  const HH = Math.max(y + 6, map.clientHeight); road.style.height = HH + 'px';
  const L = Math.round(side * .44) + .5, Rr = W - L, rad = narrow ? 8 : 12; let d = `M${L + 12} ${lanes[0]}`, dir = 1;
  for (let k = 1; k < lanes.length; k++) { const X = dir > 0 ? Rr : L, s = dir; d += ` H${X - s * rad} Q${X} ${lanes[k - 1]} ${X} ${lanes[k - 1] + rad} V${lanes[k] - rad} Q${X} ${lanes[k]} ${X - s * rad} ${lanes[k]}`; dir = -dir; }
  const endX = dir > 0 ? W * .62 : W * .38; d += ` H${endX}`;
  road.querySelector('svg.path')?.remove();
  road.insertAdjacentHTML('afterbegin', `<svg class="path" aria-hidden="true"><path class="route" d="${d}"/><path class="route-done" d="${d}"/><circle class="end" cx="${endX}" cy="${lanes.at(-1)}" r="4.500"/><path class="me" d="M12 0-9-8.500-4.500 0-9 8.500z"/></svg>`);
  const p = road.querySelector('.route-done'), len = p.getTotalLength(); p.style.strokeDasharray = `${len} ${len}`; route = { p, len, me: road.querySelector('.me'), at: route?.at ?? 0, HH }; drive();
}
function drive() { // стрелка едет по маршруту вслед за прокруткой, стрелки приборов повторяют путь и скорость
  if (!route || cat < 0) return; const max = route.HH - map.clientHeight, k = max > 4 ? map.scrollTop / max : 0, goal = .035 + .965 * k, was = route.at;
  route.at += (goal - route.at) * (reduced ? 1 : .12); stage.gauge(0, .04 + .92 * k); stage.gauge(1, .11 + Math.min(.8, Math.abs(goal - was) * 7));
  if (Math.abs(route.at - was) < 1e-5 && route.set) return; route.set = true;
  const s = Math.max(8, Math.min(route.len - 1, route.at * route.len)), a = route.p.getPointAtLength(s), b = route.p.getPointAtLength(Math.min(route.len, s + 2));
  route.p.style.strokeDashoffset = route.len - s; route.me.setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${Math.atan2(b.y - a.y, b.x - a.x) * 57.3})`);
}

// --- «О себе»: страница поверх той же сцены, машина уезжает вправо и разворачивается кормой
const about = $('about'); let me = false, soon = false;
const page = buildAbout(about, { onTalk: () => contact.showModal(), onHome: () => hideAbout(), onWork: (c, k, b) => { lastTile = b; openFrom(c, k); } });
about.onscroll = () => me && stage?.scroll(about.scrollTop, about.scrollHeight - about.clientHeight);
$('me').onclick = () => showAbout(); $('leave').onclick = () => hideAbout();
function showAbout(push = true) {
  if (me || busy || cat >= 0 || !stage) return; me = true; if (location.hash.slice(1).split('/')[0] !== 'about') setHash('about', push);
  about.hidden = false; about.scrollTop = 0; stage.scroll(0, about.scrollHeight - about.clientHeight); document.body.classList.add('about'); stage.about(true); stage.stickers.measure(about); page.run(true); about.focus({ preventScroll: true });
}
function hideAbout(push = true) {
  if (!me) return; me = false; if (viewer.open) viewer.close(false); page.run(false); document.body.classList.remove('about'); if (push) setHash('', true); stage.about(false);
  const y0 = about.scrollTop, t0 = performance.now(), back = (t) => { if (me) return; const k = reduced ? 1 : Math.min(1, (t - t0) / 420); stage.scroll(y0 * (1 - k) ** 3); if (k < 1) requestAnimationFrame(back); else { about.hidden = true; about.scrollTop = 0; } }; requestAnimationFrame(back); let tries = 0; const refocus = () => { if (me || cat >= 0 || busy || tries++ > 12) return; $('me').focus({ preventScroll: true }); if (document.activeElement !== $('me')) setTimeout(refocus, 60); }; setTimeout(refocus, 60);
}
function openFrom(c, k, push = true) { if (!WORKS[c]?.[k]) return; from = c; setHash(`about/${c}/${k + 1}`, push); pushed = push; about.inert = true; page.run(false); stage.pause(true); viewer.show(WORKS[c], k); }
let from = '';

// --- переходы
function setHash(h, push) { const u = h ? '#' + h : location.pathname + location.search; if ((location.hash.slice(1) || '') !== h) history[push ? 'pushState' : 'replaceState'](null, '', u); }
function go(i, push = true) {
  if (busy || i === cat) return; if (me) hideAbout(false); const c = CATS[i];
  if (cat >= 0) { // уже в салоне: перестраиваем маршрут на месте
    cat = i; paint(c); stage.change(i); setHash(c.id, false); nav.classList.remove('on'); void nav.offsetWidth; route = null; fill(i); nav.classList.add('on'); return;
  }
  busy = true; cat = i; document.body.classList.add('away'); if (location.hash.slice(1).split('/')[0] !== c.id) setHash(c.id, push); paint(c); menu.children[i].classList.add('hot');
  if (reduced) blink();
  stage.enter(i, () => { menu.querySelectorAll('.hot').forEach((b) => b.classList.remove('hot')); nav.hidden = false; nav.classList.remove('off'); sizeNav(); route = null; fill(i); nav.classList.add('on'); busy = false; $('back').focus({ preventScroll: true }); fromHash(); });
}
function home(push = true) {
  if (cat < 0) return;
  if (busy) { if (nav.hidden) setHash('', false); return; }   // «назад» посреди пролёта: долетим и сразу развернёмся
  busy = true; const i = cat; viewer.close(false);
  nav.classList.remove('on'); nav.classList.add('off'); setHash('', push); if (reduced) blink();
  setTimeout(() => { nav.hidden = true; road.replaceChildren(); route = null; cat = -1; paint(null); stage.leave(() => { busy = false; document.body.classList.remove('away'); menu.children[i].focus({ preventScroll: true }); if (soon) { soon = false; showAbout(); } else if (location.hash) fromHash(); }); }, reduced ? 0 : 150);
}
function blink() { $('cover').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420 }); }
function fromHash() {
  const [c, n, k] = location.hash.slice(1).split('/'), i = CATS.findIndex((x) => x.id === c);
  if (c === 'about') { if (cat >= 0) { soon = true; home(false); return; } showAbout(false); if (viewer.open && !k) viewer.close(false); else if (k && !viewer.open) openFrom(n, +k - 1, false); return; }
  if (me) hideAbout(false);
  if (i < 0) { if (viewer.open) viewer.close(false); home(false); return; }
  if (i !== cat) go(i, false); else if (viewer.open && !n) viewer.close(false); else if (n && !viewer.open) openWork(+n - 1, false);
}
function openWork(k, push = true) {
  const list = WORKS[CATS[cat].id]; if (!list[k]) return;
  setHash(`${CATS[cat].id}/${k + 1}`, push); pushed = push; nav.inert = true; stage.pause(true); viewer.show(list, k);
}
const viewer = createViewer({
  onMove: (k) => setHash(me ? `about/${from}/${k + 1}` : `${CATS[cat].id}/${k + 1}`, false),
  onClose: (byUser) => { nav.inert = about.inert = false; if (me) page.run(true); stage.pause(false); if (byUser && pushed) history.back(); else if (me && byUser) setHash('about', false); else if (cat >= 0) setHash(CATS[cat].id, false); pushed = false; lastTile?.isConnected && lastTile.focus({ preventScroll: true }); },
});
$('back').onclick = () => home();
addEventListener('popstate', fromHash);
addEventListener('keydown', (e) => { if (e.key !== 'Escape' || viewer.open || contact.open) return; if (me) hideAbout(); else if (cat >= 0) home(); });

// --- запуск
try {
  await Promise.race([document.fonts?.load('800 40px Sofia', '0123км'), new Promise((r) => setTimeout(r, 1500))]);
  // полоска: сколько байт трёх моделей уже пришло. Размер вписан вручную: хостинг отдаёт файлы сжатыми и сообщает сжатый размер
  const got = {}, ALL = 14.4e6;
  stage = await createStage($('gl'), { reduced, anchors: page.stickers, onProgress: (name, bytes) => { got[name] = bytes; $('boot-bar').style.width = Math.min(100, 100 * Object.values(got).reduce((a, b) => a + b, 0) / ALL).toFixed(1) + '%'; } });
  stage.onFrame = drive; stage.onResize = () => { sizeNav(); stage.stickers.measure(about); }; stage.grab(about.querySelector('.a-hero')); { const again = () => me && stage.stickers.measure(about), ro = new ResizeObserver(again); for (const e of about.children) ro.observe(e); document.fonts?.addEventListener('loadingdone', again); }
  stage.start(); document.body.classList.remove('loading'); window.obyx = stage;
  if (location.hash) fromHash();
} catch (err) {
  console.error(err); const s = $('boot-say'); s.className = ''; s.textContent = 'Нужен браузер с WebGL 2: свежий Chrome, Edge, Firefox или Safari.'; document.querySelector('.gauge').hidden = true;
}
