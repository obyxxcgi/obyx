// Космос: дуга Земли с атмосферой, Луна, звёзды. Цвет постоянный, на категории он не реагирует.
import * as THREE from 'three';

const rnd = (() => { let s = 7; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; })();
const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export function createSpace(sky, quality) {
  const group = new THREE.Group(), time = { value: 0 }, warp = { value: 0 }, px = { value: 1 };
  const U = { sky: { value: sky }, uE: { value: new THREE.Vector4(0, -1, 0, .8) }, uM: { value: new THREE.Vector4(.4, .3, -1, .03) }, uSun: { value: new THREE.Vector3(.12, .55, -.82).normalize() }, uSpin: { value: 0 } };

  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform samplerCube sky; uniform vec4 uE,uM; uniform vec3 uSun; uniform float uSpin;
      // xyz — направление на центр, w — синус видимого радиуса
      void main(){
        vec3 d=normalize(vD); vec3 c=vec3(.0011,.0015,.0030);
        float ca=dot(d,uE.xyz), sa=sqrt(max(0.,1.-ca*ca)), t=ca>0.?sa/uE.w:9.;           // t<1 внутри диска Земли
        float mc=dot(d,uM.xyz), mt=mc>0.?sqrt(max(0.,1.-mc*mc))/uM.w:9.;
        if(t<1.02){
          float k=min(t,.99999); vec3 side=normalize(d-uE.xyz*ca); vec3 n=normalize(side*k-uE.xyz*sqrt(1.-k*k));
          float cs=cos(uSpin), ss=sin(uSpin); vec3 tn=vec3(n.x,cs*n.y-ss*n.z,ss*n.y+cs*n.z);
          float cl=textureLod(sky,tn,0.).g, day=smoothstep(-.02,.42,dot(n,uSun)), rim=pow(k,26.), far=smoothstep(.55,1.,k);
          vec3 g=vec3(.0010,.0024,.0065)+cl*vec3(.024,.058,.105)*(.16+.5*day+.75*pow(k,8.))+vec3(.004,.020,.058)*pow(k,22.);
          g+=vec3(.03,.20,.62)*pow(k,140.)*.45;
          { vec3 q=tn*90.; vec3 id=floor(q), o=fract(q)-.5; float h=fract(sin(dot(id,vec3(12.98,78.23,37.72)))*43758.5), land=smoothstep(.40,.56,textureLod(sky,tn.zxy*1.3,4.).b)*smoothstep(.45,.15,cl); vec3 q2=tn*300.; float h2=fract(sin(dot(floor(q2),vec3(39.3,11.1,83.1)))*24634.6);   // огни городов в разрывах облаков
            g+=vec3(1.,.62,.26)*land*(step(.80,h)*exp(-dot(o,o)*16.)*(.25+.75*h2)+step(.90,h2)*exp(-dot(fract(q2)-.5,fract(q2)-.5)*14.)*.6)*.20*(1.-pow(k,18.)); } c=mix(g,c,smoothstep(.9985,1.0005,t));
        }
        if(t>.94){ float a=dot(normalize(d-uE.xyz*ca),uSun), glow=pow(clamp(a*.62+.5,0.,1.),2.6), x=max(0.,t-1.);
          c+=(vec3(.72,.93,1.)*exp(-pow((t-1.)*820.,2.))*1.7+vec3(.20,.58,1.)*exp(-x*120.)*step(1.,t)*.75+vec3(.04,.20,.62)*exp(-x*26.)*step(1.,t)*.16)*glow; }
        if(t>1.) c+=pow(textureLod(sky,d,0.).r,1.7)*mix(vec3(.020,.050,.115),vec3(.052,.030,.115),smoothstep(-.3,.6,d.x))*1.55*step(1.,mt);
        if(mt<1.){ vec3 side=normalize(d-uM.xyz*mc), n=normalize(side*mt-uM.xyz*sqrt(1.-mt*mt)); vec3 e=normalize(cross(uM.xyz,vec3(0.,1.,0.))), up=cross(e,uM.xyz); float h=textureLod(sky,n.yzx,0.).b, hx=textureLod(sky,(n+e*.012).yzx,0.).b, hy=textureLod(sky,(n+up*.012).yzx,0.).b;
          float l=dot(n,normalize(vec3(-.86,.34,.28)))+((hx-h)*1.1-(hy-h)*.5); float lit=smoothstep(-.04,.75,l);
          c=mix(vec3(.30,.33,.37)*(.30+.8*h)*lit*.75+vec3(.0012,.0018,.0030),c,smoothstep(.985,1.,mt)); }
        gl_FragColor=vec4(c,1.);${TAIL}
      }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = -10; group.add(dome);

  const n = quality.stars, pos = new Float32Array(n * 3), dat = new Float32Array(n * 3), v = new THREE.Vector3(), ax = new THREE.Vector3(.42, .86, .20).normalize();
  for (let i = 0; i < n; i++) {
    do { v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); } while (v.lengthSq() > 1 || v.lengthSq() < .01);
    v.normalize(); if (rnd() < .5) v.addScaledVector(ax, -v.dot(ax) * (.5 + rnd() * .4)).normalize();
    v.multiplyScalar(300).toArray(pos, i * 3); dat[i * 3] = Math.pow(rnd(), 9) * 3.2 + .55; dat[i * 3 + 1] = rnd() * 6.283; dat[i * 3 + 2] = rnd();
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('dat', new THREE.BufferAttribute(dat, 3));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, uniforms: { ...U, time, px },
    vertexShader: `attribute vec3 dat; varying float vA,vK,vB; uniform float time,px; uniform vec4 uE,uM;
      void main(){ vec4 w=modelMatrix*vec4(position,1.); vec3 d=normalize(w.xyz); gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(w.xyz,1.); gl_Position.z=gl_Position.w*.99999;
      float hid=step(sqrt(1.-uE.w*uE.w),dot(d,uE.xyz))+step(sqrt(1.-uM.w*uM.w),dot(d,uM.xyz)); float tw=.8+.2*sin(time*(.4+dat.z*1.4)+dat.y);
      vB=step(2.75,dat.x); gl_PointSize=hid>0.?0.:(vB>0.?dat.x*9.*px:max(1.5,dat.x*1.7*px)); vA=tw*min(1.,.16+dat.x*.34); vK=dat.z; }`,
    fragmentShader: `varying float vA,vK,vB;
      void main(){ vec2 p=gl_PointCoord-.5; float r=dot(p,p); float a=vB>0.?exp(-r*420.)*1.5+exp(-abs(p.x)*90.-abs(p.y)*11.)*.55+exp(-abs(p.y)*90.-abs(p.x)*11.)*.55:exp(-r*22.);
      a*=smoothstep(.25,.12,r); gl_FragColor=vec4(mix(vec3(.80,.90,1.),vec3(.45,.70,1.),step(.6,vK)*.8)*a*vA,a);${TAIL} }`,
  }));
  stars.frustumCulled = false; stars.renderOrder = -9; group.add(stars);

  // звёздные штрихи на время пролёта
  const m = 380, lp = new Float32Array(m * 6), le = new Float32Array(m * 2);
  for (let i = 0; i < m; i++) { const a = rnd() * 6.283, r = 1.8 + Math.pow(rnd(), .6) * 14, z = rnd() * -60; lp.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z], i * 6); le[i * 2 + 1] = 1; }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('e', new THREE.BufferAttribute(le, 1));
  const streaks = new THREE.LineSegments(lg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time, warp },
    vertexShader: 'attribute float e; uniform float time,warp; varying float vA; void main(){ vec3 p=position; p.z=mod(p.z+time*34.,60.)-60.; p.z-=e*warp*7.; vA=(1.-e)*warp*smoothstep(-60.,-30.,p.z); gl_Position=projectionMatrix*vec4(p,1.); }',
    fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(.62,.78,1.)*vA,vA);${TAIL} }`,
  }));
  streaks.frustumCulled = false; streaks.visible = false; group.add(streaks);

  return {
    group, U,
    // дуга Земли и Луна ставятся по месту на экране: (nx, ny) в долях окна, radius — кривизна
    aim(cam, earth, moon) {
      const dir = (nx, ny) => new THREE.Vector3(nx * 2 - 1, 1 - ny * 2, .5).unproject(cam).sub(cam.position).normalize();
      const top = dir(earth.x, earth.y), low = dir(earth.x, earth.y + .1), axis = new THREE.Vector3().crossVectors(top, low).normalize(), c = top.clone().applyAxisAngle(axis, earth.r);
      U.uE.value.set(c.x, c.y, c.z, Math.sin(earth.r)); const q = dir(moon.x, moon.y); U.uM.value.set(q.x, q.y, q.z, Math.sin(moon.r)); U.uSun.value.copy(top).lerp(new THREE.Vector3(0, 1, 0), .16).normalize();
    },
    update(t, w, dpr) { time.value = t; warp.value = w; streaks.visible = w > .01; px.value = dpr; stars.rotation.y = t * .0012; U.uSpin.value = t * .0045; },
  };
}
