import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { chromed } from './chrome.js';

const C = (h) => new THREE.Color(h), M = (o) => new THREE.MeshStandardMaterial(o), D = THREE.DoubleSide;

// Стекло: прозрачное там, где смотришь прямо, и зеркальное на скользящем угле и в бликах. Вплотную к камере растворяется.
const glassy = (base) => (s, k) => {
  k.out = `float gf=pow(1.-saturate(abs(dot(normalize(vViewPosition),normal))),4.), gl=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
    diffuseColor.a=clamp(${base.toFixed(2)}*opacity+gf*.55*opacity+smoothstep(.25,2.2,gl)*.85*opacity,0.,1.)*smoothstep(.12,.75,length(vViewPosition));`;
};

// Рельеф хранится в 11 битах (две картинки: старшие и младшие), видеокарта собирает его в 10-битную текстуру. В 8 битах хром показывал бы полосы.
export function unpack(renderer, hi, lo) {
  for (const t of [hi, lo]) { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; }
  const w = hi.image.width, h = hi.image.height, ten = !!renderer.extensions.get('EXT_color_buffer_float');
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: renderer.capabilities.getMaxAnisotropy(), ...(ten ? { type: 'UNSIGNED_INT_2_10_10_10_REV', internalFormat: 'RGB10_A2' } : {}) });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { hi: { value: hi }, lo: { value: lo } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D hi,lo; void main(){ vec3 a=texture2D(hi,vUv).rgb*255., b=texture2D(lo,vUv).rgb*255.; gl_FragColor=vec4((a.rg*8.+floor(b.rg/32.+.5))/2047.,a.b/255.,1.); }' })); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad); renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.setRenderTarget(null); quad.geometry.dispose(); quad.material.dispose(); hi.dispose(); lo.dispose(); return rt.texture;
}

// Нео-трайбл: рельеф вытеснен из кузова. Борта берут рисунок сбоку, капот, крыша и багажник — сверху.
const tribal = (side, top, ao) => (s, k) => {
  s.uniforms.tSide = { value: side }; s.uniforms.tTop = { value: top }; s.uniforms.tAO = { value: ao };
  k.vpars = 'varying vec2 vLM;\n'; k.vert = 'vLM=uv;'; k.ao = 'texture2D(tAO,vLM).r';
  k.pars = 'uniform sampler2D tSide,tTop,tAO; varying vec2 vLM;';
  k.normal = `{
    vec3 cx=normalize(uCarV[0].xyz), cy=normalize(uCarV[1].xyz), cz=normalize(uCarV[2].xyz); vec3 nc=vec3(dot(normal,cx),dot(normal,cy),dot(normal,cz));
    float ws=smoothstep(.42,.62,abs(nc.z)), wt=(1.-ws)*smoothstep(.45,.65,abs(nc.y))*step(.03,vCar.y); float u=(vCar.x+2.0711)/4.125;
    vec3 t=vec3(.50024,.50024,0.); vec3 B=vec3(0.);
    vec2 us=vec2(u,(.6746-vCar.y)/1.0742), ut=vec2(u,vCar.z/.709), sx=dFdx(us), sy=dFdy(us), tx=dFdx(ut), ty=dFdy(ut); float sg=vCar.z<0.?-1.:1.;   // производные считаем до ветвления, иначе видеодрайвер берёт рисунок без сглаживания
    if(ws>.01){ t=textureGrad(tSide,us,sx,sy).rgb; B=-cy; } else if(wt>.01){ t=textureGrad(tTop,ut*vec2(1.,sg),tx*vec2(1.,sg),ty*vec2(1.,sg)).rgb; B=cz*sg; }
    float w=max(ws,wt), al=clamp(t.b*2.-1.,0.,1.)*w, ring=(t.b<.5?t.b*2.:2.-t.b*2.)*w; float nv=abs(dot(normal,normalize(vViewPosition))), lay=wt*(1.-smoothstep(.06,.42,nv)); vec2 q=(t.rg-.50024)*1.6*w*(1.-.70*lay); vec3 X=cx-normal*dot(normal,cx), Y=B-normal*dot(normal,B);
    normal=normalize(normal*sqrt(max(.05,1.-dot(q,q)))+X*q.x+Y*q.y);
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.93*ring),vec3(1.),al); roughnessFactor=mix(roughnessFactor,mix(.04,.20,lay),al); vec3 dn=fwidth(normal); roughnessFactor=min(.5,sqrt(roughnessFactor*roughnessFactor+min(.10,dot(dn,dn)*.20)));
  }`;
};
const atlas = (ao) => (s, k) => { s.uniforms.tAO = { value: ao }; k.vpars = 'varying vec2 vLM;\n'; k.vert = 'vLM=uv;'; k.ao = 'texture2D(tAO,vLM).r'; k.pars = 'uniform sampler2D tAO; varying vec2 vLM;'; };

