// Хромовые стикеры страницы «О себе». Место и размер берут у якорей .stk в вёрстке, блеск — из того же окружения, что и машина.
import * as THREE from 'three';
import { chromed } from './chrome.js';

const NAMES = ['c4d', 'redshift', 'octane', 'premiere', 'chatgpt', 'claude', 'blender', 'ae', 'substance', 'arnold', 'ps', 'roblox', 'obyx', 'star'], FOIL = new Set(['octane', 'premiere', 'claude', 'substance', 'ps', 'obyx']);
const D = 2.4, FIT = .765;                                    // расстояние до камеры; доля клетки, занятая самим стикером

function sheet(i, foil) {                                      // чуть выгнутый лист с отклеенным уголком: на нём красиво бежит блик
  const g = new THREE.PlaneGeometry(1, 1, 36, 36), p = g.attributes.position, uv = g.attributes.uv, st = new Float32Array(p.count * 2), c = i % 4, r = i >> 2, a = [.72, 2.42, -.70, -2.44][(i * 7) % 4], cx = Math.cos(a), cy = Math.sin(a);
  for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), e = Math.max(0, x * cx + y * cy - .17); p.setZ(k, -.16 * x * x - .07 * y * y + e * e * 1.7); uv.setXY(k, (c + x + .5) / 4, (r + .5 - y) / 4); st[k * 2] = foil; st[k * 2 + 1] = i * .37; }
  g.computeVertexNormals(); g.setAttribute('st', new THREE.BufferAttribute(st, 2)); return g;
}

