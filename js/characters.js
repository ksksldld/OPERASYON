import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

/* ---------- kemik eşlemesi ---------- */
const CANON = ['hips','spine','spine1','spine2','neck','head'];
const TGT = { hips:'Hips', spine:'Spine', spine1:'Spine1', spine2:'Spine2', neck:'Neck', head:'Head' };
const SRC1 = { hips:'DEF-hips', spine:'DEF-spine001', spine1:'DEF-spine002', spine2:'DEF-spine003', neck:'DEF-neck', head:'DEF-head' };
const SRC2 = { hips:'pelvis', spine:'spine_01', spine1:'spine_02', spine2:'spine_03', neck:'neck_01', head:'Head' };
for (const [side, S, s] of [['Left','L','l'], ['Right','R','r']]) {
  const add = (k, t, a, b) => { CANON.push(s + k); TGT[s + k] = side + t; SRC1[s + k] = a; SRC2[s + k] = b; };
  add('Shoulder','Shoulder','DEF-shoulder'+S,'clavicle_'+s);
  add('Arm','Arm','DEF-upper_arm'+S,'upperarm_'+s);
  add('ForeArm','ForeArm','DEF-forearm'+S,'lowerarm_'+s);
  add('Hand','Hand','DEF-hand'+S,'hand_'+s);
  for (const [F, f, d] of [['Thumb','thumb','DEF-thumb'],['Index','index','DEF-f_index'],['Middle','middle','DEF-f_middle'],['Ring','ring','DEF-f_ring'],['Pinky','pinky','DEF-f_pinky']])
    for (let i = 1; i <= 3; i++) add(F + i, 'Hand' + F + i, `${d}0${i}${S}`, `${f}_0${i}_${s}`);
  add('UpLeg','UpLeg','DEF-thigh'+S,'thigh_'+s);
  add('Leg','Leg','DEF-shin'+S,'calf_'+s);
  add('Foot','Foot','DEF-foot'+S,'foot_'+s);
  add('Toe','ToeBase','DEF-toe'+S,'ball_'+s);
}
const CHILD = {};
for (const s of ['l','r']) {
  Object.assign(CHILD, { [s+'Arm']: s+'ForeArm', [s+'ForeArm']: s+'Hand', [s+'Hand']: s+'Middle1', [s+'UpLeg']: s+'Leg', [s+'Leg']: s+'Foot' });
  for (const F of ['Thumb','Index','Middle','Ring','Pinky']) Object.assign(CHILD, { [s+F+'1']: s+F+'2', [s+F+'2']: s+F+'3' });
}

function mapBones(root, names, prefix = '') {
  const m = {};
  for (const k of CANON) { const o = root.getObjectByName(prefix + names[k]); if (o) m[k] = o; }
  return m;
}
const depth = o => { let d = 0; while (o.parent) { d++; o = o.parent; } return d; };
const wpos = o => o.getWorldPosition(V());
const wq = o => o.getWorldQuaternion(Q());

