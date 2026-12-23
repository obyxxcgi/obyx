// Экран-навигатор в центре торпедо, приборы водителя, руль, кубики на зеркале и номер.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { chromed } from './chrome.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
function rr(P, w, h, r, cx = 0, cy = 0) {
  const x = cx - w / 2, y = cy - h / 2;
  P.moveTo(x + r, y); P.lineTo(x + w - r, y); P.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); P.lineTo(x + w, y + h - r); P.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  P.lineTo(x + r, y + h); P.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); P.lineTo(x, y + r); P.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return P;
}

// хромовый кант: трубка по скруглённому прямоугольнику
function tube(w, h, r, k, mat) {
  const pts = rr(new THREE.Path(), w, h, r).getPoints(20).filter((p, i, a) => !i || p.distanceTo(a[i - 1]) > 1e-5); if (pts[0].distanceTo(pts.at(-1)) < 1e-5) pts.pop();
  const n = pts.length, m = 14, pos = [], nor = [], uv = [], idx = []; let run = 0;
  pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], d = b.clone().sub(a).normalize(); run += p.distanceTo(a); for (let j = 0; j < m; j++) { const q = j / m * TAU, c = Math.cos(q), s = Math.sin(q); pos.push(p.x + d.y * c * k, p.y - d.x * c * k, s * k); nor.push(d.y * c, -d.x * c, s); uv.push(run, j / m); const i2 = (i + 1) % n, j2 = (j + 1) % m; idx.push(i * m + j, i2 * m + j, i2 * m + j2, i * m + j, i2 * m + j2, i * m + j2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return new THREE.Mesh(g, mat);
}

function dial(kind) {                    // циферблат рисуем на холсте: риски и цифры
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.translate(n / 2, n / 2);
  const max = kind ? 8 : 180, big = kind ? 8 : 9, sub = kind ? 5 : 4, a0 = Math.PI * .75, sp = Math.PI * 1.5; g.lineCap = 'butt';
  for (let i = 0; i <= big * sub; i++) { const a = a0 + sp * i / (big * sub), b = i % sub === 0; g.strokeStyle = b ? '#fff' : '#8a8a8a'; g.lineWidth = b ? 7 : 3; g.beginPath(); g.moveTo(Math.cos(a) * 236, Math.sin(a) * 236); g.lineTo(Math.cos(a) * (b ? 206 : 220), Math.sin(a) * (b ? 206 : 220)); g.stroke(); }
  g.fillStyle = '#fff'; g.font = `800 ${kind ? 52 : 40}px Sofia, Arial Narrow, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i <= big; i++) { const a = a0 + sp * i / big; g.fillText(String(Math.round(max * i / big)), Math.cos(a) * 164, Math.sin(a) * 164); }
  g.fillStyle = '#9a9a9a'; g.font = '650 32px Sofia, Arial Narrow, sans-serif'; g.fillText(kind ? '×1000' : 'км/ч', 0, 108);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export function createCluster(mats, path) {
  const g = new THREE.Group(), pod = new THREE.Group(), st = { w: 0, h: 0, corners: [] }, needles = [];
  const face = chromed(new THREE.MeshStandardMaterial({ color: 0x07080a, metalness: .35, roughness: .10 }), 'face', (s, k) => { k.earth = '.1'; k.light = 'reflectedLight.directDiffuse=vec3(0.); reflectedLight.directSpecular=vec3(0.);'; });
  const flatOut = (key, out, map, normal = '') => chromed(new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1 }), key, (s, k) => { if (map) s.uniforms.tDial = { value: map }; k.vpars = 'varying vec2 vDU;\n'; k.vert = 'vDU=uv;'; k.pars = `${map ? 'uniform sampler2D tDial; ' : ''}varying vec2 vDU;`; k.normal = normal; k.out = out; });
  const glow = (map) => flatOut('dial', 'outgoingLight=texture2D(tDial,vDU).r*(uAcc*.75+uKey*.30)*1.1;', map);
  const hot = flatOut('hot', 'outgoingLight=uKey*1.3+uAcc*.5;'), led = flatOut('podled', 'outgoingLight=uAcc*1.35+uKey*.40;');
  const thread = flatOut('thread', 'outgoingLight=(uAcc*.62+uKey*.18)*.55;', null, 'if(fract(vDU.x/.0092)>.64) discard;');
  // заставка экрана: пока летим к навигатору, на нём горит логотип
  const c = document.createElement('canvas'), q = c.getContext('2d'), sign = new Path2D(path);
  function splash(k) {              // k — ширина экрана к высоте: у широкого экрана свой рисунок, у вертикального логотип в родных пропорциях
    if (k < 1.45) {
      const W = 720, H = Math.round(W / k), s = W * .74 / 183, x = W / 2, y = H / 2; c.width = W; c.height = H; q.fillStyle = '#060709'; q.fillRect(0, 0, W, H);
      q.strokeStyle = '#2b2d33'; q.lineWidth = 3; q.beginPath(); q.moveTo(W * .11, y + 150); q.lineTo(W * .36, y + 150); q.quadraticCurveTo(W * .36 + 42, y + 150, W * .36 + 42, y + 192); q.moveTo(W * .89, y - 150); q.lineTo(W * .64, y - 150); q.quadraticCurveTo(W * .64 - 42, y - 150, W * .64 - 42, y - 192); q.stroke();
      q.save(); q.translate(x, y); q.scale(s, s); q.transform(1, 0, -.344, 1, 0, 0); q.scale(.966, 1); q.translate(-89.3, -15.3); q.fillStyle = '#e8e8e8'; q.fill(sign, 'evenodd'); q.restore(); return;
    }
    c.width = 1024; c.height = 600; q.fillStyle = '#060709'; q.fillRect(0, 0, 1024, 600);
    q.strokeStyle = '#2b2d33'; q.lineWidth = 3; q.beginPath(); q.moveTo(90, 470); q.lineTo(330, 470); q.quadraticCurveTo(372, 470, 372, 512); q.moveTo(934, 130); q.lineTo(700, 130); q.quadraticCurveTo(660, 130, 660, 90); q.stroke();
    q.save(); q.translate(232, 212); q.transform(1, 0, -.344, 1, 52, 0); q.scale(3.0, 5.2); q.fillStyle = '#e8e8e8'; q.fill(sign, 'evenodd'); q.restore();
  }
  let shape = 1.7; splash(shape);
  const idle = new THREE.CanvasTexture(c); idle.anisotropy = 8; const screenMat = flatOut('scr', 'outgoingLight=texture2D(tDial,vDU).r*(uKey*.62+uAcc*.38)+vec3(.0016,.0019,.0026);', idle);
  const faces = [glow(dial(0)), glow(dial(1))], ex = (sh, depth, bv, seg = 5) => new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelOffset: -bv, bevelSegments: seg, curveSegments: 28, steps: 1 });

  { // приборы водителя: кожаный козырёк, два циферблата за рулём
    const w = .204, h = .106, R = .048, hood = rr(new THREE.Shape(), w + .034, h + .034, R + .017); hood.holes.push(rr(new THREE.Path(), w, h, R));
    const hm = new THREE.Mesh(ex(hood, .085, .007, 8), mats.cowl); hm.position.z = -.070; const fp = new THREE.Mesh(ex(rr(new THREE.Shape(), w, h, R), .006, .001), face); fp.position.z = -.012;
    const tm = tube(w, h, R, .0024, mats.cabChrome); tm.position.z = .010; const ll = tube(w - .008, h - .008, R - .004, .0011, led); ll.position.z = -.004; const sew = tube(w + .017, h + .017, R + .0085, .0007, thread); sew.position.z = .0228;
    pod.add(hm, fp, tm, ll, sew);
    [-1, 1].forEach((s, i) => {
      const r = .0385, o = new THREE.Group(); o.position.set(s * .0475, 0, -.003);
      const f = new THREE.Mesh(new THREE.CircleGeometry(r, 72), faces[i]); f.position.z = .0008; const t = new THREE.Mesh(new THREE.TorusGeometry(r + .0014, .0030, 20, 96), mats.cabChrome);
      const nd = new THREE.Group(), blade = new THREE.Mesh(new THREE.ConeGeometry(.0016, r * .92, 12), hot); blade.position.y = r * .40; nd.add(blade); nd.position.z = .0040;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(.0082, 32, 16), mats.cabChrome); cap.scale.z = .55; cap.position.z = .0044; o.add(f, t, nd, cap); pod.add(o); needles.push({ nd, a: 0, v: 0, to: 0 });
    });
  }
  function build(w, h) {             // планшет: чёрное стекло в тонкой хромовой раме, стоит на торпедо
    const k = w / h < 1.45 ? w / h : 1.7; if (Math.abs(k - shape) > .004) { shape = k; splash(k); idle.dispose(); idle.needsUpdate = true; }
    g.traverse((o) => o.geometry?.dispose()); g.clear();
    const b = .0085, cw = w + b * 2, ch = h + b * 2, hr = .010, R = hr + b * .8, plate = rr(new THREE.Shape(), cw, ch, R); plate.holes.push(rr(new THREE.Path(), w + .001, h + .001, hr));
    const p = new THREE.Mesh(ex(plate, .008, .0012, 3), face); p.position.z = -.0075;
    const edge = tube(cw, ch, R, .0033, mats.cabChrome); edge.position.z = -.0022; const glowLine = tube(cw - .003, ch - .003, R, .0013, led); glowLine.position.z = -.0165;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w + .002, h + .002), screenMat); screen.position.z = -.002;
    const back = new THREE.Mesh(new RoundedBoxGeometry(cw - .004, ch - .004, .020, 5, .008), mats.cowl); back.position.z = -.0185;
    const foot = new THREE.Mesh(new RoundedBoxGeometry(Math.min(.16, cw * .6), ch * .5, .07, 5, .012), mats.cowl); foot.position.set(0, -ch * .16, -.055);
    g.add(p, edge, glowLine, screen, back, foot); st.w = w; st.h = h; st.corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => V(x * w / 2, y * h / 2, 0));
  }
  return {
    group: g, pod, st, build, needles,
    kick(p) { needles.forEach((n, i) => { n.v += p * (i ? 1.4 : 1); }); },
    set(i, k) { if (needles[i]) needles[i].to = k; },
    update(dt) { let live = false; for (const n of needles) { n.v += ((n.to - n.a) * 60 - n.v * 9) * dt; n.a = Math.max(-.02, Math.min(1.02, n.a + n.v * dt)); n.nd.rotation.z = Math.PI * .75 - n.a * Math.PI * 1.5; if (Math.abs(n.v) > .002) live = true; } return live; },
  };
}

export function createWheel(mats) {              // руль: кожаный обод с хромовой жилкой, три спицы, хромовая ступица
  const g = new THREE.Group(), R = .176, add = (geo, m, f) => { const o = new THREE.Mesh(geo, m); f?.(o); g.add(o); return o; };
  add(new THREE.TorusGeometry(R, .0150, 28, 128), mats.cowl, (o) => { o.scale.z = 1.12; });
  add(new THREE.TorusGeometry(R - .0128, .0022, 12, 128), mats.cabChrome, (o) => { o.position.z = .0085; });
  for (const a of [Math.PI, 0, -Math.PI / 2]) add(new RoundedBoxGeometry(R - .03, .030, .009, 5, .004), mats.cabChrome, (o) => { o.position.set(Math.cos(a) * (R / 2 + .012), Math.sin(a) * (R / 2 + .012), -.012); o.rotation.z = a; });
  add(new THREE.CylinderGeometry(.052, .060, .026, 64), mats.cowl, (o) => { o.rotation.x = Math.PI / 2; o.position.z = -.008; }); add(new THREE.TorusGeometry(.052, .0024, 14, 80), mats.cabChrome, (o) => { o.position.z = .005; });
  add(new THREE.CylinderGeometry(.020, .024, .22, 32), mats.cowl, (o) => { o.rotation.x = Math.PI / 2; o.position.z = -.12; });
  return g;
}

export function seatLogoMaterial(path) {       // хромовый OBYX на подголовнике, виден при влёте сзади
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d');
  g.translate(232, 48); g.transform(1, 0, -.344, 1, 52, 0); g.scale(3.0, 5.2); g.fillStyle = '#fff'; g.fill(new Path2D(path), 'evenodd');
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8;
  const m = chromed(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .12, transparent: true, alphaMap: t, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 'seatlogo', (s, k) => { k.out = 'outgoingLight=outgoingLight*.7+(uKey*.34+uAcc*.30);'; });
  return m;
}

export function createPlate(path) {          // номер OBYX
  const c = document.createElement('canvas'); c.width = 1024; c.height = 224; const g = c.getContext('2d');
  g.fillStyle = '#08090b'; g.fillRect(0, 0, 1024, 224); g.lineWidth = 7; g.strokeStyle = '#c9cfda'; g.beginPath(); g.roundRect(16, 16, 992, 192, 26); g.stroke();
  g.save(); g.translate(262, 40); g.transform(1, 0, -.344, 1, 48, 0); g.scale(2.72, 4.7); g.fillStyle = '#fff'; g.fill(new Path2D(path), 'evenodd'); g.restore();
  g.fillStyle = '#aab1be'; for (const x of [70, 954]) { g.beginPath(); g.arc(x, 112, 11, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = chromed(new THREE.MeshStandardMaterial({ map: t, metalness: .55, roughness: .30, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .22 }));
  const geo = new RoundedBoxGeometry(.46, .101, .012, 4, .005), uv = geo.attributes.uv, ps = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / .46 + .5, ps.getY(i) / .101 + .5);
  return new THREE.Mesh(geo, m);
}

export function createDice(mats) {
  const g = new THREE.Group(), out = []; let soft = 1;
  const pip = new THREE.SphereGeometry(.0048, 14, 10), box = new RoundedBoxGeometry(.046, .046, .046, 6, .0085);
  const F = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
  const face = [[1, 0, 0, 5], [-1, 0, 0, 2], [0, 1, 0, 6], [0, -1, 0, 1], [0, 0, 1, 3], [0, 0, -1, 4]];
  [[-.026, .070, .4], [.030, .098, -.7]].forEach(([z, len, ry], i) => {
    const p = new THREE.Group(); p.position.z = z;
    const line = new THREE.Mesh(new THREE.CylinderGeometry(.0011, .0011, len, 6), mats.dark); line.position.y = -len / 2;
    const d = new THREE.Group(); d.position.y = -len - .03; d.rotation.set(.62, ry, .5); d.add(new THREE.Mesh(box, mats.chrome));
    for (const [x, y, zz, n] of face) for (const [a, b] of F[n]) { const m = new THREE.Mesh(pip, mats.black), o = .0125, e = .0215; m.position.set(x ? x * e : a * o, y ? y * e : (x ? a * o : b * o), zz ? zz * e : b * o); d.add(m); }
    p.add(line, d); g.add(p); out.push({ p, a: 0, b: 0, va: 0, vb: 0, w: 58 + i * 9, line, d, len });
  });
  return {
    group: g,
    hang(size, force, ...lens) { soft = force; out.forEach((o, i) => { const n = lens[i] ?? o.len; o.line.scale.y = n / o.len; o.line.position.y = -n / 2; o.d.position.y = -n - .03 * size; o.d.scale.setScalar(size); }); },   // размер кубиков, сила раскачки и длина ниток
    push(x, z) { x *= soft; z *= soft; for (const o of out) { o.va += x * (1 + Math.random() * .3); o.vb += z * (1 - Math.random() * .3); } },
    update(dt, t) { for (const o of out) { o.va += (-o.a * o.w - o.va * .7) * dt; o.vb += (-o.b * o.w - o.vb * .7) * dt; o.a += o.va * dt; o.b += o.vb * dt; o.p.rotation.z = o.a + Math.sin(t * .9 + o.w) * .018; o.p.rotation.x = o.b + Math.sin(t * .7 + o.w * 2.) * .022; } },
  };
}
