// Жизнь вокруг машины: спутник, пояс камней, планета с кольцом, падающие звёзды и пыль. Всё негромкое и на категории не реагирует.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chromed } from './chrome.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const rnd = (() => { let s = 41; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; })();

function cells() {                       // солнечная панель: ячейки, дорожки, рамка
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#b9c2d0'; g.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 12; x++) for (let y = 0; y < 6; y++) { const l = 13 + ((x * 7 + y * 13) % 5) * 2; g.fillStyle = `hsl(${222 + (x * 3 + y) % 7} 72% ${l}%)`; g.fillRect(6 + x * 42, 5 + y * 41.5, 39, 38.5); g.fillStyle = 'rgb(190 205 230 / .28)'; for (let k = 1; k < 4; k++) g.fillRect(6 + x * 42 + k * 9.75, 5 + y * 41.5, 1, 38.5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function satellite() {
  const g = new THREE.Group(), m = (o, key = 'sat', x) => chromed(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }), key, x, true);
  const foil = m({ color: 0xe0a63c, metalness: 1, roughness: .26 }, 'foil', (s, k) => { k.vpars = 'varying vec2 vLM;\n'; k.vert = 'vLM=uv;'; k.pars = 'varying vec2 vLM; float hh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4758.54); }';
    k.normal = '{ vec2 p=vLM*vec2(9.,7.), i=floor(p), f=fract(p); float a=hh(i), b=hh(i+7.); if(f.x+f.y>1.){ a=hh(i+3.1); b=hh(i+9.7); } vec3 e=normalize(cross(normal,vec3(.3,.9,.2))); normal=normalize(normal+(e*(a-.5)+cross(normal,e)*(b-.5))*.55); }'; });
  const white = m({ color: 0xd9dee8, metalness: .1, roughness: .42 }), dark = m({ color: 0x24272d, metalness: .7, roughness: .35 }), panel = m({ map: cells(), metalness: .55, roughness: .20 });
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), cyl = (r0, r1, h, x, y, z, rx = 0, rz = 0) => new THREE.CylinderGeometry(r0, r1, h, 24).rotateX(rx).rotateZ(rz).translate(x, y, z);
  const add = (mat, ...geo) => g.add(new THREE.Mesh(mergeGeometries(geo.map((q) => q.index ? q.toNonIndexed() : q)), mat));
  add(foil, box(.62, .74, .62, 0, 0, 0), box(.34, .22, .34, 0, .47, 0));
  add(white, new THREE.SphereGeometry(.42, 40, 16, 0, Math.PI * 2, 0, .95).scale(1, .72, 1).rotateX(Math.PI).translate(0, 1.06, 0), box(.64, .05, .64, 0, .385, 0), box(.64, .05, .64, 0, -.385, 0), cyl(.10, .16, .20, 0, -.50, 0));
  add(dark, cyl(.018, .018, .46, 0, .92, 0), cyl(.05, .03, .08, 0, 1.17, 0), cyl(.022, .022, 1.0, .75, 0, 0, 0, Math.PI / 2), cyl(.022, .022, 1.0, -.75, 0, 0, 0, Math.PI / 2), cyl(.008, .008, 1.1, .26, -.72, .26, .3), cyl(.008, .008, .9, -.26, -.66, -.26, -.34), cyl(.09, .09, .10, 0, .06, .345, Math.PI / 2), box(.16, .10, .03, .16, -.2, .32));
  const wings = []; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const p = new THREE.PlaneGeometry(.94, .80).translate(s * (1.52 + i * .98), 0, 0); wings.push(p); }
  add(panel, ...wings); add(dark, ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => box(.03, .84, .025, s * (1.03 + i * .98), 0, 0))), ...[-1, 1].map((s) => box(2.92, .02, .02, s * 2.5, 0, -.02)));
  const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d'), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(.18, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64);
  const lamp = (col, x, y, z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.position.set(x, y, z); s.scale.setScalar(.5); g.add(s); return s; };
  return { g, wing: g.children[3], lamps: [lamp(0xff3a28, 0, -.62, 0), lamp(0xffffff, 0, 1.22, 0)] };
}