/* Kaynak animasyonları hedef iskelete dünya uzayında aktarır */
function retarget(srcScene, srcNames, clips, wanted, tgtRoot, tgtMap) {
  srcScene.updateMatrixWorld(true); tgtRoot.updateMatrixWorld(true);
  const src = mapBones(srcScene, srcNames);
  const keys = CANON.filter(k => src[k] && tgtMap[k]).sort((a, b) => depth(tgtMap[a]) - depth(tgtMap[b]));
  const srcRest = {}, aligned = {}, tgtRestLocal = {};
  for (const k of keys) {
    srcRest[k] = wq(src[k]).invert();
    let q = wq(tgtMap[k]);
    const c = CHILD[k];
    if (c && src[c] && tgtMap[c]) {
      const a = wpos(tgtMap[c]).sub(wpos(tgtMap[k])).normalize();
      const b = wpos(src[c]).sub(wpos(src[k])).normalize();
      q.premultiply(Q().setFromUnitVectors(a, b));
    }
    aligned[k] = q; tgtRestLocal[k] = tgtMap[k].quaternion.clone();
  }
  const srcHip = wpos(src.hips), tgtHip = wpos(tgtMap.hips), ratio = tgtHip.y / srcHip.y;
  const hipRestLocal = tgtMap.hips.position.clone();
  const parentInv = tgtMap.hips.parent.matrixWorld.clone().invert();
  const out = {};
  const mixer = new THREE.AnimationMixer(srcScene);
  for (const name of wanted) {
    const clip = clips.find(c => c.name === name); if (!clip) continue;
    const n = Math.max(2, Math.ceil(clip.duration * 30) + 1);
    const times = new Float32Array(n), vals = {}, hipVals = new Float32Array(n * 3);
    for (const k of keys) vals[k] = new Float32Array(n * 4);
    const action = mixer.clipAction(clip); action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; action.reset().play();
    for (let i = 0; i < n; i++) {
      const t = Math.min(clip.duration, i / 30); times[i] = i / 30;
      mixer.setTime(t); srcScene.updateMatrixWorld(true);
      const hp = wpos(src.hips).sub(srcHip).multiplyScalar(ratio).add(tgtHip).applyMatrix4(parentInv);
      tgtMap.hips.position.copy(hp); hp.toArray(hipVals, i * 3); tgtMap.hips.updateWorldMatrix(true, false);
      for (const k of keys) {
        const b = tgtMap[k];
        b.parent.updateWorldMatrix(true, false);
        const world = wq(src[k]).multiply(srcRest[k]).multiply(aligned[k]);
        b.quaternion.copy(wq(b.parent).invert().multiply(world));
        b.quaternion.toArray(vals[k], i * 4);
        b.updateWorldMatrix(false, false);
      }
    }
    action.stop(); mixer.uncacheClip(clip);
    const tracks = keys.map(k => new THREE.QuaternionKeyframeTrack(tgtMap[k].name + '.quaternion', times, vals[k]));
    tracks.push(new THREE.VectorKeyframeTrack(tgtMap.hips.name + '.position', times, hipVals));
    out[name] = new THREE.AnimationClip(name, -1, tracks);
  }
  for (const k of keys) tgtMap[k].quaternion.copy(tgtRestLocal[k]);
  tgtMap.hips.position.copy(hipRestLocal); tgtRoot.updateMatrixWorld(true);
  return out;
}

