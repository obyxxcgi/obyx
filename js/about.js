// Страница «О себе»: текст и ролики. Стикеры стоят на якорях .stk, их рисует stickers.js.
import { WORKS } from './works.js';
import { word, icon } from './word.js';

const stk = (s, r, style, d = 1) => `<i class="stk" data-s="${s}" data-r="${r}" data-d="${d}" style="${style}" aria-hidden="true"></i>`;
const clip = (cat, k, cls = '', src = '') => { const w = WORKS[cat][k]; return `<button type="button" class="clip ${cls}" data-cat="${cat}" data-k="${k}" style="aspect-ratio:${w.w}/${w.h}" aria-label="Открыть работу: ${w.t}"><video muted loop playsinline preload="none" poster="media/${w.id}_t.webp" data-src="media/${src || w.id + '_p'}.mp4"></video></button>`; };
const tool = (s, name, r) => `<li><i class="stk" data-s="${s}" data-r="${r}" data-d=".5" aria-hidden="true"></i><span>${name}</span></li>`;

export function buildAbout(root, { onWork, onHome, onTalk }) {
  root.innerHTML = `
  <div class="a-hero">
    <h2 id="about-title"><span class="sr">3D-художник и моушн-дизайнер</span>${word('art')}${word('motion')}${word('design')}</h2>
    <p class="lead">Создаю 3D-рекламу для брендов и оформляю концерты. Беру на себя весь визуал шоу: от афиш и видеоанонсов до анимации для сценических LED-экранов.</p>
    <p class="act"><button type="button" class="frame-btn" data-do="talk">Связаться</button><button type="button" class="plain" data-do="home">Смотреть работы</button></p>
    ${stk('c4d', -12, '--x:53%;--y:15.5%;--w:clamp(70px,8.6vw,150px)', 1.5)}${stk('redshift', 9, '--x:92%;--y:30%;--w:clamp(62px,7.4vw,130px)', 1.2)}${stk('octane', -8, '--x:55%;--y:80%;--w:clamp(60px,6.8vw,118px)', 1.8)}${stk('chatgpt', 14, '--x:67.5%;--y:20%;--w:clamp(52px,5.6vw,98px)', .8)}${stk('claude', -10, '--x:93%;--y:72%;--w:clamp(56px,6.4vw,112px)', 1.5)}${stk('premiere', 7, '--x:76.5%;--y:86%;--w:clamp(54px,6vw,104px)', 1)}
  </div>

  <section class="a-prize">
    ${clip('cgi', 2, '', 'cgi02')}
    <div><h3>Первое место в&nbsp;конкурсе G-SHOCK</h3><p>Рекламный ролик на 19 секунд. Идея простая: чем ты быстрее, тем больше успеваешь, а&nbsp;часы помогают следить за временем.</p></div>
    ${stk('star', 12, '--x:96%;--y:4%;--w:clamp(46px,5.6vw,96px)', 1.6)}
  </section>

  <section class="a-led">
    <div class="txt"><h3>Концерты и&nbsp;фестивали</h3><p>Афиша, видеоанонс и фоны для сцены в одном стиле. В&nbsp;портфолио экраны для Вышка Wave, SINCASE × Mel, 2K17 и&nbsp;Y2K.</p></div>
    ${clip('led', 6, 'wide', 'about_led')}${clip('led', 2, 'wide', 'led02')}
    ${stk('obyx', -9, '--x:88%;--y:13%;--w:clamp(104px,14vw,230px)', 1.5)}
  </section>

  <section class="a-vfx">
    <div class="txt"><h3>Графика поверх живой съёмки</h3><p>Веном лезет в&nbsp;зал Cinemax, карта Eurasian Bank взлетает над площадью, билборд рассыпается на осколки. Съёмка остаётся живой, остальное дорисовываю в&nbsp;2D и&nbsp;3D.</p></div>
    <div class="trio">${clip('vfx', 1)}${clip('vfx', 0)}${clip('vfx', 5)}</div>
    ${stk('ae', -11, '--x:7%;--y:88%;--w:clamp(58px,7.4vw,126px)', 1.4)}${stk('blender', 10, '--x:26%;--y:92%;--w:clamp(62px,8vw,136px)', 1)}
  </section>

  <section class="a-tools">
    <h3>Чем работаю</h3>
    <div class="set full"><h4>3D и&nbsp;рендер</h4><ul>${tool('c4d', 'Cinema 4D', -7)}${tool('redshift', 'Redshift', 5)}${tool('octane', 'Octane', -4)}${tool('arnold', 'Arnold', 6)}${tool('blender', 'Blender', -6)}${tool('substance', 'Substance 3D', 4)}</ul></div>
    <div class="set"><h4>Монтаж и&nbsp;графика</h4><ul>${tool('premiere', 'Premiere Pro', 5)}${tool('ae', 'After Effects', -5)}${tool('ps', 'Photoshop', 7)}</ul></div>
    <div class="set"><h4>Нейросети, игры и&nbsp;код</h4><ul>${tool('chatgpt', 'ChatGPT', -6)}${tool('claude', 'Claude', 8)}${tool('roblox', 'Roblox', 0)}</ul></div>
  </section>

  <section class="a-end">
    <h3>Есть задача? Напишите</h3>
    <p><a href="https://t.me/obyx_cgi" target="_blank" rel="noopener"><span>Telegram</span>@obyx_cgi</a><a href="https://instagram.com/degrodfx" target="_blank" rel="noopener"><span>Instagram</span>@degrodfx</a><a href="mailto:onlyforapex@mail.ru"><span>Почта</span>onlyforapex@mail.ru</a></p>
  </section>`;
  root.querySelector('[data-do=talk]').onclick = onTalk; root.querySelector('[data-do=home]').onclick = onHome;
  root.querySelectorAll('.clip').forEach((b) => { b.onclick = () => onWork(b.dataset.cat, +b.dataset.k, b); });
  // ролики идут только пока видны
  const vids = [...root.querySelectorAll('video')], live = new Set(); let on = false;
  const play = (v) => { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { live.add(e.target); if (on) play(e.target); } else { live.delete(e.target); e.target.pause(); } }), { root, rootMargin: '80px' }); vids.forEach((v) => io.observe(v));
  return { stickers: [...root.querySelectorAll('.stk')], run(v) { on = v; for (const x of live) v ? play(x) : x.pause(); } };
}
