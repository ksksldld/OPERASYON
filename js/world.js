import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry } from './characters.js';

/* yansıma ve ıslaklık için ortak su birikintisi maskesi */
export const PUDDLE_GLSL = `
float pHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(pHash(i),pHash(i+vec2(1,0)),f.x),mix(pHash(i+vec2(0,1)),pHash(i+vec2(1,1)),f.x),f.y);}
float puddle(vec2 w){return smoothstep(.5,.66,pNoise(w*.28)*.7+pNoise(w*1.1)*.3);}`;

const rng = mulberry(1234);

/* ---------- prosedürel PBR doku seti: renk + normal + pürüzlülük ---------- */
function pbr(size, draw, { strength = 3, repeat = [1, 1] } = {}) {
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  const [cc, c] = make(), [hc, h] = make(), [rc, r] = make();
  draw(c, h, r, size);
  const hd = h.getImageData(0, 0, size, size).data;
  const [nc, n] = make(); const img = n.createImageData(size, size);
  const at = (x, y) => hd[(((y + size) % size) * size + (x + size) % size) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    img.data[i] = (dx / l * .5 + .5) * 255; img.data[i + 1] = (dy / l * .5 + .5) * 255; img.data[i + 2] = (1 / l * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  n.putImageData(img, 0, 0);
  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(cc, true), normalMap: tex(nc), roughnessMap: tex(rc) };
}
const fill = (g, col, s) => { g.fillStyle = col; g.fillRect(0, 0, s, s); };
const gray = v => `rgb(${v},${v},${v})`;
function speckle(g, s, n, lo, hi, rad = 2, alpha = 1) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) { g.fillStyle = gray(lo + rng() * (hi - lo) | 0); const r = rng() * rad + .5; g.fillRect(rng() * s, rng() * s, r, r); }
  g.globalAlpha = 1;
}
function cracks(c, h, s, n) {
  for (let i = 0; i < n; i++) {
    let x = rng() * s, y = rng() * s, a = rng() * 7;
    c.strokeStyle = 'rgba(0,0,0,.6)'; h.strokeStyle = '#000'; c.lineWidth = h.lineWidth = 1 + rng() * 1.5;
    c.beginPath(); h.beginPath(); c.moveTo(x, y); h.moveTo(x, y);
    for (let j = 0; j < 14; j++) { a += rng() - .5; x += Math.cos(a) * 9; y += Math.sin(a) * 9; c.lineTo(x, y); h.lineTo(x, y); }
    c.stroke(); h.stroke();
  }
}