// Задний фонарь: рифлёное стекло, за ним на глубине лампы, отражатель и перегородки. Каждая призма показывает свой кусочек лампы, поэтому узор живёт при повороте.
const tailGlass = (s, k) => {
  k.pars = `vec3 tE; float tEdge;
    float lampR(vec2 q, vec2 b, float R){ float r=length(q-b); return 5.*exp(-r*r*7000.)+1.5*exp(-r*r*420.*R)+.17+.10*(.5+.5*cos(r*520.))*exp(-r*r*150.); }
    vec3 lamp(vec2 q, float sec, float lo){                                                                  // q — точка на отражателе, sec: 0 белая, 1 красная, 2 оранжевая
      if(sec<.5) return vec3(.80,.88,1.)*(.12+.16*lampR(q,vec2(.050,.095),2.2)); if(sec>1.5) return vec3(1.,.27,.008)*(.10+.34*lampR(q,vec2(.312,.083),2.));
      return vec3(1.,.012,.016)*(.10+.62*lampR(q,vec2(.185,.100),1.))*(1.-.45*lo)+vec3(1.,.28,.16)*.32*exp(-dot(q-vec2(.185,.100),q-vec2(.185,.100))*5200.); }`;
  k.normal = `{ vec3 cx=normalize(uCarV[0].xyz), cy=normalize(uCarV[1].xyz), cz=normalize(uCarV[2].xyz), vv=normalize(vViewPosition); float sz=sign(vCar.z); vec2 p=vec2(abs(vCar.z)-.318,vCar.y+.080);
      vec3 d=refract(-vec3(dot(vv,cx),dot(vv,cy),dot(vv,cz)),normalize(vec3(-1.,dot(normal,cy)*.6,dot(normal,cz)*.6)),.69); vec2 dp=vec2(d.z*sz,d.y)/max(d.x,.30);
      float sec=p.x<.094?0.:p.x>.266?2.:1., lo=sec<1.5?1.-smoothstep(.0495,.0505,p.y):0.;                                            // нижняя полоса: катафот из уголков
      float wall=min(min(abs(p.x-.094),abs(p.x-.266)),lo>.5||sec<1.5?abs(p.y-.050):1.), rim=min(min(p.x+.001,.3615-p.x),min(p.y,.166-p.y)); tEdge=smoothstep(.0008,.0022,wall)*smoothstep(.0012,.0034,rim);
      vec2 cs=mix(vec2(.0072),vec2(.0125),lo), g=(p+dp*.0035)/cs, id=floor(g), f=fract(g)-.5; float far=smoothstep(.22,.62,max(fwidth(g.x),fwidth(g.y)));
      vec2 base=(id+.5)*cs+dp*.040, q=base-f*cs*(1.-far)*7.0; vec3 e;
      if(lo>.5){ float a=atan(f.y,f.x)*.95493, h=fract(sin(dot(id+floor(a+3.)*.37,vec2(12.98,78.23)))*43758.5), tri=abs(fract(a)-.5); e=lamp(base+f*cs,sec,1.)*mix(.55+.9*h*smoothstep(.0,.35,.5-tri)+.55*smoothstep(.40,.5,tri),1.,far); }
      else { e=lamp(q,sec,0.); vec2 af=abs(f); float edge=1.-smoothstep(.36,.5,max(af.x,af.y)); e*=mix(.42+.75*edge,.92,far); }
      vec2 sw=p+dp*.018; float ss=sw.x<.094?0.:sw.x>.266?2.:1.; if(ss!=sec) e*=.45;                                                       // сквозь стекло видна перегородка
      tE=e*tEdge; vec3 tint=sec<.5?vec3(.42,.46,.52):sec>1.5?vec3(.50,.15,.008):vec3(.26,.003,.006); diffuseColor.rgb=mix(vec3(.004),tint*.55,tEdge);
      normal=normalize(normal+(cz*sz*f.x+cy*f.y)*.34*(1.-far)*tEdge); roughnessFactor=mix(.45,.07,tEdge); }`;
  k.out = 'outgoingLight+=tE*1.05;';
};

