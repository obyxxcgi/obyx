// Персонаж на крыше. Поза сидя, просветы между складками и доля кузова в поле зрения каждой точки посчитаны заранее,
// поэтому свет сцены (софтбоксы, солнце, Земля) ложится на него так же, как на машину, а хром машины его отражает.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { chromed, shared, figure } from './chrome.js';
import { createRig } from './rig.js';

const img = (u) => new THREE.ImageLoader().loadAsync(u);
const pixels = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };

// объём фигуры: цвет и расстояние до поверхности. По нему хром находит отражение, а солнце — тень
async function volume() {
  const [info, col, dist] = await Promise.all([fetch('media/man_vol.json').then((r) => r.json()), img('media/tex/man_vol.webp'), img('media/tex/man_dist.webp')]);
  const [X, Y, Z] = info.dim, a = pixels(col), b = pixels(dist), w = X * info.cols, out = new Uint8Array(X * Y * Z * 4);
  for (let z = 0, o = 0; z < Z; z++) { const ox = (z % info.cols) * X, oy = Math.floor(z / info.cols) * Y; for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++, o += 4) { const i = ((oy + y) * w + ox + x) * 4; out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = b[i]; } }
  const t = new THREE.Data3DTexture(out, X, Y, Z); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  figure.uMan.value = t; figure.uManLo.value.set(...info.lo); figure.uManHi.value.set(...info.hi); figure.uManOn.value = 1;
}

const PARS = (hair) => /* glsl */`varying vec4 vVis, vEx; varying vec3 vRest, vSunR; uniform vec3 uSkyE;
float cone(vec3 bn, float ao, vec3 d){ float c=sqrt(max(0.,1.-ao)); return smoothstep(c-.30,c+.22,dot(bn,d)); }
float shade(vec3 p, vec3 d){ float t=.050, k=1.; vec3 s=1./(uManHi-uManLo); for(int i=0;i<18;i++){ vec3 q=(p+d*t-uManLo)*s; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) break; float h=textureLod(uMan,q,0.).a*.30-.03; k=min(k,.62+4.2*h/t); if(k<0.) break; t+=clamp(h*.8,.014,.09); } k=clamp(k,0.,1.); return k*k*(3.-2.*k); }
vec3 bounceAO(float a, vec3 c){ vec3 x=2.0404*c-.3324, y=-4.7951*c+.6417, z=2.7552*c+.6903; return max(vec3(a),((a*x+y)*a+z)*a); }`;

const LIGHT = (hair) => /* glsl */`{
  vec3 cx=normalize(uCarV[0].xyz), cy=normalize(uCarV[1].xyz), cz=normalize(uCarV[2].xyz); vec3 bn=normalize(vVis.xyz*2.-1.), nc=vec3(dot(normal,cx),dot(normal,cy),dot(normal,cz)); float ao=clamp(vVis.a*1.12,0.,1.);
  vec3 bv=normalize(cx*bn.x+cy*bn.y+cz*bn.z), alb=diffuseColor.rgb*(1.-metalnessFactor), vv=normalize(vViewPosition); float nv=saturate(dot(normal,vv));
  float skin=${hair ? '0.' : 'texture2D(roughnessMap,vRoughnessMapUv).r'}, cloth=(1.-skin)*(1.-metalnessFactor);
  vec4 q=texture2D(uStrip,vec2(waveS(vCar),1./6.)); vec3 kS=q.rgb, aS=texture2D(uStrip,vec2(waveS(vCar),.5)).rgb;
  // рассеянный свет окружения приходит только с открытой стороны
  vec3 irr=getIBLIrradiance(normalize(mix(normal,bv,.45)))*RECIPROCAL_PI; vec3 aoc=bounceAO(ao,alb);
  reflectedLight.indirectDiffuse=alb*irr*aoc*uFill;
  // отсвет хромированной крыши и капота, слегка в цвет волны
  reflectedLight.indirectDiffuse+=alb*vEx.a*(kS*.26+aS*.30)*(.55+.45*max(-nc.y,0.))*uFill;
  // Земля сзади-сверху: холодный мягкий контур
  { vec3 E=normalize((viewMatrix*vec4(uEarth.xyz,0.)).xyz); float w=saturate(dot(normal,E)*.62+.38); vec3 Ec=vec3(dot(E,cx),dot(E,cy),dot(E,cz)); reflectedLight.indirectDiffuse+=alb*vec3(.16,.40,1.)*w*w*uSkyE.x*cone(bn,ao,Ec); reflectedLight.indirectSpecular+=vec3(.10,.26,.62)*pow(1.-nv,3.)*w*uSkyE.y*cone(bn,ao,Ec); }
  float so=saturate(pow(nv+ao,exp2(-8.*material.roughness-1.))-1.+ao);
  reflectedLight.directDiffuse=vec3(0.); reflectedLight.directSpecular=vec3(0.);
  #if NUM_DIR_LIGHTS > 0
  for(int i=0;i<NUM_DIR_LIGHTS;i++){ vec3 L=directionalLights[i].direction, Lc=vec3(dot(L,cx),dot(L,cy),dot(L,cz)), col=directionalLights[i].color; float raw=dot(normal,L); if(raw<-.45||col.r+col.g+col.b<.001) continue;
    float vis=cone(bn,ao,Lc); if(i==0&&vis>.01) vis=min(vis*1.15,shade(vRest,normalize(vSunR))); vec3 li=col*vis; float nl=saturate(raw);
    // кожа: свет чуть заходит за границу тени и краснеет
    vec3 w=vec3(.34,.13,.07)*skin; vec3 dif=max(vec3(0.),(vec3(raw)+w)/(1.+w)); reflectedLight.directDiffuse+=li*alb*RECIPROCAL_PI*mix(vec3(nl),dif,skin);
    ${hair ? `vec3 T=normalize(cx*(vEx.x*2.-1.)+cy*(vEx.y*2.-1.)+cz*(vEx.z*2.-1.)), H=normalize(L+vv); float st=texture2D(roughnessMap,vRoughnessMapUv).g-.57; vec3 T1=normalize(T+normal*(-.10+st*1.1)), T2=normalize(T+normal*(.12+st*1.4)); float a1=dot(T1,H), a2=dot(T2,H), dl=smoothstep(-1.,0.,a1); reflectedLight.directSpecular+=li*saturate(raw*.7+.3)*dl*(vec3(.075)*pow(max(0.,1.-a1*a1),55.)+alb*1.1*pow(max(0.,1.-a2*a2),12.))*.55;`
    : `vec3 H=normalize(L+vv); reflectedLight.directSpecular+=li*nl*BRDF_GGX(L,vv,normal,material)*mix(1.,.8,cloth);`}
  }
  #endif
  // ворс ткани ловит свет на краях
  reflectedLight.indirectDiffuse+=cloth*irr*pow(1.-nv,3.)*.15*(.35+.65*ao)*uFill;
}`;

