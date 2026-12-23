// Хром. Окружение запечено один раз: R = белый свет, G = акцентный, B = глубинный.
// Каналы красятся в шейдере по «ленте» цветов вдоль кузова, поэтому новый цвет идёт по машине волной,
// а космос вокруг не меняется.
import * as THREE from 'three';

const N = 128, half = THREE.DataUtils.toHalfFloat;
const now = new Float32Array(N * 9), from = new Float32Array(N * 9), to = new Float32Array(9), glint = new Float32Array(N);
const px = new Uint16Array(N * 3 * 4), tex = new THREE.DataTexture(px, N, 3, THREE.RGBAFormat, THREE.HalfFloatType);
tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;

export const shared = { uStrip: { value: tex }, uCarInv: { value: new THREE.Matrix4() }, uCarV: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uEarth: { value: new THREE.Vector4(0, -1, 0, .8) } };

// фигура на крыше: объём с цветом и расстоянием, в который заглядывают отражения
export const figure = { uMan: { value: null }, uManLo: { value: new THREE.Vector3(9, 9, 9) }, uManHi: { value: new THREE.Vector3(9.1, 9.1, 9.1) }, uManOn: { value: 0 }, uSunC: { value: new THREE.Vector4(0, 1, 0, 0) },
  // движение фигуры: сдвиги колен и щиколоток, поворот головы. Отражение в кузове двигается вместе с ней
  uManK: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uManA: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uManH: { value: new THREE.Matrix3() }, uManN: { value: new THREE.Vector3(0, 9, 0) } };

export const wave = {
  p: 1, dur: 1, live: false,
  jump(c) { to.set([...c.key, ...c.acc, ...c.deep]); for (let i = 0; i < N; i++) now.set(to, i * 9); this.p = 1; this.live = false; glint.fill(0); push(); },
  run(c, dur = 1.05) {
    const next = [...c.key, ...c.acc, ...c.deep]; if (next.every((v, i) => Math.abs(v - to[i]) < 1e-4)) return;
    from.set(now); to.set(next); this.p = 0; this.dur = dur; this.live = true;
  },
  update(dt) {
    if (!this.live) return; this.p = Math.min(1, this.p + dt / this.dur);
    const e = this.p < .5 ? 2 * this.p * this.p : 1 - Math.pow(-2 * this.p + 2, 2) / 2, w = .34, f = -.06 + e * (1.12 + w);
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1); let k = Math.min(1, Math.max(0, (f - s) / w)); k = k * k * (3 - 2 * k);
      for (let j = 0; j < 9; j++) now[i * 9 + j] = from[i * 9 + j] + (to[j] - from[i * 9 + j]) * k;
      const g = (f - s - .05) / .085; glint[i] = Math.exp(-g * g) * Math.min(1, (1 - this.p) * 6);
    }
    if (this.p >= 1) { this.live = false; glint.fill(0); for (let i = 0; i < N; i++) now.set(to, i * 9); }
    push();
  },
};
function push() { for (let r = 0; r < 3; r++) for (let i = 0; i < N; i++) { const o = (r * N + i) * 4, s = i * 9 + r * 3; px[o] = half(now[s]); px[o + 1] = half(now[s + 1]); px[o + 2] = half(now[s + 2]); px[o + 3] = r ? 15360 : half(glint[i]); } tex.needsUpdate = true; }

const chunk = THREE.ShaderChunk;
chunk.envmap_physical_pars_fragment = chunk.envmap_physical_pars_fragment.replaceAll('envMapColor.rgb * envMapIntensity', 'chromaMap(envMapColor.rgb) * envMapIntensity');