export async function loadCar(url, onProgress, renderer) {
  const gl = new GLTFLoader(), tl = new THREE.TextureLoader();
  const [gltf, cab, tAO, tSky, tLed, sH, sL, tH, tL] = await Promise.all([gl.loadAsync(url, (e) => onProgress?.('car', e.loaded)), gl.loadAsync('media/cabin.glb', (e) => onProgress?.('cabin', e.loaded)), ...['car_ao.webp', 'cabin_sky.webp', 'cabin_led.webp', 'tribal_side.webp', 'tribal_side_f.webp', 'tribal_top.webp', 'tribal_top_f.webp'].map((f) => tl.loadAsync('media/tex/' + f))]);
  const aniso = renderer.capabilities.getMaxAnisotropy(); for (const t of [tAO, tSky, tLed]) { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; }
  const tSide = unpack(renderer, sH, sL), tTop = unpack(renderer, tH, tL);
  const root = gltf.scene, parts = {}, tex = {};
  root.traverse((o) => { if (o.isMesh && o.material.map) { tex[o.material.name] = o.material.map; o.material.map.anisotropy = aniso; }
    const g = o.isMesh && o.geometry, c = g?.attributes.color; if (c) { const a = new Uint8Array(c.count); for (let i = 0; i < c.count; i++) a[i] = 255 * (1 - c.getX(i)); g.setAttribute('occ', new THREE.BufferAttribute(a, 1, true)); g.deleteAttribute('color'); } });

  const body = chromed(M({ color: C(0xc9ced8), metalness: 1, roughness: .045, side: D }), 'body', tribal(tSide, tTop, tAO));
  const chrome = chromed(M({ color: C(0xf4f6fa), metalness: 1, roughness: .035, side: D }));
  const satin = chromed(M({ color: C(0xe2e6ee), metalness: 1, roughness: .16, side: D }));
  const calm = (o, key) => chromed(M({ side: D, ...o }), key, undefined, true);                                       // колёса не перекрашиваются
  const wheel = calm({ color: C(0xf0f3f8), metalness: 1, roughness: .07 }), wheelDark = calm({ color: C(0x23262c), metalness: 1, roughness: .2 }), brake = calm({ color: C(0x9aa0aa), metalness: 1, roughness: .28 });
  const dark = chromed(M({ color: C(0x23262c), metalness: 1, roughness: .13, side: D }));
  const black = chromed(M({ color: C(0x08090b), metalness: .2, roughness: .42, side: D }));
  const steer = chromed(M({ color: C(0x16171b), metalness: .1, roughness: .38, side: D }));
  const rubber = (map) => calm({ color: C(0x6a6c72), map, metalness: 0, roughness: .62 });
  const flat = atlas(tAO), blackA = chromed(M({ color: C(0x08090b), metalness: .2, roughness: .42, side: D }), 'atlas', flat), chromeA = chromed(M({ color: C(0xf4f6fa), metalness: 1, roughness: .035, side: D }), 'atlas', flat), darkA = chromed(M({ color: C(0x23262c), metalness: 1, roughness: .13, side: D }), 'atlas', flat);
  const glass = chromed(M({ color: C(0x0a0c10), metalness: .9, roughness: .02, transparent: true, side: D, depthWrite: false }), 'glass20', glassy(.20));
  const lens = chromed(M({ color: C(0x9aa2b0), metalness: .8, roughness: .04, transparent: true, opacity: .8, side: D, depthWrite: false }), 'glass08', glassy(.08));
  const head = chromed(M({ color: C(0xffffff), emissive: C(0xeaf1ff), emissiveIntensity: 1.6, roughness: .4 }));
  const turn = chromed(M({ color: C(0xffa53a), emissive: C(0xff7a10), emissiveIntensity: .7, metalness: .3, roughness: .12, side: D }));
  const badge = chromed(M({ map: tex.Logo_Lock, metalness: 1, roughness: .12, side: D }));
  const rad = chromed(M({ map: tex.Radiator, metalness: .9, roughness: .2, side: D }));
  const lit = chromed(M({ color: C(0xffffff), metalness: 1, roughness: .1, emissive: C(0x000000), side: D }), 'lit', (s, k) => {   // отражатель: горячее пятно лампы и вертикальные рёбра стекла
    k.out = `{ vec2 d=vec2(abs(vCar.z)-.520,(vCar.y+.034)*1.25); float r2=dot(d,d), g=vCar.z/.0118, aa=1.-smoothstep(.35,.9,fwidth(g)), rib=mix(1.,.72+.5*smoothstep(.5,.05,abs(fract(g)-.5)),aa);
      outgoingLight=outgoingLight*.30*rib+vec3(.90,.95,1.08)*(.16+.55*exp(-r2*190.)+2.2*exp(-r2*1500.))*rib; }`;
  });

  const tail = chromed(M({ color: C(0xffffff), metalness: 0, roughness: .07, side: D }), 'tail', tailGlass);

  const byMat = {
    Body: body, Body2: body, Grill: chrome, Mirror: dark, Bottom: blackA, Bumper_1: chromeA, Bumper_2: darkA, Glass: glass,
    F_Glass: lens, F_Glass_2: lens, F_Reflector: lit, Plastic: dark, F_Lights: head, F_Turn_S: turn, Rear_Glass: tail,
    Rear_Reflector: satin, Rear_Ligts: black, Rep_Signal_2: turn, Glass_2: chrome, Radiator: rad, Material_039: steer, Black_Mat: black,
    Logo_Lock: badge, Brakes: brake, Lock: wheel, Brakes_2: brake, Brakes_details: wheelDark, INTERIOR_1: black, Door_Plating: black, Disc: wheel, Disc_details: wheelDark,
  };
  const drop = [];
  root.traverse((o) => {
    if (!o.isMesh) return; const src = o.material.name;
    if (/^INTERIOR/.test(o.name) || /^INTERIOR/.test(o.parent?.name || '')) { drop.push(o); return; }
    const m0 = o.name === 'Body_0__Mirror' ? darkA : /^Mirror_6__Mirror/.test(o.name) ? chrome : null;      // зеркала хромовые, а не чёрные
    o.material = m0 || byMat[src] || (src.startsWith('KAMA') ? (byMat[src] = rubber(tex[src])) : black);
    if (o.material.transparent) o.renderOrder = 5; parts[o.name] = o;
  });
  drop.forEach((o) => { o.geometry.dispose(); o.removeFromParent(); });

  // --- салон: свет запечён двумя слоями. Дневной и потолочный остаются нейтральными, в цвет категории красится только подсветка
  const inside = { uIn: { value: 0 } }, NODIR = 'reflectedLight.directDiffuse=vec3(0.); reflectedLight.directSpecular=vec3(0.);';
  const cloth = (key, o, code = '', out = '') => chromed(M({ metalness: 0, side: D, ...o }), 'cab_' + key, (s, k) => {
    Object.assign(s.uniforms, inside, { tSkyL: { value: tSky }, tLedL: { value: tLed }, tSide: { value: tSide } });
    k.vpars = 'varying vec2 vLM;\n'; k.vert = 'vLM=uv;'; k.earth = '0.';
    k.pars = `varying vec2 vLM; uniform sampler2D tSkyL,tLedL,tSide; uniform float uIn; float lS,lL,stitch; vec3 extra;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      vec2 quilt(vec2 p, float per, out float seam, out float along){ vec2 r=vec2(p.x+p.y,p.x-p.y)*.7071/per, f=fract(r)-.5, a=abs(f)*2.; vec2 g=sign(f)*pow(a,vec2(4.)); seam=min(1.-a.x,1.-a.y)*per*.5; along=a.x>a.y?r.y:r.x; return vec2(g.x+g.y,g.x-g.y)*.7071; }
      void plane(vec3 nc, vec3 cx, vec3 cy, vec3 cz, out vec2 p, out vec3 U, out vec3 W){ vec3 a=abs(nc); if(a.x>a.y&&a.x>a.z){ p=vCar.zy; U=cz; W=cy; } else if(a.y>a.z){ p=vCar.xz; U=cx; W=cz; } else { p=vCar.xy; U=cx; W=cy; } }`;
    k.normal = `lS=pow(texture2D(tSkyL,vLM).r,2.)*4.; lL=pow(texture2D(tLedL,vLM).r,2.)*4.; stitch=0.; extra=vec3(0.);
      { vec3 cx=normalize(uCarV[0].xyz), cy=normalize(uCarV[1].xyz), cz=normalize(uCarV[2].xyz); vec3 nc=vec3(dot(normal,cx),dot(normal,cy),dot(normal,cz)); ${code} }`;
    k.light = `${NODIR} { vec3 lm=lS*mix(vec3(.93,.96,1.),uKey,.30)*mix(.62,.80,uIn)+lL*(uAcc*.90+uKey*.10)*mix(.30,.85,uIn); reflectedLight.indirectDiffuse=diffuseColor.rgb*lm; float oc=clamp(lS*.9+lL*.35,.0,1.); reflectedLight.indirectSpecular*=oc; }`;
    k.out = `outgoingLight+=stitch*(uAcc*.8+uKey*.2)*(.04+.45*lL+.35*lS)+extra; ${out}`;
  });
  const grain = 'vec3 gp=vCar*420.; float ga=1.-smoothstep(.3,1.2,fwidth(gp.x)+fwidth(gp.y)+fwidth(gp.z)); normal=normalize(normal+(cx*sin(gp.x+sin(gp.y*1.3)*2.)+cy*sin(gp.y*1.1+sin(gp.z)*2.)+cz*sin(gp.z*.9+sin(gp.x*1.2)*2.))*.05*ga);';
  const FAR = 'float far=1.-smoothstep(.0008,.0032,fwidth(p.x)+fwidth(p.y));', PL = 'vec2 p; vec3 U,W; plane(nc,cx,cy,cz,p,U,W);';
  // ромб с двойной строчкой и перфорацией внутри
  const diamond = (per) => `{ ${PL} float sm,al; vec2 g=quilt(p,${per},sm,al); ${FAR} normal=normalize(normal-(U*g.x+W*g.y)*.60*far); diffuseColor.rgb*=mix(1.,smoothstep(.0,.007,sm)*.70+.30,far);
    vec2 h=p/.0046, hf=fract(h+vec2(.5*mod(floor(h.y),2.),0.))-.5; float near=1.-smoothstep(.0004,.0015,fwidth(p.x)+fwidth(p.y)); diffuseColor.rgb*=1.-.72*(1.-smoothstep(.16,.24,length(hf)))*near*smoothstep(.0055,.0075,sm);
    stitch=(1.-smoothstep(.0006,.0014,abs(sm-.0026)))*step(.38,fract(al*6.))*far*far*.8; }`;
  // карбон: саржевое плетение, блик бежит по нитям
  const carbon = `{ ${PL} vec2 g=p/.0046, f=fract(g)-.5; float t=mod(floor(g.x)-floor(g.y),4.); float up=step(t,1.5); ${FAR} vec3 T=mix(U*f.x,W*f.y,up); normal=normalize(normal+T*.55*far); diffuseColor.rgb*=mix(.7,mix(.40,1.05,up)*(1.-.5*pow(max(abs(f.x),abs(f.y))*2.,6.)),far); }`;
  const lacquer = `{ float m=smoothstep(.332,.340,vCar.z)*(1.-smoothstep(.566,.574,vCar.z))*step(.45,-nc.x)*step(.13,vCar.y); vec2 uv2=vec2(.535+(vCar.z-.332)*.735,.715+(.171-vCar.y)*2.80), sx=dFdx(uv2), sy=dFdy(uv2);
    if(m>.01){ vec3 t=textureGrad(tSide,uv2,sx,sy).rgb; float al=clamp(t.b*2.-1.,0.,1.)*m, rg=(t.b<.5?t.b*2.:2.-t.b*2.)*m; vec2 q=(t.rg-.50024)*1.6*m; normal=normalize(normal*sqrt(max(.05,1.-dot(q,q)))+cz*q.x-cy*q.y); metalnessFactor=mix(metalnessFactor,1.,al); diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.8*rg),vec3(.92),al); } }`;
  const mesh = `{ ${PL} vec2 h=p/.0040, hf=fract(h+vec2(.5*mod(floor(h.y),2.),0.))-.5; ${FAR} diffuseColor.rgb*=mix(.7,.25+.9*smoothstep(.20,.34,length(hf)),far); }`;
  const starry = `if(abs(nc.y)>.5&&vCar.y>.46){ for(int i=0;i<2;i++){ float sc=i==0?.030:.052; vec2 g=vCar.xz/sc+float(i)*7.3, id=floor(g), o=vec2(h21(id),h21(id+3.7))*.7+.15; float h=h21(id+9.1), d=length(fract(g)-o)*sc, r=(i==0?.0007:.0013)*(.5+3.*(h-.66)*(h-.66)*8.), px=length(vec2(fwidth(vCar.x),fwidth(vCar.z)))*.7, R=max(r,px);
    extra+=mix(vec3(1.,.97,.92),uAcc*.7+uKey*.5,step(.6,h))*(1.-smoothstep(R*.5,R*1.5,d))*min(1.,r*r/(R*R)*3.)*step(i==0?.66:.74,h)*(.65+.35*sin(uTime*(.5+h*1.7)+h*40.))*1.6; } }`;
  // мягкий чёрный пластик щитка и экрана: без запечённого света
  const cowl = chromed(M({ color: C(0x1d1f24), metalness: 0, roughness: .42, side: D }), 'cowl', (s, k) => {
    Object.assign(s.uniforms, inside); k.earth = '0.'; k.pars = 'uniform float uIn; float up,fw;';
    k.normal = `{ vec3 cx=normalize(uCarV[0].xyz), cy=normalize(uCarV[1].xyz), cz=normalize(uCarV[2].xyz); up=dot(normal,cy); fw=dot(normal,cx); ${grain} }`;
    k.light = NODIR + 'reflectedLight.indirectDiffuse=diffuseColor.rgb*(mix(vec3(.95),uKey,.4)*(.16+.42*max(up,0.))+uAcc*(.06+.26*max(-up,0.)+.08*max(-fw,0.))*mix(.4,1.,uIn)); reflectedLight.indirectSpecular*=.5;';
  });
  const cabChrome = chromed(M({ color: C(0xf0f3f8), metalness: 1, roughness: .10, side: D }), 'cab_chrome', (s, k) => { k.earth = '.15'; k.light = NODIR; });
  const cabMat = {
    c_leather: cloth('leather', { color: C(0x1c1e23), roughness: .42 }, grain),
    c_quilt: cloth('quilt', { color: C(0x2a2c33), roughness: .42 }, diamond('.052')),
    c_light: cloth('light', { color: C(0x9ea3ad), roughness: .46 }, grain),
    c_quiltl: cloth('quiltl', { color: C(0x979ca6), roughness: .44 }, diamond('.052')),
    c_shell: cloth('shell', { color: C(0x5a606b), roughness: .13, metalness: .9 }, carbon),
    c_suede: cloth('suede', { color: C(0x26282e), roughness: .95 }, starry),
    c_carpet: cloth('carpet', { color: C(0x15161a), roughness: 1 }),
    c_door: cloth('door', { color: C(0x24262c), roughness: .5 }, grain),
    c_inlay: cloth('inlay', { color: C(0x0b0c0f), roughness: .06, metalness: .35 }, lacquer),
    c_grille: cloth('grille', { color: C(0x202329), roughness: .5, metalness: .4 }, mesh),
    c_led: chromed(M({ color: C(0x000000), roughness: 1 }), 'cab_led', (s, k) => { Object.assign(s.uniforms, inside); k.earth = '0.'; k.light = NODIR; k.pars = 'uniform float uIn;'; k.out = 'outgoingLight=(uAcc*1.35+uKey*.40)*mix(.55,1.30,uIn);'; }),
    c_chrome: cabChrome,
  };
  cab.scene.traverse((o) => { if (o.isMesh) { o.material = cabMat[o.material.name.replace(/\.\d+$/, '')] || black; parts[o.name] = o; } });
  root.add(cab.scene);

  const car = new THREE.Group(); root.position.y = -.70; car.add(root);      // центр кузова в нуле, крутить удобно вокруг него

  // Свет фар: ореол виден только с той стороны, куда светит лампа
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.10, 'rgba(225,235,255,.50)'); gr.addColorStop(.36, 'rgba(170,195,255,.12)'); gr.addColorStop(1, 'rgba(120,150,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const cl = document.createElement('canvas'); cl.width = 512; cl.height = 32; const l = cl.getContext('2d'); for (let y = 0; y < 32; y++) { const a = Math.exp(-(((y - 15.5) / 3.2) ** 2)); const q = l.createLinearGradient(0, 0, 512, 0); q.addColorStop(0, 'rgba(120,170,255,0)'); q.addColorStop(.42, `rgba(170,205,255,${a * .35})`); q.addColorStop(.5, `rgba(255,255,255,${a})`); q.addColorStop(.58, `rgba(170,205,255,${a * .35})`); q.addColorStop(1, 'rgba(120,170,255,0)'); l.fillStyle = q; l.fillRect(0, y, 512, 1); }
  const halo = new THREE.CanvasTexture(cv), line = new THREE.CanvasTexture(cl), glows = [];
  const add = (map, x, y, z, w, h, col, d, k) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.position.set(x, y, z); m.scale.set(w, h, 1); m.renderOrder = 8; m.userData = { d, k }; car.add(m); glows.push(m); };
  for (const z of [.54, -.54]) { add(halo, 2.08, -.035, z, 1.15, 1.05, 0xdfe9ff, 1, .85); add(line, 2.10, -.035, z, 2.7, .05, 0xffffff, 1, .8); add(halo, -2.07, .004, z * .92, .62, .42, 0xff2014, -1, .42); }
  const wp = new THREE.Vector3(), ax = new THREE.Vector3();
  const lamps = (cam, k) => { for (const m of glows) { m.getWorldPosition(wp); ax.set(m.userData.d, 0, 0).transformDirection(car.matrixWorld); const f = Math.max(0, wp.subVectors(cam.position, wp).normalize().dot(ax)); m.material.opacity = k * Math.pow(f, 1.6) * m.userData.k; m.visible = m.material.opacity > .01; } };

  return { car, root, lamps, parts, inside, tex: { tSide, tTop }, mats: { body, chrome, satin, wheel, dark, black, steer, glass, lens, tail, cowl, cabChrome } };
}