export function createOrbit({ coarse, reduced }) {
  const group = new THREE.Group(), sat = satellite(), n = coarse ? 26 : 46, time = { value: 0 }, dpr = { value: 1 }; group.add(sat.g);
  // камни
  const geo = new THREE.IcosahedronGeometry(1, 3), ps = geo.attributes.position, q = V(); for (let i = 0; i < ps.count; i++) { q.fromBufferAttribute(ps, i); const k = 1 + .22 * Math.sin(q.x * 3.1 + 1) * Math.cos(q.y * 2.7) + .13 * Math.sin(q.z * 5.3 + q.x * 4.1) + .06 * Math.sin(q.y * 11 + q.z * 9); q.multiplyScalar(k).multiply(V(1, .78, .88)); ps.setXYZ(i, q.x, q.y, q.z); } geo.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(geo, chromed(new THREE.MeshStandardMaterial({ color: 0x565a63, metalness: .1, roughness: .9 }), 'rock', undefined, true), n), R = []; rocks.frustumCulled = false; group.add(rocks);
  for (let i = 0; i < n; i++) { const s = rnd(), big = Math.pow(rnd(), 5); R.push({ nx: .44 + s * .66 + (rnd() - .5) * .05, ny: .02 + s * .36 + (rnd() - .5) * (.13 + .12 * s), d: 17 + rnd() * 26, r: .006 + big * .040 + rnd() * .008, ax: V(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), w: .05 + rnd() * .22, p: V() , f: rnd() * 6.3 }); }

  // планета с кольцом: один прямоугольник, шар и кольцо считаются в шейдере
  const planet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 p; void main(){ p=position.xy*2.6; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; void main(){ vec3 L=normalize(vec3(-.72,.42,.50)); float w=fwidth(p.x)*1.2, r=length(p); vec4 c=vec4(0.);
      vec2 q=vec2(p.x,p.y/.30); float rr=length(q), ring=smoothstep(1.32,1.36,rr)*(1.-smoothstep(2.30,2.36,rr)); ring*=.30+.55*(.5+.5*sin(rr*34.))*(.6+.4*sin(rr*11.+1.)); ring*=1.-.92*smoothstep(1.92-.03,1.92,rr)*(1.-smoothstep(1.97,2.0,rr));
      float sh=smoothstep(.75,1.15,length(vec2(q.y*.30*.9+.18,(q.x*.55+q.y*.75))-vec2(0.))+step(q.x*.72-q.y*.42,0.)*3.); vec4 rg=vec4(vec3(.50,.54,.62)*(.25+.75*sh),ring*.85);
      vec3 n=vec3(p,sqrt(max(0.,1.-r*r))); float l=max(0.,dot(n,L)), y=p.y*.95+p.x*.0+n.z*.29; float b=.5+.5*sin(y*17.+sin(y*7.)*1.4), b2=.5+.5*sin(y*41.); vec3 s=mix(vec3(.30,.33,.40),vec3(.56,.53,.50),b*.7+b2*.2)*pow(l,.8)*.85+vec3(.02,.05,.12)*pow(1.-n.z,3.)*(.3+l); float a=1.-smoothstep(1.-w,1.+w,r);
      if(p.y>0.) c=mix(rg*vec4(vec3(rg.a),1.),vec4(s,1.),a); else { c=vec4(s*a,a); c=vec4(mix(c.rgb,rg.rgb,rg.a),max(c.a,rg.a)); }
      gl_FragColor=vec4(c.a>0.?c.rgb/max(c.a,.001):vec3(0.),c.a*.80);${TAIL} }` })); planet.renderOrder = -8; group.add(planet);

  // падающая звезда
  const met = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform float k; void main(){ float y=(u.y-.5)*2., head=u.x; float a=pow(head,2.6)*exp(-y*y*mix(60.,9.,head))+exp(-(pow((u.x-.975)*60.,2.)+y*y*8.))*1.5; gl_FragColor=vec4(vec3(.78,.90,1.)*a*k,a*k);${TAIL} }` })); met.visible = false; met.renderOrder = -7; group.add(met);
  const M = { next: 5, t: 9, a: V(), b: V(), dur: 1 };

  // пыль рядом с машиной
  const nd = coarse ? 60 : 130, dp = new Float32Array(nd * 3), dd = new Float32Array(nd * 2); for (let i = 0; i < nd; i++) { dp.set([(rnd() - .5) * 13, (rnd() - .5) * 6.4, (rnd() - .5) * 7 + .8], i * 3); dd.set([rnd() * 6.28, .5 + rnd()], i * 2); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('d', new THREE.BufferAttribute(dd, 2));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, dpr }, vertexShader: 'attribute vec2 d; uniform float time,dpr; varying float a; void main(){ vec3 p=position; p.x=mod(p.x+time*.045*d.y+6.5,13.)-6.5; p.y+=sin(time*.21*d.y+d.x)*.22; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=max(1.5,dpr*d.y*16./max(1.,-v.z)); a=(.35+.65*pow(.5+.5*sin(time*.6*d.y+d.x*3.),3.))*smoothstep(6.5,5.,abs(p.x))*smoothstep(1.2,3.,-v.z); }',
    fragmentShader: `varying float a; void main(){ float r=length(gl_PointCoord-.5); float k=smoothstep(.5,.0,r); gl_FragColor=vec4(vec3(.62,.78,1.)*k*a*.42,k*a);${TAIL} }` })); dust.frustumCulled = false; group.add(dust);

  let at = null, path = null, satT = .17, satWait = 0, portrait = false; const mx = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc = V(), p0 = V(), tan = V(), up = V(0, 1, 0);
  const routes = (k) => portrait ? [[-.45, .235], [.25, .185], [.70, .245], [1.4, .20]] : k % 2 ? [[1.12, .30], [.80, .055], [.52, .085], [.24, -.16]] : [[.20, -.13], [.40, .115], [.66, .095], [1.12, .02]];
  let lap = 0;
  const plan = () => { path = new THREE.CatmullRomCurve3(routes(lap).map(([x, y], i) => at(x, y, 17 + (i - 1.5) * 1.2))); };
  return {
    group,
    // place(nx, ny, d) — точка мира, которая на главном экране видна в долях окна nx, ny на расстоянии d
    aim(place, port) { at = place; portrait = port; plan(); for (const r of R) { const y = port ? r.ny * .62 + .10 : r.ny; r.p.copy(place(port ? r.nx * 1.1 - .2 : r.nx, y, r.d)); }
      const c = place(port ? .16 : .435, port ? .245 : .275, 60), e = place(port ? .16 : .435, port ? .245 : .275, 0); planet.position.copy(c); planet.lookAt(e); planet.rotateZ(-.42); planet.scale.setScalar(port ? 1.35 : 1.45); },
    update(t, dt, home, ratio) {
      group.visible = home; if (!home || !at) return; time.value = t; dpr.value = ratio;
      R.forEach((r, i) => { qt.setFromAxisAngle(r.ax, r.f + t * r.w); p0.copy(r.p); p0.x += Math.sin(t * .03 + r.f) * .25; p0.y += Math.sin(t * .05 + r.f * 2) * .08; const s = r.r * r.d * .16; mx.compose(p0, qt, sc.setScalar(s)); rocks.setMatrixAt(i, mx); }); rocks.instanceMatrix.needsUpdate = true;
      // спутник пролетает в начале, потом изредка возвращается другим путём
      if (satWait > 0) { satWait -= dt; sat.g.visible = false; if (satWait <= 0) { lap++; satT = 0; plan(); } }
      else { satT += dt / (reduced ? 1e9 : 30); if (reduced) satT = .5; if (satT >= 1) satWait = 34; else { sat.g.visible = true; path.getPoint(Math.max(0, Math.min(1, satT)), sat.g.position); path.getTangent(Math.min(.999, satT), tan); sat.g.rotation.set(.42 + Math.sin(t * .17) * .10, -.55 + t * .035, -.24 + Math.atan2(tan.y, Math.abs(tan.x)) * .6); sat.g.scale.setScalar(portrait ? .17 : .245); sat.wing.rotation.x = .5; } }
      const b = t % 1.6; sat.lamps[0].material.opacity = b < .12 ? 1 : .0; sat.lamps[1].material.opacity = Math.abs(b - .8) < .05 ? 1 : 0;
      if (!reduced) { M.t += dt; if (M.t > M.next) { M.t = 0; M.next = 6 + rnd() * 9; M.dur = .7 + rnd() * .5; const x = .28 + rnd() * .7, y = -.02 + rnd() * .16, s = rnd() < .5 ? -1 : 1; M.a.copy(at(x, y, 70)); M.b.copy(at(x + s * (.16 + rnd() * .12), y + .10 + rnd() * .10, 70)); }
        const k = M.t / M.dur; met.visible = k < 1; if (met.visible) { tan.copy(M.b).sub(M.a); const L = tan.length(); met.position.copy(M.a).addScaledVector(tan, k); met.scale.set(L * .42, .13, 1); met.quaternion.setFromUnitVectors(V(1, 0, 0), tan.normalize()); met.material.uniforms.k.value = Math.sin(Math.PI * Math.min(1, k * 1.02)) * 1.1; } }
    },
  };
}