const PARS = /* glsl */`
varying vec3 vCar; varying float vOcc; uniform sampler2D uStrip; uniform mat4 uCarV; uniform float uTime; uniform vec4 uEarth;
vec3 uKey, uAcc, uDeep; float gGlint, gS, gAO;
vec3 chromaMap(vec3 c){ return c.r*uKey + c.g*uAcc + c.b*uDeep; }
float waveS(vec3 p){ return clamp(.5-p.x*.222+.045*sin(p.y*5.2+p.x*1.6)+.030*sin(p.z*4.1-p.y*3.),0.,1.); }
vec3 toView(vec3 v){ return (uCarV*vec4(v,0.)).xyz; }
// отсвет Земли: голубая кромка атмосферы и тёмный океан под ней, как их увидел бы хром
vec3 earthIn(vec3 r, float rough){ float c=dot(r,uEarth.xyz), t=c>0.?sqrt(max(0.,1.-c*c))/uEarth.w:1./uEarth.w+max(0.,-c)*1.5, w=.030+rough*.55;
  float limb=exp(-pow((t-1.)/w,2.))*(.030/w+.25), air=exp(-max(0.,t-1.)*7.)*step(1.,t), sea=(1.-smoothstep(.96,1.04,t))*(.35+.65*t*t); float sat=smoothstep(.10,.45,max(uAcc.r,max(uAcc.g,uAcc.b))-min(uAcc.r,min(uAcc.g,uAcc.b)));
  vec3 a=mix(vec3(.10,.36,1.),uAcc,sat), k=mix(vec3(.62,.88,1.),uKey,sat); return k*limb*1.5+a*(air*.15+sea*.12); }
`;
const VOLUME = 'uniform highp sampler3D uMan; uniform vec3 uManLo, uManHi; uniform float uManOn; uniform vec4 uSunC;\n';
const MAN = /* glsl */`
uniform vec3 uManK[2], uManA[2], uManN; uniform mat3 uManH;
vec3 manRest(vec3 p){ bool l=p.z<0.; vec3 K=l?uManK[0]:uManK[1], A=l?uManA[0]:uManA[1], q=p-mix(K*clamp((p.x-.52)*2.6,0.,1.),A,1.-clamp((p.y-.36)*3.,0.,1.));
  float h=smoothstep(uManN.y-.03,uManN.y+.07,p.y); return h>0.?mix(q,uManN+uManH*(p-uManN),h):q; }
vec3 manQ(vec3 p){ return (manRest(p)-uManLo)/(uManHi-uManLo); }
float manD(vec3 p){ return textureLod(uMan,manQ(p),0.).a*.30-.03; }
// луч из точки кузова идёт сквозь объём; w — насколько его закрыла фигура, c — её цвет с учётом света
float manIn(vec3 p, vec3 r, out vec3 c){ c=vec3(0.); vec3 a=(uManLo-p)/r, b=(uManHi-p)/r, lo=min(a,b), hi=max(a,b); float t=max(max(lo.x,lo.y),max(lo.z,0.))+.002, f=min(hi.x,min(hi.y,hi.z)); if(t>=f||uManOn<.5) return 0.;
  vec3 at=p; float k=9.; for(int i=0;i<34;i++){ vec3 q=p+r*t; float d=manD(q), w=d/(.0035+.0075*t); if(w<k){ k=w; at=q; } if(d<.0015) break; t+=max(d*.92,.0045); if(t>f) break; }
  k=1.-smoothstep(.25,1.15,k); if(k<=0.) return 0.; const vec2 e=vec2(1.,-1.); const float h=.012; vec3 n=normalize(e.xyy*manD(at+e.xyy*h)+e.yyx*manD(at+e.yyx*h)+e.yxy*manD(at+e.yxy*h)+e.xxx*manD(at+e.xxx*h));
  vec3 al=textureLod(uMan,manQ(at),0.).rgb; al*=al; c=al*(vec3(.92,.96,1.05)*mix(.16,.62,n.y*.5+.5)+vec3(1.,.96,.90)*max(0.,dot(n,uSunC.xyz))*uSunC.w)+vec3(.03,.034,.042)*pow(1.-abs(dot(n,r)),3.); return k; }
`;
const HEAD = /* glsl */`
gS=waveS(vCar); { vec4 q=texture2D(uStrip,vec2(gS,1./6.)); uKey=q.rgb; gGlint=q.a; } uAcc=texture2D(uStrip,vec2(gS,.5)).rgb; uDeep=texture2D(uStrip,vec2(gS,5./6.)).rgb;
`;

const CALM = 'gS=0.; gGlint=0.; uKey=vec3(1.); uAcc=vec3(.80,.85,.93); uDeep=vec3(.40,.42,.50);\n';      // колёса: всегда нейтральный хром