// кости считаются в пространстве машины; вершины, свет на них и направление прядей поворачиваются вместе
const MOVE = 'attribute vec4 _vis, _ex, _skw, _ski; varying vec4 vVis, vEx; varying vec3 vRest, vSunR; uniform mat4 uBone[10]; uniform vec4 uPos, uSunC; uniform float uLife, uBreath;\n';
function moving(s, k, kind) {
  k.vpars = MOVE;
  s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'mat4 mB=uBone[int(_ski.x+.5)]*_skw.x+uBone[int(_ski.y+.5)]*_skw.y+uBone[int(_ski.z+.5)]*_skw.z+uBone[int(_ski.w+.5)]*_skw.w; mat3 mR=mat3(mB); vec3 objectNormal=normalize(mR*normal);')
    .replace('#include <begin_vertex>', `vec3 pR=uPos.xyz+uPos.w*position, pM=(mB*vec4(pR,1.)).xyz;
      ${kind === 'Hair' ? 'float tip=dot(_skw,vec4(greaterThan(_ski,vec4(8.5)))); pM+=tip*tip*uLife*vec3(sin(uBreath*1.7+pR.y*17.+pR.z*9.)*.0045+sin(uBreath*2.9+pR.x*31.)*.0016,sin(uBreath*2.3+pR.x*19.+pR.z*13.)*.0018,sin(uBreath*1.3+pR.y*13.-pR.x*11.)*.0050+sin(uBreath*3.1+pR.y*37.)*.0014);' : ''}
      ${kind === 'Body' ? 'pM+=objectNormal*max(0.,_ex.x*2.-1.)*uLife*.0032*sin(uBreath*1.45);' : ''}
      vec3 transformed=(pM-uPos.xyz)/uPos.w;`);
  k.vert = 'vVis=vec4(mR*(_vis.xyz*2.-1.)*.5+.5,_vis.w); vEx=vec4(mR*(_ex.xyz*2.-1.)*.5+.5,_ex.w); vRest=pR+normal*.014; vSunR=transpose(mR)*uSunC.xyz;';
}

