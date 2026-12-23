// Живые движения персонажа: по очереди приподнимает ноги, медленно оглядывается, волосы чуть отстают от головы.
// Кости: 0 неподвижная часть, 1 шея, 2 голова, 3–5 левая нога (бедро, голень, стопа), 6–8 правая, 9 кончики волос.
import * as THREE from 'three';
import { figure } from './chrome.js';

const V = (a) => new THREE.Vector3(...a), D = Math.PI / 180, ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
const FACE = 31 * D;                                                   // куда повёрнута голова в исходной позе

export function createRig(joints) {
  const [neck, head, ...leg] = joints.map(V), bones = Array.from({ length: 10 }, () => new THREE.Matrix4());
  const legs = [leg.slice(0, 3), leg.slice(3)].map(([hip, knee, foot], i) => ({ hip, knee, foot, i, l1: knee.distanceTo(hip), l2: foot.distanceTo(knee), k: 0 }));
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(Math.sin(FACE), 0, Math.cos(FACE)), front = new THREE.Vector3(Math.cos(FACE), 0, -Math.sin(FACE));
  const q = new THREE.Quaternion(), q1 = new THREE.Quaternion(), id = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), foot = new THREE.Vector3(), knee = new THREE.Vector3(), m = new THREE.Matrix4(), m1 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const about = (out, rot, from, to = from) => { out.compose(to, rot, one); m1.makeTranslation(-from.x, -from.y, -from.z); return out.multiply(m1); };      // поворот вокруг сустава from, который переехал в to
  const turn = (out, y, p, r) => { out.setFromAxisAngle(up, y); q1.setFromAxisAngle(side, p); out.multiply(q1); q1.setFromAxisAngle(front, r); return out.multiply(q1); };
  const hq = new THREE.Quaternion(), hn = new THREE.Quaternion(), hh = new THREE.Quaternion();

  function step(L, k, swing) {                                           // k: 0 стоит, 1 поднята
    foot.copy(L.foot); foot.x += .035 * k + swing * .030; foot.y += .105 * k; foot.z += (L.i ? 1 : -1) * .012 * k;
    a.subVectors(foot, L.hip); const d = Math.min(a.length(), (L.l1 + L.l2) * .9995); a.normalize(); foot.copy(L.hip).addScaledVector(a, d);
    const x = (L.l1 * L.l1 - L.l2 * L.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.l1 * L.l1 - x * x)); b.subVectors(L.knee, L.hip); b.addScaledVector(a, -b.dot(a)).normalize(); knee.copy(L.hip).addScaledVector(a, x).addScaledVector(b, h);
    const o = 3 + L.i * 3; b.subVectors(L.knee, L.hip).normalize(); c.subVectors(knee, L.hip).normalize(); about(bones[o], q.setFromUnitVectors(b, c), L.hip);
    b.subVectors(L.foot, L.knee).normalize(); c.subVectors(foot, knee).normalize(); about(bones[o + 1], q.setFromUnitVectors(b, c), L.knee, knee);
    q.setFromAxisAngle(c.set(0, 0, 1), -15 * D * k + swing * 9 * D); about(bones[o + 2], q, L.foot, foot);
    figure.uManK.value[L.i].subVectors(knee, L.knee); figure.uManA.value[L.i].subVectors(foot, L.foot);
  }
  function look(y, p, r, ly, lp) {                                       // шея берёт часть поворота на себя
    turn(hq, y, p, r); hn.copy(id).slerp(hq, .38); hh.copy(hn).invert().multiply(hq); about(bones[1], hn, neck); about(m, hh, head); bones[2].multiplyMatrices(bones[1], m);
    turn(hq, ly, lp, r); hh.copy(hn).invert().multiply(hq); about(m, hh, head); bones[9].multiplyMatrices(bones[1], m);
    m.copy(bones[2]).invert(); figure.uManH.value.setFromMatrix4(m); figure.uManN.value.copy(neck);
  }
  // взгляд: новая точка каждые несколько секунд, голова доходит до неё плавно
  const T = { y: 0, p: 0, r: 0 }, H = { y: 0, p: 0, r: 0, vy: 0, vp: 0, vr: 0 }, W = { y: 0, p: 0, vy: 0, vp: 0 }; let next = 2.2, n = 0, clock = 0;
  const spots = [[-34, 2, -2], [10, -3, 2], [-14, 7, 1], [18, 1, -1], [-42, -3, 2], [0, 0, 0], [-22, -5, -3], [14, 6, 2]];
  const spring = (o, x, v, to, w, z, dt) => { o[v] += (w * w * (to - o[x]) - 2 * z * w * o[v]) * dt; o[x] += o[v] * dt; };
  step(legs[0], 0, 0); step(legs[1], 0, 0); look(0, 0, 0, 0, 0);
  return {
    bones, step: (i, k, s = 0) => step(legs[i], k, s), look: (y, p, r = 0, ly = y, lp = p) => look(y * D, p * D, r * D, ly * D, lp * D),
    update(t, dt) {
      clock += dt; dt = Math.min(dt, .05);
      if (clock > next) { const s = spots[n++ % spots.length]; T.y = (s[0] + (Math.random() - .5) * 8) * D; T.p = (s[1] + (Math.random() - .5) * 3) * D; T.r = s[2] * D; next = clock + 3.2 + Math.random() * 2.6; }
      for (let i = 0; i < 2; i++) { const e = dt / 2, idle = Math.sin(clock * .63) * 1.2 * D; spring(H, 'y', 'vy', T.y + idle, 1.75, 1, e); spring(H, 'p', 'vp', T.p + Math.sin(clock * .91 + 1) * .7 * D, 1.75, 1, e); spring(H, 'r', 'vr', T.r, 1.5, 1, e); spring(W, 'y', 'vy', H.y, 8.5, .30, e); spring(W, 'p', 'vp', H.p, 9.5, .32, e); }
      look(H.y, H.p, H.r, H.y + (W.y - H.y) * 1.5, H.p + (W.p - H.p) * 1.5);
      // ноги: круг 11 секунд, сначала левая, потом правая
      const u = clock % 11; for (const L of legs) { const x = u - (L.i ? 6.6 : 1.2), k = ease(x / 1.15) - ease((x - 2.0) / 1.25), s = k * Math.sin((x - .6) * 3.1) * (L.i ? .8 : 1); step(L, k * (L.i ? .85 : 1), s); }
    },
  };
}