const reflects = new Set(['body', 'glass20', 'chrome', 'atlas']);      // какие поверхности машины видят фигуру
// extra(s, kit) может дописать своё: kit.normal — после расчёта нормали, kit.light — после света, kit.out — перед выводом цвета, kit.ao — затенение
export function chromed(mat, key = 'chrome', extra, calm = false) {
  mat.onBeforeCompile = (s) => {
    const kit = { pars: '', normal: '', light: '', out: '', vpars: '', vert: '', ao: '1.-vOcc', earth: '1.' }; extra?.(s, kit); if (reflects.has(key)) kit.man = true;
    Object.assign(s.uniforms, shared); if (kit.man || kit.volume) { Object.assign(s.uniforms, figure); kit.pars = VOLUME + (kit.man ? MAN : '') + kit.pars; }
    s.vertexShader = 'attribute float occ; varying float vOcc; varying vec3 vCar; uniform mat4 uCarInv;\n' + kit.vpars + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\nvOcc=occ; vCar=(uCarInv*modelMatrix*vec4(transformed,1.)).xyz;${kit.vert}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}${kit.pars}`)
      .replace('#include <clipping_planes_fragment>', `${calm ? CALM : HEAD}gAO=clamp(${kit.ao},0.,1.);\n#include <clipping_planes_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nif(gGlint>.004) normal=normalize(normal+toView(vec3(1.,.25,0.))*sin(gS*96.)*gGlint*.10);\n${kit.normal}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 vv=normalize(vViewPosition); float nv=saturate(dot(normal,vv)), so=saturate(pow(nv+gAO,exp2(-8.*material.roughness-1.))-1.+gAO); so=mix(so,smoothstep(0.,.62,gAO),.65);
        vec3 er=earthIn(inverseTransformDirection(reflect(-vv,normal),viewMatrix),material.roughness); vec3 F=material.specularColorBlended+(1.-material.specularColorBlended)*pow(1.-nv,5.)*(1.-material.roughness);
        reflectedLight.indirectSpecular+=er*F*(${kit.earth}); reflectedLight.indirectSpecular*=so; reflectedLight.indirectDiffuse*=gAO; float sh=smoothstep(.18,.62,gAO); reflectedLight.directSpecular*=sh; reflectedLight.directDiffuse*=sh;
        ${kit.man ? `vec3 mr=reflect(-vv,normal), mx=normalize(uCarV[0].xyz), my=normalize(uCarV[1].xyz), mz=normalize(uCarV[2].xyz), mn=vec3(dot(normal,mx),dot(normal,my),dot(normal,mz)), mc; float mk=manIn(vCar+mn*.004,vec3(dot(mr,mx),dot(mr,my),dot(mr,mz)),mc); reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,mc*F,mk); reflectedLight.directSpecular*=1.-mk;` : ''} }
      ${kit.light}`)
      .replace('#include <opaque_fragment>', `${kit.out}\noutgoingLight+=outgoingLight*gGlint*1.5+uKey*gGlint*.05;\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key + (calm ? '-calm' : '');
  return mat;
}