export async function loadMan(renderer, onProgress) {
  const [gl] = await Promise.all([new GLTFLoader().loadAsync('media/man.glb', (e) => onProgress?.('man', e.loaded)), volume()]); const an = renderer.capabilities.getMaxAnisotropy(), info = gl.parser.json.extras, rig = createRig(info.joints);
  const U = { uFill: { value: 1 }, uSkyE: { value: new THREE.Vector3(.55, .5, 0) }, uBone: { value: rig.bones }, uPos: { value: new THREE.Vector4(...info.q) }, uLife: { value: 0 }, uBreath: { value: 0 } }, mats = {};
  const lit = (kind) => (s, k) => { const hair = kind === 'Hair';
    Object.assign(s.uniforms, figure, U); k.volume = true; moving(s, k, kind); k.ao = 'vVis.a*1.12'; k.pars = 'uniform float uFill;' + PARS(hair); k.light = LIGHT(hair);
  };
  const std = (o) => new THREE.MeshStandardMaterial({ metalness: 1, roughness: 1, ...o });
  gl.scene.traverse((o) => {
    if (!o.isMesh) return; const n = o.material.name, m = o.material; o.frustumCulled = false;
    if (n === 'Body' || n === 'Hair') { for (const t of [m.map, m.normalMap, m.roughnessMap]) t.anisotropy = an;
      o.material = chromed(std({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, side: n === 'Hair' ? THREE.DoubleSide : THREE.FrontSide }), 'man' + n, lit(n), true); }
    // оправа — полированный хром
    else if (n === 'Glasses') o.material = chromed(std({ color: 0xf4f6fa, roughness: .055 }), 'manFrame', (s, k) => { Object.assign(s.uniforms, U, { uSunC: figure.uSunC }); moving(s, k, n); k.pars = 'varying vec4 vVis;'; k.ao = '.45+.62*vVis.a'; k.out = 'outgoingLight=pow(max(outgoingLight,vec3(0.))*1.12,vec3(1.55))*1.05+vec3(.012,.014,.018);'; }, true);
    // линзы — тёмное зеркало: в них видны софтбоксы, солнце и Земля
    else { o.material = chromed(std({ color: 0x7d8694, roughness: .025, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'manLens', (s, k) => { Object.assign(s.uniforms, U, { uSunC: figure.uSunC }); moving(s, k, n); k.ao = '1.'; k.out = `{ vec3 rv=reflect(-normalize(vViewPosition),normal); float s=fract((rv.x*.80+rv.y*.42)/1.05+.18), w=min(.08,fwidth(rv.x)*1.2)+.004; if(w>.079) w=.05;
      vec3 env=pow(max(outgoingLight,vec3(0.))*1.25,vec3(2.1))*.75; float sky=smoothstep(-.95,.35,rv.y);
      vec3 tint=mix(vec3(.015,.060,.190),vec3(.004,.006,.012),smoothstep(-.95,-.15,rv.y))+vec3(.16,.40,.85)*exp(-pow((rv.y+.62)/.055,2.))*.8;
      float band=smoothstep(.30-w,.30+w,s)*(1.-smoothstep(.47-w,.47+w,s))+.55*smoothstep(.53-w,.53+w,s)*(1.-smoothstep(.575-w,.575+w,s));
      outgoingLight=tint+env+vec3(.93,.97,1.05)*band*(.18+.66*sky); }
float gf=pow(1.-saturate(abs(dot(normalize(vViewPosition),normal))),4.), gl=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)); diffuseColor.a=clamp(.90+gf*.1+smoothstep(.1,.8,gl)*.1,0.,1.);`; }, true); o.renderOrder = 6; }
    mats[n] = o.material;
  });
  // вспышка на линзе: загорается, когда при повороте головы стекло ловит солнце прямо в камеру
  const lens = gl.scene.getObjectByName('Lens'), pos = lens.geometry.attributes.position, spot = new THREE.Vector3(-9, 0, 0), p = new THREE.Vector3();
  for (let i = 0, best = -1e9; i < pos.count; i++) { p.fromBufferAttribute(pos, i); const s = -p.z * 1.6 + p.y + p.x * .4; if (s > best) { best = s; spot.copy(p); } } spot.multiplyScalar(info.q[3]).add(p.set(info.q[0], info.q[1], info.q[2]));
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; { const g = cv.getContext('2d'), im = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const u = Math.abs(x - 63.5) / 64, v = Math.abs(y - 63.5) / 64, r = Math.hypot(u, v), fade = Math.max(0, 1 - r) ** 1.5, a = Math.min(1, (.0035 / (u * v + .0035)) * fade * 1.1 + Math.exp(-r * r * 60)), o = (y * 128 + x) * 4; im.data[o] = 235; im.data[o + 1] = 243; im.data[o + 2] = 255; im.data[o + 3] = a * 255; } g.putImageData(im, 0, 0); }
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 })); flash.renderOrder = 9; flash.visible = false; gl.scene.add(flash);
  const eye = new THREE.Vector3(), f = new THREE.Vector3(), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  function glare(cam) {
    eye.copy(cam.position).applyMatrix4(shared.uCarInv.value).sub(spot).normalize(); f.set(.857, 0, -.515).transformDirection(rig.bones[2]); const sun = figure.uSunC.value, ae = Math.atan2(-eye.z, eye.x), as = Math.atan2(-sun.z, sun.x), half = ae + wrap(as - ae) / 2, off = wrap(Math.atan2(-f.z, f.x) - half);
    const g = Math.exp(-((off / .055) ** 2)) * Math.min(1, Math.max(0, (f.dot(eye) - .35) * 3)) * Math.min(1, sun.w * 1.3); flash.visible = g > .01; if (!flash.visible) return; flash.position.copy(spot).applyMatrix4(rig.bones[2]).addScaledVector(eye, .02); flash.scale.setScalar(.10 + .16 * g); flash.material.opacity = g; flash.material.rotation = off * 3 + .2;
  }
  const man = gl.scene; man.name = 'man';
  return { man, mats, U, rig, glare, update(t, dt, live, cam) { if (!live) return; rig.update(t, dt); glare(cam); U.uLife.value = 1; U.uBreath.value = t; } };
}
