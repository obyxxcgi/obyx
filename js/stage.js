// Вся 3D-сцена: главный экран, разворот и влёт через заднее стекло, место за приборкой, возврат.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bakeEnvironment, shared, wave, figure } from './chrome.js';
import { createSpace } from './space.js';
import { createPost } from './post.js';
import { createOrbit } from './orbit.js';
import { loadCar, unpack } from './car.js';
import { loadMan } from './man.js';
import { createStickers } from './stickers.js';
import { createCluster, createDice, createPlate, seatLogoMaterial, createWheel } from './cabin.js';
import { HOME, CATS } from './themes.js';
import { WORDMARK } from './glyphs.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const YAW = -2.40, PITCH = .045, ZL = -.325;         // поза машины на главном экране; ZL — место водителя

export async function createStage(canvas, { reduced, onProgress, anchors = [] }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.autoClear = false; renderer.setClearColor(0x000000, 1);
  const coarse = matchMedia('(pointer:coarse)').matches;
  const { env, sky } = bakeEnvironment(renderer, coarse ? 512 : 1024);

  const scene = new THREE.Scene(); scene.environment = env;
  const cam = new THREE.PerspectiveCamera(30, 1, .03, 900); scene.add(cam);
  const space = createSpace(sky, { stars: coarse ? 2600 : 5200 }); scene.add(space.group); shared.uEarth.value = space.U.uE.value;
  // солнце даёт острые блики на гранях, холодный свет снизу — отсвет атмосферы Земли
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.6), bounce = new THREE.DirectionalLight(0x4f9bff, .9); sun.position.set(-3.2, 5.2, 4.6); bounce.position.set(2.5, -4, -3.2); scene.add(sun, bounce);
  const sky0 = new THREE.Color(0x4f9bff), tone = new THREE.Color();
  const orbit = createOrbit({ coarse, reduced }); scene.add(orbit.group);
  const [carKit, manKit] = await Promise.all([loadCar('media/lada.glb', onProgress, renderer), loadMan(renderer, onProgress)]), { car, mats, parts } = carKit; scene.add(car); car.add(manKit.man);

  const cluster = createCluster(mats, WORDMARK), dice = createDice(mats), nav = cluster.group;
  nav.rotation.y = -Math.PI / 2; car.add(nav); cluster.pod.position.set(.612, .236, -.364); cluster.pod.rotation.set(0, -Math.PI / 2, 0); cluster.pod.rotateX(-.10); car.add(cluster.pod);
  dice.group.position.set(.60, .575, 0); car.add(dice.group);
  const mirror = new THREE.Mesh(new RoundedBoxGeometry(.018, .060, .222, 5, .007), mats.chrome); mirror.position.set(.612, .570, -.013); mirror.rotation.z = .14; car.add(mirror);
  for (const [x, y, ry, rz] of [[2.085, -.262, Math.PI / 2, 0], [-2.028, -.045, -Math.PI / 2, 0]]) { const p = createPlate(WORDMARK); p.position.set(x, y, 0); p.rotation.set(0, ry, rz); car.add(p); }
  // руль опущен под щиток, чтобы не закрывать экран
  for (const k in parts) if (/^Steering/.test(k)) parts[k].visible = false;
  if (parts.logo) parts.logo.material = seatLogoMaterial(WORDMARK);
  const wheel = createWheel(mats); wheel.position.set(.462, -.022, -.338); wheel.rotation.set(0, -Math.PI / 2, 0); wheel.rotateX(-.42); car.add(wheel);
  const stickers = await createStickers(renderer, unpack); stickers.bind(anchors); cam.add(stickers.group);
  // занавес страницы «О себе»: гасит космос под текстом, стикеры остаются яркими
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 } }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform float a; void main(){ gl_FragColor=vec4(0.,0.,0.,a); }' })); veil.frustumCulled = false; veil.renderOrder = 50; scene.add(veil);
  const post = createPost(renderer);

  // --- состояние
  const S = { mode: 'home', cat: -1, hover: -1, t: 0, warp: 0, fly: null, paused: false, inK: 0, dirty: 3, about: 0, aboutTo: 0, scroll: 0, end: 1e9 };
  const pose = { yaw: YAW, pitch: PITCH, vy: 0, vp: 0, x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tz: 1, touched: false, tool: 'spin', sway: 0 };
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  let W = 1, H = 1, dpr = 1, portrait = false;
  const home = { pos: V(0, .5, 8), look: V(0, .3, 0), base: V(0, 0, 0), fov: 30 }, seat = { pos: V(), look: V(), fov: 56 };
  const cur = { look: V(0, .3, 0) };
  wave.jump(HOME);

  // --- чёткость: рисуем с запасом выше родного разрешения (1.5 точки на пиксель экрана). Слабая видеокарта спустится к родному, сильная поднимется до двойного
  const Q = { level: 0, steps: coarse ? [2, 1.7, 1.4] : [2, 1.5, 1.25, 1], level0: 0, back: 14, calm: 0, acc: 0, n: 0, cool: .5 };
  if (!coarse) Q.level = 1;
  const native = () => Math.min(devicePixelRatio || 1, 2);
  function applySize() {
    dpr = coarse ? Math.min(native(), Q.steps[Q.level]) : Math.min(native() * Q.steps[Q.level], 3.2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); const b = renderer.getDrawingBufferSize(new THREE.Vector2()); post.size(b.x, b.y); S.dirty = 3;
  }
  function resize() {
    W = innerWidth; H = innerHeight; portrait = W / H < .82; const a = W / H; cam.aspect = a;
    if (portrait) { home.fov = 34; const d = 5.0 / (2 * Math.tan(home.fov * Math.PI / 360) * a); home.pos.set(0, .55, d); home.look.set(0, -1.55, 0); home.base.set(0, 0, 0); }
    else { home.fov = 30; const d = Math.max(7.9, 14.4 / a); home.pos.set(0, .95, d); home.look.set(0, .10, 0); home.base.set(.115 * d * a / 2, .05, 0); }
    // экран стоит по центру торпедо, камера садится между креслами напротив него; вокруг видно торпедо, приборы и небо за стеклом
    const wide = !portrait && a > 1.05, hv = portrait ? .50 : .362, sh = portrait ? .395 : hv * .735, sw = wide ? Math.min(.478, hv * a * .70) : hv * a * .88;
    cluster.build(sw, sh); nav.position.set(.598, .262, 0); seat.fov = portrait ? 72 : 52;
    // на телефоне экран выше: зеркало и кубики поднимаем над ним, взгляд тоже чуть выше, чтобы кубики были видны целиком
    mirror.position.y = portrait ? .604 : .570; dice.group.position.y = portrait ? .609 : .575; portrait ? dice.hang(.72, .5, .076, .067) : dice.hang(1, 1);
    const sy = portrait ? .283 : .254; seat.pos.set(.598 - hv / 2 / Math.tan(seat.fov * Math.PI / 360), sy, 0); seat.look.set(.598, sy, 0);
    if (S.mode === 'home') cam.fov = home.fov; if (S.mode === 'in') cam.fov = seat.fov;
    // Земля и Луна компонуются для главного экрана
    const p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov; cam.fov = home.fov; cam.position.copy(home.pos); cam.lookAt(home.look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    space.aim(cam, portrait ? { x: .60, y: .50, r: .62 } : { x: .66, y: .775, r: .86 }, portrait ? { x: .84, y: .13, r: .034 } : { x: .815, y: .215, r: .034 });
    { const eye = home.pos.clone(), inv = cam.projectionMatrixInverse.clone(), wm = cam.matrixWorld.clone(); orbit.aim((nx, ny, d) => V(nx * 2 - 1, 1 - ny * 2, .5).applyMatrix4(inv).applyMatrix4(wm).sub(eye).normalize().multiplyScalar(d).add(eye), portrait); }
    cam.position.copy(p); cam.quaternion.copy(q); cam.fov = f; cam.updateProjectionMatrix(); applySize();
  }
  const homePos = () => home.pos.clone().sub(home.look).multiplyScalar(pose.zoom).add(home.look);

  // --- влёт. Машина встаёт кормой к камере (yaw = 90°), дальше путь задан в её координатах: назад-вперёд, вверх, вбок
  const L = (x, y, z) => V(z, y, -x);                // точка салона в мире при yaw = 90°
  function fly(into, done) {
    const from = cam.position.clone(), lookFrom = cur.look.clone(), n = Math.round((pose.yaw - Math.PI / 2) / TAU), rear = Math.PI / 2 + n * TAU; let path;
    const inPath = [L(-3.7, .74, 0), L(-2.35, .56, 0), L(-1.35, .485, 0), L(-.55, .49, 0), L(-.06, .455, 0), L(.13, .345, 0)];
    if (into) { pose.back = { yaw: pose.yaw - pose.sway, pitch: pose.pitch }; path = [from, ...inPath, L(...seat.pos.toArray())]; }
    else path = [from, ...inPath.slice().reverse(), homePos()];
    S.fly = { into, u: 0, dur: reduced ? .01 : into ? 3.5 : 2.7, curve: new THREE.CatmullRomCurve3(path, false, 'centripetal'), lookFrom, fovFrom: cam.fov, done, y0: pose.yaw, p0: pose.pitch, x0: pose.x, yy0: pose.y, b0: into ? 1 : 0,
      y1: into ? rear : (pose.back?.yaw ?? YAW), p1: into ? 0 : (pose.back?.pitch ?? PITCH) };
    S.mode = 'fly'; pose.vy = pose.vp = 0; dice.push(into ? 6 : -5, 2); if (into) cluster.kick(4);
  }
  const qa = V(), qb = V();
  function stepFly(dt) {
    const f = S.fly; f.u = Math.min(1, f.u + dt / f.dur); const u = f.u;
    if (f.into) { // сначала разворот, потом разгон внутрь и мягкая посадка
      const turn = smooth(0, .50, u), go = clamp((u - .16) / .84, 0, 1), e = go < .5 ? 2 * go * go : 1 - Math.pow(-2 * go + 2, 2.3) / 2;
      pose.yaw = f.y0 + (f.y1 - f.y0) * turn; pose.pitch = f.p0 * (1 - turn); pose.x = pose.tx = f.x0 * (1 - turn); pose.y = pose.ty = f.yy0 * (1 - turn); S.baseK = 1 - turn; pose.sway = 0;
      f.curve.getPointAt(e, cam.position); qa.copy(car.position).setY(.18); qb.copy(L(...seat.look.toArray()));
      cur.look.copy(f.lookFrom).lerp(qa, smooth(0, .34, u)).lerp(L(2.6, .28, 0), smooth(.34, .62, e)).lerp(qb, smooth(.70, .97, e));
      cam.fov = f.fovFrom + (seat.fov - f.fovFrom) * smooth(.15, 1, e) + Math.sin(Math.PI * smooth(.08, .95, e)) * 20; S.warp = Math.pow(Math.sin(Math.PI * smooth(.10, .86, e)), 2.4) * .85; S.inK = smooth(.50, .86, e);
    } else {
      const e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2.2) / 2, turn = smooth(.42, 1, u);
      pose.yaw = f.y0 + (f.y1 - f.y0) * turn; pose.pitch = f.p1 * turn; S.baseK = turn; f.curve.getPointAt(e, cam.position);
      cur.look.copy(f.lookFrom).lerp(L(2.6, .30, 0), smooth(.02, .22, e)).lerp(home.look, smooth(.45, .96, e));
      cam.fov = f.fovFrom + (home.fov - f.fovFrom) * smooth(.2, 1, e) + Math.sin(Math.PI * smooth(.05, .95, e)) * 18; S.warp = Math.pow(Math.sin(Math.PI * smooth(.10, .92, e)), 2.4) * .7; S.inK = 1 - smooth(.18, .50, e);
    }
    if (u >= 1) { S.fly = null; S.warp = 0; S.mode = f.into ? 'in' : 'home'; S.baseK = f.into ? 0 : 1; S.inK = f.into ? 1 : 0; cam.fov = f.into ? seat.fov : home.fov; cluster.kick(3); dice.push(-4, 3); S.dirty = 3; f.done?.(); }
    cam.updateProjectionMatrix();
  }
  S.baseK = 1;

  const sunC = V(), carInv = shared.uCarInv.value, carV = shared.uCarV.value;
  function update(dt) {
    S.t += dt; const t = S.t; ptr.sx = damp(ptr.sx, ptr.x, 4, dt); ptr.sy = damp(ptr.sy, ptr.y, 4, dt); wave.update(dt); shared.uTime.value = t;
    if (S.mode !== 'in') scene.environmentRotation.set(0, reduced ? .6 : .6 + Math.sin(t * .13) * .5 + t * .018, 0);      // отражения медленно плывут
    if (S.mode === 'fly') stepFly(dt);
    if (S.mode === 'home') {
      if (!pose.drag) { pose.yaw += pose.vy * dt; pose.pitch += pose.vp * dt; pose.vy *= Math.exp(-1.5 * dt); pose.vp *= Math.exp(-2.4 * dt); if (!pose.touched && !reduced) { const s = Math.sin(t * .22) * .26; pose.yaw += s - pose.sway; pose.sway = s; } }
      pose.pitch = clamp(pose.pitch, -1.25, 1.25); if (!pose.drag) pose.pitch = damp(pose.pitch, clamp(pose.pitch, -.7, .8), 2, dt);
      pose.x = damp(pose.x, pose.tx, 9, dt); pose.y = damp(pose.y, pose.ty, 9, dt); pose.zoom = damp(pose.zoom, pose.tz, 7, dt);
      cam.position.copy(homePos()); cam.position.x += ptr.sx * .22; cam.position.y -= ptr.sy * .12; cur.look.copy(home.look);
    }
    if (S.mode === 'in') { cam.position.copy(L(...seat.pos.toArray())); cur.look.copy(L(...seat.look.toArray())); if (!reduced && Math.random() < dt * .25) dice.push((Math.random() - .5) * .8, (Math.random() - .5) * .8); }
    cam.lookAt(cur.look); cam.updateMatrixWorld();
    const f = reduced ? 0 : S.baseK, b = S.baseK;
    S.about = reduced || Math.abs(S.aboutTo - S.about) < .0004 ? S.aboutTo : damp(S.about, S.aboutTo, 3.4, dt); const ab = S.about * S.about * (3 - 2 * S.about), dist = home.pos.distanceTo(home.look), span = 2 * Math.tan(home.fov * Math.PI / 360) * dist, asp = W / H;
    const last_ = ab > 0 && S.scroll > S.end - H * 1.1 && S.end > H * 2.3, trip = last_ ? S.scroll - S.end : S.scroll;      // в начале страницы машина уезжает вверх вместе с текстом, в конце возвращается передом
    car.position.set(pose.x + home.base.x * b + ab * (portrait ? 0 : span * asp * .150), pose.y + home.base.y * b + Math.sin(t * .8) * .035 * f + ab * (portrait ? -span * .32 : -span * .02) + ab * trip / H * span, 0); car.rotation.set(0, 0, 0); car.rotateX(pose.pitch); car.rotateY(pose.yaw + ab * (last_ ? 0 : 3.02)); car.rotateZ(Math.sin(t * .53 + 1) * .014 * f); car.updateMatrixWorld();
    carInv.copy(car.matrixWorld).invert(); carV.multiplyMatrices(cam.matrixWorldInverse, car.matrixWorld); sunC.copy(sun.position).normalize().transformDirection(carInv); figure.uSunC.value.set(sunC.x, sunC.y, sunC.z, .85 * (1 - S.inK)); manKit.update(t, dt, S.mode !== 'in' && !reduced, cam);
    carKit.inside.uIn.value = S.inK; { const o = 1 - S.inK, c = CATS[S.hover >= 0 ? S.hover : S.cat]; sun.intensity = 2.6 * o; bounce.intensity = .9 * o; if (c) tone.setRGB(...c.acc); else tone.copy(sky0); bounce.color.lerp(tone, 1 - Math.exp(-3 * dt)); } const shown = Math.abs(ab * trip) < H * 1.05; car.visible = shown; carKit.lamps(cam, shown ? 1 - S.inK : 0); veil.material.uniforms.a.value = ab * Math.min(.84, S.scroll / H * 1.25, last_ ? .34 + Math.max(0, S.end - S.scroll) / H * .9 : 1); veil.visible = ab > .001; stickers.update(t, dt, ab, S.scroll, ptr, W, H, cam, reduced); const moving = cluster.update(dt); dice.update(dt, t); nav.visible = S.mode !== 'home';
    space.update(t, S.warp, dpr); orbit.update(t, dt, S.inK < .98 && S.mode !== 'in' && !(portrait && S.about > .25), dpr); return moving;
  }

  for (const n of ['pointerdown', 'wheel', 'keydown', 'scroll']) addEventListener(n, () => { ptr.at = performance.now(); }, { capture: true, passive: true });
  let last = performance.now(), drawn = 0;
  function frame(now) {
    requestAnimationFrame(frame); const raw = (now - last) / 1000;
    if (S.paused || document.hidden) { last = now; return; }
    if (S.mode === 'in' && now - drawn < 15) return;                 // в салоне камера стоит: 60 кадров хватает с запасом
    if (!document.hasFocus() && now - (ptr.at || 0) > 1500 && now - drawn < 31) return;      // окно на заднем плане: 30 кадров, чтобы не грузить видеокарту
    if (S.mode === 'home' && now - (ptr.at || 0) > 5000 && now - drawn < 12.5) return;       // никто не трогает сайт: через кадр (72 вместо 144), видеокарта отдыхает
    last = now; drawn = now; update(Math.max(0, Math.min(raw, .05))); renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, cam);
    post.run({ glow: S.mode === 'in' ? .30 : .55, warp: S.warp, vig: .55 }); api.onFrame?.();
    // запас чёткости: при просадке спускаемся на ступень (но не ниже родного разрешения), после долгой спокойной работы пробуем вернуться
    Q.cool -= raw; Q.calm += raw;
    if (Q.cool < 0 && raw < .25 && S.mode !== 'in' && document.hasFocus()) {
      Q.acc += raw; Q.n++; if (Q.n < 45) return; const avg = Q.acc / Q.n; Q.acc = Q.n = 0;
      if (avg > 1 / 54) { if (Q.level < Q.steps.length - 1) { Q.level++; if (Q.calm < 6) Q.back *= 2; Q.calm = 0; Q.cool = .6; applySize(); } }
      else if (!coarse && Q.level && S.mode === 'home' && avg < (Q.level > 1 ? 1 / 85 : 1 / 115) && Q.calm > (Q.level > 1 ? Q.back : 2)) { Q.level--; Q.calm = 0; Q.cool = .6; applySize(); }
    }
  }

  // --- мышь и пальцы
  const pts = new Map(); let pinch = 0, mid = null;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const touch = () => { if (!pose.touched) { pose.touched = true; pose.sway = 0; } };
  const down = (e) => { if (S.mode !== 'home') return; e.currentTarget.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pose.drag = true; touch(); pose.vy = pose.vp = 0; pose.move = (e.button === 2 || e.shiftKey) !== (pose.tool === 'move'); mid = null; canvas.classList.add('drag'); }; canvas.addEventListener('pointerdown', down);
  const perPx = () => 2 * Math.tan(cam.fov * Math.PI / 360) * cam.position.z / H;
  const slide = (dx, dy) => { const lx = portrait ? 1.1 : 2.9, ly = portrait ? 2.0 : 1.5; pose.tx = clamp(pose.tx + dx * perPx(), -lx, lx); pose.ty = clamp(pose.ty - dy * perPx(), -ly, ly); };
  addEventListener('pointermove', (e) => {
    ptr.at = performance.now(); if (e.pointerType !== 'touch') { ptr.x = e.clientX / W * 2 - 1; ptr.y = e.clientY / H * 2 - 1; }
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size >= 2) { const [a, b] = [...pts.values()], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d = Math.hypot(a.x - b.x, a.y - b.y); if (mid) { slide(c.x - mid.x, c.y - mid.y); pose.tz = clamp(pose.tz * pinch / d, .62, 1.5); } mid = c; pinch = d; return; }
    if (pose.move) { slide(dx, dy); return; }
    const k = 5.2 / Math.min(W, 1100); pose.yaw += dx * k; pose.pitch += dy * k * .7; const f = 60 * .35; pose.vy = pose.vy * .65 + dx * k * f; pose.vp = pose.vp * .65 + dy * k * .7 * f; pose.stamp = performance.now();
  });
  const up = (e) => { if (!pts.delete(e.pointerId)) return; mid = null; if (!pts.size) { pose.drag = false; if (performance.now() - (pose.stamp || 0) > 90) pose.vy = pose.vp = 0; pose.vy = clamp(pose.vy, -7, 7); pose.vp = clamp(pose.vp, -4, 4); canvas.classList.remove('drag'); } };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (S.mode === 'home') { pose.tz = clamp(pose.tz * Math.exp(e.deltaY * .0011), .62, 1.5); touch(); } }, { passive: false });
  canvas.addEventListener('dblclick', () => { if (S.mode === 'home') api.reset(); });
  addEventListener('resize', () => { resize(); api.onResize?.(); });

  const v = V();
  const api = {
    cats: CATS, S, Q, manKit, pose, cam, car, nav, cluster, dice, renderer, wave, parts,
    get portrait() { return portrait; },
    tool(t) { pose.tool = t; },
    hover(i) { if (S.mode !== 'home') return; S.hover = i; wave.run(i < 0 ? HOME : CATS[i], i < 0 ? .85 : 1.05); },
    enter(i, done) { S.cat = i; S.hover = -1; wave.run(CATS[i], 1.2); fly(true, done); },
    change(i) { S.cat = i; wave.run(CATS[i], .8); cluster.kick(6); dice.push(3, 5); },
    leave(done) { S.cat = -1; fly(false, done); setTimeout(() => { if (S.hover < 0 && S.cat < 0) wave.run(HOME, 1.3); }, reduced ? 0 : 1300); },
    reset() { pose.tx = pose.ty = 0; pose.tz = 1; const y = Math.round((pose.yaw - YAW) / TAU) * TAU + YAW; pose.vy = (y - pose.yaw) * 1.5; pose.vp = (PITCH - pose.pitch) * 2.4; },
    about(on) { S.aboutTo = on ? 1 : 0; if (on) stickers.reset(); }, scroll(y, end = S.end) { S.scroll = y; S.end = end; }, stickers,
    grab(el) { el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch' && !e.target.closest('a,button')) down(e); }); },
    gauge(i, k) { cluster.set(i, k); },
    corners() { return cluster.st.corners.map((c) => { v.copy(c).applyMatrix4(nav.matrixWorld).project(cam); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; }); },
    screenRect() { const px = H / (2 * Math.tan(seat.fov * Math.PI / 360) * (seat.look.x - seat.pos.x)), w = Math.round(cluster.st.w * px), h = Math.round(cluster.st.h * px); return [Math.round((W - w) / 2), Math.round((H - h) / 2 - (nav.position.y - seat.pos.y) * px), w, h]; },
    pause(p) { S.paused = p; if (!p) last = performance.now(); },
    start() { last = performance.now(); requestAnimationFrame(frame); },
    info: () => ({ dpr, native: native(), level: Q.level, W, H, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };
  resize(); update(.016); nav.visible = true; await renderer.compileAsync(scene, cam);
  stickers.warm(true); renderer.render(scene, cam); stickers.warm(false); post.run({ warp: .5 }); post.run({}); return api;
}