/* ---------- kahramanın kıyafeti: bind pozisyonuna göre boyama ---------- */
function paint(mat, body, { key = 'p' } = {}) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBind;
float hh(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 p=vBind; float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1)); vec3 c=vec3(0.);
${body}
diffuseColor.rgb=c*(0.75+0.5*smoothstep(0.0,0.5,lum))*(0.9+0.2*hh(floor(p*420.))); }`);
  };
  mat.customProgramCacheKey = () => key;
}

function logoTexture(color = '#e9edf2') {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = color;
  const wing = m => { g.save(); g.translate(128, 0); g.scale(m, 1);
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(10, 120 + i * 30); g.lineTo(118 - i * 24, 46 + i * 40); g.lineTo(84 - i * 20, 112 + i * 32); g.lineTo(14, 152 + i * 30); g.fill(); }
    g.restore(); };
  wing(1); wing(-1);
  g.beginPath(); g.moveTo(128, 70); g.lineTo(148, 108); g.lineTo(128, 215); g.lineTo(108, 108); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function makeHair(rng) {
  // tel tel, geriye ve yana taranmış dağınık siyah saç
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0,0,0), new THREE.Vector3(0,.6,0), new THREE.Vector3(0,1,.45));
  const geo = new THREE.TubeGeometry(curve, 6, .09, 4, false);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / 5) / 6; const c = curve.getPointAt(ring);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * (1 - ring * .95), c.y + (p.getY(i) - c.y) * (1 - ring * .95), c.z + (p.getZ(i) - c.z) * (1 - ring * .95)); }
  geo.computeVertexNormals();
  const N = 2200; let n_ = 0;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x17100d, roughness: .5 }), N);
  const d = new THREE.Object3D(), up = new THREE.Vector3(0,1,0);
  for (let i = 0; i < N; i++) {
    const u = rng(), th = rng() * Math.PI * 2, ph = Math.acos(1 - u * 1.45);
    const n = new THREE.Vector3(Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th));
    if (n.z > .4 && n.y < .7) continue; // yüz açık kalsın
    if (n.z > -.15 && n.y < .12) continue; // kulak ve şakak
    if (n.y < -.3) continue;
    d.position.set(n.x * .092, n.y * .11, n.z * .108);
    const top = Math.max(0, n.y - .5) * 2;
    const dir = new THREE.Vector3(.35 * top + n.x * .5, n.y * .35 + top * .35, -.8 + n.z * .2).normalize();
    d.quaternion.setFromUnitVectors(up, dir);
    const l = n.y < .35 ? .018 + rng() * .012 : .03 + top * .045 + rng() * .02;
    d.scale.set(.09 + rng() * .04, l, .09 + rng() * .04);
    d.updateMatrix(); mesh.setMatrixAt(n_++, d.matrix);
  }
  mesh.count = n_;
  mesh.castShadow = true; return mesh;
}

export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* Kemiğe, model uzayında verilen konuma nesne bağlar */
function attach(root, bone, obj, pos, quat) {
  root.updateMatrixWorld(true);
  root.add(obj); obj.position.copy(pos); if (quat) obj.quaternion.copy(quat);
  root.updateMatrixWorld(true); bone.attach(obj);
}

function styleHero(model, variant) {
  const brother = variant === 'brother';
  const remove = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    const n = o.material.name;
    if (/Beard|Headwear/.test(n)) { remove.push(o); return; }
    o.material = o.material.clone();
    if (/Top/.test(n)) {
      // ceket eteğini ve yaka çiçeğini düzleştir: bomber mont silüeti
      o.geometry = o.geometry.clone(); const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i); const x = p.getX(i), z = p.getZ(i);
        if (y < .99 && Math.abs(x) < .3) p.setY(i, .99 + (y - .99) * .08);
        if (z > .064 && y > 1.45 && y < 1.6 && Math.abs(x) < .075) p.setZ(i, .064 + (z - .064) * .04); // papyonu yassılt
        if (z > .125 && y > 1.2 && y < 1.48 && Math.abs(x) < .15) p.setZ(i, .125 + (z - .125) * .2);
      }
      o.geometry.computeVertexNormals(); o.material.normalMap = null; o.material.roughness = .78; o.material.metalness = 0;
      paint(o.material, brother ? `
        c=vec3(.035,.06,.11); if(p.z>0.&&abs(p.x)<.02+.05*smoothstep(1.1,1.5,p.y)) c=vec3(.25,.27,.3);` : `
        c=vec3(.016,.017,.02);
        float ax=abs(p.x);
        if(p.z>0.0 && ax<0.012+0.085*smoothstep(1.08,1.52,p.y)) c=vec3(.62,.64,.66);   // beyaz tişört
        float edge=abs(ax-(0.022+0.085*smoothstep(1.08,1.52,p.y)));
        if(p.z>0.0 && edge<0.008) c=vec3(.5,.008,.012);
        if(ax>0.2 && abs(p.z+0.035)<0.018 && p.y>1.0) c=vec3(.6,.01,.015);             // kol şeridi
        if(ax>0.1 && ax<0.2 && p.y>1.46) c=vec3(.6,.01,.015);                          // omuz
        if(p.y<1.02 && ax<0.25) c=vec3(.01);`, { key: 'top' + variant });
    } else if (/Bottom/.test(n)) {
      o.material.roughness = .85; o.material.metalness = 0;
      paint(o.material, `c=vec3(.012,.012,.014); if(abs(p.x)>.14 && p.y>.55&&p.y<.72) c=vec3(.028);
        if(!${brother} && p.x<-.12 && abs(p.y-.66)<.018) c=vec3(.45,.008,.01); if(p.y>.98) c=vec3(.02);`, { key: 'bot' + variant });
    } else if (/Footwear/.test(n)) {
      o.material.roughness = .5;
      paint(o.material, `c=vec3(.6); if(p.y>.05&&p.y<.11&&p.z<.08) c=vec3(.5,.008,.012); if(p.y>.11) c=vec3(.02); if(p.y<.02) c=vec3(.25);`, { key: 'shoe' });
    } else if (/Body/.test(n) && !brother) {
      gloves(o);
    }
  });
  remove.forEach(o => o.parent.remove(o));
  const head = model.getObjectByName('Head'), chest = model.getObjectByName('Spine2'), neck = model.getObjectByName('Neck');
  const hp = wpos(head);
  attach(model, head, makeHair(mulberry(brother ? 9 : 4)), new THREE.Vector3(0, hp.y + .092, hp.z - .002));
  // kirli sakal
  const stub = new THREE.InstancedMesh(new THREE.SphereGeometry(.0016, 3, 2), new THREE.MeshStandardMaterial({ color: 0x1c130f, roughness: 1 }), 500);
  const r = mulberry(7), ray = new THREE.Raycaster(), d = new THREE.Object3D(); let face; let c = 0;
  model.traverse(o => { if (o.name === 'Wolf3D_Head') face = o; });
  if (face && !brother) {
    for (let i = 0; i < 900 && c < 500; i++) {
      const x = (r() - .5) * .11, y = hp.y - .005 + r() * .06;
      if (y > hp.y + .022 && (Math.abs(x) > .028 || y < hp.y + .033)) continue;
      ray.set(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
      const h = ray.intersectObject(face, false)[0]; if (!h) continue;
      d.position.copy(h.point).sub(new THREE.Vector3(0, hp.y, hp.z)); d.updateMatrix(); stub.setMatrixAt(c++, d.matrix);
    }
    stub.count = c; if (c) attach(model, head, stub, new THREE.Vector3(0, hp.y, hp.z));
  }
  // kapüşon
  const cloth = new THREE.MeshStandardMaterial({ color: brother ? 0x0d1420 : 0x101114, roughness: .85, side: THREE.DoubleSide });
  const hood = new THREE.Group();
  const bag = new THREE.Mesh(new THREE.SphereGeometry(.115, 20, 12, 0, Math.PI * 2, Math.PI * .35, Math.PI * .65), cloth);
  bag.scale.set(1.25, .85, .36); hood.add(bag);
  if (!brother) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.098, .014, 8, 32, Math.PI * 1.35), new THREE.MeshStandardMaterial({ color: 0x8c0f14, roughness: .7 }));
    rim.rotation.set(Math.PI / 2 - .35, 0, -Math.PI * .175 + Math.PI); rim.position.set(0, .035, .055); hood.add(rim);
  }
  hood.traverse(o => o.castShadow = true);
  const np = wpos(neck);
  attach(model, chest, hood, new THREE.Vector3(0, np.y - .05, np.z - .085));
  if (!brother) {
    // sırt ve göğüs arması
    const lm = new THREE.MeshStandardMaterial({ map: logoTexture(), transparent: true, roughness: .5, emissive: 0x222428, polygonOffset: true, polygonOffsetFactor: -4 });
    let top; model.traverse(o => { if (o.isSkinnedMesh && /Top/.test(o.material.name)) top = o; });
    const decal = (w, x, y, back) => {
      const geo = new THREE.PlaneGeometry(w, w, 8, 8), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = x + p.getX(i) * (back ? -1 : 1), py = y + p.getY(i);
        ray.set(new THREE.Vector3(px, py, back ? -1 : 1), new THREE.Vector3(0, 0, back ? 1 : -1));
        const h = top && ray.intersectObject(top, false)[0];
        p.setXYZ(i, px, py, (h ? h.point.z : (back ? -.13 : .12)) + (back ? -.006 : .006));
      }
      if (back) geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, lm);
      attach(model, chest, m, new THREE.Vector3());
    };
    decal(.26, 0, 1.33, true); decal(.065, .09, 1.37, false);
    // taktik kayış ve cepler
    const gear = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: .6, metalness: .2 });
    for (const [s, name] of [[-1, 'RightUpLeg'], [1, 'LeftUpLeg']]) {
      const g = new THREE.Group();
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(.04, .13, .085), gear); pouch.position.x = s * .012; g.add(pouch);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(.085, .012, 6, 24), gear); strap.rotation.x = Math.PI / 2; strap.position.x = -s * .035; g.add(strap);
      g.traverse(o => o.castShadow = true);
      attach(model, model.getObjectByName(name), g, new THREE.Vector3(s * .148, .73, 0));
    }
  }
}

/* parmak uçları açık deri eldiven: kemik ağırlığına göre boyanır */
function gloves(mesh, skin = 0xb27a62) {
  const g = mesh.geometry.clone(), idx = g.attributes.skinIndex, w = g.attributes.skinWeight;
  const col = new Float32Array(idx.count * 3), leather = new THREE.Color(0x14110f), flesh = new THREE.Color(skin);
  for (let i = 0; i < idx.count; i++) {
    let best = 0; for (let k = 1; k < 4; k++) if (w.getComponent(i, k) > w.getComponent(i, best)) best = k;
    const name = mesh.skeleton.bones[idx.getComponent(i, best)].name;
    (/(Index|Middle|Ring|Pinky)[234]|Thumb[34]/.test(name) ? flesh : leather).toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); mesh.geometry = g;
  mesh.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, normalMap: mesh.material.normalMap });
}

const camo = list => list ? `if(vn(p*17.)>.52) c=${vec(list[0])}; if(vn(p*24.+7.)>.6) c=${vec(list[1])};` : '';
const vec = c => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };

/* düşman: her biri farklı yüz, giysi ve teçhizatlı insan */
function styleThug(model, o) {
  const remove = [];
  let face;
  model.traverse(m => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const n = m.material.name;
    if (/Headwear/.test(n) || (/Beard/.test(n) && !o.beard)) { remove.push(m); return; }
    m.material = m.material.clone();
    if (/Beard/.test(n)) m.material.color.set(0x55483f);
    else if (/Top/.test(n)) {
      m.material.normalMap = null; m.material.roughness = o.leather ? .42 : .82; m.material.metalness = 0;
      if (!o.coat) {
        m.geometry = m.geometry.clone(); const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
          if (y < .99 && Math.abs(x) < .3) p.setY(i, .99 + (y - .99) * .08);
          if (z > .125 && y > 1.2 && y < 1.48 && Math.abs(x) < .15) p.setZ(i, .125 + (z - .125) * .2);
          if (z > .064 && y > 1.45 && y < 1.6 && Math.abs(x) < .075) p.setZ(i, .064 + (z - .064) * .04); // papyonu yassılt
        }
        m.geometry.computeVertexNormals();
      }
      paint(m.material, `c=${vec(o.top)}; ${camo(o.camo)} if(p.z>0.&&abs(p.x)<.02+.06*smoothstep(1.12,1.52,p.y)) c=${vec(o.shirt)};`, { key: 'ttop' + o.id });
    } else if (/Bottom/.test(n)) {
      m.material.roughness = .9; m.material.metalness = 0;
      paint(m.material, `c=${vec(o.pants)}; if(p.y>.98) c=vec3(.01); ${camo(o.camo)}`, { key: 'tbot' + o.id });
    } else if (/Footwear/.test(n)) {
      m.material.roughness = .6; paint(m.material, `c=vec3(.012,.009,.007); if(p.y<.025) c=vec3(.03);`, { key: 'boot' });
    } else if (/Body/.test(n)) {
      if (o.gloves) gloves(m, o.skinHex); else m.material.color.set(o.skin);
    } else if (/Skin/.test(n)) {
      face = m; m.material.color.set(o.skin); m.material.roughness = .6;
    }
  });
  remove.forEach(m => m.parent.remove(m));
  const head = model.getObjectByName('Head'), chest = model.getObjectByName('Spine2'), belly = model.getObjectByName('Spine'), neck = model.getObjectByName('Neck');
  const hp = wpos(head);
  if (face && o.mask) paint(face.material, `
      bool eyes = p.z>.05 && abs(p.x)<.068 && abs(p.y-${(hp.y + .083).toFixed(3)})<.019;
      c = eyes ? diffuseColor.rgb/(0.75+0.5*smoothstep(0.0,0.5,lum)) : ${vec(o.maskColor || 0x202225)}*(.7+.6*step(.5,fract(p.y*260.)));`, { key: 'mask' });
  const mat = (color, rough = .85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const put = (bone, mesh, x, y, z) => { mesh.castShadow = true; attach(model, bone, mesh, new THREE.Vector3(x, y, z)); };
  if (o.helmet) {
    const hm = mat(o.helmet, .7, .15), shell = new THREE.Mesh(new THREE.SphereGeometry(.118, 28, 16, 0, Math.PI * 2, 0, Math.PI * .53), hm);
    shell.scale.set(1.02, 1.05, 1.2); shell.rotation.x = -.14; put(head, shell, 0, hp.y + .112, hp.z - .006);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.12, .008, 6, 32), hm); rim.rotation.x = Math.PI / 2 - .14; rim.scale.set(1.02, 1.2, 1); put(head, rim, 0, hp.y + .103, hp.z - .006);
    put(head, new THREE.Mesh(new THREE.BoxGeometry(.045, .03, .02), mat(0x111111, .4, .8)), 0, hp.y + .17, hp.z + .128);
  } else if (o.beanie) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(.108, 24, 14, 0, Math.PI * 2, 0, Math.PI * .5), mat(o.beanie, .95));
    b.scale.set(1.0, 1.05, 1.18); b.rotation.x = -.22; put(head, b, 0, hp.y + .112, hp.z - .008);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(.105, .016, 8, 32), mat(o.beanie, .95));
    brim.rotation.x = Math.PI / 2 - .22; brim.scale.set(1, 1.18, 1); put(head, brim, 0, hp.y + .112, hp.z - .008);
  } else if (o.hair) { const h = makeHair(mulberry(o.id * 13 + 1)); put(head, h, 0, hp.y + .092, hp.z - .002); }
  if (o.glasses) {
    const g = new THREE.Group();
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.045, .022, .006), mat(0x050607, .08, .9)); l.position.x = s * .033; g.add(l); }
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.025, .004, .004), mat(0x111111, .4, .8)));
    face.updateMatrixWorld(true);
    const hit = new THREE.Raycaster(new THREE.Vector3(.033, hp.y + .083, 1), new THREE.Vector3(0, 0, -1)).intersectObject(face, false)[0];
    put(head, g, 0, hp.y + .083, (hit ? hit.point.z : .11) + .012);
  }
  if (o.vest) {
    const vm = mat(o.vest, .9), np = wpos(neck);
    const plate = (w, h, d) => { const s = new THREE.Shape(); const r = .04; s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r * 2); s.lineTo(w / 2 - r * 2, h / 2); s.lineTo(-w / 2 + r * 2, h / 2); s.lineTo(-w / 2, h / 2 - r * 2); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 }); geo.translate(0, 0, -d / 2); return geo; };
    put(chest, new THREE.Mesh(plate(.27, .29, .045), vm), 0, np.y - .24, .115);
    put(chest, new THREE.Mesh(plate(.29, .33, .04), vm), 0, np.y - .23, -.125);
    for (const s of [-1, 0, 1]) put(belly, new THREE.Mesh(new THREE.BoxGeometry(.075, .11, .05), mat(o.vest, .95)), s * .088, np.y - .36, .165);
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(.12, .017, 6, 20, Math.PI), vm); strap.rotation.y = Math.PI / 2; put(chest, strap, s * .1, np.y - .085, -.005);
      put(belly, new THREE.Mesh(new THREE.BoxGeometry(.045, .09, .24), vm), s * .158, np.y - .36, -.005);
    }
  }
}

const THUGS = [
  { top: 0x1b1d1f, shirt: 0x0c0c0d, pants: 0x24251f, mask: true, vest: 0x1d2119, gloves: true, skin: 0xd8b8a4 },
  { top: 0x2b2118, shirt: 0x6b6b68, pants: 0x1a2230, beanie: 0x121214, beard: true, leather: true, skin: 0xc99a80 },
  { top: 0x233024, shirt: 0x111111, pants: 0x3a3526, hair: true, vest: 0x3b3525, camo: [0x3b3a22, 0x14180f], gloves: true, skin: 0xa8765c },
  { top: 0x111216, shirt: 0x7a1f1a, pants: 0x101012, beard: true, glasses: true, leather: true, skin: 0xe0bda8 },
  { top: 0x34363a, shirt: 0x101010, pants: 0x17181b, mask: true, beanie: 0x0d0d0f, vest: 0x101113, gloves: true, skin: 0xb98a70 },
];
const HERO_MIL = { top: 0x6e6446, shirt: 0x4a4a32, pants: 0x6e6446, camo: [0x41452a, 0x2e2418], vest: 0x5a4f36, helmet: 0x5d5a3e, gloves: true, skin: 0xffffff };
const ALLIES = [
  { ...HERO_MIL, skin: 0xc99a80, glasses: true },
  { ...HERO_MIL, skin: 0xa8765c, beard: true },
  { ...HERO_MIL, skin: 0xe0bda8, mask: true, maskColor: 0x4a452f },
];
const TERRORS = [
  { top: 0x22231f, shirt: 0x14140f, pants: 0x6b5a3e, mask: true, vest: 0x2a2418, gloves: true, skin: 0xc99a80 },
  { top: 0x7a6647, shirt: 0x3a2f22, pants: 0x2a2a24, beard: true, beanie: 0x1b1b17, vest: 0x1c1a14, skin: 0xb98a70 },
  { top: 0x121214, shirt: 0x0a0a0a, pants: 0x121214, mask: true, maskColor: 0x6a1a18, vest: 0x34301f, gloves: true, skin: 0xa8765c },
  { top: 0x3f4230, shirt: 0x222018, pants: 0x4d4433, mask: true, maskColor: 0x9a8660, beard: true, skin: 0xd8b8a4 },
];
const BOSS = { top: 0x2a0d0d, shirt: 0x0a0a0a, pants: 0x0c0c0e, coat: true, leather: true, beard: true, glasses: true, gloves: true, skin: 0xc7977c };

export const ANIMS1 = ['Idle_Loop','Walk_Loop','Jog_Fwd_Loop','Sprint_Loop','Crouch_Idle_Loop','Crouch_Fwd_Loop','Roll','Death01','Hit_Chest','Hit_Head','Pistol_Aim_Neutral','Sitting_Idle_Loop'];
export const ANIMS2 = ['Slide_Loop','Hit_Knockback'];

export async function loadCharacters(onProgress) {
  try { window.createImageBitmap = undefined; } catch {} // dokular <img> ile yüklensin
  const L = new GLTFLoader();
  let done = 0;
  const load = async f => { const g = await L.loadAsync('assets/' + f); onProgress(++done / 3); return g; };
  const [hero, a1, a2] = await Promise.all([load('hero.glb'), load('anims1.glb'), load('anims2.glb')]);

  const prep = (gltf, prefix) => {
    const wrap = new THREE.Group(); const model = gltf.scene;
    wrap.add(model); wrap.updateMatrixWorld(true);
    const map = mapBones(model, TGT, prefix);
    const clips = {
      ...retarget(a1.scene, SRC1, a1.animations, ANIMS1, wrap, map),
      ...retarget(a2.scene, SRC2, a2.animations, ANIMS2, wrap, map),
    };
    return { wrap, clips, prefix };
  };
  const H = prep(hero, '');
  let thugN = 0;

  const make = (base, style) => {
    const wrap = SkeletonUtils.clone(base.wrap);
    const model = wrap.children[0];
    style(model);
    const bones = mapBones(model, TGT, base.prefix);
    return new Actor(wrap, bones, base.clips);
  };
  return {
    hero: () => make(H, m => styleHero(m, 'hero')),
    brother: () => make(H, m => styleHero(m, 'brother')),
    thug: () => { const i = thugN++ % THUGS.length; return make(H, m => styleThug(m, { ...THUGS[i], id: i + 1, skinHex: THUGS[i].skin })); },
    soldierHero: () => make(H, m => styleThug(m, { ...HERO_MIL, id: 20, skinHex: 0xb27a62 })),
    ally: i => make(H, m => styleThug(m, { ...ALLIES[i % 3], id: 21 + i % 3, skinHex: ALLIES[i % 3].skin })),
    terror: (i) => make(H, m => styleThug(m, { ...TERRORS[i % 4], id: 30 + i % 4, skinHex: TERRORS[i % 4].skin })),
    boss: () => make(H, m => styleThug(m, { ...BOSS, id: 9, skinHex: BOSS.skin })),
  };
}

/* ---------- animasyonlu karakter + kol IK ---------- */
export class Actor {
  constructor(root, bones, clips) {
    this.root = root; this.bones = bones; this.clips = clips;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const [n, c] of Object.entries(clips)) this.actions[n] = this.mixer.clipAction(c);
    this.current = null;
    root.updateMatrixWorld(true);
    // el ekseni (yerel): parmak yönü ve işaret→serçe yönü
    this.handBasis = {};
    for (const s of ['l','r']) {
      const h = bones[s+'Hand'], inv = wq(h).invert();
      const f = wpos(bones[s+'Middle1']).sub(wpos(h)).applyQuaternion(inv).normalize();
      const side = wpos(bones[s+'Index1']).sub(wpos(bones[s+'Pinky1'])).applyQuaternion(inv).normalize();
      this.handBasis[s] = basisQuat(f, side).invert();
    }
    // tabanca pozundan kavrama için parmak kıvrımı
    this.fingers = [];
    this.play('Pistol_Aim_Neutral', 0); this.mixer.update(.01);
    for (const [k, b] of Object.entries(bones)) if (/Thumb|Index|Middle|Ring|Pinky/.test(k)) this.fingers.push([b, b.quaternion.clone()]);
    this.mixer.stopAllAction(); this.current = null;
    this.play('Idle_Loop', 0); this.mixer.update(Math.random());
  }
  play(name, fade = .18, { once = false, speed = 1, restart = false } = {}) {
    const a = this.actions[name]; if (!a) return;
    a.timeScale = speed;
    if (this.current === a && !restart) return;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once;
    a.play();
    if (this.current && this.current !== a) this.current.crossFadeTo(a, fade, false);
    this.current = a; this.name = name;
  }
  update(dt) { this.mixer.update(dt); }

  /* kemiği dünya ekseni etrafında döndür */
  twist(key, axis, angle) {
    const b = this.bones[key]; b.updateWorldMatrix(true, false);
    const w = wq(b).premultiply(Q().setFromAxisAngle(axis, angle));
    b.quaternion.copy(wq(b.parent).invert().multiply(w));
  }

  ik(s, target, pole, weight = 1) {
    const up = this.bones[s+'Arm'], fore = this.bones[s+'ForeArm'], hand = this.bones[s+'Hand'];
    up.updateWorldMatrix(true, false); fore.updateWorldMatrix(false, false); hand.updateWorldMatrix(false, false);
    const S = wpos(up), E = wpos(fore), H = wpos(hand);
    const a = E.distanceTo(S), b = H.distanceTo(E);
    const dir = target.clone().sub(S); const d = THREE.MathUtils.clamp(dir.length(), .05, a + b - .002); dir.normalize();
    const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = S.clone().addScaledVector(dir, cos * a).addScaledVector(side, Math.sqrt(1 - cos * cos) * a);
    const rot = (bone, from, to) => {
      const q = Q().setFromUnitVectors(from.normalize(), to.normalize());
      const w = wq(bone).premultiply(q);
      const local = wq(bone.parent).invert().multiply(w);
      bone.quaternion.slerp(local, weight); bone.updateWorldMatrix(false, false);
    };
    rot(up, E.sub(S), elbow.clone().sub(S));
    fore.updateWorldMatrix(false, false); hand.updateWorldMatrix(false, false);
    const E2 = wpos(fore), H2 = wpos(hand);
    rot(fore, H2.sub(E2), target.clone().sub(E2));
  }

  orientHand(s, fingerDir, sideDir, weight = 1) {
    const h = this.bones[s+'Hand'];
    const w = basisQuat(fingerDir.clone().normalize(), sideDir.clone().normalize()).multiply(this.handBasis[s]);
    h.parent.updateWorldMatrix(true, false);
    h.quaternion.slerp(wq(h.parent).invert().multiply(w), weight);
    h.updateWorldMatrix(false, false);
  }
  curl(weight = 1) { for (const [b, q] of this.fingers) b.quaternion.slerp(q, weight); }
}

function basisQuat(f, side) {
  const x = f.clone().normalize();
  const y = side.clone().addScaledVector(x, -side.dot(x)).normalize();
  const z = x.clone().cross(y);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
