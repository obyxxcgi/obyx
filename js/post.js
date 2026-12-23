// Сцена рисуется сразу на холст в родном разрешении (чётко, со сглаживанием). Здесь только добавки поверх:
// мягкое свечение бликов в четверть разрешения, виньетка и размытие скорости на время пролёта.
import * as THREE from 'three';

export function createPost(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', base = { vertexShader: V, depthTest: false, depthWrite: false, toneMapped: false };
  let grab = null, W = 0, H = 0; const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, a = new THREE.WebGLRenderTarget(4, 4, opt), b = new THREE.WebGLRenderTarget(4, 4, opt);
  const bright = new THREE.ShaderMaterial({ ...base, uniforms: { t: { value: null }, p: { value: new THREE.Vector2() } }, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 p;
    vec3 s(vec2 o){ vec3 c=texture2D(t,vUv+o*p).rgb; float l=max(c.r,max(c.g,c.b)); return c*smoothstep(.80,1.,l); }
    void main(){ gl_FragColor=vec4((s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.25,1.); }` });
  const blur = new THREE.ShaderMaterial({ ...base, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
    void main(){ vec3 c=texture2D(t,vUv).rgb*.16; for(int i=1;i<7;i++){ float f=float(i), w=.16*exp(-f*f*.085); vec2 o=d*(f*2.-.5); c+=(texture2D(t,vUv+o).rgb+texture2D(t,vUv-o).rgb)*w; } gl_FragColor=vec4(c*.62,1.); }` });
  const N = 'float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }';
  const over = new THREE.ShaderMaterial({ ...base, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { t: { value: null }, k: { value: .5 }, asp: { value: 1 }, vig: { value: .5 } }, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float k,asp,vig; ${N}
    void main(){ vec2 c=vUv-.5; float r=dot(c*vec2(asp,1.),c*vec2(asp,1.)); gl_FragColor=vec4(texture2D(t,vUv).rgb*k+h(gl_FragCoord.xy)/300.,1.-smoothstep(.3,1.3,r)*vig); }` });
  const speed = new THREE.ShaderMaterial({ ...base, uniforms: { t: { value: null }, g: { value: null }, w: { value: 0 }, s: { value: 0 } }, fragmentShader: `varying vec2 vUv; uniform sampler2D t,g; uniform float w,s; ${N}
    void main(){ vec2 c=vUv-.5; float j=h(gl_FragCoord.xy+s); vec3 o=vec3(0.); for(int i=0;i<10;i++){ float q=(float(i)+j)/10.*w*.15; o+=vec3(texture2D(t,.5+c*(1.-q*1.1)).r,texture2D(t,.5+c*(1.-q)).g,texture2D(t,.5+c*(1.-q*.88)).b); } gl_FragColor=vec4(o/10.+texture2D(g,vUv).rgb*.4,1.); }` });
  const pass = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(scene, cam); };
  return {
    size(w, h) { if (w === W && h === H) return; W = w; H = h; grab?.dispose(); grab = new THREE.FramebufferTexture(w, h); grab.minFilter = grab.magFilter = THREE.LinearFilter; grab.generateMipmaps = false; const q = [Math.max(2, w >> 2), Math.max(2, h >> 2)]; a.setSize(...q); b.setSize(...q); over.uniforms.asp.value = w / h; },
    run({ glow = .5, warp = 0, vig = .5 } = {}) {
      renderer.setRenderTarget(null); renderer.copyFramebufferToTexture(grab);
      bright.uniforms.t.value = grab; bright.uniforms.p.value.set(1 / W, 1 / H); pass(bright, a);
      blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(4 / W, 0); pass(blur, b); blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, 4 / H); pass(blur, a);
      if (warp > .004) { speed.uniforms.t.value = grab; speed.uniforms.g.value = a.texture; speed.uniforms.w.value = warp; speed.uniforms.s.value = Math.random() * 50; pass(speed, null); }
      else { over.uniforms.t.value = a.texture; over.uniforms.k.value = glow; over.uniforms.vig.value = vig; pass(over, null); }
      renderer.setRenderTarget(null);
    },
  };
}