export const noise = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*vn(p); p=p*2.03+vec3(7.1,3.7,1.3); a*=.5; } return s; }
`;

const vs = /* glsl */`varying vec3 vD; void main(){ vD=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;

const nebula = /* glsl */`
vec3 nebula(vec3 d){
  vec3 q=d*1.7+vec3(3.2,1.1,8.4);
  vec3 w=vec3(fbm(q+4.),fbm(q+11.),fbm(q+23.));
  float a=fbm(q*1.15+w*1.9), b=fbm(q*2.1-w*1.4+9.);
  vec3 ax=normalize(vec3(.42,.86,.20)); float band=exp(-pow(dot(d,ax)*2.1,2.));
  float dust=smoothstep(.42,.74,fbm(q*2.7+w*2.6+31.));
  float g=pow(smoothstep(.40,.88,a),1.6)*(.18+1.05*band), dp=pow(smoothstep(.36,.86,b),1.5)*(.22+.75*band);
  g*=1.-.72*dust*band; dp*=1.-.45*dust*band;
  return vec3(pow(smoothstep(.56,.95,a),3.)*band*.55, g, dp);
}`;

// Студийный свет, который видит только хром: софтбоксы и линия горизонта.
const bakeStudio = /* glsl */`${noise}${nebula} varying vec3 vD;
float box(vec3 d, vec3 a, vec3 up, vec2 half_, float soft){
  a=normalize(a); float k=dot(d,a); if(k<=0.) return 0.;
  vec3 r=normalize(cross(up,a)), u=cross(a,r); vec2 p=vec2(dot(d,r),dot(d,u))/k; vec2 q=abs(p)-half_;
  float g=.42+.58*smoothstep(-1.,1.,p.y/half_.y+.5*p.x/half_.x), bar=smoothstep(.0,.05,abs(fract(p.y/half_.y*2.5+.5)-.5));
  return (1.-smoothstep(-soft,soft,q.x))*(1.-smoothstep(-soft,soft,q.y))*g*mix(.35,1.,bar);
}
void main(){
  vec3 d=normalize(vD); float y=d.y;
  vec3 c=nebula(d)*vec3(1.,.9,1.1);
  float sky=smoothstep(-.012,.012,y);
  c.g+=sky*exp(-y*5.2)*.50; c.r+=sky*exp(-y*19.)*.85;
  float low=1.-sky; c.g+=low*pow(max(-y,0.),1.6)*.26; c.b+=low*smoothstep(.10,.95,-y)*.62;
  c.r+=box(d,vec3(0,1,.10),vec3(1,0,0),vec2(.15,2.6),.035)*2.4;
  c.r+=box(d,vec3(.1,1,-1.0),vec3(1,0,0),vec2(.07,1.7),.02)*1.9;
  c.r+=box(d,vec3(-.1,1,1.25),vec3(1,0,0),vec2(.045,1.9),.012)*1.8;
  c.g+=box(d,vec3(1,.34,.55),vec3(0,1,0),vec2(.34,.15),.03)*1.7;
  c.r+=box(d,vec3(1,.34,.55),vec3(0,1,0),vec2(.30,.05),.02)*1.5;
  c.g+=box(d,vec3(-1,.42,.35),vec3(0,1,0),vec2(.12,.30),.03)*2.0;
  c.b+=box(d,vec3(-.6,.25,-1),vec3(0,1,0),vec2(.7,.10),.04)*2.4;
  c.r+=box(d,vec3(.35,.22,1.),vec3(0,1,0),vec2(.05,.34),.012)*2.3;
  c.r+=box(d,vec3(.62,.22,1.),vec3(0,1,0),vec2(.015,.34),.008)*2.0;
  c.g+=box(d,vec3(-.35,-.55,1.),vec3(0,1,0),vec2(.9,.07),.05)*1.1;
  c.b+=box(d,vec3(.2,-.8,-.7),vec3(0,1,0),vec2(1.2,.12),.08)*1.4;
  vec3 g=d*46., id=floor(g); float s=h31(id); vec3 o=fract(g)-.5; c.r+=step(.988,s)*smoothstep(.22,.0,length(o))*6.;
  gl_FragColor=vec4(c,1.);
}`;

// Космос за машиной: R туманность, G облака Земли, B рельеф Луны
const bakeSky = /* glsl */`${noise}${nebula} varying vec3 vD;
float crater(vec3 p){ vec3 i=floor(p); float r=0.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=i+vec3(x,y,z); float h=h31(g); vec3 o=g+vec3(h,fract(h*17.3),fract(h*51.7)); float d=length(p-o)/(.18+.34*fract(h*7.7)); r+=-.8*(1.-smoothstep(.0,.92,d))+.55*exp(-pow((d-1.)*6.,2.)); } return r; }
void main(){ vec3 d=normalize(vD), n=nebula(d);
  vec3 q=d*3.1+5.; vec3 w=vec3(fbm(q),fbm(q+7.),fbm(q+15.)); float cl=fbm(q*1.5+w*2.4); float cl2=fbm(q*5.+w*5.); float c=smoothstep(.44,.78,cl)*.75+smoothstep(.40,.80,cl2)*.35*smoothstep(.34,.6,cl);
  float m=.5+.20*crater(d*3.6)+.13*crater(d*8.3+3.)+.07*crater(d*17.+9.)+.30*(fbm(d*3.+40.)-.5);
  gl_FragColor=vec4(n.g*.75+n.b*.35,c,m,1.); }`;

export function bakeEnvironment(renderer, size) {
  const scene = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 64, 32);
  const mk = (fs) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, side: THREE.BackSide, depthWrite: false, toneMapped: false });
  const ball = new THREE.Mesh(geo, mk(bakeStudio)); scene.add(ball);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(scene, 0, .1, 100, { size }).texture;
  ball.material.dispose(); ball.material = mk(bakeSky);
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(.1, 100, rt).update(renderer, scene);
  ball.material.dispose(); geo.dispose(); pm.dispose();
  return { env, sky: rt.texture };
}