export async function createStickers(renderer, unpack) {
  const L = new THREE.TextureLoader(), [hi, lo, tM] = await Promise.all(['stick', 'stick_f', 'stick_m'].map((n) => L.loadAsync(`media/tex/${n}.webp`)));
  const tN = unpack(renderer, hi, lo); tM.flipY = false; tM.colorSpace = THREE.NoColorSpace; tM.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const group = new THREE.Group(); group.visible = false;
  const material = () => { const show = { value: 0 }; const m = chromed(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .1, transparent: true, depthWrite: false, depthTest: false }), 'sticker', (s, k) => {
    Object.assign(s.uniforms, { tN: { value: tN }, tM: { value: tM }, uShow: show }); k.earth = '.8';
    k.vpars = 'attribute vec2 st; varying vec2 vSU,vSt; varying vec3 vT,vB;\n'; k.vert = 'vSU=uv; vSt=st; vT=(modelViewMatrix*vec4(1.,0.,0.,0.)).xyz; vB=(modelViewMatrix*vec4(0.,1.,0.,0.)).xyz;';
    k.pars = 'uniform sampler2D tN,tM; uniform float uShow; varying vec2 vSU,vSt; varying vec3 vT,vB; float plate;';
    k.normal = `{ vec3 m=texture2D(tM,vSU).rgb; vec2 q=(texture2D(tN,vSU,.7).rg-.50024)*1.6; vec3 T=normalize(vT), B=normalize(vB), n0=normal; float len=length(texture2D(tN,vSU,1.6).rg-.50024)*1.6;
      normal=normalize(normal*sqrt(max(.05,1.-dot(q,q)))+T*q.x-B*q.y+T*.018*sin(vSU.y*46.+vSt.y*9.)+B*.014*sin(vSU.x*39.));
      plate=smoothstep(.34,.66,m.r); float mk=smoothstep(.3,.7,m.g), ch=mix(max(mk,smoothstep(.05,.17,len)),1.-mk,vSt.x);
      vec3 rv=reflect(-normalize(vViewPosition),normalize(mix(n0,normal,.35))); float h=dot(rv,T)*1.25+dot(rv,B)*.95+(vSU.x*1.4-vSU.y)*1.5+vSt.y; vec3 rb=.5+.5*cos(6.28318*(h+vec3(0.,.33,.67)));
      vec3 metal=mix(vec3(.97),rb*1.25+.12,mix(.17,.46,vSt.x)); diffuseColor.rgb=mix(vec3(.040,.044,.055)+rb*.022,metal,ch); metalnessFactor=1.; roughnessFactor=mix(.16,mix(.055,.13,vSt.x),ch);
      { vec3 a=dFdx(normal), b=dFdy(normal); roughnessFactor=sqrt(roughnessFactor*roughnessFactor+min(.10,.32*(dot(a,a)+dot(b,b)))); }
      diffuseColor.a=max(plate,.42*pow(1.-m.b,2.6))*uShow; }`;
    k.out = 'outgoingLight*=plate*1.06;';
  }, true); m.show = show; return m; };
  let list = [], els = [], slide = 15, edge = 70;      // slide — ход стикеров за мышью, edge — нижний край логотипа
  const api = {
    group,
    // якоря: { el, name, r — поворот в градусах, d — глубина (насколько едет за мышью) }
    bind(nodes) {
      els = nodes; list.forEach((s) => { group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); });
      list = nodes.map((el, i) => { const id = NAMES.indexOf(el.dataset.s), mesh = new THREE.Mesh(sheet(id, FOIL.has(el.dataset.s) ? 1 : 0), material()); mesh.renderOrder = 60 + i; mesh.frustumCulled = false; mesh.visible = false; group.add(mesh); return { el, mesh, r: (+el.dataset.r || 0) * Math.PI / 180, d: +(el.dataset.d || 1), x: 0, y: 0, w: 0, k: 0, tx: 0, ty: 0, lift: 0, f: i * 1.7 }; });
    },
    // место берётся у якоря, но если там текст, кнопка, ролик или другой стикер, наклейка сама отходит на ближайшее свободное место
    measure(root) {
      slide = matchMedia('(hover: hover)').matches ? 15 : 3; edge = (document.getElementById('logo')?.getBoundingClientRect().bottom || 66) + 4;
      const o = root.getBoundingClientRect(), y0 = root.scrollTop, W = root.clientWidth, walls = [], put = (b, p, dy = y0) => { if (b.width > 2 && b.height > 2) walls.push([b.left - o.left - p, b.top - o.top + dy - p, b.right - o.left + p, b.bottom - o.top + dy + p]); };
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), r = document.createRange();
      while (w.nextNode()) { if (!w.currentNode.data.trim() || w.currentNode.parentElement.closest('.sr')) continue; r.selectNodeContents(w.currentNode); for (const b of r.getClientRects()) put(b, 8); }
      root.querySelectorAll('.word svg, button').forEach((e) => put(e.getBoundingClientRect(), 8)); document.querySelectorAll('#logo, #leave, #talk').forEach((e) => put(e.getBoundingClientRect(), 4, 0));
      const done = [], free = (x, y, q) => x > q * .82 && x < W - q * .82 && !walls.some((b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])) < q) && !done.some((n) => Math.hypot(n.x - x, n.y - y) < q + n.q);
      for (const s of list) {
        const b = s.el.getBoundingClientRect(); s.x = b.left - o.left + b.width / 2; s.y = b.top - o.top + y0 + b.height / 2; s.w = b.width; s.q = 0; if (!s.w || s.el.closest('li')) continue;
        const sec = s.el.parentElement.getBoundingClientRect(), top = sec.top - o.top + y0 - s.w * 1.3, end = sec.bottom - o.top + y0 + s.w * .5; let hit = false;
        for (let k = 1; k > .5 && !hit; k -= .12) { const q = s.w * k * .62 + s.d * slide;      // радиус вместе с ходом за мышью
          for (let d = 0; d < 460 && !hit; d += 12) for (let i = 0, n = d ? Math.max(8, Math.round(d / 5)) : 1; i < n; i++) { const a = i / n * 6.2832, x = s.x + Math.cos(a) * d * 1.25, y = s.y + Math.sin(a) * d; if (y < top || y > end || !free(x, y, q)) continue; s.x = x; s.y = y; s.w *= k; s.q = q; hit = true; break; } }
        if (hit) done.push(s); else s.w = 0;
      }
    },
    spots: () => list.map((s) => ({ s: s.el.dataset.s, li: !!s.el.closest('li'), x: s.x, y: s.y, w: s.w, d: s.d * slide / 15 })),
    warm(on) { group.visible = on; for (const s of list) { s.mesh.visible = on; if (on) { s.mesh.position.set(0, 0, -D); s.mesh.scale.setScalar(.001); } } },      // первая отрисовка до показа: шейдер и текстуры уже на видеокарте
    reset() { for (const s of list) s.k = 0; },
    update(t, dt, ab, scroll, ptr, W, H, cam, reduced) {
      group.visible = ab > .02 && list.length > 0; if (!group.visible) return;
      const unit = 2 * Math.tan(cam.fov * Math.PI / 360) * D / H, mx = (ptr.sx + 1) * W / 2, my = (ptr.sy + 1) * H / 2; let order = 0;
      for (const s of list) {
        const x = s.x - ptr.sx * s.d * slide, y = s.y - scroll - ptr.sy * s.d * slide * .73, seen = s.w > 0 && y > -s.w && y < H + s.w;
        if (seen && ab > .55 && s.k < 1) s.k = reduced ? 1 : Math.min(1, s.k + dt / (.42 + .07 * order++)); s.mesh.visible = seen && s.k > 0; if (!s.mesh.visible) continue;
        // ближний к курсору стикер разворачивается к нему и чуть приподнимается
        const dx = (mx - x) / 260, dy = (my - y) / 260, near = Math.exp(-(dx * dx + dy * dy)), idle = reduced ? 0 : 1;
        s.tx = s.tx + ((ptr.sy * .34 + dy * near * .75 + Math.sin(t * .7 + s.f) * .10 * idle) - s.tx) * (1 - Math.exp(-7 * dt)); s.ty = s.ty + ((ptr.sx * .42 + dx * near * .75 + Math.cos(t * .57 + s.f) * .13 * idle) - s.ty) * (1 - Math.exp(-7 * dt)); s.lift += (near * near - s.lift) * (1 - Math.exp(-8 * dt));
        const e = 1 - Math.pow(1 - s.k, 3), size = s.w / FIT * unit * (1 + .42 * (1 - e) + .07 * s.lift);
        s.mesh.position.set((x - W / 2) * unit, (H / 2 - y) * unit, -D); s.mesh.rotation.set(s.tx, s.ty, s.r + (1 - e) * .5, 'XYZ'); s.mesh.scale.setScalar(size); s.mesh.material.show.value = Math.min(1, s.k * 2.2) * Math.min(1, Math.max(0, (ab - .3) * 2)) * (1 - Math.min(1, scroll / 90) * (1 - Math.min(1, Math.max(0, (y - s.w * .42 - edge) / 44))));
      }
    },
  };
  return api;
}
