// Просмотр одной работы: видео со своими кнопками или картинка с приближением.
const $ = (id) => document.getElementById(id);
const I = {
  play: '<svg class="solid" viewBox="0 0 24 24"><path d="M7 4.500v15l13-7.500z"/></svg>', pause: '<svg class="solid" viewBox="0 0 24 24"><path d="M6.500 5h3.500v14H6.500zM14 5h3.500v14H14z"/></svg>',
  on: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>',
  off: '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/></svg>',
};
const tm = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

export function createViewer({ onMove, onClose }) {
  const view = $('view'), st = $('stage'), seek = $('seek');
  let list = [], k = 0, v = null, frame = null, muted = false, drag = false;
  const api = { open: false, show, close };

  function fit() {
    if (!frame) return; const w = list[k], cs = getComputedStyle(st);
    const aw = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 10, ah = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const big = st.classList.contains('zoomed'), s = big ? Math.max(1, aw / w.w) : Math.min(aw / w.w, ah / w.h, w.d ? 9 : 1.25);
    frame.style.width = w.w * s + 'px'; frame.style.height = w.h * s + 'px';
  }
  function drop() { if (v) { v.pause(); v.removeAttribute('src'); v.load(); v = null; } st.replaceChildren(); st.classList.remove('zoomed'); }
  function show(l, i) {
    list = l; k = i; const w = l[i]; drop();
    if (!api.open) { api.open = true; view.hidden = false; }
    view.classList.toggle('still', !w.d); view.classList.toggle('nosound', !!w.d && w.a === 0); $('view-title').textContent = w.t; $('view-text').textContent = w.about || ''; $('view-text').hidden = !w.about;
    frame = document.createElement('div'); frame.className = 'frame';
    if (w.d) {
      v = document.createElement('video'); Object.assign(v, { src: `media/${w.id}.mp4`, poster: `media/${w.id}_t.webp`, playsInline: true, loop: true, muted, preload: 'auto' }); v.setAttribute('aria-label', w.t);
      v.onclick = toggle; v.onplay = v.onpause = icons; v.ontimeupdate = tick; v.onloadedmetadata = tick; v.onerror = () => { if (v) $('view-title').textContent = `${w.t}: видео не открылось`; };
      frame.append(v); const me = v; v.play().catch(() => { if (v === me) { v.muted = true; icons(); v.play().catch(icons); } });
    } else { const im = new Image(); im.src = `media/${w.id}.webp`; im.alt = w.t; im.draggable = false; im.onclick = () => { im.classList.toggle('big', st.classList.toggle('zoomed')); fit(); }; frame.append(im); }
    st.append(frame); fit(); icons(); tick(); $('prev').hidden = $('next').hidden = l.length < 2; $('close').focus({ preventScroll: true });
  }
  function close(tell = true) { if (!api.open) return; api.open = false; if (document.fullscreenElement) document.exitFullscreen(); drop(); view.hidden = true; frame = null; onClose(tell); }
  const step = (d) => { const i = (k + d + list.length) % list.length; show(list, i); onMove(i); };
  function toggle() { if (v) v.paused ? v.play() : v.pause(); }
  function icons() { if (!v) return; $('play').innerHTML = v.paused ? I.play : I.pause; $('play').setAttribute('aria-label', v.paused ? 'Смотреть' : 'Пауза'); $('mute').innerHTML = v.muted ? I.off : I.on; $('mute').setAttribute('aria-label', v.muted ? 'Включить звук' : 'Выключить звук'); }
  function tick() { if (!v) return; const d = v.duration || list[k].d; if (!drag) seek.value = 1000 * v.currentTime / d; seek.style.setProperty('--p', seek.value / 10 + '%'); $('clock').textContent = `${tm(v.currentTime)} / ${tm(d)}`; }

  $('close').onclick = () => close(); $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('play').onclick = toggle;
  $('mute').onclick = () => { if (v) { muted = v.muted = !v.muted; icons(); } };
  $('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : (v?.requestFullscreen ?? view.requestFullscreen)?.call(v && v.requestFullscreen ? v : view)?.catch(() => {}) ?? v?.webkitEnterFullscreen?.());
  seek.oninput = () => { drag = true; if (v?.duration) v.currentTime = seek.value / 1000 * v.duration; seek.style.setProperty('--p', seek.value / 10 + '%'); }; seek.onchange = () => { drag = false; };
  st.onclick = (e) => { if (e.target === st) close(); };
  addEventListener('resize', fit); document.addEventListener('fullscreenchange', () => setTimeout(fit, 60));
  addEventListener('keydown', (e) => {
    if (!api.open) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); if (!document.fullscreenElement) close(); }
    else if (e.key === 'ArrowLeft' && e.target !== seek) step(-1); else if (e.key === 'ArrowRight' && e.target !== seek) step(1);
    else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
    else if (e.key === 'Tab') { const f = [...view.querySelectorAll('button,input')].filter((x) => x.offsetParent), a = f[0], z = f.at(-1); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  });
  let tx = null; st.addEventListener('touchstart', (e) => { tx = e.touches.length === 1 && !st.classList.contains('zoomed') ? e.touches[0].clientX : null; }, { passive: true });
  st.addEventListener('touchend', (e) => { if (tx === null) return; const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 60) step(d > 0 ? -1 : 1); tx = null; });
  return api;
}
