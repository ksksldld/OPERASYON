import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PUDDLE_GLSL } from './world.js';

/* Sahne + ortam gölgelemesi + ekran uzayı yansıma + hacimsel ışık + hareket bulanıklığı */
class ScenePass extends Pass {
  constructor(scene, camera, lights, high) {
    super();
    this.scene = scene; this.camera = camera; this.lights = lights;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: high ? 4 : 0 });
    this.rt.depthTexture = new THREE.DepthTexture(1, 1);
    this.prev = new THREE.Matrix4();
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      defines: { AO_N: high ? 20 : 8, SSR_N: high ? 42 : 20, MB_N: high ? 8 : 5 },
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        proj: { value: new THREE.Matrix4() }, invProj: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() }, viewMat: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() },
        lpos: { value: lights.map(() => new THREE.Vector3()) }, lcol: { value: lights.map(() => new THREE.Color()) },
        wetness: { value: 1 }, aspect: { value: 1 }, blur: { value: 1 }, time: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tColor,tDepth; uniform mat4 proj,invProj,camWorld,viewMat,prevVP;
        uniform vec3 lpos[6],lcol[6]; uniform float aspect,blur,time,wetness;
        ${PUDDLE_GLSL}
        vec3 viewPos(vec2 uv){ float d=texture2D(tDepth,uv).x; vec4 p=invProj*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
        void main(){
          vec3 col=texture2D(tColor,vUv).rgb;
          float depth=texture2D(tDepth,vUv).x;
          vec3 vp=viewPos(vUv); vec3 wp=(camWorld*vec4(vp,1.)).xyz; vec3 ro=camWorld[3].xyz;
          float dist=length(vp); vec3 rd=normalize(wp-ro);
          float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          bool solid=depth<.99999;
          /* hareket bulanıklığı */
          if(solid && blur>0.){
            vec4 pc=prevVP*vec4(wp,1.); vec2 vel=(vUv-(pc.xy/pc.w*.5+.5))*.32*blur*smoothstep(3.2,7.,dist);
            vel*=min(1.,.016/max(length(vel),1e-5));
            if(length(vel)>.0012){ vec3 s=vec3(0.); for(int i=0;i<MB_N;i++) s+=texture2D(tColor,vUv-vel*((float(i)+n)/float(MB_N)-.5)).rgb; col=s/float(MB_N); }
          }
          /* ortam gölgelemesi (köşeleri karartır) */
          if(solid && dist<45.){
            vec3 dx=dFdx(vp), dy=dFdy(vp); vec3 nv=normalize(cross(dx,dy));
            float occ=0., rad=.55;
            for(int i=0;i<AO_N;i++){
              float a=(float(i)+n)*2.399963, r=sqrt((float(i)+.5)/float(AO_N))*rad;
              vec2 off=vec2(cos(a),sin(a))*r*vec2(proj[0][0],proj[1][1])*.5/max(-vp.z,.3);
              vec3 d=viewPos(vUv+off)-vp; float l=length(d);
              occ+=max(0.,dot(nv,d/max(l,1e-4))-.12)*smoothstep(rad*2.,rad*.5,l);
            }
            col*=1.-clamp(occ/float(AO_N)*1.7,0.,.72)*(1.-smoothstep(30.,45.,dist));
          }
          /* ekran uzayı yansıma: ıslak yol */
          if(solid && wp.y<.02 && wetness>0.){
            float wet=puddle(wp.xz);
            vec2 rip=vec2(pNoise(wp.xz*9.+time*3.),pNoise(wp.xz*9.-time*2.7))-.5;
            vec3 nw=normalize(vec3(rip.x*(.05+.12*(1.-wet)),1.,rip.y*(.05+.12*(1.-wet))));
            vec3 r=reflect(rd,nw);
            float t=.15+n*.08, step_=.18; vec3 hit=vec3(0.); float ok=0.;
            for(int i=0;i<SSR_N;i++){
              vec3 q=wp+r*t; vec4 cp=proj*viewMat*vec4(q,1.); if(cp.w<=0.) break;
              vec2 uv=cp.xy/cp.w*.5+.5; if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) break;
              float sz=-viewPos(uv).z, rz=-(viewMat*vec4(q,1.)).z;
              if(rz>sz+.05 && rz-sz<step_*2.5+.3){
                ok=1.-smoothstep(.75,1.,max(abs(uv.x*2.-1.),abs(uv.y*2.-1.))); hit=texture2D(tColor,uv).rgb; break;
              }
              t+=step_; step_*=1.09;
            }
            float fres=.06+.94*pow(1.-max(dot(-rd,nw),0.),4.);
            col+=hit*ok*fres*mix(.22,1.3,wet)*wetness;
          }
          /* hacimsel ışık: yağmurlu havada ışık huzmesi */
          float far=solid?dist:60.;
          vec3 fogL=vec3(0.);
          for(int i=0;i<6;i++){
            vec3 q=ro-lpos[i]; float b=dot(rd,q), c=dot(q,q); float h=sqrt(max(c-b*b,.04));
            float s=(atan((far+b)/h)-atan(b/h))/h;
            vec3 closest=ro+rd*clamp(-b,0.,far); float cone=smoothstep(.6,-1.6,closest.y-lpos[i].y)*.85+.15;
            fogL+=lcol[i]*s*cone*exp(-h*.22);
          }
          col+=fogL*.0026*(.92+.16*pNoise(vUv*vec2(9.,6.)+time*.4));
          /* hafif vinyet ve film greni */
          vec2 c2=vUv-.5; col*=1.-dot(c2,c2)*.55;
          
          gl_FragColor=vec4(col,1.);
        }`,
    }));
  }
  setSize(w, h) { this.rt.setSize(w, h); }
  render(renderer, writeBuffer) {
    const cam = this.camera, u = this.quad.material.uniforms;
    renderer.setRenderTarget(this.rt); renderer.render(this.scene, cam);
    cam.updateMatrixWorld();
    u.proj.value.copy(cam.projectionMatrix); u.invProj.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld); u.viewMat.value.copy(cam.matrixWorldInverse); u.prevVP.value.copy(this.prev);
    this.lights.forEach((l, i) => { u.lpos.value[i].copy(l.position); u.lcol.value[i].copy(l.color).multiplyScalar(l.intensity / 30); });
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
}

export function makePost(renderer, scene, camera, lights, high) {
  const composer = new EffectComposer(renderer);
  const sp = new ScenePass(scene, camera, lights, high);
  composer.addPass(sp);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .38, .5, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());   // ACES ton eşleme + sRGB
  // mercek: keskinleştirme + bodycam balık gözü, renk sapması, vinyet, gren
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, body: { value: 0 }, time: { value: 0 }, px: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float body,time; uniform vec2 px;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){
        float k=.2*body; vec2 c=vUv-.5; float r2=dot(c,c);
        vec2 u=.5+c*(1.+k*r2)/(1.+k*.5);
        vec2 ca=c*r2*.012*body;
        vec3 col=vec3(texture2D(tDiffuse,u+ca).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-ca).b);
        vec3 nb=texture2D(tDiffuse,u+vec2(px.x,0.)).rgb+texture2D(tDiffuse,u-vec2(px.x,0.)).rgb+texture2D(tDiffuse,u+vec2(0.,px.y)).rgb+texture2D(tDiffuse,u-vec2(0.,px.y)).rgb;
        col+=(col-nb*.25)*.45;                                  // keskinlik
        float l=dot(col,vec3(.299,.587,.114));
        col=mix(col,mix(vec3(l),col,.82)*1.03+.008,body);       // soluk sensör rengi
        col*=1.-body*smoothstep(.18,.55,r2)*.8;
        col+=(h(u*800.+fract(time)*91.)-.5)*(.015+.05*body*(1.-l));
        gl_FragColor=vec4(col,1.);
      }`,
  });
  composer.addPass(lens);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  return {
    render(time) { lens.uniforms.time.value = time; sp.quad.material.uniforms.time.value = time; composer.render(); },
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); lens.uniforms.px.value.set(1 / (w * pr), 1 / (h * pr)); },
    setTheme(t) { sp.quad.material.uniforms.wetness.value = t.wet; renderer.toneMappingExposure = t.exposure; bloom.strength = t.bloom; },
    setLens(v) { lens.uniforms.body.value = v; },
    setBlur(v) { sp.quad.material.uniforms.blur.value = v; },
  };
}