export function textures() {
  return {
    asphalt: pbr(512, (c, h, r, s) => { fill(c, '#2a2b2e', s); fill(h, gray(128), s); fill(r, gray(150), s);
      speckle(c, s, 14000, 20, 85, 3); speckle(h, s, 14000, 60, 220, 3); speckle(r, s, 3000, 90, 210, 4); cracks(c, h, s, 9); }, { repeat: [1, 1] }),
    brick: pbr(512, (c, h, r, s) => { fill(c, '#3b3632', s); fill(h, gray(40), s); fill(r, gray(235), s);
      for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) {
        const X = x * 64 + (y % 2) * 32, Y = y * 32, v = rng();
        c.fillStyle = `hsl(${8 + v * 16},${28 + rng() * 20}%,${16 + rng() * 13}%)`; c.fillRect(X + 2, Y + 2, 60, 28);
        h.fillStyle = gray(170 + rng() * 50 | 0); h.fillRect(X + 2, Y + 2, 60, 28);
        r.fillStyle = gray(150 + rng() * 80 | 0); r.fillRect(X + 2, Y + 2, 60, 28);
      }
      speckle(c, s, 6000, 0, 110, 3, .35); speckle(h, s, 5000, 80, 220, 3, .4); }),
    concrete: pbr(512, (c, h, r, s) => { fill(c, '#6c6d6b', s); fill(h, gray(128), s); fill(r, gray(200), s);
      speckle(c, s, 9000, 60, 150, 4, .6); speckle(h, s, 6000, 80, 180, 3);
      for (let i = 0; i < 40; i++) { const x = rng() * s, g = c.createLinearGradient(0, 0, 0, s * rng()); g.addColorStop(0, 'rgba(10,12,10,.45)'); g.addColorStop(1, 'rgba(10,12,10,0)'); c.fillStyle = g; c.fillRect(x, 0, 4 + rng() * 22, s); r.fillStyle = 'rgba(40,40,40,.4)'; r.fillRect(x, 0, 6, s * .6); }
      cracks(c, h, s, 6); }),
    metal: pbr(256, (c, h, r, s) => { fill(c, '#9a9a9a', s); fill(r, gray(90), s);
      for (let x = 0; x < s; x++) { h.fillStyle = gray(128 + Math.sin(x / s * Math.PI * 24) * 110 | 0); h.fillRect(x, 0, 1, s); }
      speckle(c, s, 1500, 40, 190, 5, .5);
      for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(${90 + rng() * 50 | 0},45,20,.35)`; const x = rng() * s, y = rng() * s, w = rng() * 14; c.fillRect(x, y, w, w * 2); r.fillStyle = gray(220); r.fillRect(x, y, w, w * 2); } }, { strength: 2 }),
    wood: pbr(256, (c, h, r, s) => { fill(c, '#6b4a2b', s); fill(h, gray(150), s); fill(r, gray(170), s);
      for (let i = 0; i < 500; i++) { const y = rng() * s; c.fillStyle = `rgba(${rng() < .5 ? '30,16,6' : '160,120,80'},.3)`; c.fillRect(rng() * s - 60, y, 40 + rng() * 160, 1.5); h.fillStyle = 'rgba(40,40,40,.4)'; h.fillRect(rng() * s, y, 60, 1.5); }
      for (const g of [c, h]) { g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 6; for (let x = 0; x <= s; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); } g.lineWidth = 16; g.strokeRect(8, 8, s - 16, s - 16); } }),
    sand: pbr(512, (c, h, r, s) => { fill(c, '#b99663', s); fill(h, gray(128), s); fill(r, gray(235), s);
      speckle(c, s, 16000, 90, 190, 3, .35); speckle(h, s, 14000, 80, 180, 3);
      for (let i = 0; i < 40; i++) { h.strokeStyle = 'rgba(200,200,200,.35)'; h.lineWidth = 5; h.beginPath(); const y = rng() * s; h.moveTo(0, y); h.bezierCurveTo(s * .3, y + 20, s * .6, y - 20, s, y); h.stroke(); }
      speckle(c, s, 500, 40, 110, 5, .7); }, { repeat: [14, 44], strength: 2 }),
    plaster: pbr(256, (c, h, r, s) => { fill(c, '#cfc9bd', s); fill(h, gray(128), s); fill(r, gray(225), s);
      speckle(c, s, 5000, 170, 225, 3, .3); speckle(h, s, 5000, 100, 160, 2); }, { strength: 1.2 }),
    plank: pbr(512, (c, h, r, s) => { fill(h, gray(160), s); fill(r, gray(120), s);
      for (let i = 0; i < 8; i++) { let y = -rng() * 300; while (y < s) { const len = 200 + rng() * 260;
        c.fillStyle = `hsl(${24 + rng() * 8},${30 + rng() * 12}%,${24 + rng() * 9}%)`; c.fillRect(i * 64, y, 63, len - 1.5);
        h.fillStyle = gray(30); h.fillRect(i * 64 + 63, y, 1, len); h.fillRect(i * 64, y + len - 2, 64, 2); y += len; } }
      for (let i = 0; i < 1400; i++) { c.fillStyle = 'rgba(20,10,4,.18)'; c.fillRect(rng() * s, rng() * s, 1, 8 + rng() * 40); } }, { strength: 2 }),
    fabric: pbr(256, (c, h, r, s) => { fill(c, '#777', s); fill(h, gray(128), s); fill(r, gray(230), s);
      for (let i = 0; i < s; i += 3) { h.fillStyle = gray(90); h.fillRect(i, 0, 1, s); h.fillStyle = gray(180); h.fillRect(0, i, s, 1); }
      speckle(c, s, 4000, 80, 170, 2); }, { repeat: [3, 3] }),
  };
}

function boxUV(w, h, d, unit) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / unit, uv.getY(k) * dims[f][1] / unit); }
  return g;
}

function signTexture(text, color, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d'); g.fillStyle = '#050507'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(10, 10, 492, 140);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = color; g.shadowBlur = 18; g.fillStyle = color;
  g.font = 'bold 74px Arial Narrow, Arial'; g.fillText(text, 256, sub ? 66 : 82, 460);
  if (sub) { g.font = '30px Arial'; g.fillStyle = '#fff'; g.fillText(sub, 256, 124, 460); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function buildWorld(scene, renderer, T) {
  let colliders = [], batches = new Map(), root = new THREE.Group(); // çarpışma: {x0,x1,y0,y1,z0,z1}
  scene.add(root);
  const add = (mat, geo, x, y, z, ry = 0) => {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    geo.applyMatrix4(m);
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geo);
  };
  const solid = (x, z, w, d, h, y = 0) => colliders.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2 });
  const std = o => new THREE.MeshStandardMaterial(o);

  const M = {
    brick: std({ ...T.brick, color: 0xffffff }),
    brick2: std({ ...T.brick, color: 0x8a93a8 }),
    conc: std({ ...T.concrete }),
    dark: std({ ...T.concrete, color: 0x55585e }),
    red: std({ ...T.metal, color: 0x8c2a22, metalness: .55 }),
    blue: std({ ...T.metal, color: 0x23486b, metalness: .55 }),
    green: std({ ...T.metal, color: 0x2f5240, metalness: .55 }),
    iron: std({ color: 0x1b1d21, metalness: .8, roughness: .35 }),
    wood: std({ ...T.wood }),
    tarp: std({ ...T.fabric, color: 0x2e5566, side: THREE.DoubleSide }),
    tarp2: std({ ...T.fabric, color: 0x7a3b2a, side: THREE.DoubleSide }),
    winW: std({ color: 0x111111, emissive: 0xffc27a, emissiveIntensity: 1.6 }),
    winC: std({ color: 0x111111, emissive: 0x6fb6ff, emissiveIntensity: 1.1 }),
    winO: std({ color: 0x07090d, metalness: .9, roughness: .12 }),
    lampGlow: std({ color: 0, emissive: 0xffd9a0, emissiveIntensity: 9 }),
  };

  /* zemin: ıslak asfalt */
  T.asphalt.map.repeat.set(10, 52); T.asphalt.normalMap.repeat.set(10, 52); T.asphalt.roughnessMap.repeat.set(10, 52);
  const groundMat = std({ ...T.asphalt, metalness: 0 });
  groundMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + PUDDLE_GLSL)
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat wet=puddle(vW.xz); diffuseColor.rgb*=mix(1.,.38,wet);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor*.75,.04,wet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,wet));');
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36, 180), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.z = 62; ground.receiveShadow = true; root.add(ground);

  /* binalar */
  for (const side of [-1, 1]) {
    let z = -14;
    while (z < 132) {
      const len = 8 + rng() * 9, h = 8 + rng() * 9, x = side * (9 + 3);
      const mat = [M.brick, M.brick2, M.dark, M.brick][rng() * 4 | 0];
      add(mat, boxUV(6, h, len - .25, 3), x, h / 2, z + len / 2);
      add(M.conc, boxUV(6.5, .35, len - .1, 2), x, 3.5, z + len / 2);
      add(M.conc, boxUV(6.4, .5, len - .15, 2), x, h + .2, z + len / 2);
      const fx = side * 8.98;
      for (let y = 4.9; y < h - 1; y += 2.5) for (let wz = z + 1.5; wz < z + len - 1; wz += 2.3) {
        const r = rng(), mw = r < .14 ? M.winW : r < .2 ? M.winC : M.winO;
        add(mw, new THREE.BoxGeometry(.06, 1.35, 1.05), fx, y, wz);
        add(M.iron, new THREE.BoxGeometry(.2, .1, 1.3), fx, y - .75, wz);
        add(M.iron, new THREE.BoxGeometry(.08, 1.35, .06), fx - side * .04, y, wz);
        if (rng() < .12) add(M.conc, boxUV(.45, .45, .8, 1), side * 8.75, y - 1.15, wz);
      }
      // zemin kat: kepenk ve borular
      for (let wz = z + 2.2; wz < z + len - 2; wz += 4.4) add(M.green, boxUV(.1, 2.7, 3, 1.2), fx, 1.35, wz);
      add(M.iron, new THREE.CylinderGeometry(.08, .08, h, 8), side * 8.85, h / 2, z + .4);
      z += len;
    }
    solid(side * 12, 59, 6, 150, 20);
  }
  add(M.brick2, boxUV(18, 7, 1, 3), 0, 3.5, -10); solid(0, -10, 18, 1, 7);
  add(M.dark, boxUV(18, 8, 1, 3), 0, 4, 127); solid(0, 127, 18, 1, 8);
  add(M.blue, boxUV(6, 4.5, .2, 1.5), 0, 2.25, 126.4);

  /* siperler */
  const barrier = (x, z, ry = 0) => {
    add(M.conc, boxUV(2.2, .55, .7, 1.2), x, .275, z, ry); add(M.conc, boxUV(2.1, .55, .38, 1.2), x, .82, z, ry);
    const rot = Math.abs(Math.sin(ry)) > .5; solid(x, z, rot ? .7 : 2.2, rot ? 2.2 : .7, 1.1);
  };
  const crate = (x, z, s = 1.1, y = 0) => { add(M.wood, new THREE.BoxGeometry(s, s, s), x, y + s / 2, z, (rng() - .5) * .25); solid(x, z, s, s, s, y); };
  const container = (x, z, mat, along = false) => {
    const w = along ? 2.4 : 5.6, d = along ? 5.6 : 2.4;
    add(mat, boxUV(w, 2.6, d, 1.4), x, 1.3, z); solid(x, z, w, d, 2.6);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) add(M.iron, new THREE.BoxGeometry(.14, 2.66, .14), x + dx * w / 2, 1.33, z + dz * d / 2);
  };
  const car = (x, z, color, ry = 0) => {
    const body = std({ color, metalness: .75, roughness: .18 });
    const shape = (w, h, d, y, r) => { const s = new THREE.Shape(); const hw = d / 2, hh = h / 2;
      s.moveTo(-hw + r, -hh); s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r); s.lineTo(hw - r * .4, hh - r * .3); s.quadraticCurveTo(hw - r, hh, hw - r * 2, hh);
      s.lineTo(-hw + r * 2, hh); s.quadraticCurveTo(-hw + r, hh, -hw + r * .4, hh - r * .3); s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
      const g = new THREE.ExtrudeGeometry(s, { depth: w - .16, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 3 });
      g.translate(0, y, -(w - .16) / 2); g.rotateY(Math.PI / 2); return g; };
    const local = (mat, g, lx, ly, lz) => { g.translate(lx, ly, lz); g.rotateY(ry); add(mat, g.index ? g.toNonIndexed() : g, x, 0, z); };
    local(body, shape(1.85, .62, 4.3, .66, .28), 0, 0, 0);
    local(M.winO, shape(1.68, .55, 2.35, 1.24, .42), 0, 0, -.25);
    local(body, new THREE.BoxGeometry(1.55, .07, 1.2), 0, 1.53, -.3);
    for (const sx of [-.86, .86]) for (const sz of [-1.4, 1.4]) {
      const t = new THREE.CylinderGeometry(.36, .36, .26, 20); t.rotateZ(Math.PI / 2); local(M.iron, t, sx, .36, sz);
      const rim = new THREE.CylinderGeometry(.2, .2, .28, 10); rim.rotateZ(Math.PI / 2); local(M.conc, rim, sx, .36, sz);
    }
    const hl = std({ color: 0, emissive: 0xcfe4ff, emissiveIntensity: 4 }), tl = std({ color: 0, emissive: 0xff1508, emissiveIntensity: 4 });
    for (const sx of [-.6, .6]) { local(hl, new THREE.BoxGeometry(.3, .1, .05), sx, .75, 2.2); local(tl, new THREE.BoxGeometry(.34, .08, .05), sx, .78, -2.2); }
    const rot = Math.abs(Math.sin(ry)) > .5; solid(x, z, rot ? 4.4 : 1.95, rot ? 1.95 : 4.4, 1.45);
  };
  const stall = (x, z, mat) => {
    for (const dx of [-1.4, 1.4]) for (const dz of [-.9, .9]) add(M.iron, new THREE.CylinderGeometry(.04, .04, 2.4, 6), x + dx, 1.2, z + dz);
    const g = new THREE.PlaneGeometry(3.1, 2.3, 8, 4); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 2.2) * .07 - p.getZ(i) * .16);
    g.computeVertexNormals(); add(mat, g, x, 2.45, z);
    add(M.wood, new THREE.BoxGeometry(2.8, .95, .8), x, .48, z); solid(x, z, 2.8, .8, .95);
  };

  // bölüm 1: arka sokak
  car(-5.2, 7, 0x6a0d10); barrier(2.5, 11); crate(5.8, 14); crate(6.9, 14.3); crate(6.3, 14.1, .9, 1.1);
  barrier(-3, 19); car(4.6, 24, 0x10141c, .06); crate(-6.6, 26, 1.3); barrier(.5, 30); container(-5.5, 34, M.blue);
  // bölüm 2: pazar
  stall(-4.5, 47, M.tarp); stall(4.2, 51, M.tarp2); barrier(0, 55); stall(-5, 60, M.tarp2); stall(5, 66, M.tarp);
  crate(-1.5, 63, 1.2); crate(-.2, 63.2, 1.2); car(-3, 72, 0x1d2a3a, Math.PI / 2); barrier(4, 74, .0); crate(7, 57, 1.4);
  // bölüm 3: depo avlusu
  container(-5.8, 86, M.red, true); container(5.8, 90, M.green, true); barrier(0, 92); crate(-2.5, 99, 1.3); crate(3, 101, 1.3);
  container(-4.5, 108, M.blue); barrier(5, 106, Math.PI / 2); barrier(0, 113); container(5.8, 118, M.red, true); crate(-6.5, 119, 1.5);

  // çöp kutuları, variller, moloz
  const barrelMat = [M.red, M.blue, M.iron];
  for (let i = 0; i < 46; i++) {
    const x = (rng() < .5 ? -1 : 1) * (7.3 + rng()), z = rng() * 122;
    add(barrelMat[i % 3], new THREE.CylinderGeometry(.33, .33, .95, 14), x, .475, z); solid(x, z, .66, .66, .95);
  }
  for (let i = 0; i < 500; i++) add(i % 3 ? M.dark : M.wood, new THREE.BoxGeometry(.05 + rng() * .16, .015 + rng() * .04, .05 + rng() * .2), (rng() - .5) * 17, .02, rng() * 128 - 6, rng() * 3);

  // üstten sarkan kablolar
  for (let z = 4; z < 124; z += 7.5) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-9, 6 + rng() * 2, z), new THREE.Vector3(0, 4.9 + rng(), z + rng() * 2 - 1), new THREE.Vector3(9, 6 + rng() * 2, z + rng() * 3 - 1.5)]);
    add(M.iron, new THREE.TubeGeometry(c, 24, .018, 4), 0, 0, 0);
  }

  /* sokak lambaları */
  const lamps = [];
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1, x = side * 7.6, z = 2 + i * 11;
    add(M.iron, new THREE.CylinderGeometry(.07, .11, 5.2, 10), x, 2.6, z);
    add(M.iron, new THREE.BoxGeometry(1.5, .09, .09), x - side * .7, 5.15, z);
    add(M.iron, new THREE.BoxGeometry(.6, .14, .3), x - side * 1.35, 5.1, z);
    add(M.lampGlow, new THREE.BoxGeometry(.45, .04, .22), x - side * 1.35, 5.01, z);
    solid(x, z, .25, .25, 5);
    lamps.push({ pos: new THREE.Vector3(x - side * 1.35, 4.8, z), color: new THREE.Color(0xffb763), power: 38 });
  }

  /* neon tabelalar */
  const signs = [
    ['KARTAL KAFE', '#ff2d55', 'açık 24 saat', -1, 9], ['ECZANE', '#2dffb0', '', 1, 18], ['LOKANTA', '#ffb02d', 'çorba • döner', -1, 29],
    ['OTEL YILDIZ', '#2dc8ff', '', 1, 40], ['PAZAR', '#ff5a2d', 'gece çarşısı', -1, 50], ['SİNEMA', '#c04dff', '', 1, 62],
    ['ELEKTRONİK', '#2dc8ff', 'tamir', -1, 73], ['KUZGUN LOJİSTİK', '#ff2222', 'giriş yasak', 1, 84], ['DEPO 7', '#ffd42d', '', -1, 100], ['TEHLİKE', '#ff2222', '', 1, 112],
  ];
  for (const [text, color, sub, side, z] of signs) {
    const tex = signTexture(text, color, sub);
    const m = std({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 2.6, color: 0x222222 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.06), m);
    sign.position.set(side * 8.7, 3.6, z); sign.rotation.y = -side * Math.PI / 2; root.add(sign);
    add(M.iron, new THREE.BoxGeometry(.2, 1.2, 3.55), side * 8.84, 3.6, z);
    lamps.push({ pos: new THREE.Vector3(side * 7.8, 3.3, z), color: new THREE.Color(color), power: 14 });
  }

  const flush = () => {
    for (const [mat, list] of batches) {
      const geo = mergeGeometries(list.map(g => g.index ? g.toNonIndexed() : g));
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mat !== M.lampGlow; mesh.receiveShadow = true; root.add(mesh);
    }
  };
  flush();
  const city = { root, colliders, lamps };

  /* ---------- operasyon haritaları: her bölüm kendi numarasından üretilir ---------- */
  const tint = (tex, color, repeat, extra = {}) => {
    const t = {}; for (const k of ['map', 'normalMap', 'roughnessMap']) { t[k] = tex[k].clone(); if (repeat) t[k].repeat.set(...repeat); t[k].needsUpdate = true; }
    return std({ ...t, color, ...extra });
  };
  const flat = (color, extra = {}) => std({ color, roughness: .85, ...extra });
  const G = {
    bag: std({ ...T.fabric, color: 0xb49b6c }), army: std({ ...T.metal, color: 0x5b6140, metalness: .4 }), tent: std({ ...T.fabric, color: 0x6b6a48, side: THREE.DoubleSide }),
    hole: flat(0x0c0a08), fire: std({ color: 0, emissive: 0xff7a20, emissiveIntensity: 7 }), lamp: std({ color: 0, emissive: 0xffe2b0, emissiveIntensity: 5 }),
    trunk: std({ ...T.wood, color: 0x8a7050 }), palm: flat(0x41602a, { side: THREE.DoubleSide }), pine: flat(0x1e3a28), leaf: flat(0x35531f), rock: std({ ...T.concrete, color: 0x8a8680 }),
    snowcap: flat(0xe8eef6, { roughness: .5 }),
    sand: tint(T.sand, 0xffffff), snow: tint(T.plaster, 0xdfe6f0, [20, 62], { roughness: .7 }), grass: tint(T.sand, 0x5f7a3c), pave: tint(T.concrete, 0x6a6c70, [18, 56], { roughness: .55 }), rubble: tint(T.asphalt, 0x9a938a, [14, 44]),
    walls: {
      col: [0xffd9a0, 0xc9a06c, 0xf2e0c0].map(c => std({ ...T.concrete, color: c })), kar: [0x8a96a8, 0x6e5a4a, 0xb0b8c4].map(c => std({ ...T.concrete, color: c })),
      orman: [0x8a6a44, 0x6a5034, 0x9a7a50].map(c => std({ ...T.wood, color: c })), liman: [M.red, M.blue, M.green], harabe: [M.brick, M.brick2, M.dark],
    },
    plaster: [0xe8dfc8, 0xaec2b8, 0xc9b4a0, 0xa8b4c8, 0xd8c890, 0xb89a9a, 0xdddddd].map(c => std({ ...T.plaster, color: c })),
    floors: [tint(T.plank, 0xffffff, [9, 34]), tint(T.plank, 0x8a6a58, [9, 34]), tint(T.concrete, 0x8a8a8a, [6, 44], { roughness: .4 }), tint(T.plaster, 0x6a645a, [12, 88], { roughness: .25 })],
    low: [std({ ...T.wood, color: 0x8a6a4c }), std({ ...T.concrete, color: 0x66706c }), std({ ...T.wood, color: 0x4a3428 })],
    ceil: std({ ...T.plaster, color: 0x9a968e }), cloth: [0x5a3030, 0x35485c, 0x46523a, 0x8c94a8].map(c => std({ ...T.fabric, color: c })),
  };

  function begin() { root = new THREE.Group(); colliders = []; batches = new Map(); scene.add(root); return { root, colliders, lamps: [] }; }
  function addFloor(mat, w, d, z) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.z = z; m.receiveShadow = true; root.add(m); }

  function buildOutdoor(seed, biome) {
    const map = begin(), r = mulberry(seed * 7919 + 17), pick = a => a[r() * a.length | 0];
    const walls = G.walls[biome];
    addFloor({ col: G.sand, kar: G.snow, orman: G.grass, liman: G.pave, harabe: G.rubble }[biome], 60, 190, 62);

    const sandbags = (x, z, w = 2.6) => {
      for (let row = 0; row < 4; row++) for (let k = 0; k < w / .52 - (row % 2); k++) { const g = new THREE.SphereGeometry(.3, 10, 7); g.scale(.98, .5, .72); add(biome === 'kar' ? G.snowcap : G.bag, g, x - w / 2 + .28 + k * .52 + (row % 2) * .26, .14 + row * .26, z, (r() - .5) * .15); }
      solid(x, z, w, .55, 1.08);
    };
    const truck = (x, z) => {
      add(G.army, boxUV(2.3, 1.7, 3.4, 1.4), x, 1.7, z - .6); add(G.army, boxUV(2.3, 1.3, 1.6, 1.4), x, 1.45, z + 2); add(M.winO, new THREE.BoxGeometry(2, .55, .05), x, 1.75, z + 2.82);
      for (const sx of [-1.05, 1.05]) for (const sz of [-1.7, -.3, 2.1]) add(M.iron, new THREE.CylinderGeometry(.5, .5, .36, 18).rotateZ(Math.PI / 2), x + sx, .5, z + sz);
      solid(x, z + .3, 2.4, 5.4, 2.6);
    };
    const tent = (x, z) => { const s = new THREE.Shape([new THREE.Vector2(-1.7, 0), new THREE.Vector2(0, 2.1), new THREE.Vector2(1.7, 0)]); add(G.tent, new THREE.ExtrudeGeometry(s, { depth: 3.4, bevelEnabled: false }), x, 0, z - 1.7); solid(x, z, 2.8, 3.4, 1.6); };
    const rock = (x, z, s = 1) => { const g = new THREE.DodecahedronGeometry(.8 * s, 1); g.scale(1.25, .8, 1); add(G.rock, g, x, .45 * s, z, r() * 3); if (biome === 'kar') { const c = new THREE.SphereGeometry(.55 * s, 10, 6); c.scale(1.3, .35, 1); add(G.snowcap, c, x, 1.0 * s, z); } solid(x, z, 1.8 * s, 1.5 * s, 1.1 * s); };
    const log = (x, z) => { add(G.trunk, new THREE.CylinderGeometry(.38, .42, 3.2, 12).rotateZ(Math.PI / 2), x, .4, z); add(G.trunk, new THREE.CylinderGeometry(.32, .34, 2.8, 12).rotateZ(Math.PI / 2), x + .2, 1.02, z); solid(x, z, 3.2, .8, 1.3); };
    const ruin = (x, z) => { const w = 2.4 + r() * 1.6; for (let k = 0; k < w / .6; k++) { const h = .5 + r() * 1.3; add(pick(walls), boxUV(.6, h, .4, 1.6), x - w / 2 + .3 + k * .6, h / 2, z); } solid(x, z, w, .45, 1.2); };
    const palm = (x, z) => {
      const top = new THREE.Vector3(x + r() - .5, 5 + r() * 1.5, z + r() - .5);
      add(G.trunk, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 3, z), top), 14, .16, 8), 0, 0, 0);
      for (let k = 0; k < 9; k++) { const g = new THREE.PlaneGeometry(.7, 2.8, 2, 8); g.rotateX(-Math.PI / 2); g.translate(0, 0, 1.4); const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const t = p.getZ(i) / 2.8; p.setY(i, .5 * t - 1.6 * t * t); p.setX(i, p.getX(i) * (1 - t * .9)); } g.computeVertexNormals(); add(G.palm, g, top.x, top.y, top.z, k * .7 + r() * .3); }
      solid(x, z, .4, .4, 4);
    };
    const pine = (x, z) => { const h = 4 + r() * 4; add(G.trunk, new THREE.CylinderGeometry(.14, .24, h * .4, 8), x, h * .2, z);
      for (let k = 0; k < 4; k++) { const rad = 1.7 - k * .33; add(G.pine, new THREE.ConeGeometry(rad, h * .3, 11), x, h * (.33 + k * .18), z, r()); if (biome === 'kar') add(G.snowcap, new THREE.ConeGeometry(rad * .55, h * .13, 11), x, h * (.41 + k * .18), z, r()); }
      solid(x, z, .5, .5, 4); };
    const tree = (x, z) => { const h = 3 + r() * 2.5; add(G.trunk, new THREE.CylinderGeometry(.16, .3, h, 9), x, h / 2, z); for (let k = 0; k < 6; k++) add(pick([G.leaf, G.pine]), new THREE.IcosahedronGeometry(.8 + r() * .7, 1), x + (r() - .5) * 1.8, h + (r() - .2) * 1.4, z + (r() - .5) * 1.8); solid(x, z, .55, .55, 4); };
    const stack = (x, z) => { const along = r() < .6, levels = r() < .3 ? 2 : 1; for (let l = 0; l < levels; l++) add(pick(walls), boxUV(along ? 2.4 : 5.2, 2.55, along ? 5.2 : 2.4, 1.4), x, 1.3 + l * 2.6, z, (r() - .5) * .06); solid(x, z, along ? 2.4 : 5.2, along ? 5.2 : 2.4, 2.6 * levels); };
    const barrel = (x, z) => { add(pick([M.red, M.blue, M.iron]), new THREE.CylinderGeometry(.34, .34, .95, 14), x, .475, z); solid(x, z, .68, .68, .95); };

    // kenarlar
    for (const side of [-1, 1]) {
      let z = -12;
      while (z < 130) {
        if (biome === 'orman') { pine(side * (9.6 + r() * 1.5), z); tree(side * (12.5 + r() * 3), z + 1.2); if (r() < .5) rock(side * 10, z + 1.5, 1.2); z += 2 + r() * 1.5; continue; }
        const len = 6 + r() * 8, x = side * (11.6 + r() * .8), face = x - side * 3, mat = pick(walls);
        if (biome === 'liman') { const levels = 1 + (r() * 3 | 0); for (let l = 0; l < levels; l++) add(pick(walls), boxUV(2.6, 2.55, len - .5, 1.4), side * (9.9 + r() * .5), 1.3 + l * 2.6, z + len / 2);
          if (r() < .3) { add(M.iron, new THREE.BoxGeometry(.5, 14, .5), side * 14, 7, z); add(G.army, new THREE.BoxGeometry(11, .5, .6), side * 10, 13.5, z); } z += len; continue; }
        const h = biome === 'harabe' ? 3 + r() * 9 : 3.2 + r() * 3.6;
        add(mat, boxUV(6, h, len - .9, 3), x, h / 2, z + len / 2);
        if (biome === 'kar') { const roof = new THREE.CylinderGeometry(.01, 4.4, 2, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(1, 1, len / 6.4); add(G.snowcap, roof, x, h + 1, z + len / 2); }
        else if (biome === 'harabe') for (let k = 0; k < 6; k++) add(mat, boxUV(1 + r(), .4 + r() * 1.6, len / 8, 2), x + (r() - .5) * 4, h + .3, z + r() * len, r());
        else add(mat, boxUV(6.3, .45, len - .7, 2), x, h + .2, z + len / 2);
        add(G.hole, new THREE.BoxGeometry(.08, 2.2, 1.1), face, 1.1, z + len * .3);
        for (let wz = z + len * .55; wz < z + len - 1; wz += 1.8) { const win = biome === 'kar' && r() < .5 ? M.winW : G.hole; add(win, new THREE.BoxGeometry(.08, .8, .8), face, 2.1, wz); if (h > 5) add(win, new THREE.BoxGeometry(.08, .8, .8), face, 4.3, wz); }
        z += len;
      }
      solid(side * 12, 59, 6.4, 150, 20);
    }
    for (const z of [-10, 127]) { add(pick(walls), boxUV(20, 5, 1, 3), 0, 2.5, z); solid(0, z, 20, 1, 6); }

    // siperler: her haritada farklı yerde ve türde
    const covers = {
      col: [sandbags, sandbags, truck, tent, (x, z) => crate(x, z, 1.2), barrel], kar: [rock, rock, sandbags, log, truck, pine],
      orman: [log, rock, tree, pine, tent, sandbags], liman: [stack, stack, (x, z) => crate(x, z, 1.3), barrel, truck, barrier],
      harabe: [ruin, ruin, barrier, (x, z) => car(x, z, pick([0x2a2018, 0x3a3a3a, 0x40120e]), r() < .5 ? 0 : Math.PI / 2), sandbags, barrel],
    }[biome];
    for (let z = 10; z < 122; z += 5 + r() * 4.5) {
      pick(covers)((r() - .5) * 11, z);
      if (r() < .45) pick(covers)((r() < .5 ? -1 : 1) * (4 + r() * 2.5), z + 2.5 + r());
    }
    if (biome === 'col') for (let i = 0; i < 9; i++) palm((i % 2 ? 1 : -1) * (7.4 + r()), 6 + i * 13 + r() * 4);
    for (let i = 0; i < 600; i++) add(biome === 'kar' ? G.snowcap : biome === 'orman' ? pick([G.leaf, G.trunk]) : pick([G.rock, G.trunk]), new THREE.DodecahedronGeometry(.02 + r() * (i % 40 ? .07 : .28), 0), (r() - .5) * 17, .02, r() * 136 - 9, r() * 3);
    for (let i = 0; i < 9; i++) { // ateş varilleri
      const x = (i % 2 ? 1 : -1) * 7.6, z = 9 + i * 13 + r() * 5;
      add(M.iron, new THREE.CylinderGeometry(.34, .34, .9, 14), x, .45, z); add(G.fire, new THREE.CylinderGeometry(.27, .2, .08, 10), x, .93, z); solid(x, z, .7, .7, .95);
      map.lamps.push({ pos: new THREE.Vector3(x, 1.5, z), color: new THREE.Color(0xff8a30), power: 16 });
    }
    flush(); return map;
  }

  /* kapalı bina baskını: avlu + kırılacak kapı + dört farklı plan */
  function buildIndoor(seed, plan) {
    const map = begin(), r = mulberry(seed * 104729 + 5), pick = a => a[r() * a.length | 0];
    const H = plan === 'depo' ? 5 : 3.2, F = 8, END = 122;
    const mA = pick(G.plaster), mB = pick(G.plaster), low = pick(G.low), cloth = pick(G.cloth);
    const lampColor = pick([0xffd9a8, 0xffc080, 0xcfe0ff, 0xe8ffe0, 0xffb0a0]);
    map.spots = [];
    addFloor(plan === 'depo' ? G.pave : pick(G.floors), 18.4, END - F + 6, (F + END + 6) / 2);
    addFloor(G.rubble, 18.4, F + 12, (F - 12) / 2);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(18.4, END + 5 - F), std({ ...T.plaster, color: 0x9a968e, shadowSide: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (F + END + 5) / 2); ceil.castShadow = true; root.add(ceil);

    const wall = (x, z, wd, dp, mat, h = H) => { if (wd < .05 || dp < .05) return; add(mat, boxUV(wd, h, dp, 2.4), x, h / 2, z); solid(x, z, wd, dp, h); add(low, boxUV(wd + .04, .9, dp + .04, 1.6), x, .45, z); };
    const frame = (x, z, alongX) => { // kapı boşluğu: söve ve üst duvar
      add(mA, boxUV(alongX ? 1.9 : .22, H - 2.4, alongX ? .22 : 1.9, 2.4), x, (H + 2.4) / 2, z);
      for (const d of [-.99, .99]) add(G.hole, new THREE.BoxGeometry(alongX ? .09 : .3, 2.4, alongX ? .3 : .09), x + (alongX ? d : 0), 1.2, z + (alongX ? 0 : d));
    };
    // x (ya da z) boyunca, bir kapı boşluklu duvar
    const wallX = (x0, x1, z, door, mat) => { wall((x0 + door - .95) / 2, z, door - .95 - x0, .22, mat); wall((door + .95 + x1) / 2, z, x1 - door - .95, .22, mat); frame(door, z, true); };
    const wallZ = (z0, z1, x, door, mat) => { wall(x, (z0 + door - .95) / 2, .22, door - .95 - z0, mat); wall(x, (door + .95 + z1) / 2, .22, z1 - door - .95, mat); frame(x, door, false); };

    const table = (x, z) => { add(low, new THREE.BoxGeometry(1.5, .08, .9), x, .78, z); for (const dx of [-.65, .65]) for (const dz of [-.36, .36]) add(G.hole, new THREE.BoxGeometry(.07, .76, .07), x + dx, .38, z + dz); solid(x, z, 1.5, .9, .82); };
    const sofa = (x, z) => { add(cloth, new THREE.BoxGeometry(2.1, .45, .9), x, .28, z); add(cloth, new THREE.BoxGeometry(2.1, .55, .25), x, .72, z + .34); solid(x, z, 2.1, .9, 1); };
    const bed = (x, z) => { add(low, new THREE.BoxGeometry(1.7, .35, 2.3), x, .2, z); add(cloth, new THREE.BoxGeometry(1.6, .22, 2.2), x, .48, z); solid(x, z, 1.7, 2.3, .65); };
    const cabinet = (x, z) => { add(low, boxUV(1.3, 2.1, .55, 1), x, 1.05, z); solid(x, z, 1.3, .55, 2.1); };
    const shelves = (x, z) => { for (let k = 0; k < 4; k++) add(M.iron, new THREE.BoxGeometry(1.8, .05, .6), x, .3 + k * .55, z); for (let k = 0; k < 7; k++) add(M.wood, new THREE.BoxGeometry(.4, .3, .4), x - .65 + (k % 4) * .43, .48 + (k % 3) * .55, z); solid(x, z, 1.8, .6, 2); };
    const desk = (x, z) => { table(x, z); add(G.hole, new THREE.BoxGeometry(.55, .35, .05), x, 1.05, z); add(M.winC, new THREE.BoxGeometry(.5, .3, .01), x, 1.05, z - .032); };
    const lamp = (x, z, power = 12) => { add(G.lamp, r() < .5 ? new THREE.CylinderGeometry(.22, .22, .05, 14) : new THREE.BoxGeometry(1.1, .05, .18), x, H - .06, z); map.lamps.push({ pos: new THREE.Vector3(x, H - .4, z), color: new THREE.Color(lampColor), power: power * (H > 4 ? 1.7 : 1) }); };
    const spotIn = (x0, x1, z0, z1, n) => { for (let k = 0; k < n; k++) map.spots.push({ x: x0 + .8 + r() * Math.max(.1, x1 - x0 - 1.6), z: z0 + .8 + r() * Math.max(.1, z1 - z0 - 1.6) }); };
    const furnish = (x0, x1, z0, z1, items, count) => { for (let k = 0; k < count; k++) pick(items)(x0 + 1.4 + r() * Math.max(.1, x1 - x0 - 2.8), z0 + 1.6 + r() * Math.max(.1, z1 - z0 - 3.2)); };
    const home = [table, sofa, bed, cabinet, shelves];

    if (plan === 'koridor') {
      const hw = 1.8 + r() * 1.2;
      for (let z0 = F, k = 0; z0 < END - 6; k++) {
        const z1 = Math.min(END, z0 + 8 + r() * 6), mid = (z0 + z1) / 2;
        lamp(0, mid, 10);
        for (const s of [-1, 1]) {
          const door = z0 + 1.6 + r() * (z1 - z0 - 3.2), a = s < 0 ? -9 : hw, b = s < 0 ? -hw : 9;
          wallZ(z0, z1, s * hw, door, r() < .5 ? mA : mB); wall((a + b) / 2, z1, b - a, .22, mB);
          lamp((a + b) / 2, mid, 11); furnish(a, b, z0, z1, home, 2); spotIn(a, b, z0, z1, 3);
        }
        spotIn(-hw, hw, z0, z1, 1); z0 = z1;
      }
    } else if (plan === 'daire') { // iç içe odalar: her duvarda kapı, koridor yok
      const xs = [-9, -3.4 + r(), 2.4 + r(), 9];
      const zs = [F]; while (zs[zs.length - 1] < END - 14) zs.push(zs[zs.length - 1] + 8 + r() * 5); zs.push(END);
      for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < 3; i++) {
        const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
        if (j < zs.length - 2) wallX(x0, x1, z1, x0 + 1.3 + r() * (x1 - x0 - 2.6), mA);
        if (i < 2) wallZ(z0, z1, x1, z0 + 1.3 + r() * (z1 - z0 - 2.6), mB);
        lamp((x0 + x1) / 2, (z0 + z1) / 2, 10); furnish(x0, x1, z0, z1, home, 1); spotIn(x0, x1, z0, z1, 2);
      }
    } else if (plan === 'depo') { // yüksek tavanlı depo: raflar, sandık yığınları, sütunlar, ofis kabini
      for (let z = F + 8; z < END - 6; z += 7 + r() * 4) {
        for (const x of [-4.5, 4.5]) wall(x + (r() - .5), z, .6, .6, G.rock);
        lamp(-4.5, z + 3, 13); lamp(4.5, z + 3, 13);
        const layout = r() * 3 | 0;
        if (layout === 0) for (const x of [-6.8, -1.2 + r() * 2.4, 6.8]) { shelves(x, z + 2); shelves(x, z + 3.4); }
        else if (layout === 1) for (let k = 0; k < 5; k++) { const x = (r() - .5) * 14, zz = z + r() * 5; crate(x, zz, 1.2); if (r() < .5) crate(x, zz, .9, 1.2); }
        else { const s = r() < .5 ? -1 : 1; wallZ(z, z + 6, s * 4.6, z + 3, mB); wall(s * 6.8, z + 6, 4.4, .22, mB); desk(s * 7, z + 2); pick([truckBox, shelves])(-s * 4, z + 3); }
        spotIn(-8.5, 8.5, z, z + 7, 4);
      }
    } else { // ofis: tam genişlikte bölmeler, kapı bir sağda bir solda
      let side = r() < .5 ? -1 : 1;
      for (let z0 = F; z0 < END - 6;) {
        const z1 = Math.min(END, z0 + 11 + r() * 7);
        if (z1 < END) wallX(-9, 9, z1, side * (3.5 + r() * 3.8), mA);
        side = -side;
        lamp(-4.5, (z0 + z1) / 2, 12); lamp(4.5, (z0 + z1) / 2, 12);
        for (let x = -6 + r(); x < 7; x += 3.8) for (let z = z0 + 3; z < z1 - 3; z += 3.6) if (r() < .6) { desk(x, z); if (r() < .5) wall(x + 1.1, z, .1, 1.6, mB, 1.5); }
        if (r() < .7) cabinet((r() < .5 ? -1 : 1) * 8.3, z0 + 2 + r() * 5);
        spotIn(-8.5, 8.5, z0, z1, 6); z0 = z1;
      }
    }
    function truckBox(x, z) { add(M.green, boxUV(2.4, 2, 4, 1.4), x, 1, z); solid(x, z, 2.4, 4, 2); }

    // yan ve arka duvarlar, bina cephesi, avlu
    wall(-9.15, 58, .3, 138, mA); wall(9.15, 58, .3, 138, mA); wall(0, -10.8, 18, .3, mB); wall(0, 126.8, 18, .3, mB);
    wall(-5.05, F, 7.9, .4, M.brick, H); wall(5.05, F, 7.9, .4, M.brick, H);
    add(M.brick, boxUV(2.2, H - 2.5, .4, 3), 0, (H + 2.5) / 2, F); add(M.brick, boxUV(18.4, 3.4, .5, 3), 0, H + 1.7, F);
    for (const x of [-6.2, -3, 3, 6.2]) add(r() < .5 ? M.winW : M.winO, new THREE.BoxGeometry(1.1, .9, .05), x, 1.9, F - .22);
    add(G.lamp, new THREE.BoxGeometry(.5, .1, .15), 0, 2.75, F - .3); map.lamps.push({ pos: new THREE.Vector3(0, 2.8, F - 1.2), color: new THREE.Color(0xffc27a), power: 12 });
    for (const s of [-1, 1]) { crate(s * (6 + r() * 1.5), 2 + r() * 3, 1.1); add(M.iron, new THREE.CylinderGeometry(.34, .34, .95, 14), s * 7.8, .475, -2 + r() * 6); }
    flush();

    // kapı: ayrı nesne, kırılınca menteşesinden açılır
    const pivot = new THREE.Group(); pivot.position.set(-1.1, 0, F);
    const leaf = new THREE.Mesh(boxUV(2.2, 2.5, .1, 2.2), M.wood); leaf.position.set(1.1, 1.25, 0); leaf.castShadow = leaf.receiveShadow = true; pivot.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), M.iron); knob.position.set(1.9, 1.1, -.1); pivot.add(knob); root.add(pivot);
    const block = { x0: -1.1, x1: 1.1, y0: 0, y1: 2.6, z0: F - .12, z1: F + .12 };
    colliders.push(block);
    map.door = {
      z: F, pivot, open: false,
      reset() { this.open = false; this.target = 0; this.speed = 0; pivot.rotation.set(0, 0, 0); if (!map.colliders.includes(block)) map.colliders.push(block); },
      breach(speed) { this.open = true; this.speed = speed; const i = map.colliders.indexOf(block); if (i >= 0) map.colliders.splice(i, 1); },
      update(dt) { if (this.open) pivot.rotation.y = Math.max(-1.9, pivot.rotation.y - this.speed * dt); },
    };
    return map;
  }

  /* gökyüzü ve ortam yansıması */
  scene.background = new THREE.Color();
  scene.fog = new THREE.FogExp2(0, .017);
  const hdr = await new RGBELoader().loadAsync('assets/night.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromEquirectangular(hdr).texture;
  pm.dispose(); hdr.dispose();

  const hemi = new THREE.HemisphereLight(); scene.add(hemi);
  const moon = new THREE.DirectionalLight();
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
  moon.shadow.bias = -.0004; moon.shadow.normalBias = .03; moon.shadow.radius = 4;
  scene.add(moon, moon.target);

  // hareketli nokta ışık havuzu: en yakın lambalar
  const pool = [];
  for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffffff, 0, 20, 1.7); scene.add(l); pool.push(l); }

  const rain = makeRain(); scene.add(rain.group);

  const snow = makeSnow(); scene.add(snow.group);
  const NIGHT = { sky: 0x0b1228, hemi: [0x6f8ac8, 0x3a2c1c, 1.6], sun: [0xaac4ff, 1.9, -8, 16, -6], env: .8, lamps: 1, exposure: 1.4, bloom: .38 };
  const TIMES = {
    gunduz: { sky: 0x8fb4dc, hemi: [0xd8e6ff, 0xc0a070, 2.4], sun: [0xfff0d4, 3.2, 9, 15, -7], env: .7, lamps: 0, exposure: .94, bloom: .16 },
    aksam: { sky: 0x8a5a58, hemi: [0xe0b0a8, 0x5a4438, 2.1], sun: [0xff9a55, 3.2, 12, 11, -10], env: 1.1, lamps: .7, exposure: 1.15, bloom: .3 },
    gece: NIGHT,
  };
  const FOG = { col: [0xc9b390, .0085], kar: [0xc8d4e4, .016], orman: [0x8a9c86, .019], liman: [0x7c8a96, .012], harabe: [0x8a8078, .014] };
  const api = { colliders: city.colliders, lights: pool, theme: null, update, setTheme };
  let made = null, madeKey = '';
  /* bölüm bilgisine göre haritayı ve ışığı kurar */
  function setTheme(c) {
    let t;
    if (!c.mission) t = { map: city, sky: 0x0a0f1a, fog: [0x0c121f, .017], hemi: [0x5a74a8, 0x1a1512, 1.15], sun: [0x9db8ff, 1.5, 7, 18, -9], env: .9, rain: true, wet: 1, lamps: 1, exposure: 1.35, bloom: .38 };
    else {
      const key = c.theme === 'ic' ? 'ic' + c.n : c.biome + c.n;
      if (key !== madeKey) { // eski haritayı bellekten at, yenisini üret
        if (made) { scene.remove(made.root); made.root.traverse(o => o.geometry?.dispose()); }
        made = c.theme === 'ic' ? buildIndoor(c.n, c.plan) : buildOutdoor(c.n, c.biome); madeKey = key;
      }
      if (c.theme === 'ic') t = { map: made, sky: 0x141c30, fog: [0x17130f, .006], hemi: [0xfff0dc, 0x6a5a48, 1.15], sun: [0xaac4ff, 1.6, -5, 16, -9], env: .3, wet: 0, lamps: 1, exposure: 1.18, bloom: .28 };
      else {
        const base = TIMES[c.time], fog = new THREE.Color(FOG[c.biome][0]); if (c.time === 'gece') fog.multiplyScalar(.12); if (c.time === 'aksam') fog.multiply(new THREE.Color(0xc08878));
        t = { ...base, map: made, fog: [fog, FOG[c.biome][1]], wet: 0, snow: c.biome === 'kar', rain: c.time === 'gece' && (c.biome === 'orman' || c.biome === 'harabe'),
          sky: c.biome === 'kar' && c.time === 'gunduz' ? 0xb8c8dc : base.sky, exposure: c.biome === 'kar' ? base.exposure * .82 : base.exposure };
      }
    }
    made?.door?.reset(); api.door = c.theme === 'ic' ? made.door : null; api.spots = c.theme === 'ic' ? made.spots : null;
    api.theme = t; city.root.visible = t.map === city; if (made) made.root.visible = t.map === made;
    api.colliders = t.map.colliders;
    scene.background.set(t.sky); scene.fog.color.set(t.fog[0]); scene.fog.density = t.fog[1];
    hemi.color.set(t.hemi[0]); hemi.groundColor.set(t.hemi[1]); hemi.intensity = t.hemi[2];
    moon.color.set(t.sun[0]); moon.intensity = t.sun[1]; scene.environmentIntensity = t.env;
    rain.group.visible = !!t.rain; snow.group.visible = !!t.snow;
    return t;
  }

  function update(dt, time, focus, camera) {
    const t = api.theme;
    moon.position.set(focus.x + t.sun[2], t.sun[3], focus.z + t.sun[4]); moon.target.position.copy(focus);
    const near = t.map.lamps.map(l => [l, l.pos.distanceToSquared(focus) - (l.pos.z > focus.z ? 90 : 0)]).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < 6; i++) { const l = near[i]?.[0]; if (l) { pool[i].position.copy(l.pos); pool[i].color.copy(l.color); } pool[i].intensity = l ? l.power * t.lamps : 0; }
    if (t.rain) rain.update(dt, time, camera);
    if (t.snow) snow.update(time, camera);
    api.door?.update(dt);
  }
  setTheme({});
  return api;
}

/* ---------- kar ---------- */
function makeSnow() {
  const N = 2600, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([(rng() - .5) * 30, rng() * 12, (rng() - .5) * 30], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uni = { time: { value: 0 }, center: { value: new THREE.Vector3() } };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false,
    vertexShader: `uniform float time; uniform vec3 center; void main(){ vec3 p=position; p.x+=sin(time*.8+position.y*2.)*.35; p.y=mod(p.y-time*1.1,12.);
      p.xz=mod(p.xz-center.xz+15.,30.)-15.+center.xz; vec4 mv=viewMatrix*vec4(p,1.); gl_PointSize=clamp(28./-mv.z,1.,7.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(.95,.97,1.,.8*(1.-d*1.6)); }`,
  }));
  points.frustumCulled = false;
  const group = new THREE.Group(); group.add(points);
  return { group, update(time, camera) { uni.time.value = time; uni.center.value.copy(camera.position); } };
}

/* ---------- yağmur ---------- */
function makeRain() {
  const group = new THREE.Group();
  const N = 5000, base = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = (rng() - .5) * 30, y = rng() * 12, z = (rng() - .5) * 30;
    base.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const uni = { time: { value: 0 }, center: { value: new THREE.Vector3() } };
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float end; uniform float time; uniform vec3 center; varying float a;
      void main(){ vec3 p=position; p.xz=mod(p.xz-center.xz+15.,30.)-15.+center.xz; p.y=mod(p.y-time*13.,12.);
      p.y+=end*.42; p.x+=end*.03; vec4 mv=viewMatrix*vec4(p,1.); a=(1.-end*.8)*smoothstep(.8,4.,-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float a; void main(){ gl_FragColor=vec4(.42,.52,.68,a*.3); }`,
  }));
  lines.frustumCulled = false; group.add(lines);
  // yere düşen damla halkaları
  const S = 260, ring = new THREE.InstancedMesh(new THREE.RingGeometry(.75, 1, 12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x6f86a8, transparent: true, opacity: .28, depthWrite: false, blending: THREE.AdditiveBlending }), S);
  ring.frustumCulled = false; group.add(ring);
  const drops = Array.from({ length: S }, () => ({ x: 0, z: 0, t: rng() }));
  const d = new THREE.Object3D();
  return {
    group,
    update(dt, time, camera) {
      uni.time.value = time; uni.center.value.copy(camera.position);
      drops.forEach((p, i) => {
        p.t += dt * 3;
        if (p.t > 1) { p.t = 0; p.x = camera.position.x + (Math.random() - .5) * 22; p.z = camera.position.z + (Math.random() - .5) * 22; }
        d.position.set(p.x, .012, p.z); d.scale.setScalar(.015 + p.t * .09); d.updateMatrix(); ring.setMatrixAt(i, d.matrix);
      });
      ring.instanceMatrix.needsUpdate = true;
    },
  };
}
