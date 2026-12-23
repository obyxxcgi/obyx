// Хромовые слова: контур букв в SVG. Поверх серебра лежит цветная копия, её открывает волна.
import { GLYPHS, WORDMARK } from './glyphs.js';
let n = 0;
const STOPS = [[0, 100, 0], [.13, 92, 18], [.36, 62, 34], [.455, 97, 12], [.505, 44, 46], [.68, 72, 34], [.89, 98, 10], [1, 78, 28]];
// серебро: яркость полос; цвет: та же полоса, но подкрашенная --c
const silver = STOPS.map(([o, l]) => `<stop offset="${o}" stop-color="color-mix(in srgb,#fff ${l}%,#2b3446)"/>`).join('');
const tinted = STOPS.map(([o, l, s]) => `<stop offset="${o}" style="stop-color:${l > 90 ? `color-mix(in srgb,var(--c) ${s * 2.6}%,#fff)` : `color-mix(in srgb,var(--c) ${l + 22}%,#06070a)`}"/>`).join('');

export function word(id) {
  const g = GLYPHS[id], [x0, , x1] = g.b, w = x1 - x0 + 8, k = ++n, vb = `${x0 - 4} -5 ${w} 114`;
  const layer = (cls, fill, edge) => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true"><defs><linearGradient id="${cls}${k}" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">${fill}</linearGradient></defs><path d="${g.d}" transform="translate(0 4.500)" class="under"/><path d="${g.d}" fill="url(#${cls}${k})" class="${edge}"/></svg>`;
  return `<span class="word" style="--r:${(w / 114).toFixed(4)}">${layer('w0', silver, 'e0')}${layer('w1', tinted, 'e1')}<svg class="w2" viewBox="${vb}" aria-hidden="true"><path d="${g.d}"/></svg></span>`;
}
export const flat = (id) => { const g = GLYPHS[id], [x0, , x1] = g.b; return `<svg class="flat" viewBox="${x0} -3 ${x1 - x0} 106" style="--r:${((x1 - x0) / 106).toFixed(4)}" aria-hidden="true"><path d="${g.d}"/></svg>`; };
export const logo = () => { const k = ++n; return `<svg viewBox="0 0 191 48" aria-hidden="true"><defs><linearGradient id="lg${k}" x2="0" y2="1">${silver}</linearGradient><linearGradient id="le${k}" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".32" stop-color="#8695ac"/><stop offset=".56" stop-color="#cad7ed"/><stop offset="1" stop-color="#f3f7ff"/></linearGradient><radialGradient id="lb${k}"><stop stop-color="#f5fcff" stop-opacity=".95"/><stop offset=".32" stop-color="#9ac4ff" stop-opacity=".4"/><stop offset="1" stop-color="#94ccff" stop-opacity="0"/></radialGradient></defs><g transform="translate(15 9) skewX(-19) scale(.966 1)" fill-rule="evenodd"><path d="${WORDMARK}" transform="translate(0 1.600)" fill="#344059"/><path d="${WORDMARK}" fill="url(#lg${k})" stroke="url(#le${k})" stroke-width=".8" stroke-linejoin="round"/></g><circle cx="180" cy="11" r="11" fill="url(#lb${k})"/><path class="star" d="M182 3Q181 10 190 11Q181 12 177.800 19Q179 12 170 11Q178.500 10 182 3" fill="#fff"/></svg>`; };

const dots = [8, 12, 16].map((y) => `M6 ${y}h.1M10 ${y}h.1M14 ${y}h.1M18 ${y}h.1`).join('');
export const ICONS = {
  static: 'M2 7 12 2 22 7 12 12ZM2 12 12 17 22 12M2 17 12 22 22 17', vfx: 'M10 3Q11 12 19 13Q11 14 10 23Q9 14 1 13Q9 12 10 3ZM19 1V8M15.5 4.5H22.5', led: 'M2 4H22V20H2Z' + dots,
  cgi: 'M12 1 22 6.5V17.5L12 23 2 17.5V6.5ZM2 6.5 12 12 22 6.5M12 12V23', '2d': 'M3 3H15V15H3ZM9 9H21V21H9Z', montage: 'M2 8H22V21H2ZM2 8 1 4 21 1 22 5ZM7 3 10 6M14 2 17 5M10 12 15 14.5 10 17Z',
};
export const icon = (id, cls = 'ico') => `<svg class="${cls}" viewBox="-1 -1 26 26" aria-hidden="true"><path d="${ICONS[id]}"/></svg>`;
