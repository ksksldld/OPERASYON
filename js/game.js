import * as THREE from 'three';
import { loadCharacters } from './characters.js';
import { buildWorld, textures } from './world.js';
import { makePost } from './post.js';
import { gunModel } from './guns.js';
import { mission, rank, CAPTAIN } from './campaign.js';
import { makeBlood } from './blood.js';
import * as net from './online.js';
import { initAudio, sfx, speak, hush } from './audio.js';

const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const fwdOf = yaw => V(Math.sin(yaw), 0, Math.cos(yaw));
const rightOf = yaw => V(-Math.cos(yaw), 0, Math.sin(yaw));

let store = {};
try { store = window.localStorage; } catch {}
const touch = matchMedia('(pointer: coarse)').matches || /[?&]touch/.test(location.search);
const params = new URLSearchParams(location.search);
let high = params.has('q') ? params.get('q') === 'high' : (store.q ? store.q === 'high' : !touch);
document.body.classList.toggle('touch', touch);

/* ---------- temel ---------- */
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, .08, 200);
let world, chars, post, civilian, soldier, streetRifle, armyRifle;
let pixelRatio = Math.min(devicePixelRatio, high ? 1.5 : 1);
function resize() {
  renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  post?.setSize(innerWidth, innerHeight, pixelRatio);
}
addEventListener('resize', resize);

/* ---------- çarpışma ve ışın ---------- */
function rayWorld(o, d, max = 80) {
  let best = max, normal = null;
  if (d.y < -1e-4) { const t = -o.y / d.y; if (t > 0 && t < best) { best = t; normal = UP.clone(); } }
  for (const b of world.colliders) {
    let t0 = 0, t1 = best, axis = -1, sign = 0, miss = false;
    for (let i = 0; i < 3; i++) {
      const k = 'xyz'[i], lo = b[k + '0'], hi = b[k + '1'];
      if (Math.abs(d[k]) < 1e-8) { if (o[k] < lo || o[k] > hi) { miss = true; break; } continue; }
      let a = (lo - o[k]) / d[k], c = (hi - o[k]) / d[k], s = -1;
      if (a > c) { [a, c] = [c, a]; s = 1; }
      if (a > t0) { t0 = a; axis = i; sign = s; }
      if (c < t1) t1 = c;
      if (t0 > t1) { miss = true; break; }
    }
    if (!miss && axis >= 0 && t0 < best) { best = t0; normal = V().setComponent(axis, sign); }
  }
  return { t: best, normal };
}
function collide(p, r = .34) {
  for (let it = 0; it < 2; it++) for (const b of world.colliders) {
    if (b.y0 > 1) continue;
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
    else {
      const m = Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z);
      if (m === p.x - b.x0) p.x = b.x0 - r; else if (m === b.x1 - p.x) p.x = b.x1 + r; else if (m === p.z - b.z0) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
}
const sees = (a, b) => { const d = b.clone().sub(a); const l = d.length(); return rayWorld(a, d.divideScalar(l), l).t >= l - .05; };

/* ---------- silahlar ---------- */
const WEAPONS = {
  rifle: { name: 'M-7 KARTAL', mag: 30, reserve: 150, rate: .092, dmg: 24, auto: true, spread: .022, ads: .004, kick: .011, reload: 1.9, range: 80 },
  pistol: { name: 'DEV KARTAL .50', mag: 7, reserve: 70, rate: .24, dmg: 62, auto: false, spread: .014, ads: .003, kick: .045, reload: 1.5, range: 60 },
};

/* ---------- efektler ---------- */
const fx = [];
function addFx(obj, life, step) { scene.add(obj); fx.push({ obj, life, max: life, step }); }
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.35, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const sprite = (color, size, additive = true, opacity = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, opacity, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending })); s.scale.setScalar(size); return s; };
const flashLight = new THREE.PointLight(0xffb45a, 0, 9, 2); scene.add(flashLight);
function muzzleFlash(pos, dir) {
  for (let i = 0; i < 3; i++) { const s = sprite(new THREE.Color(9, 4.5, 1.4), .24 - i * .06); s.position.copy(pos).addScaledVector(dir, i * .09); s.material.rotation = Math.random() * 6; addFx(s, .045); }
  flashLight.position.copy(pos); flashLight.intensity = 14;
}
function tracer(a, b, color = new THREE.Color(7, 4, 1.2)) {
  const d = b.clone().sub(a), len = d.length(); if (len < 1.5) return; d.divideScalar(len);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, 1.4, 4), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending }));
  m.quaternion.setFromUnitVectors(UP, d);
  let s = .7;
  addFx(m, Math.min(.25, len / 140), dt => { s += dt * 140; m.position.copy(a).addScaledVector(d, Math.min(s, len - .7)); });
  m.position.copy(a).addScaledVector(d, s);
}
function sparks(p, n, color, count = 9, speed = 3) {
  for (let i = 0; i < count; i++) {
    const s = sprite(color, .035); s.position.copy(p);
    const v = V(Math.random() - .5, Math.random() - .3, Math.random() - .5).add(n).multiplyScalar(speed * (.4 + Math.random()));
    addFx(s, .2 + Math.random() * .25, dt => { v.y -= 9 * dt; s.position.addScaledVector(v, dt); });
  }
}
function puff(p, color, size, life, additive = false, op = .5) {
  const s = sprite(color, size, additive, op); s.position.copy(p);
  addFx(s, life, (dt, k) => { s.scale.setScalar(size * (1 + (1 - k) * 2.5)); s.material.opacity = op * k; s.position.y += dt * .3; });
}
const holes = [];
function bulletHole(p, n) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(.035, 8), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: .9, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.position.copy(p).addScaledVector(n, .006); m.lookAt(p.clone().add(n)); scene.add(m); holes.push(m);
  if (holes.length > 60) { const o = holes.shift(); scene.remove(o); o.geometry.dispose(); }
}
const casingGeo = new THREE.CylinderGeometry(.006, .006, .028, 6), casingMat = new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: .9, roughness: .3 });
function casing(p, right) {
  const m = new THREE.Mesh(casingGeo, casingMat); m.position.copy(p);
  const v = right.clone().multiplyScalar(1.3 + Math.random()).add(V(0, 1.8, 0)); const spin = V(Math.random() * 20, Math.random() * 20, 0);
  addFx(m, 1.2, dt => { v.y -= 9.8 * dt; m.position.addScaledVector(v, dt); m.rotation.x += spin.x * dt; m.rotation.z += spin.y * dt; if (m.position.y < .02) { m.position.y = .02; v.set(0, 0, 0); spin.set(0, 0, 0); } });
}

/* ---------- oyuncu ---------- */
const player = {
  pos: V(0, 0, 1), yaw: 0, pitch: 0, bodyYaw: 0, hp: 100, dead: false, lastHit: -9,
  weapon: 'pistol', ammo: {}, grenades: 3, cooldown: 0, reloading: 0, switching: 0, recoil: 0, bloom: 0, adsT: 0, combat: 0,
  crouch: false, rollT: 0, slideT: 0, moveDir: V(), speed: 0, actor: null, guns: {}, flinch: 0, stepDist: 0,
};
const input = { x: 0, y: 0, fire: false, fireHeld: false, ads: false, sprint: false };

function refill() {
  for (const k in WEAPONS) player.ammo[k] = { mag: WEAPONS[k].mag, res: WEAPONS[k].reserve };
  player.grenades = 3; player.hp = 100; player.dead = false; player.reloading = 0; player.crouch = false; player.rollT = player.slideT = 0;
}

/* Silahı göğüs hizasında konumlandırır, iki kolu IK ile kabzaya götürür */
function holdGun(actor, gun, { yaw, pitch, mode, recoil = 0, reload = 0, weight = 1, kind = 'rifle', cam = null, ads = 0, oneHand = false }) {
  const B = actor.bones;
  B.spine2.updateWorldMatrix(true, false); B.rArm.updateWorldMatrix(true, false); B.lArm.updateWorldMatrix(true, false);
  const chest = B.rArm.getWorldPosition(V()).add(B.lArm.getWorldPosition(V())).multiplyScalar(.5);
  const fwd = fwdOf(yaw), right = rightOf(yaw);
  let p = pitch, gy = yaw, off;
  const rifle = kind !== 'pistol';
  if (mode === 'aim') off = rifle ? [.1, -.035, .22] : [.04, .015, .44];
  else if (mode === 'sprint') { off = rifle ? [.09, -.24, .2] : [.2, -.4, .12]; p = rifle ? .35 : -.9; gy = yaw + (rifle ? .95 : 0); }
  else { off = rifle ? [.12, -.21, .2] : [.09, -.1, .36]; p = rifle ? -.55 : -.18; gy = yaw + (rifle ? .28 : .08); }
  const dir = V(Math.sin(gy) * Math.cos(p), Math.sin(p), Math.cos(gy) * Math.cos(p));
  if (reload > 0) { const k = Math.sin(Math.min(1, reload) * Math.PI); dir.y += k * .35; dir.addScaledVector(right, -k * .25).normalize(); }
  const aimRight = rightOf(gy), up = aimRight.clone().cross(dir).normalize();
  const gp = chest.clone().addScaledVector(aimRight, off[0]).addScaledVector(up, off[1]).addScaledVector(dir, off[2] - recoil * .09);
  gp.y += recoil * .012;
  if (cam) { // bodycam: silah kameraya göre durur
    let o = rifle ? [.15, -.2, .33] : [.07, -.118, .4];
    o = V(...o).lerp(V(0, -gun.userData.sight, rifle ? .34 : .42), ads);
    if (mode === 'sprint') o.set(.12, -.3, .3);
    gp.copy(cam.pos).addScaledVector(cam.right, o.x).addScaledVector(cam.up, o.y).addScaledVector(cam.fwd, o.z - recoil * .07);
  }
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(dir, V(), UP)); // +Z = namlu
  gun.quaternion.copy(q); gun.position.copy(gp); gun.updateMatrixWorld(true);
  const rightHand = gun.localToWorld(V(-.012, -.045, -.095));
  let leftHand = gun.localToWorld(gun.userData.left.clone().add(V(.03, -.035, rifle ? -.07 : -.07)));
  if (reload > .15 && reload < .8) {
    const k = Math.sin((reload - .15) / .65 * Math.PI);
    leftHand.lerp(B.hips.getWorldPosition(V()).addScaledVector(right, -.18).addScaledVector(fwd, .12), k);
  }
  const down = V(0, -1, 0);
  actor.ik('r', rightHand, right.clone().multiplyScalar(.8).add(down).addScaledVector(fwd, -.3), weight);
  if (!oneHand) actor.ik('l', leftHand, right.clone().multiplyScalar(-.55).add(down), weight);
  actor.orientHand('r', dir.clone().addScaledVector(aimRight, -.25).addScaledVector(up, -.1), up.clone().addScaledVector(dir, .35), weight);
  if (!oneHand) actor.orientHand('l', aimRight.clone().addScaledVector(dir, .6).addScaledVector(up, .25), dir.clone().addScaledVector(up, .4), weight);
  actor.curl(weight);
  return dir;
}

/* ---------- düşmanlar ---------- */
const actorPool = { thug: [], terror: [], boss: [] };
let actorN = 0, current = null;
function takeActor(kind) {
  let a = actorPool[kind].shift();
  if (!a) { a = kind === 'boss' ? chars.boss() : kind === 'terror' ? chars.terror(actorN++) : chars.thug(); a.kind = kind; a.gun = gunModel('rifle'); }
  else a.play('Idle_Loop', 0, { restart: true });
  return a;
}
const enemies = [];
const pickups = [];
class Enemy {
  constructor(x, z, { boss = false, delay = 0, hp = 100, aim = 1, alert = false } = {}) {
    this.boss = boss; this.aim = aim;
    this.actor = takeActor(boss ? 'boss' : current?.mission ? 'terror' : 'thug');
    this.pos = this.actor.root.position; this.pos.set(x, 0, z);
    if (boss) this.actor.root.scale.setScalar(1.18);
    this.gun = this.actor.gun; this.gun.rotation.set(0, 0, 0); scene.add(this.actor.root, this.gun);
    this.hp = this.max = boss ? 650 + hp * 3 : hp;
    this.guard = current?.mission ? Math.random() : 1; // davranış: devriye / çömel / dikil this.yaw = Math.PI; this.state = 'idle'; this.t = delay; this.burst = 0; this.shot = 0;
    this.stun = 0; this.dest = null; this.deadT = 0; this.alert = alert; this.crouch = false; this.focus = null; this.wound = null; this.stains = [];
    if (current?.mission) this.yaw = Math.random() * Math.PI * 2;
    this.actor.root.rotation.y = this.yaw;
  }
  get head() { return this.actor.bones.head.getWorldPosition(V()).add(V(0, .07, 0)); }
  get chest() { return this.actor.bones.spine2.getWorldPosition(V()); }
  get hips() { return this.actor.bones.hips.getWorldPosition(V()); }
  damage(n, headshot, explosive) {
    if (this.hp <= 0) return false;
    this.hp -= n; this.alert = true;
    if (this.hp <= 0) {
      this.actor.play('Death01', .1, { once: true, restart: true, speed: 1.15 }); this.deadT = 0;
      blood.pool(this.actor.bones.spine1);
      if (!this.boss && Math.random() < .55) dropPickup(this.pos.x, this.pos.z);
      return true;
    }
    if (explosive) { this.stun = .9; this.actor.play('Hit_Knockback', .05, { once: true, restart: true }); }
    else if (!this.boss || headshot) { this.stun = this.boss ? .2 : .38; this.actor.play(headshot ? 'Hit_Head' : 'Hit_Chest', .05, { once: true, restart: true, speed: 1.4 }); }
    return false;
  }
  clutch(dt) {
    const w = this.wound; if (!w) return;
    w.t -= dt; w.age += dt;
    if (w.t <= 0) { this.wound = null; return; }
    const a = this.actor, k = clamp(w.age / .22, 0, 1) * clamp(w.t / .35, 0, 1);
    const at = w.bone.localToWorld(w.local.clone());
    const side = w.key[0] === 'l' && /Arm/.test(w.key) ? 'r' : w.key[0] === 'r' && /Arm/.test(w.key) ? 'l' : this.hp > 0 ? 'l' : (w.key[0] === 'r' ? 'r' : 'l');
    const right = rightOf(this.yaw), fwd = fwdOf(this.yaw);
    if (/Leg/.test(w.key) && this.hp > 0) { a.twist('spine', right, -.45 * k); a.twist('spine1', right, -.35 * k); } // bacağa eğilir
    const palm = at.clone().addScaledVector(w.normal, .04);
    a.ik(side, palm, right.clone().multiplyScalar(side === 'r' ? 1 : -1).add(V(0, -.6, 0)).addScaledVector(fwd, .2), k);
    const across = right.clone().multiplyScalar(side === 'l' ? 1 : -1);
    a.orientHand(side, across.addScaledVector(w.normal, -.2).add(V(0, -.25, 0)), V(0, 1, 0), k);
    a.curl(k * .5);
    if (side === 'r' && this.hp > 0) { // silah yaralı sol elde sarkar
      a.bones.lHand.getWorldPosition(this.gun.position);
      this.gun.rotation.set(1.15, this.yaw, 0, 'YXZ');
    }
  }
  update(dt, time) {
    const a = this.actor;
    if (this.hp <= 0) {
      this.deadT += dt; a.update(dt); this.clutch(dt);
      // silah yere düşer
      this.gun.position.y = Math.max(.05, this.gun.position.y - dt * 2.5); this.gun.rotation.z = Math.min(1.5, this.gun.rotation.z + dt * 3);
      if (this.deadT > 9) this.pos.y -= dt * .25;
      return this.deadT < 13;
    }
    if (this.focus && (!allies.includes(this.focus) || this.focus.pos.distanceTo(this.pos) > 30)) this.focus = null;
    const prey = this.focus || player;
    const to = prey.pos.clone().sub(this.pos); to.y = 0; const dist = to.length();
    const eye = this.pos.clone().add(V(0, this.crouch ? 1.05 : 1.5, 0));
    const target = prey.pos.clone().add(V(0, prey === player && (player.crouch || player.slideT > 0) ? .8 : 1.3, 0));
    const see = !player.dead && dist < 45 && sees(eye, target);
    const facing = !current?.mission || dist < 4 || (to.x * Math.sin(this.yaw) + to.z * Math.cos(this.yaw)) / (dist || 1) > .25;
    if (!this.alert && see && dist < 24 && facing) { this.alert = true; this.t = Math.random() * .6 + .2; }
    this.stun -= dt; this.t -= dt;
    let moving = false, aimPitch = Math.atan2(target.y - 1.45, Math.max(dist, 1));
    if (this.alert && this.stun <= 0 && !player.dead && state === 'play') {
      this.yaw += angDiff(Math.atan2(to.x, to.z), this.yaw) * Math.min(1, dt * 8);
      if (this.t <= 0) {
        this.focus = allies.length && Math.random() < .35 ? allies[Math.random() * allies.length | 0] : null;
        if (see && dist < 30 && Math.random() < .62) { this.state = 'shoot'; this.burst = this.boss ? 9 : 3 + (Math.random() * 3 | 0); this.t = this.boss ? 1.9 : 1.6 + Math.random(); this.shot = .35; this.crouch = Math.random() < .35 && sees(this.pos.clone().add(V(0, 1.05, 0)), target); }
        else {
          this.state = 'move'; this.crouch = false; this.t = .8 + Math.random() * 1.2;
          const side = rightOf(this.yaw).multiplyScalar((Math.random() - .5) * 8);
          this.dest = this.pos.clone().addScaledVector(to.clone().normalize(), dist > 11 ? 5 : dist < 6 ? -4 : 0).add(side);
        }
      }
      if (this.state === 'move' && this.dest) {
        const d = this.dest.clone().sub(this.pos); d.y = 0;
        if (d.length() > .4) { d.normalize(); const before = this.pos.clone(); this.pos.addScaledVector(d, dt * (this.boss ? 1.9 : this.wound ? 1.1 : 3)); collide(this.pos); moving = this.pos.distanceTo(before) > dt; if (!moving) this.t = Math.min(this.t, .1); }
        else this.state = 'wait';
      }
    }
    // fark etmemiş düşman: kimi devriye gezer, kimi çömelip bekler
    if (!this.alert && this.stun <= 0 && current?.mission && state === 'play') {
      if (this.guard < .4) {
        if (this.t <= 0) { this.t = 2 + Math.random() * 4; this.dest = Math.random() < .7 ? this.pos.clone().add(V((Math.random() - .5) * 8, 0, (Math.random() - .5) * 8)) : null; }
        if (this.dest) {
          const d = this.dest.clone().sub(this.pos); d.y = 0;
          if (d.length() > .4) { this.yaw += angDiff(Math.atan2(d.x, d.z), this.yaw) * Math.min(1, dt * 5); const before = this.pos.clone(); this.pos.addScaledVector(d.normalize(), dt * 1.2); collide(this.pos); moving = this.pos.distanceTo(before) > dt * .6; if (!moving) this.dest = null; }
          else this.dest = null;
        }
      } else if (this.guard < .65) this.crouch = true;
    }
    a.root.rotation.y = this.yaw;
    if (this.stun <= 0) a.play(moving ? (this.alert ? 'Jog_Fwd_Loop' : 'Walk_Loop') : this.crouch ? 'Crouch_Idle_Loop' : 'Idle_Loop', .2);
    a.update(dt);
    const w = this.stun > 0 ? .15 : 1;
    const hurt = !!this.wound;
    const dir = holdGun(a, this.gun, { yaw: this.yaw, pitch: hurt ? -.6 : this.alert ? aimPitch : -.3, mode: this.alert && !moving && !hurt ? 'aim' : 'low', weight: hurt ? 1 : w, oneHand: hurt });
    this.clutch(dt);
    if (this.state === 'shoot' && this.burst > 0 && this.stun <= 0 && !this.wound && state === 'play' && !player.dead) {
      this.shot -= dt;
      if (this.shot <= 0) {
        this.shot = .11; this.burst--;
        const from = this.gun.localToWorld(this.gun.userData.muzzle.clone());
        muzzleFlash(from, dir); sfx.enemy(dist);
        let chance = clamp(.5 - dist * .013, .08, .42) * (player.speed > 3 ? .5 : 1) * (player.rollT > 0 ? .15 : 1);
        const open = sees(from, target);
        const hit = open && Math.random() < chance * this.aim;
        const end = hit ? target.clone() : target.clone().add(V((Math.random() - .5) * 1.8, (Math.random() - .3) * 1.2, (Math.random() - .5) * 1.8));
        const sdir = end.clone().sub(from).normalize();
        const r = rayWorld(from, sdir, 60);
        const stop = hit ? end : from.clone().addScaledVector(sdir, r.t);
        tracer(from, stop, new THREE.Color(7, 1.4, .8));
        if (!hit && r.normal) { sparks(stop, r.normal, new THREE.Color(5, 3, 1), 5); bulletHole(stop, r.normal); }
        if (hit && prey === player) hurtPlayer(this.boss ? 11 : 7, from);
      }
    }
    return true;
  }
  remove() {
    scene.remove(this.actor.root, this.gun);
    this.stains.forEach(m => m.removeFromParent());
    this.actor.mixer.stopAllAction(); this.actor.current = null; this.actor.root.scale.setScalar(1); actorPool[this.actor.kind].push(this.actor);
  }
}

function dropPickup(x, z) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(.34, .2, .22), new THREE.MeshStandardMaterial({ color: 0x2c3b24, roughness: .5, metalness: .5 }));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(.35, .04, .23), new THREE.MeshStandardMaterial({ color: 0, emissive: 0x39ff9a, emissiveIntensity: 2.5 }));
  g.add(box, stripe); g.position.set(x, .2, z); scene.add(g); pickups.push(g);
}

function hurtPlayer(n, from) {
  if (player.dead || (duel && clock < duel.safe)) return;
  player.hp -= n; player.lastHit = clock; player.flinch = 1; sfx.hurt(); player.combat = 3;
  const rel = angDiff(Math.atan2(from.x - player.pos.x, from.z - player.pos.z), player.yaw);
  const ind = $('dmgdir'); ind.style.transform = `translate(-50%,-50%) rotate(${-rel}rad)`; ind.style.opacity = 1;
  if (player.hp <= 0) {
    player.hp = 0; player.dead = true;
    if (current?.pvp && from && from.distanceTo(rival()?.pos || from) > 1) { duel.theirs++; net.send({ t: 'dead' }); queueMicrotask(duelCheck); }
    player.actor.play('Death01', .1, { once: true, restart: true });
    player.deadT = 2.4;
  }
}
function showDeath() {
  state = 'dead';
  showScreen('VURULDUN', chapter < CH.length ? 'Aras, kalk! Emir seni bekliyor.' : 'Aras, kalk! Timin seni bekliyor.', 'BÖLÜMÜ TEKRARLA', () => startChapter(chapter, false));
}

/* ---------- kan ---------- */
const blood = makeBlood(scene, () => world.colliders);
const WOUND_BONES = [['head', 'head'], ['neck', 'head'], ['spine2', 'neck'], ['spine', 'spine2'], ['hips', 'spine'],
  ['lArm', 'lForeArm'], ['lForeArm', 'lHand'], ['rArm', 'rForeArm'], ['rForeArm', 'rHand'], ['lUpLeg', 'lLeg'], ['lLeg', 'lFoot'], ['rUpLeg', 'rLeg'], ['rLeg', 'rFoot']];
function nearestWound(e, point, part) {
  const B = e.actor.bones; let best = Infinity, out = null;
  e.actor.root.updateMatrixWorld(true);
  for (const [a, b] of WOUND_BONES) {
    const isArm = /Arm|Fore/.test(a), isLeg = /Leg/.test(a);
    if ((part === 'arm') !== isArm || (part === 'leg') !== isLeg) continue;
    const pa = B[a].getWorldPosition(V()), pb = a === b ? pa.clone().add(V(0, .14, 0)) : B[b].getWorldPosition(V());
    const line = new THREE.Line3(pa, pb), c = line.closestPointToPoint(point, true, V()), d = c.distanceTo(point);
    if (d < best) { best = d; const out_ = point.clone().sub(c).setLength(isArm ? .05 : isLeg ? .08 : a === 'head' ? .1 : .13); out = { key: a, at: c.add(out_) }; }
  }
  return out;
}
function bleed(e, point, dir, part) {
  const head = part === 'head', kill = e.hp <= 0, B = e.actor.bones;
  const wd = nearestWound(e, point, part);
  if (wd) point = wd.at; // fışkırma tam vurulan yerden
  const bone = B[wd?.key || 'spine2'];
  blood.hit(point, dir, { head, kill, bone });
  if (e.stains.length < 8) e.stains.push(blood.stain(bone, point, dir.clone().negate().setY(0).normalize(), head ? .085 : .1 + Math.random() * .05));
  e.wound = { bone, key: wd?.key || 'spine2', local: bone.worldToLocal(point.clone()), normal: dir.clone().negate().setY(0).normalize(), t: kill ? 1.6 : 2.4, age: 0 };
  puff(point, 0x4a0103, head ? .07 : .045, .18, false, .7);
  const w = rayWorld(point, dir, 6);
  if ((head || kill) && w.normal && w.t < 3.5) blood.wall(point.clone().addScaledVector(dir, w.t), w.normal, (head ? .42 : .26) + Math.random() * .12);
}

/* ---------- bıçak ---------- */
const KNIFE_T = .5;
let knifeT = 0, knifeHit = false, knifeFoe = null, knifeObj;
function knife() {
  if (player.dead || state !== 'play' || knifeT > 0 || player.rollT > 0) return;
  knifeT = KNIFE_T; knifeHit = false; player.reloading = 0; player.combat = 2; sfx.swish();
  const fwd = fwdOf(player.yaw); let best = 2.8; knifeFoe = null;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const to = e.pos.clone().sub(player.pos); to.y = 0; const d = to.length();
    if (d < best && to.normalize().dot(fwd) > .5 && sees(player.pos.clone().add(V(0, 1.3, 0)), e.chest)) { best = d; knifeFoe = e; }
  }
}
/* sağ kol bıçağı yukarıdan çapraz savurur / saplar */
function knifePose(actor, gun, cam) {
  const p = 1 - knifeT / KNIFE_T, B = actor.bones;
  const fwd = cam ? cam.fwd : fwdOf(player.yaw), right = cam ? cam.right : rightOf(player.yaw), up = cam ? cam.up : UP;
  const base = cam ? cam.pos.clone() : B.rArm.getWorldPosition(V()).addScaledVector(right, -.18);
  const keys = [[.26, -.1, .3], [.3, .04, .34], [-.04, -.14, .62], [-.16, -.26, .42]], at = [0, .28, .55, 1];
  let i = 0; while (i < 2 && p > at[i + 1]) i++;
  const k = clamp((p - at[i]) / (at[i + 1] - at[i]), 0, 1), o = V(...keys[i]).lerp(V(...keys[i + 1]), k);
  const hand = base.addScaledVector(right, o.x).addScaledVector(up, o.y).addScaledVector(fwd, o.z);
  const dir = fwd.clone().addScaledVector(right, -.35 - p * .5).addScaledVector(up, .45 - p * .8).normalize();
  actor.ik('r', hand, right.clone().add(V(0, -.8, 0)));
  actor.orientHand('r', fwd.clone().addScaledVector(right, -.5), up.clone().addScaledVector(fwd, .3));
  actor.curl(1);
  B.rHand.updateWorldMatrix(true, false);
  knifeObj.position.copy(B.rHand.getWorldPosition(V())).addScaledVector(dir, .07);
  knifeObj.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(dir, V(), UP));
  gun.visible = false;
}
function updateKnife(dt) {
  if (knifeT <= 0) return;
  knifeT -= dt;
  const p = 1 - knifeT / KNIFE_T, e = knifeFoe;
  if (e && e.hp > 0 && !knifeHit) {
    const to = e.pos.clone().sub(player.pos); to.y = 0; const d = to.length();
    player.yaw += angDiff(Math.atan2(to.x, to.z), player.yaw) * Math.min(1, dt * 14);
    if (d > 1.05) { player.pos.addScaledVector(to.normalize(), Math.min(d - 1.05, dt * 7)); collide(player.pos); } // hamle
    if (p >= .45) {
      knifeHit = true; sfx.stab();
      const silent = !e.alert, dir = fwdOf(player.yaw);
      const point = e.actor.bones[silent ? 'neck' : 'spine2'].getWorldPosition(V()).addScaledVector(dir, -.1);
      damageEnemy(e, silent ? 9999 : 140, false, false);
      bleed(e, point, dir, 'body'); shake = .25;
      if (silent && e.hp <= 0) { score += 50; feed('🔪 SESSİZ ETKİSİZ +50'); }
    }
  }
}

/* ---------- ateş etme ---------- */
const hitSphere = (o, d, c, r) => { const oc = c.clone().sub(o); const t = oc.dot(d); if (t < 0) return Infinity; const d2 = oc.lengthSq() - t * t; return d2 > r * r ? Infinity : t - Math.sqrt(r * r - d2); };
function hitEnemy(o, d, e) {
  const s = e.boss ? 1.18 : 1;
  let best = hitSphere(o, d, e.head, .15 * s), part = best < Infinity ? 'head' : null;
  const hips = e.hips, chest = e.chest, foot = e.pos.clone().add(V(0, .15, 0));
  for (const [a, b, r, n] of [[hips, chest.clone().add(V(0, .12, 0)), .25, 'body'], [foot, hips, .19, 'leg']])
    for (let i = 0; i <= 4; i++) { const t = hitSphere(o, d, a.clone().lerp(b, i / 4), r * s); if (t < best) { best = t; part = n; } }
  const B = e.actor.bones;
  for (const k of ['l', 'r']) {
    const sh = B[k + 'Arm'].getWorldPosition(V()), el = B[k + 'ForeArm'].getWorldPosition(V()), ha = B[k + 'Hand'].getWorldPosition(V());
    for (const [p, q] of [[sh, el], [el, ha]]) for (let i = 1; i <= 4; i++) { const t = hitSphere(o, d, p.clone().lerp(q, i / 4), .065 * s); if (t < best + .12 && t < Infinity) { best = Math.min(best, t); part = 'arm'; } }
  }
  return { t: best, part };
}
function damageEnemy(e, dmg, head, explosive, byAlly) {
  if (e.hp > 0) e.byPlayer = !byAlly;
  const killed = e.damage(dmg, head, explosive);
  if (byAlly) { if (killed) { kills++; score += 25; feed('🪖 TİM: DÜŞMAN ETKİSİZ +25'); } return; }
  const m = $('marker'); m.className = killed ? 'kill' : head ? 'head' : ''; m.style.opacity = 1;
  clearTimeout(m._t); m._t = setTimeout(() => m.style.opacity = 0, 130);
  if (killed) { sfx.kill(); kills++; feed(head ? '💀 KAFADAN VURUŞ +150' : e.boss ? '💀 ELEBAŞI ETKİSİZ +1000' : '✔ DÜŞMAN ETKİSİZ +100'); score += head ? 150 : e.boss ? 1000 : 100; } else sfx.hit();
}
function feed(text) { const d = document.createElement('div'); d.textContent = text; $('feed').append(d); setTimeout(() => d.remove(), 1800); }

function fire() {
  const w = WEAPONS[player.weapon], am = player.ammo[player.weapon], gun = player.guns[player.weapon];
  if (am.mag <= 0) { sfx.empty(); player.cooldown = .25; reload(); return; }
  am.mag--; player.cooldown = w.rate; player.combat = 3;
  // nişangâh kameradan, mermi namludan
  const dir = isBody() ? fwdOf(player.yaw).multiplyScalar(Math.cos(player.pitch)).add(V(0, Math.sin(player.pitch), 0)) : camera.getWorldDirection(V());
  const spread = (w.spread * (1 - player.adsT) + w.ads * player.adsT) * (1 + player.bloom * 1.6 + (player.speed > 2 ? .8 : 0)) * (player.crouch ? .6 : 1);
  dir.add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(spread * 2)).normalize();
  const from = isBody() ? camera.position.clone() : camera.position.clone().addScaledVector(dir, camera.position.distanceTo(player.pos.clone().add(V(0, 1.5, 0))) * .9);
  const wall = rayWorld(from, dir, w.range);
  let best = wall.t, target = null, part = null;
  for (const e of enemies) { if (e.hp <= 0) continue; const h = hitEnemy(from, dir, e); if (h.t < best) { best = h.t; target = e; part = h.part; } }
  const point = from.clone().addScaledVector(dir, best);
  const muzzle = gun.localToWorld(gun.userData.muzzle.clone());
  const gdir = V(0, 0, 1).applyQuaternion(gun.quaternion);
  muzzleFlash(muzzle, gdir); tracer(muzzle, point);
  if (current?.pvp) net.send({ t: 'fire', a: arr(muzzle), b: arr(point) });
  puff(muzzle, 0x8a8f99, .08, .4, false, .22);
  casing(gun.localToWorld(gun.userData.port.clone()), rightOf(player.yaw));
  sfx[player.weapon]();
  if (target) {
    const mult = part === 'head' ? 3 : part === 'leg' || part === 'arm' ? .7 : 1;
    damageEnemy(target, w.dmg * mult, part === 'head', false);
    bleed(target, point, dir, part);
  } else if (wall.normal && best < w.range) {
    sparks(point, wall.normal, new THREE.Color(6, 3.5, 1.2)); bulletHole(point, wall.normal); puff(point, 0x9a9da3, .1, .45, false, .3);
  }
  for (const e of enemies) if (e.pos.distanceTo(player.pos) < 26) { if (!e.alert) e.t = .5 + Math.random(); e.alert = true; }
  player.recoil = 1; player.bloom = Math.min(1.5, player.bloom + .22);
  player.pitch += w.kick * (1 - player.adsT * .35); player.yaw += (Math.random() - .5) * w.kick * .7;
}
function reload() {
  const w = WEAPONS[player.weapon], am = player.ammo[player.weapon];
  if (player.reloading > 0 || am.mag >= w.mag || am.res <= 0 || player.dead) return;
  player.reloading = w.reload; sfx.reload();
}
function swapWeapon() { if (player.dead) return; player.weapon = player.weapon === 'rifle' ? 'pistol' : 'rifle'; player.reloading = 0; player.switching = .35; }
const nades = [];
const nadeMesh = () => new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0x27331f, metalness: .6, roughness: .5 }));
function grenade() {
  if (player.grenades <= 0 || player.dead) return;
  player.grenades--; player.combat = 3;
  const m = nadeMesh();
  m.position.copy(player.pos).add(V(0, 1.6, 0)).addScaledVector(rightOf(player.yaw), .25); scene.add(m);
  const v = camera.getWorldDirection(V()).multiplyScalar(13); v.y += 4;
  nades.push({ m, v, t: 1.9 });
  if (current?.pvp) net.send({ t: 'nade', p: arr(m.position), v: arr(v) });
}
function explode(p, ghost) { // ghost: rakibin bombası, hasarı onun cihazı hesaplar
  sfx.boom(); shake = 1;
  flashLight.position.copy(p).add(V(0, .6, 0)); flashLight.intensity = 90;
  for (let i = 0; i < 14; i++) puff(p.clone().add(V(Math.random() - .5, Math.random() * .8, Math.random() - .5)), new THREE.Color(8, 2.6, .5), .5, .3 + Math.random() * .2, true, .8);
  for (let i = 0; i < 12; i++) puff(p.clone().add(V((Math.random() - .5) * 2, Math.random(), (Math.random() - .5) * 2)), 0x2a2c30, .7, 1.5 + Math.random(), false, .5);
  sparks(p, UP, new THREE.Color(7, 3, .8), 40, 7);
  if (!ghost) for (const e of enemies) { const d = e.pos.distanceTo(p); if (e.hp > 0 && d < 6) { damageEnemy(e, 180 * (1 - d / 7), false, true); bleed(e, e.chest, e.chest.sub(p).normalize(), 'body'); } }
  const d = player.pos.distanceTo(p); if (!ghost && d < 4) hurtPlayer(60 * (1 - d / 4.5), p);
}

/* ---------- oyuncu güncelleme ---------- */
let shake = 0;
function updatePlayer(dt) {
  const P = player, a = P.actor, w = WEAPONS[P.weapon];
  const playing = state === 'play' && !P.dead;
  let mx = playing ? input.x : 0, my = playing ? input.y : 0;
  const mag = Math.min(1, Math.hypot(mx, my));
  P.cooldown -= dt; P.switching -= dt; P.combat -= dt; P.flinch = damp(P.flinch, 0, 8, dt);
  P.recoil = damp(P.recoil, 0, 16, dt); P.bloom = damp(P.bloom, 0, 4, dt);
  if (P.reloading > 0) { P.reloading -= dt; if (P.reloading <= 0) { const am = P.ammo[P.weapon], n = Math.min(w.mag - am.mag, am.res); am.mag += n; am.res -= n; } }
  const ads = playing && input.ads && P.rollT <= 0;
  const firing = playing && (input.fire || input.fireHeld);
  const sprint = playing && input.sprint && my > .5 && !ads && !firing && P.reloading <= 0 && !P.crouch;
  P.adsT = damp(P.adsT, ads ? 1 : 0, 14, dt);
  if (ads || firing) P.combat = Math.max(P.combat, 1.2);

  const fwd = fwdOf(P.yaw), right = rightOf(P.yaw);
  const move = fwd.clone().multiplyScalar(my).addScaledVector(right, mx);
  if (move.lengthSq() > 1) move.normalize();
  let speed = sprint ? 6.4 : ads ? 1.9 : P.crouch ? 2 : mag > .55 ? 4.1 : 2;
  if (P.rollT > 0) { P.rollT -= dt; move.copy(P.moveDir); speed = 5.2; }
  else if (P.slideT > 0) { P.slideT -= dt; move.copy(P.moveDir); speed = 3 + P.slideT * 6; if (P.slideT <= 0) P.crouch = true; }
  else if (mag > .08) P.moveDir.copy(move).normalize();
  const before = P.pos.clone();
  if (playing && (mag > .08 || P.rollT > 0 || P.slideT > 0)) { P.pos.addScaledVector(move, speed * dt); collide(P.pos); P.pos.z = current?.pvp ? clamp(P.pos.z, 14, 86) : clamp(P.pos.z, -9, 126); }
  for (const e of enemies) if (e.hp > 0) { const d = P.pos.clone().sub(e.pos); d.y = 0; const l = d.length(); if (l < .7 && l > .01) P.pos.addScaledVector(d, (.7 - l) / l); }
  P.speed = P.pos.distanceTo(before) / Math.max(dt, 1e-4);
  P.stepDist += P.speed * dt; if (P.stepDist > (sprint ? 2 : 1.6) && P.rollT <= 0 && P.slideT <= 0) { P.stepDist = 0; sfx.step(); }

  // ateş
  if (playing && firing && knifeT <= 0 && P.cooldown <= 0 && P.reloading <= 0 && P.switching <= 0 && P.rollT <= 0) {
    fire(); if (!w.auto) { input.fire = false; }
  }

  // bacak yönü ve animasyon
  const combat = P.combat > 0 || ads;
  const moving = P.speed > .4;
  let legYaw = P.yaw, rev = 1;
  if (moving) {
    const my2 = Math.atan2(P.pos.x - before.x, P.pos.z - before.z);
    let rel = angDiff(my2, P.yaw);
    if (Math.abs(rel) > 1.75) { rel = angDiff(rel + Math.PI, 0); rev = -1; }
    legYaw = P.yaw + clamp(rel, -1.25, 1.25);
  }
  if (P.rollT > 0 || P.slideT > 0) { legYaw = Math.atan2(P.moveDir.x, P.moveDir.z); rev = 1; }
  if (!P.dead) P.bodyYaw += angDiff(legYaw, P.bodyYaw) * Math.min(1, dt * 14);
  a.root.position.copy(P.pos); a.root.rotation.y = P.bodyYaw;
  if (!P.dead) {
    if (P.rollT > 0) a.play('Roll', .08, { once: true, speed: 1.7 });
    else if (P.slideT > 0) a.play('Slide_Loop', .1);
    else if (P.crouch) a.play(moving ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop', .2, { speed: rev });
    else if (!moving) a.play('Idle_Loop', .2);
    else if (P.speed > 5) a.play('Sprint_Loop', .2, { speed: 1.05 });
    else if (P.speed > 2.6) a.play('Jog_Fwd_Loop', .2, { speed: rev * P.speed / 4.1 });
    else a.play('Walk_Loop', .2, { speed: rev * P.speed / 1.6 });
  }
  a.update(dt);

  const gun = P.guns[P.weapon];
  P.cam = bodyPose(dt);
  P.guns.rifle.visible = P.weapon === 'rifle'; P.guns.pistol.visible = P.weapon === 'pistol';
  if (P.dead) { gun.position.y = Math.max(.05, gun.position.y - dt * 3); return; }
  if (P.rollT > 0 && !isBody()) { const h = a.bones.rHand.getWorldPosition(V()); gun.position.copy(h); return; }
  // gövde nişan yönüne döner
  const twist = angDiff(P.yaw, P.bodyYaw);
  for (const [k, f] of [['spine', .3], ['spine1', .35], ['spine2', .35]]) {
    a.twist(k, UP, twist * f);
    a.twist(k, right, isBody() ? 0 : (combat ? P.pitch * .28 : 0) + P.recoil * .012 + P.flinch * .07);
  }
  const reloadK = P.reloading > 0 ? 1 - P.reloading / w.reload : 0;
  const mode = sprint ? 'sprint' : combat || P.reloading > 0 ? 'aim' : 'low';
  a.twist('head', right, combat ? P.pitch * .15 : 0);
  knifeObj.visible = knifeT > 0;
  if (knifeT > 0) return void knifePose(a, gun, isBody() ? P.cam : null);
  holdGun(a, gun, { yaw: P.yaw, pitch: P.pitch - (P.switching > 0 ? P.switching * 3 : 0), mode, recoil: P.recoil, reload: reloadK, kind: P.weapon, cam: isBody() ? P.cam : null, ads: P.adsT });
}

/* ---------- bodycam ---------- */
let view = store.view || 'body';
const body = { yaw: 0, pitch: 0, phase: 0, y: 1.52 };
const isBody = () => view === 'body' && !cine && !player.dead;
function bodyPose(dt) {
  const P = player;
  body.yaw += angDiff(P.yaw, body.yaw) * Math.min(1, dt * 16);
  body.pitch = damp(body.pitch, P.pitch, 16, dt);
  body.phase += P.speed * dt * 2.3;
  const low = P.crouch || P.slideT > 0 || P.rollT > 0;
  body.y = damp(body.y, low ? 1.08 : 1.54, 10, dt);
  const k = Math.min(1, P.speed / 5) * (1 - P.adsT * .7);
  const fwd0 = fwdOf(P.yaw), right = rightOf(body.yaw);
  const pos = P.pos.clone().addScaledVector(fwd0, .17).add(V(0, body.y - Math.abs(Math.sin(body.phase)) * .045 * k, 0)).addScaledVector(right, Math.sin(body.phase) * .025 * k);
  const fwd = V(Math.sin(body.yaw) * Math.cos(body.pitch), Math.sin(body.pitch), Math.cos(body.yaw) * Math.cos(body.pitch));
  const up = right.clone().cross(fwd).normalize();
  const roll = Math.sin(body.phase) * .012 * k - input.x * .018;
  return { pos, fwd, right, up, roll };
}
function setView(v) {
  view = v; store.view = v;
  document.body.classList.toggle('bodycam', v === 'body');
}

/* ---------- tim arkadaşları ---------- */
const allies = [], allyCache = [];
class Ally {
  constructor(i) {
    this.actor = chars.ally(i); this.pos = this.actor.root.position; this.gun = gunModel('ar'); this.i = i;
    this.off = [[1.9, -1.2], [-1.9, -1.4], [.8, -3]][i]; this.name = ['Yusuf', 'Mert', 'Kaan'][i]; this.mode = 'roam'; this.post = V(); this.prey = null; this.yaw = 0; this.t = Math.random(); this.shot = 0; this.burst = 0; this.target = null;
  }
  /* dağınık düzen: her asker kendi şeridinde, kimi önde kimi geride */
  roamGoal(dt) {
    if ((this.roamT -= dt) > 0 && this.roam && this.roam.distanceTo(player.pos) < 18) return this.roam;
    this.roamT = 4 + Math.random() * 4;
    const lane = [6, -6, 0][this.i] + (Math.random() - .5) * 4, z = player.pos.z + [9, 3, -5][this.i] + (Math.random() - .5) * 5;
    if (world.door && !world.door.open) return this.roam = V(lane, 0, Math.min(z, world.door.z - 1.5));
    if (world.spots) {
      const near = world.spots.filter(p => Math.abs(p.z - z) < 7);
      if (near.length) { const p = near[Math.random() * near.length | 0]; return this.roam = freeSpot(p.x, p.z); }
    }
    return this.roam = freeSpot(clamp(lane, -7, 7), clamp(z, 0, 120));
  }
  join() { this.mode = 'roam'; this.roam = null; this.roamT = 0; this.stuck = 0; this.name = ['Yusuf', 'Mert', 'Kaan'][this.i]; if (this.i === 0 && !isCaptain()) this.name = 'Yüzbaşı Yusuf'; this.prey = this.target = null; this.burst = 0; scene.add(this.actor.root, this.gun); this.pos.copy(player.pos).add(V(-this.off[0], 0, this.off[1])); collide(this.pos); }
  leave() { scene.remove(this.actor.root, this.gun); }
  update(dt) {
    const a = this.actor, eye = this.pos.clone().add(V(0, 1.5, 0));
    this.t -= dt;
    if (this.t <= 0) {
      this.t = .5 + Math.random() * .5; this.target = null; let best = 34;
      for (const e of enemies) { if (e.hp <= 0 || !e.alert) continue; const d = e.pos.distanceTo(this.pos); /* sessizlik: fark edilmeden ateş yok */ if (d < best && sees(eye, e.chest)) { best = d; this.target = e; } }
      if (this.target && this.burst <= 0 && Math.random() < .55) { this.burst = 2 + (Math.random() * 3 | 0); this.shot = .25; }
    }
    if (this.target && this.target.hp <= 0) this.target = null;
    // "onu vur" emri: hedef ölene kadar ona odaklan
    if (this.prey && (this.prey.hp <= 0 || !enemies.includes(this.prey))) {
      this.prey = null; this.target = null; this.post.copy(this.pos);
      radio(this, 'Hedef indirildi!');
    }
    let seesPrey = false;
    if (this.prey) {
      seesPrey = this.prey.pos.distanceTo(this.pos) < 26 && sees(eye, this.prey.chest);
      this.target = seesPrey ? this.prey : null;
      if (seesPrey && this.burst <= 0 && Math.random() < dt * 4) { this.burst = 3 + (Math.random() * 3 | 0); this.shot = .15; }
    }
    let goal;
    if (this.prey) goal = seesPrey ? this.pos.clone() : this.prey.pos.clone();
    else if (this.mode === 'hold') goal = this.post.clone();
    else if (world.door && !world.door.open && player.pos.z > 2 && player.pos.z < world.door.z) goal = V([-2, 2, -3.2][this.i], 0, world.door.z - [.8, .8, 1.1][this.i]);
    else if (this.mode === 'follow') goal = player.pos.clone().addScaledVector(rightOf(player.yaw), this.off[0]).addScaledVector(fwdOf(player.yaw), this.off[1]);
    else goal = this.roamGoal(dt).clone();
    const d = goal.sub(this.pos); d.y = 0; const l = d.length();
    let moving = false;
    const following = !this.prey && this.mode === 'follow';
    const roaming = !this.prey && this.mode === 'roam';
    if (following && (l > 22 || (current.theme === 'ic' && l > 6 && !sees(eye, player.pos.clone().add(V(0, 1.5, 0)))))) { this.pos.copy(player.pos).addScaledVector(fwdOf(player.yaw), -1.2); collide(this.pos); }
    else if (roaming && (this.pos.distanceTo(player.pos) > 30 || this.stuck > 2.5)) { this.pos.copy(goal.add(this.pos)); collide(this.pos); this.stuck = 0; } // takılırsa yerine geçer
    else if (l > (following ? 1.4 : .5) || (a.name === 'Jog_Fwd_Loop' && l > .5)) { const before = this.pos.clone(); this.pos.addScaledVector(d.divideScalar(l), dt * Math.min(5.5, 2 + l)); collide(this.pos); moving = this.pos.distanceTo(before) > dt * .8; this.stuck = moving ? 0 : this.stuck + dt; }
    else this.stuck = 0;
    const look = this.target ? Math.atan2(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z) : moving ? Math.atan2(d.x, d.z) : player.yaw;
    this.yaw += angDiff(look, this.yaw) * Math.min(1, dt * 9);
    a.root.rotation.y = this.yaw;
    a.play(moving ? 'Jog_Fwd_Loop' : this.mode === 'hold' || player.crouch ? 'Crouch_Idle_Loop' : 'Idle_Loop', .2); a.update(dt);
    const pitch = this.target ? Math.atan2(this.target.chest.y - 1.45, this.target.pos.distanceTo(this.pos)) : 0;
    const dir = holdGun(a, this.gun, { yaw: this.yaw, pitch, mode: this.target ? 'aim' : 'low' });
    if (this.target && this.burst > 0 && state === 'play') {
      this.shot -= dt;
      if (this.shot <= 0) {
        this.shot = .12; this.burst--;
        const from = this.gun.localToWorld(this.gun.userData.muzzle.clone()), hit = Math.random() < (this.prey === this.target ? .65 : .4);
        const end = this.target.chest.add(hit ? V() : V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(1.6));
        muzzleFlash(from, dir); sfx.enemy(player.pos.distanceTo(this.pos) + 6); tracer(from, end);
        if (hit) { const t = this.target; damageEnemy(t, 14, false, false, true); bleed(t, end, dir, 'body'); }
      }
    }
  }
}
function setSquad(n) {
  picked = -1;
  allies.forEach(a => a.leave()); allies.length = 0;
  for (let i = 0; i < n; i++) { allyCache[i] ||= new Ally(i); allyCache[i].join(); allies.push(allyCache[i]); }
}

/* ---------- tim komutları ---------- */
let picked = -1; // -1: bütün tim
function subtitle(who, text) {
  if (dialog) return;
  const el = $('sub'); el.innerHTML = `<b>${who}:</b> ${text}`; el.style.opacity = 1;
  clearTimeout(el._t); el._t = setTimeout(() => { if (!dialog) el.style.opacity = 0; }, 2600);
}
function radio(ally, text) { sfx.radio(); subtitle(ally.name.toLocaleUpperCase('tr'), text); speak(text, [1.1, .9, 1.25][ally.i], 1.15, true); }
function selectAlly() {
  if (!allies.length) return;
  picked = picked + 1 >= allies.length ? -1 : picked + 1;
  feed(picked < 0 ? '◆ SEÇİLDİ: BÜTÜN TİM' : `◆ SEÇİLDİ: ${allies[picked].name.toLocaleUpperCase('tr')}`);
}
function aimedEnemy() {
  const dir = camera.getWorldDirection(V()), from = player.pos.clone().add(V(0, 1.55, 0));
  let best = .22, out = null;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const a = e.chest.sub(camera.position).normalize().angleTo(dir);
    if (a < best && sees(from, e.chest)) { best = a; out = e; }
  }
  return out;
}
function order(kind) {
  if (state !== 'play' || player.dead || !allies.length) return;
  if (!isCaptain()) { feed(`✖ EMİR VEREMEZSİN: YÜZBAŞI OLMALISIN (Bölüm ${CAPTAIN})`); return; }
  const list = picked < 0 ? allies : [allies[picked]].filter(Boolean);
  if (!list.length) return;
  const foe = kind === 'kill' ? aimedEnemy() : null;
  if (kind === 'kill' && !foe) { feed('✖ NİŞANGÂHI BİR DÜŞMANA TUT'); return; }
  const call = list.length > 1 ? 'Tim' : list[0].name;
  const text = { follow: `${call}, beni takip et!`, hold: `${call}, burada dur!`, kill: `${call}, onu vur!` }[kind];
  for (const a of list) {
    a.prey = kind === 'kill' ? foe : null; a.burst = 0; a.t = kind === 'kill' ? 0 : a.t;
    if (kind !== 'kill') a.mode = kind;
    if (kind === 'hold') a.post.copy(a.pos);
  }
  sfx.radio(); subtitle('ARAS', text); speak(text, .8, 1.15);
  const reply = { follow: 'Arkandayım komutanım!', hold: 'Mevzi aldım!', kill: 'Hedef bende!' }[kind];
  setTimeout(() => { if (state === 'play') radio(list[0], reply); }, 900);
}
function squadHud() {
  document.body.classList.toggle('squad', allies.length > 0);
  document.body.classList.toggle('captain', allies.length > 0 && isCaptain());
  $('squad').innerHTML = allies.map((a, i) => `<div class="${picked < 0 || picked === i ? 'on' : ''}">${a.name.toLocaleUpperCase('tr')} • ${a.prey ? 'HEDEFTE' : a.mode === 'hold' ? 'BEKLİYOR' : a.mode === 'follow' ? 'TAKİPTE' : 'SERBEST'}</div>`).join('');
}

/* ---------- komutanın emirleri (yüzbaşı olana kadar) ---------- */
const isCaptain = () => !!current?.mission && current.n >= CAPTAIN;
let task = null, taskT = 0, taskMark;
function clearTask(wait = 7) { task = null; taskT = wait; taskMark.visible = false; $('order').style.display = 'none'; }
function boss_say(text) { if (allies[0]) radio(allies[0], text); }
function giveTask() {
  const alive = enemies.filter(e => e.hp > 0 && e.pos.distanceTo(player.pos) < 40);
  if (alive.length && Math.random() < .55) {
    alive.sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos));
    const foe = alive[Math.random() * Math.min(3, alive.length) | 0];
    task = { kind: 'kill', foe, t: 40 }; boss_say('Aras, onu öldür!');
  } else {
    const p = world.spots ? world.spots.filter(s => Math.abs(s.z - player.pos.z) > 8 && Math.abs(s.z - player.pos.z) < 24) : [];
    const s = p.length ? p[Math.random() * p.length | 0] : { x: (Math.random() - .5) * 11, z: clamp(player.pos.z + (player.pos.z > 95 ? -1 : 1) * (12 + Math.random() * 10), 5, 116) };
    task = { kind: 'go', at: freeSpot(s.x, s.z), t: 40 }; boss_say('Aras, oraya git!');
  }
}
function updateTask(dt) {
  if (!current?.mission || current.pvp || isCaptain() || state !== 'play' || player.dead || stage === 9) { if (task) clearTask(); return; }
  if (world.door && !world.door.open) return;
  if (!task) { if ((taskT -= dt) <= 0 && !dialog) giveTask(); return; }
  task.t -= dt;
  const el = $('order'); el.style.display = 'block';
  if (task.kind === 'kill') {
    const e = task.foe;
    if (e.hp <= 0 || !enemies.includes(e)) {
      if (e.byPlayer) { score += 150; feed('★ EMİR TAMAM +150'); boss_say('Aferin Aras, temiz iş!'); } else boss_say('Hedef düştü.');
      return clearTask();
    }
    taskMark.position.copy(e.pos).add(V(0, 2.25, 0)); el.textContent = `EMİR: İşaretli düşmanı öldür (${Math.ceil(task.t)})`;
  } else {
    const d = player.pos.distanceTo(task.at);
    if (d < 2.2) { score += 100; feed('★ EMİR TAMAM +100'); boss_say('Güzel, mevziyi tut.'); return clearTask(); }
    taskMark.position.copy(task.at).add(V(0, 1.6, 0)); el.textContent = `EMİR: Oraya git — ${d | 0} m (${Math.ceil(task.t)})`;
  }
  taskMark.visible = true; taskMark.rotation.y += dt * 3; taskMark.material.color.set(task.kind === 'kill' ? 0xff2a1a : 0x2ad4ff);
  if (task.t <= 0) { boss_say('Aras! Emrimi duymadın mı?'); clearTask(); }
}

/* ---------- kamera ---------- */
const camPos = V(), camLook = { yaw: 0 };
let cine = null;
function updateCamera(dt, time) {
  const onBody = isBody();
  post?.setLens(onBody ? 1 : 0); post?.setBlur(onBody ? .35 : .2);
  document.body.classList.toggle('rec', onBody);
  player.actor.bones.neck.scale.setScalar(onBody ? .001 : 1); // kendi kafanı görme
  if (onBody) {
    const c = player.cam;
    camera.position.copy(c.pos);
    if (shake > 0) { shake = damp(shake, 0, 4, dt); camera.position.add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(shake * .2)); }
    camera.up.copy(c.up).applyAxisAngle(c.fwd, c.roll); camera.lookAt(c.pos.clone().add(c.fwd)); camera.up.set(0, 1, 0);
    camera.fov = damp(camera.fov, THREE.MathUtils.lerp(82, 58, player.adsT), 12, dt); camera.updateProjectionMatrix();
    return;
  }
  if (cine) {
    cine.t += dt;
    const k = Math.min(1, cine.t / cine.dur), e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(cine.from, cine.to, e);
    camera.lookAt(cine.lookFrom.clone().lerp(cine.lookTo, e));
    camera.fov = damp(camera.fov, 42, 5, dt); camera.updateProjectionMatrix();
    return;
  }
  const P = player, t = P.adsT;
  const fwd = fwdOf(P.yaw), right = rightOf(P.yaw);
  const eyeH = P.dead ? .9 : P.crouch || P.slideT > 0 || P.rollT > 0 ? 1.2 : 1.62;
  camPos.x = P.pos.x; camPos.z = P.pos.z; camPos.y = damp(camPos.y || eyeH, eyeH, 10, dt);
  const dir = fwd.clone().multiplyScalar(Math.cos(P.pitch)).add(V(0, Math.sin(P.pitch), 0));
  const shoulder = camPos.clone().addScaledVector(right, THREE.MathUtils.lerp(.55, .42, t));
  const back = THREE.MathUtils.lerp(P.speed > 5 ? 2.9 : 2.4, 1.05, t);
  let want = shoulder.clone().addScaledVector(dir, -back); want.y += .12 * (1 - t);
  const d = want.clone().sub(camPos); const l = d.length(); d.divideScalar(l);
  const hit = rayWorld(camPos, d, l + .2);
  if (hit.t < l + .2) want = camPos.clone().addScaledVector(d, Math.max(.2, hit.t - .2));
  camera.position.copy(want);
  if (shake > 0) { shake = damp(shake, 0, 4, dt); camera.position.add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(shake * .25)); }
  if (P.speed > 1) camera.position.y += Math.sin(time * (P.speed > 5 ? 15 : 10)) * .012 * (1 - t);
  camera.lookAt(camera.position.clone().add(dir));
  const fov = THREE.MathUtils.lerp(P.speed > 5 ? 74 : 64, P.weapon === 'rifle' ? 40 : 46, t);
  camera.fov = damp(camera.fov, fov, 12, dt); camera.updateProjectionMatrix();
}

/* ---------- hikâye ---------- */
const WHO = { demir: ['BİNBAŞI DEMİR', 0.6], aras: ['ARAS', 0.85], zeynep: ['ZEYNEP (telsiz)', 1.35], korkut: ['KORKUT', 0.45], emir: ['EMİR', 1.1] };
const CH = [
  {
    title: 'BÖLÜM 1 — YAĞMUR', start: 1, obj: 'Sokaktaki Kuzgun nöbetçilerini temizle',
    intro: [['zeynep', 'Aras, kardeşin Emir\'i kaçıranlar Kuzgun Lojistik. Bu sokak onların bölgesi.'], ['aras', 'Üç saat önce beni aradı. Sesi titriyordu. Onu almadan dönmüyorum.'], ['zeynep', 'Dikkatli ol. Silahlılar. Siperleri kullan.']],
    foes: [[2, 18], [-4, 23], [3.5, 29], [-1, 34], [5, 22], [-5, 31], [1, 38]],
  },
  {
    title: 'BÖLÜM 2 — GECE ÇARŞISI', start: 39, obj: 'Pazardaki adamları etkisiz hale getir',
    intro: [['zeynep', 'Emir\'in telefonu pazarda kapanmış. Adamlardan birinde depo anahtarı var.'], ['aras', 'O zaman hepsine tek tek soracağım.']],
    foes: [[-2, 52], [3, 57], [-6, 65], [2, 69], [0, 76], [6, 72], [-3, 68], [5, 61], [-1, 79]],
    after: { pos: V(1, 0, 75), obj: 'Depo anahtarını al', lines: [['aras', 'Anahtar bende. Depo yedi.'], ['korkut', 'Aras... Kardeşin seni çok sordu. Gel de al.']] },
  },
  {
    title: 'BÖLÜM 3 — DEPO 7', start: 79, obj: 'Korkut ve adamlarını indir',
    intro: [['korkut', 'Babanın borcunu oğulları ödeyecek. Vurun onu!'], ['aras', 'Babamın borcunu kardeşime ödetemezsin, Korkut.']],
    foes: [[-3, 95], [4, 98], [-6, 104], [2, 110], [6, 107], [-2, 115], [3, 116]], boss: [0, 119],
    after: { pos: V(2.2, 0, 122.5), obj: 'Emir\'i kurtar', lines: [['emir', 'Abi... geleceğini biliyordum.'], ['aras', 'Seni bırakır mıyım hiç? Hadi, eve gidiyoruz.'], ['zeynep', 'İkiniz de çıkın oradan. Ama Aras... Kuzgun\'un patronu hâlâ dışarıda.']] },
  },
];
let chapter = 0, state = 'menu', clock = 0, kills = 0, score = 0, stage = 0, brother, marker, dialog = null;

function say(lines, done) {
  dialog = { lines, i: -1, t: 0, done }; nextLine();
}
function nextLine() {
  if (!dialog) return;
  dialog.i++;
  if (dialog.i >= dialog.lines.length) { const d = dialog.done; dialog = null; $('sub').style.opacity = 0; d?.(); return; }
  const [who, text] = dialog.lines[dialog.i];
  $('sub').innerHTML = `<b>${WHO[who][0]}:</b> ${text}`; $('sub').style.opacity = 1;
  dialog.t = 1.6 + text.length * .065; sfx.radio(); speak(text, WHO[who][1]);
}

function startChapter(i, cinematic = true) {
  chapter = i; stage = 0; const c = i < CH.length ? CH[i] : mission(i + 1); current = c;
  post.setTheme(world.setTheme(c));
  enemies.forEach(e => e.remove()); enemies.length = 0;
  pickups.forEach(p => scene.remove(p)); pickups.length = 0;
  nades.forEach(n => scene.remove(n.m)); nades.length = 0;
  marker.visible = false;
  if (taskMark) clearTask(5);
  knifeT = 0; if (knifeObj) knifeObj.visible = false;
  refill(); blood.clear(); breachT = 0; document.body.classList.remove('breach'); queue.length = 0; wave = 0; hold = 0;
  player.actor.root.visible = false; player.actor = c.mission ? soldier : civilian; player.actor.root.visible = true; player.actor.mixer.stopAllAction(); player.actor.current = null;
  player.guns.rifle.visible = false; player.guns.rifle = c.mission ? armyRifle : streetRifle;
  WEAPONS.rifle.name = c.mission ? 'KARTAL AR-15' : 'M-7 KARTAL';
  player.pos.set(0, 0, c.start || 1); player.yaw = player.bodyYaw = 0; player.pitch = -.03; player.weapon = c.mission ? 'rifle' : 'pistol';
  if (c.mission) player.ammo.rifle.res = 240;
  player.actor.play('Idle_Loop', 0, { restart: true });
  brother.root.visible = i === 2 || c.type === 'rehine';
  brother.root.position.set(2.2, 0, 123.5);
  if (c.mission) brother.root.position.copy(freeSpot(-1.5, 121.5));
  if (c.mission) {
    setSquad(high ? 3 : 2);
    if (c.boss) { const p = world.spots ? shuffle(world.spots.filter(p => p.z > 85))[0] : { x: (Math.random() - .5) * 10, z: 95 + Math.random() * 22 }; const e = new Enemy(p.x, p.z, { boss: true, hp: c.hp, aim: c.aim }); collide(e.pos); enemies.push(e); }
    pool2 = world.spots ? shuffle(world.spots.slice()) : [];
    for (let k = 0; k < c.count; k++) queue.push(world.spots ? roomSpot(c) : spot(16 + Math.random() * 102, c));
    fillQueue();
  } else {
    setSquad(0);
    c.foes.forEach(([x, z], k) => enemies.push(new Enemy(x, z, { delay: k * .2 })));
    if (c.boss) enemies.push(new Enemy(c.boss[0], c.boss[1], { boss: true }));
  }
  $('boss').firstChild.textContent = c.mission ? `ELEBAŞI "${c.boss}"` : 'KOMUTAN KORKUT';
  hideScreen(); $('title').textContent = c.title; $('title').classList.add('show');
  $('objective').textContent = c.obj;
  if (c.mission && rank(c.n) !== rank(c.n - 1)) feed(`🎖 TERFİ: ${rank(c.n)}`);
  try { store.chapter = i; } catch {}
  const begin = () => { cine = null; state = 'play'; $('title').classList.remove('show'); document.body.classList.remove('cine'); hush(); $('sub').style.opacity = 0; dialog = null; if (!touch) lock(); };
  if (!cinematic) { begin(); return; }
  state = 'cine'; document.body.classList.add('cine');
  const P = player.pos;
  cine = { t: 0, dur: 9, from: P.clone().add(V(-.9, 1.55, 2)), to: P.clone().add(V(1.5, 1.7, -2.8)), lookFrom: P.clone().add(V(0, 1.55, 0)), lookTo: P.clone().add(V(-.3, 1.4, 4)) };
  $('skip').onclick = begin;
  say(c.intro, begin);
}

/* ---------- operasyon bölümleri ---------- */
let breachT = 0;
const atDoor = () => state === 'play' && !player.dead && world.door && !world.door.open && breachT <= 0 && player.pos.z > 3.5 && player.pos.z < world.door.z && Math.abs(player.pos.x) < 4.5;
function alarm(stun, radius) {
  for (const e of enemies) { if (e.hp <= 0) continue; e.alert = true; e.t = .8 + Math.random(); if (e.pos.z - world.door.z < radius) e.stun = stun * (.7 + Math.random() * .6); }
}
function breach(kind) {
  if (!atDoor()) return;
  const door = world.door, say1 = text => { sfx.radio(); subtitle('ARAS', text); speak(text, .8, 1.15); };
  if (kind === 'kick') {
    say1('Kapıyı kırın! Giriyoruz!'); door.breach(9); shake = .8; sfx.boom(); alarm(.9, 12); feed('💥 KAPI KIRILDI');
  } else if (kind === 'quiet') {
    say1('Sessiz olun. Yavaşça giriyoruz.'); door.breach(1.1); feed('🤫 SESSİZ GİRİŞ: DÜŞMAN HABERSİZ');
  } else { say1('Patlayıcı yerleştirildi! Geri çekil!'); breachT = 2.5; feed('🧨 PATLAYICI KURULDU'); }
}
function updateDoor(dt) {
  if (breachT > 0 && (breachT -= dt) <= 0) {
    const at = V(0, 1, world.door.z + .6); world.door.breach(14); sfx.boom(); shake = 1.2;
    flashLight.position.copy(at); flashLight.intensity = 110;
    for (let i = 0; i < 10; i++) puff(at.clone().add(V((Math.random() - .5) * 2, Math.random(), Math.random())), new THREE.Color(8, 2.6, .5), .4, .25, true, .8);
    for (let i = 0; i < 12; i++) puff(at.clone().add(V((Math.random() - .5) * 2.5, Math.random() - .3, (Math.random() - .7) * 2)), 0x6a665e, .7, 1.5 + Math.random(), false, .55);
    sparks(at, V(0, 0, 1), new THREE.Color(7, 3, .8), 30, 6);
    for (const e of enemies) if (e.hp > 0 && e.pos.distanceTo(at) < 6) damageEnemy(e, 160, false, true);
    alarm(1.8, 22);
    if (player.pos.distanceTo(at) < 2.6) hurtPlayer(30, at);
  }
  const show = atDoor();
  document.body.classList.toggle('breach', !!show);
}


const queue = []; let wave = 0, hold = 0, intel = 0;
function spot(z, c, alert = false) {
  const p = V();
  for (let t = 0; t < 30; t++) {
    p.set((Math.random() - .5) * (c.theme === 'ic' ? 16 : 13), 0, z + (Math.random() - .5) * 6);
    if (!world.colliders.some(b => p.x > b.x0 - .5 && p.x < b.x1 + .5 && p.z > b.z0 - .5 && p.z < b.z1 + .5)) break;
  }
  return { x: p.x, z: p.z, hp: c.hp, aim: c.aim, alert };
}
let pool2 = [];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
function roomSpot(c, ok = () => true) {
  const free = p => !world.colliders.some(b => p.x > b.x0 - .4 && p.x < b.x1 + .4 && p.z > b.z0 - .4 && p.z < b.z1 + .4);
  for (let tries = 0; tries < 2; tries++) {
    const i = pool2.findIndex(p => ok(p) && free(p));
    if (i >= 0) { const [p] = pool2.splice(i, 1); return { x: p.x, z: p.z, hp: c.hp, aim: c.aim, alert: false }; }
    pool2 = shuffle(world.spots.slice());
  }
  return spot(20 + Math.random() * 95, c);
}
function relocate(s) { // oyuncudan uzakta, boş bir nokta
  if (world.spots) return void Object.assign(s, roomSpot(current, p => Math.abs(p.z - player.pos.z) > 15), { alert: s.alert });
  const z = player.pos.z > 62 ? player.pos.z - 24 - Math.random() * 20 : player.pos.z + 24 + Math.random() * 20;
  Object.assign(s, spot(clamp(z, 8, 118), current, s.alert));
}
function fillQueue() {
  const cap = high ? 11 : 7;
  let alive = enemies.filter(e => e.hp > 0).length;
  // oyuncunun dibinde belirmesinler
  while (alive < cap && queue.length) {
    const s = queue.shift();
    if (Math.abs(s.z - player.pos.z) < 14) relocate(s);
    const e = new Enemy(s.x, s.z, s); collide(e.pos); enemies.push(e); alive++;
  }
}
const INTEL = [V(-2, 0, 40), V(3, 0, 76), V(0, 0, 116)];
function freeSpot(x, z) {
  for (let i = 0; i < 80; i++) {
    const px = x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) % 14 * .5, pz = z - (i / 28 | 0) * 1.5;
    if (!world.colliders.some(b => px > b.x0 - .6 && px < b.x1 + .6 && pz > b.z0 - .6 && pz < b.z1 + .6)) return V(px, 0, pz);
  }
  return V(x, 0, z);
}
function setMarker(p, text) { marker.visible = true; marker.position.copy(freeSpot(p.x, p.z)); $('objective').textContent = text; }
function complete() {
  stage = 9; marker.visible = false; sfx.pickup();
  const n = current.n; score += 500 + n * 10; feed(`★ BÖLÜM ${n} TAMAM +${500 + n * 10}`);
  try { store.chapter = chapter + 1; } catch {}
  hold = 1.8;
}
function showComplete() {
  const n = current.n; state = 'end';
  showScreen(n === 100 ? '100 BÖLÜM TAMAM!' : `BÖLÜM ${n} TAMAM`, `${n === 100 ? 'Kara Akrep çöktü. Ama sınır hâlâ nöbet istiyor: <b>sonsuz operasyon</b> başlıyor.<br>' : ''}Skor: ${score} • Etkisiz: ${kills}`, 'SONRAKİ BÖLÜM', () => startChapter(chapter + 1));
}
function updateMission(dt, c) {
  if (stage === 9) { hold -= dt; if (hold <= 0 && !player.dead) showComplete(); return; }
  fillQueue();
  const left = enemies.filter(e => e.hp > 0).length + queue.length;
  const squadObj = text => $('objective').textContent = text;
  if (world.door && !world.door.open) return void squadObj(breachT > 0 ? 'Patlayıcı kuruldu — uzak dur!' : 'Kapıya yaklaş ve giriş yöntemini seç');
  if (c.type === 'savun') {
    if (stage === 0 && left === 0) {
      if (wave >= c.waves) return complete();
      wave++; stage = 1; hold = wave === 1 ? 2 : 4; say([['demir', wave === c.waves ? 'Son dalga! Dayanın!' : `${wave}. dalga geliyor!`]]);
    }
    if (stage === 1) {
      hold -= dt; squadObj(`${c.obj} — dalga ${wave}/${c.waves} hazırlanıyor`);
      if (hold <= 0) { stage = 0; for (let k = 0; k < c.waveSize; k++) queue.push(spot(player.pos.z + 30 + Math.random() * 16 > 118 ? player.pos.z - 30 : player.pos.z + 30 + Math.random() * 16, c, true)); fillQueue(); }
    } else squadObj(`${c.obj} — dalga ${wave}/${c.waves} (${left} kaldı)`);
    return;
  }
  if (stage === 0) {
    squadObj(`${c.obj}  (${left} kaldı)`);
    if (left > 0) return;
    stage = 1; intel = 0; hold = 0;
    if (c.type === 'rehine') setMarker(brother.root.position.clone().add(V(0, 0, -1)), 'Rehineye ulaş');
    else if (c.type === 'bomba') setMarker(V(0, 0, 112), 'Bombanın yanında bekleyip imha et');
    else if (c.type === 'istihbarat') setMarker(INTEL[0], 'İstihbaratı topla (0/3)');
    else complete();
  } else if (stage === 1) {
    const near = player.pos.distanceTo(marker.position) < 2.4;
    if (c.type === 'bomba') {
      hold = near ? hold + dt : 0; squadObj(near ? `İmha ediliyor... %${Math.min(100, hold / 3 * 100 | 0)}` : 'Bombanın yanında bekleyip imha et');
      if (hold >= 3) complete();
    } else if (near) {
      if (c.type === 'istihbarat' && ++intel < 3) { sfx.pickup(); setMarker(INTEL[intel], `İstihbaratı topla (${intel}/3)`); }
      else complete();
    }
  }
}

function updateStory(dt, time) {
  if (dialog) { dialog.t -= dt; if (dialog.t <= 0) nextLine(); }
  if (state !== 'play') return;
  if (marker.visible) { marker.children[0].rotation.y = time * 2; marker.children[0].position.y = 1.4 + Math.sin(time * 3) * .12; }
  const c = current;
  if (c.pvp) return;
  if (c.mission) return updateMission(dt, c);
  const alive = enemies.filter(e => e.hp > 0).length;
  if (stage === 0) {
    $('objective').textContent = `${c.obj}  (${alive} kaldı)`;
    if (alive === 0) {
      if (c.after) { stage = 1; marker.visible = true; marker.position.copy(c.after.pos); $('objective').textContent = c.after.obj; }
      else { stage = 2; setTimeout(() => say([['zeynep', 'Sokak temiz. Pazara ilerle.']]), 600); $('objective').textContent = 'Gece çarşısına ilerle'; marker.visible = true; marker.position.set(0, 0, 43); }
    }
  } else if (stage === 1 || stage === 2) {
    if (player.pos.distanceTo(marker.position) < 2.4 && !player.dead) {
      marker.visible = false; sfx.pickup();
      if (stage === 2) { startChapter(chapter + 1); return; }
      stage = 3;
      say(c.after.lines, () => {
        if (chapter < CH.length - 1) startChapter(chapter + 1);
        else { state = 'end'; try { store.chapter = CH.length; } catch {} showScreen('EMİR KURTULDU', `Bu sadece başlangıçtı.<br>Skor: ${score} • Etkisiz: ${kills}<br><br>Şimdi sıra orduda: <b>100 bölümlük operasyon</b>.`, 'ASKERE KATIL', () => startChapter(CH.length)); }
      });
    }
  }
}

/* ---------- online 1v1 ---------- */
const TARGET = 10, BIOMES = ['col', 'kar', 'orman', 'liman', 'harabe'];
let duel = null, sendT = 0, remoteNade = false;
const num = (v, lo, hi, d = 0) => Number.isFinite(v) ? clamp(v, lo, hi) : d;
const vec = a => V(num(a?.[0], -20, 20), num(a?.[1], -2, 20), num(a?.[2], -20, 140));
const arr = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
const clean = s => String(s || 'Rakip').replace(/[<>&"'`]/g, '').slice(0, 16) || 'Rakip';

/* rakip: düşman listesine girer; nişan, bıçak ve bomba ona da işler. Canına kendi cihazı karar verir. */
class Remote {
  constructor(name) {
    this.name = name; this.actor = rivalActor; this.pos = this.actor.root.position; this.gun = rivalGuns.pistol;
    this.hp = this.max = 100; this.alert = true; this.boss = false; this.stains = []; this.wound = null; this.yaw = 0; this.seen = false;
    this.s = { x: 0, z: 80, yaw: Math.PI, pitch: 0, by: Math.PI, an: 'Idle_Loop', ts: 1, w: 'pistol', m: 'low', sp: 0 };
    this.pos.set(0, 0, 80); this.actor.mixer.stopAllAction(); this.actor.current = null; this.actor.play('Idle_Loop', 0);
    scene.add(this.actor.root);
  }
  get head() { return this.actor.bones.head.getWorldPosition(V()).add(V(0, .07, 0)); }
  get chest() { return this.actor.bones.spine2.getWorldPosition(V()); }
  get hips() { return this.actor.bones.hips.getWorldPosition(V()); }
  damage(n, head, explosive) { if (this.hp > 0) net.send({ t: 'hit', d: Math.round(n), h: !!head, e: !!explosive }); return false; }
  state(d) {
    const w = d.w === 'rifle' ? 'rifle' : 'pistol';
    Object.assign(this.s, { x: num(d.x, -12, 12), z: num(d.z, -9, 126), yaw: num(d.yaw, -1e4, 1e4), pitch: num(d.pitch, -1.2, 1.2), by: num(d.by, -1e4, 1e4),
      an: this.actor.actions[d.an] ? d.an : 'Idle_Loop', ts: num(d.ts, -3, 3, 1), w, m: ['aim', 'low', 'sprint'].includes(d.m) ? d.m : 'low' });
    this.hp = num(d.hp, 0, 100);
    if (!this.seen) { this.seen = true; this.pos.set(this.s.x, 0, this.s.z); }
  }
  update(dt) {
    const s = this.s, a = this.actor, k = Math.min(1, dt * 14);
    this.pos.x += (s.x - this.pos.x) * k; this.pos.z += (s.z - this.pos.z) * k;
    this.yaw += angDiff(s.yaw, this.yaw) * k; a.root.rotation.y += angDiff(s.by, a.root.rotation.y) * k;
    const once = s.an === 'Death01' || s.an === 'Roll';
    a.play(s.an, .15, { once, speed: s.ts }); a.update(dt);
    const gun = rivalGuns[s.w];
    if (gun !== this.gun) { scene.remove(this.gun); this.gun = gun; }
    scene.add(gun); gun.visible = s.an !== 'Death01' && s.an !== 'Roll';
    if (!gun.visible) return true;
    const twist = angDiff(this.yaw, a.root.rotation.y);
    for (const [b, f] of [['spine', .3], ['spine1', .35], ['spine2', .35]]) { a.twist(b, UP, twist * f); a.twist(b, rightOf(this.yaw), s.pitch * .28); }
    holdGun(a, gun, { yaw: this.yaw, pitch: s.pitch, mode: s.m, kind: s.w });
    return true;
  }
  remove() { scene.remove(this.actor.root, this.gun); this.stains.forEach(m => m.removeFromParent()); }
}
let rivalActor, rivalGuns;
const rival = () => enemies.find(e => e instanceof Remote);

function spawnPoint(far) {
  const spots = [[-5, 20], [5, 24], [0, 30], [-6, 76], [6, 72], [0, 80], [-5, 48], [5, 54]].map(([x, z]) => freeSpot(x, z));
  if (!far) return spots[duel.host ? 0 : 3];
  spots.sort((a, b) => b.distanceTo(far) - a.distanceTo(far));
  return spots[Math.random() * 3 | 0];
}
function respawn(far) {
  refill(); player.ammo.rifle.res = 240; knifeT = 0; input.ads = input.fire = input.fireHeld = false;
  player.actor.mixer.stopAllAction(); player.actor.current = null; player.actor.play('Idle_Loop', 0);
  player.pos.copy(spawnPoint(far)); player.yaw = player.bodyYaw = player.pos.z > 50 ? Math.PI : 0; player.pitch = -.02;
  body.yaw = player.yaw; duel.safe = clock + 2;
}
function startDuel(seed) {
  const names = { you: duel.name, foe: duel.foe };
  current = { mission: true, pvp: true, n: seed, theme: 'dis', biome: BIOMES[seed % BIOMES.length], time: seed % 2 ? 'gunduz' : 'aksam' };
  post.setTheme(world.setTheme(current));
  enemies.forEach(e => e.remove()); enemies.length = 0; pickups.forEach(p => scene.remove(p)); pickups.length = 0;
  nades.forEach(n => scene.remove(n.m)); nades.length = 0; queue.length = 0; setSquad(0); clearTask(); blood.clear();
  marker.visible = false; brother.root.visible = false; cine = null; dialog = null; hush();
  player.actor.root.visible = false; player.actor = soldier; soldier.root.visible = true;
  player.guns.rifle.visible = false; player.guns.rifle = armyRifle; WEAPONS.rifle.name = 'KARTAL AR-15'; player.weapon = 'pistol';
  duel.mine = duel.theirs = 0; duel.over = false; stage = 0;
  enemies.push(new Remote(names.foe)); respawn(null);
  state = 'play'; document.body.classList.remove('cine', 'breach'); document.body.classList.add('pvp'); $('title').classList.remove('show'); $('sub').style.opacity = 0;
  hideScreen(); duelScore(); feed('⚔ DÜELLO BAŞLADI — İLK ' + TARGET + ' VURUŞ'); if (!touch) lock();
}
function duelScore() { $('objective').textContent = `${duel.name}  ${duel.mine}  —  ${duel.theirs}  ${duel.foe}   (ilk ${TARGET})`; }
function duelCheck() {
  duelScore();
  if (duel.over || (duel.mine < TARGET && duel.theirs < TARGET)) return;
  duel.over = true; state = 'end';
  showScreen(duel.mine >= TARGET ? 'KAZANDIN!' : 'KAYBETTİN', `${duel.name} ${duel.mine} — ${duel.theirs} ${duel.foe}`, 'RÖVANŞ', () => { const seed = Math.random() * 1e6 | 0; net.send({ t: 'start', seed, name: duel.name }); startDuel(seed); });
  extraButton('sBtn2', 'ANA MENÜ', () => location.reload());
}
function extraButton(id, text, action) { $(id).style.display = ''; $(id).textContent = text; $(id).onclick = action; }

function onData(d) {
  if (!duel) return;
  if (d.t === 'hello' && duel.host) {
    duel.foe = clean(d.name); const seed = Math.random() * 1e6 | 0;
    net.send({ t: 'start', seed, name: duel.name }); startDuel(seed); return;
  }
  if (d.t === 'start') { duel.foe = clean(d.name); startDuel(num(d.seed, 0, 1e7) | 0); return; }
  const r = rival(); if (!r) return;
  if (d.t === 's') r.state(d);
  else if (d.t === 'fire') {
    const from = vec(d.a), to = vec(d.b); muzzleFlash(from, to.clone().sub(from).normalize()); tracer(from, to); sfx.enemy(from.distanceTo(player.pos));
  } else if (d.t === 'nade') { const m = nadeMesh(); m.position.copy(vec(d.p)); scene.add(m); nades.push({ m, v: vec(d.v), t: 1.9, ghost: true }); }
  else if (d.t === 'hit' && state === 'play' && !player.dead && clock > duel.safe) {
    const n = num(d.d, 0, 9999);
    duel.lastHead = !!d.h; hurtPlayer(n, r.pos.clone());
    blood.hit(player.pos.clone().add(V(0, d.h ? 1.65 : 1.25, 0)), fwdOf(Math.atan2(player.pos.x - r.pos.x, player.pos.z - r.pos.z)));
    if (player.dead) { duel.theirs++; net.send({ t: 'dead', h: !!d.h }); feed('✖ ' + duel.foe + ' SENİ VURDU'); duelCheck(); }
  } else if (d.t === 'dead') {
    duel.mine++; kills++; sfx.kill(); feed((d.h ? '💀 KAFADAN: ' : '✔ VURDUN: ') + duel.foe);
    blood.pool(r.actor.bones.spine1); duelCheck();
  }
}
const netEvents = {
  waiting: () => onlineStatus(`Oda açık. Arkadaşın <b>${duel.name}</b> yazıp KATIL desin. Bu ekranı kapatma.`),
  open: () => { onlineStatus('Bağlandı, düello kuruluyor...'); if (!duel.host) net.send({ t: 'hello', name: duel.name }); },
  data: onData,
  error: text => onlineStatus(text),
  closed: () => { if (!duel) return; state = 'end'; showScreen('BAĞLANTI KOPTU', `${duel.foe} oyundan ayrıldı.`, 'ANA MENÜ', () => location.reload()); },
};
function onlineStatus(html) { $('oStatus').innerHTML = html; }
function openOnline() {
  $('online').style.display = 'flex'; $('screen').style.display = 'none';
  $('oName').value = store.nick || ''; onlineStatus(/claude/.test(location.hostname) ? 'Online oyun bu linkte çalışmaz. GitHub linkinden aç: ksksldld.github.io/OPERASYON' : 'Biriniz ODA KUR desin, öbürü onun adını yazıp KATIL desin.');
}
function connect(asHost) {
  initAudio();
  const name = clean($('oName').value.trim()), friend = clean($('oFriend').value.trim());
  if (!net.slug($('oName').value)) return onlineStatus('Önce kendi adını yaz.');
  if (!asHost && !net.slug($('oFriend').value)) return onlineStatus('Arkadaşının oda adını yaz.');
  try { store.nick = name; } catch {}
  duel = { host: asHost, name, foe: asHost ? 'Rakip' : friend, mine: 0, theirs: 0, safe: 0 };
  onlineStatus('Bağlanıyor...');
  if (asHost) net.host(name, netEvents); else net.join(friend, netEvents);
}
function sendState(dt) {
  if ((sendT -= dt) > 0) return; sendT = .05;
  const a = player.actor, combat = player.combat > 0 || player.adsT > .5;
  net.send({ t: 's', x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3), by: +player.bodyYaw.toFixed(3),
    an: a.name, ts: a.current?.timeScale ?? 1, w: player.weapon, m: input.sprint && player.speed > 5 ? 'sprint' : combat ? 'aim' : 'low', hp: Math.round(player.hp) });
}

/* ---------- arayüz ---------- */
function showScreen(title, text, btn, action) {
  $('screen').style.display = 'flex'; $('sTitle').textContent = title; $('sText').innerHTML = text;
  $('sBtn').textContent = btn; $('sBtn').onclick = () => { initAudio(); action(); };
  $('sBtn2').style.display = $('sBtn3').style.display = $('sBtn4').style.display = $('sOnline').style.display = 'none'; document.exitPointerLock?.();
}
const hideScreen = () => { $('screen').style.display = 'none'; $('online').style.display = 'none'; };
const lock = () => {
  renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  // tam ekranda Ctrl+W gibi tarayıcı kısayolları oyuna kalır (destekleyen tarayıcılarda)
  document.documentElement.requestFullscreen?.()?.then(() => navigator.keyboard?.lock?.())?.catch?.(() => {});
};
function pause() {
  if (state !== 'play') return;
  if (current?.pvp) {
    input.fire = input.fireHeld = input.ads = false; input.x = input.y = 0;
    showScreen('MENÜ', 'Online oyun durmaz, rakibin hâlâ sahada!', 'DEVAM ET', () => { hideScreen(); if (!touch) lock(); });
    extraButton('sBtn2', 'DÜELLODAN ÇIK', () => { net.close(); location.reload(); }); return;
  }
  state = 'pause'; hush(); input.fire = input.fireHeld = false;
  showScreen('DURAKLATILDI', '', 'DEVAM ET', () => { hideScreen(); state = 'play'; if (!touch) lock(); });
}

let hudT = 0;
function hud(dt) {
  const P = player, am = P.ammo[P.weapon];
  $('ammo').innerHTML = P.reloading > 0 ? 'ŞARJÖR...' : `${am.mag}<small> / ${am.res}</small>`;
  $('wname').textContent = `${WEAPONS[P.weapon].name} • 💣 ${P.grenades}`;
  $('hpbar').style.width = P.hp + '%';
  $('blood').style.opacity = clamp((70 - P.hp) / 70, 0, 1) * .9 + P.flinch * .4;
  $('dmgdir').style.opacity = Math.max(0, $('dmgdir').style.opacity - dt * 1.2);
  const gap = 5 + (1 - P.adsT) * 7 + P.bloom * 12 + Math.min(P.speed, 6);
  $('cross').style.setProperty('--g', gap + 'px');
  $('score').textContent = score;
  $('rec').textContent = '● REC  ' + new Date().toLocaleString('tr-TR') + `  |  KARTAL CAM 01 — ${current?.pvp ? duel.name : (current?.mission ? rank(current.n) + ' ' : '') + 'ARAS'}`;
  const boss = enemies.find(e => e.boss);
  $('boss').style.display = boss && boss.hp > 0 && boss.alert ? 'block' : 'none';
  if (boss) $('bossbar').style.width = Math.max(0, boss.hp / boss.max * 100) + '%';
  // mini harita
  if ((hudT -= dt) > 0) return; hudT = .08;
  squadHud();
  const g = $('map').getContext('2d'); g.clearRect(0, 0, 130, 130);
  g.save(); g.beginPath(); g.arc(65, 65, 64, 0, 7); g.clip(); g.fillStyle = 'rgba(5,10,18,.6)'; g.fillRect(0, 0, 130, 130);
  g.translate(65, 65); g.rotate(P.yaw - Math.PI); g.scale(3, 3); g.translate(-P.pos.x, -P.pos.z);
  g.fillStyle = 'rgba(150,170,200,.35)'; for (const b of world.colliders) if (b.x1 - b.x0 > .7 && Math.abs(b.z0 - P.pos.z) < 40) g.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
  g.fillStyle = '#ff3b30'; for (const e of enemies) if (e.hp > 0 && ((current?.mission && !current.pvp) || e.alert && !current?.pvp || e.pos.distanceTo(P.pos) < 18)) { g.beginPath(); g.arc(e.pos.x, e.pos.z, e.boss ? 1.3 : .8, 0, 7); g.fill(); }
  g.fillStyle = '#3aa0ff'; for (const a of allies) { g.beginPath(); g.arc(a.pos.x, a.pos.z, .8, 0, 7); g.fill(); }
  if (taskMark.visible) { g.strokeStyle = task?.kind === 'kill' ? '#ff2a1a' : '#2ad4ff'; g.lineWidth = .5; g.beginPath(); g.arc(taskMark.position.x, taskMark.position.z, 2, 0, 7); g.stroke(); }
  if (marker.visible) { g.fillStyle = '#ffd42d'; g.fillRect(marker.position.x - 1, marker.position.z - 1, 2, 2); }
  g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(65, 58); g.lineTo(70, 71); g.lineTo(60, 71); g.fill();
}

/* ---------- kontroller ---------- */
const keys = {};
function keyMove() {
  input.x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); input.y = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  input.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
}
function crouch() {
  if (player.dead) return;
  if (player.speed > 5) { player.slideT = .7; player.crouch = false; } else { player.crouch = !player.crouch; player.slideT = 0; }
}
function roll() {
  if (player.dead || player.rollT > 0) return;
  player.rollT = .72; player.crouch = false; player.slideT = 0; player.reloading = 0;
  if (input.x === 0 && input.y === 0) player.moveDir.copy(fwdOf(player.yaw));
  player.actor.play('Roll', .08, { once: true, speed: 1.7, restart: true });
}
const acts = { knife, kick: () => breach('kick'), bomb: () => breach('bomb'), quiet: () => breach('quiet'), sel: selectAlly, follow: () => order('follow'), hold: () => order('hold'), kill: () => order('kill'), cam: () => setView(view === 'body' ? 'tps' : 'body'), reload, crouch, roll, swap: swapWeapon, nade: grenade, ads: () => { input.ads = !input.ads; document.querySelector('[data-a=ads]').classList.toggle('on', input.ads); } };
addEventListener('beforeunload', e => { if (state === 'play') { e.preventDefault(); e.returnValue = ''; } });
addEventListener('keydown', e => {
  if (e.ctrlKey && state === 'play') e.preventDefault();
  if (e.repeat) return; keys[e.code] = true; keyMove();
  if (state === 'cine' && (e.code === 'Space' || e.code === 'Enter')) { $('skip').click(); return; }
  if (state !== 'play') return;
  const m = { KeyR: 'reload', KeyC: 'crouch', ControlLeft: 'crouch', ControlRight: 'crouch', Space: 'roll', KeyQ: 'swap', KeyG: 'nade', KeyE: 'knife', KeyV: 'cam', Digit3: 'kick', Digit4: 'bomb', Digit5: 'quiet', KeyT: 'sel', KeyZ: 'follow', KeyX: 'hold', KeyF: 'kill' }[e.code];
  if (m) acts[m]();
  if ((e.code === 'Digit1' && player.weapon !== 'rifle') || (e.code === 'Digit2' && player.weapon !== 'pistol')) swapWeapon();
  if (e.code === 'KeyP') pause();
});
addEventListener('keyup', e => { keys[e.code] = false; keyMove(); });
const look = (dx, dy, s) => {
  const k = s * (1 - player.adsT * .45);
  player.yaw -= dx * k; player.pitch = clamp(player.pitch - dy * k, -1, 1);
};
if (!touch) {
  renderer.domElement.addEventListener('mousedown', e => {
    if (state !== 'play') return;
    if (document.pointerLockElement !== renderer.domElement) lock();
    if (e.button === 0) input.fire = true; if (e.button === 2) input.ads = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2) input.ads = false; });
  addEventListener('mousemove', e => { if ((document.pointerLockElement === renderer.domElement || e.buttons) && state === 'play') look(e.movementX, e.movementY, .0022); });
  addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) pause(); });
} else {
  const joy = $('joy'), knob = $('knob'); const pointers = new Map();
  const zone = $('touch');
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); initAudio();
    const btn = e.target.closest('[data-a]');
    let p;
    if (btn) {
      const a = btn.dataset.a;
      p = { type: a === 'fire' ? 'fire' : 'btn', x: e.clientX, y: e.clientY };
      if (a === 'fire') input.fireHeld = input.fire = true; else acts[a]?.();
      if (a === 'pause') pause();
    } else if (e.clientX < innerWidth * .42) {
      p = { type: 'move', x: e.clientX, y: e.clientY };
      joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.style.opacity = 1;
    } else p = { type: 'look', x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, p);
  });
  addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (p.type === 'move') {
      const l = Math.hypot(dx, dy), k = l > 56 ? 56 / l : 1;
      knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      input.x = clamp(dx / 56, -1, 1); input.y = clamp(-dy / 56, -1, 1); input.sprint = -dy > 90;
    } else if (p.type === 'look' || p.type === 'fire') { if (state === 'play') look(dx, dy, .0052); p.x = e.clientX; p.y = e.clientY; }
  });
  const end = e => {
    const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId);
    if (p.type === 'move') { input.x = input.y = 0; input.sprint = false; knob.style.transform = ''; joy.style.opacity = .35; }
    if (p.type === 'fire') input.fire = input.fireHeld = false;
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

/* hafif nişan yardımı (dokunmatik) */
function aimAssist(dt) {
  if (!touch || state !== 'play' || !(input.ads || input.fireHeld)) return;
  const dir = camera.getWorldDirection(V()); let best = .12, to = null;
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const d = e.chest.sub(camera.position).normalize(); const a = d.angleTo(dir);
    if (a < best && sees(camera.position, e.chest)) { best = a; to = d; }
  }
  if (!to) return;
  const k = Math.min(1, dt * 7);
  player.yaw += angDiff(Math.atan2(to.x, to.z), Math.atan2(dir.x, dir.z)) * k;
  player.pitch += (Math.asin(to.y) - Math.asin(dir.y)) * k;
}

/* ---------- döngü ---------- */
let last = performance.now(), frames = 0, fpsT = 0;
function step(dt) {
  clock += dt;
  if (state !== 'pause' && state !== 'menu') {
    updatePlayer(dt);
    for (let i = enemies.length - 1; i >= 0; i--) if (!enemies[i].update(dt, clock)) { enemies[i].remove(); enemies.splice(i, 1); }
    if (state === 'play' && !player.dead && clock - player.lastHit > 4) player.hp = Math.min(100, player.hp + dt * 22);
    for (let i = nades.length - 1; i >= 0; i--) {
      const n = nades[i]; n.t -= dt; n.v.y -= 9.8 * dt;
      const d = n.v.clone().normalize(), l = n.v.length() * dt, h = rayWorld(n.m.position, d, l + .08);
      if (h.normal && h.t < l + .08) { n.v.reflect(h.normal).multiplyScalar(.45); } else n.m.position.addScaledVector(n.v, dt);
      if (n.t <= 0) { explode(n.m.position.clone(), n.ghost); scene.remove(n.m); nades.splice(i, 1); }
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.rotation.y += dt * 1.5;
      if (p.position.distanceTo(player.pos) < 1.2 && !player.dead) {
        player.ammo.rifle.res = Math.min(240, player.ammo.rifle.res + 30); player.ammo.pistol.res = Math.min(105, player.ammo.pistol.res + 14);
        if (Math.random() < .4) player.grenades = Math.min(4, player.grenades + 1);
        sfx.pickup(); feed('+ CEPHANE'); scene.remove(p); pickups.splice(i, 1);
      }
    }
    allies.forEach(a => a.update(dt));
    updateDoor(dt);
    updateKnife(dt);
    updateTask(dt);
    updateStory(dt, clock);
    if (player.dead && state === 'play' && (player.deadT -= dt) <= 0) { if (current?.pvp) respawn(rival()?.pos); else showDeath(); }
    if (current?.pvp) sendState(dt);
  } else player.actor.update(dt);
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.life -= dt; f.step?.(dt, Math.max(0, f.life / f.max));
    if (f.life <= 0) { scene.remove(f.obj); f.obj.material?.dispose?.(); if (f.obj.isMesh && f.obj.geometry !== casingGeo) f.obj.geometry.dispose(); fx.splice(i, 1); }
  }
  if (state !== 'pause') blood.update(dt);
  flashLight.intensity = damp(flashLight.intensity, 0, 30, dt);
  updateCamera(dt, clock);
  aimAssist(dt);
  world.update(dt, clock, player.pos, camera);
  hud(dt);
}
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); frames++; fpsT += (now - last) / 1000; last = now;
  step(dt);
  post.render(clock);
  // yavaş cihazda çözünürlüğü otomatik düşür
  if (fpsT > 3) { const fps = frames / fpsT; frames = 0; fpsT = 0; if (fps < 28 && pixelRatio > .6) { pixelRatio = Math.max(.6, pixelRatio - .15); resize(); } }
  requestAnimationFrame(loop);
}

async function boot() {
  const bar = v => $('load').style.width = v * 100 + '%';
  bar(.05);
  chars = await loadCharacters(v => bar(v * .6));
  await new Promise(r => setTimeout(r, 30));
  world = await buildWorld(scene, renderer, textures()); bar(.85);
  civilian = chars.hero(); soldier = chars.soldierHero(); soldier.root.visible = false; player.actor = civilian; scene.add(civilian.root, soldier.root);
  for (const k in WEAPONS) { player.guns[k] = gunModel(k); scene.add(player.guns[k]); }
  knifeObj = gunModel('knife'); knifeObj.scale.setScalar(1.3); knifeObj.visible = false; scene.add(knifeObj);
  streetRifle = player.guns.rifle; armyRifle = gunModel('ar'); armyRifle.visible = false; scene.add(armyRifle);
  brother = chars.brother(); brother.root.position.set(2.2, 0, 123.5); brother.root.rotation.y = Math.PI; brother.play('Sitting_Idle_Loop', 0); scene.add(brother.root);
  const chair = new THREE.Mesh(new THREE.BoxGeometry(.55, .48, .5), new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: .7 })); chair.position.set(0, .24, -.05); brother.root.add(chair);
  marker = new THREE.Group();
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(.25), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc81e, emissiveIntensity: 4 })); m.visible = false; marker.add(m); marker.visible = false; scene.add(marker); /* sarı işaret sahnede görünmez, yalnız haritada */
  taskMark = new THREE.Mesh(new THREE.OctahedronGeometry(.2), new THREE.MeshBasicMaterial({ color: 0xff2a1a, depthTest: false, transparent: true, opacity: .9 }));
  taskMark.renderOrder = 10; taskMark.visible = false; scene.add(taskMark);
  refill(); setView(view);
  player.cam = bodyPose(1);
  post = makePost(renderer, scene, camera, world.lights, high); resize();
  // menü arka planı: karaktere yakın plan
  player.pos.set(0, 0, 3);
  cine = { t: 0, dur: 14, from: V(-1.5, 1.25, 5.6), to: V(1.1, 1.55, 5.2), lookFrom: V(-.55, 1.15, 3), lookTo: V(-.4, 1.2, 3) };
  player.actor.root.position.copy(player.pos); player.actor.update(.1);
  holdGun(player.actor, player.guns.pistol, { yaw: 0, pitch: 0, mode: 'low', kind: 'pistol' }); player.guns.rifle.visible = false;
  step(.016); bar(1);
  const saved = +(store.chapter || 0);
  showScreen('KARTAL: SON GECE', 'Kardeşin Emir kaçırıldı. Bu gece sadece başlangıç.<br>100 bölüm + sonsuz operasyon • Bodycam', saved ? `DEVAM ET (Bölüm ${saved + 1})` : 'HİKÂYEYE BAŞLA', () => startChapter(saved));
  const extra = (id, text, i) => { $(id).style.display = ''; $(id).textContent = text; $(id).onclick = () => { initAudio(); startChapter(i); }; };
  if (saved) extra('sBtn2', 'BAŞTAN BAŞLA', 0);
  if (saved !== CH.length) extra('sBtn3', 'ASKERİ OPERASYON (Bölüm 4)', CH.length);
  if (saved !== CH.length + 1) extra('sBtn4', 'EV BASKINI (Bölüm 5)', CH.length + 1);
  rivalActor = chars.soldierHero(); rivalGuns = { pistol: gunModel('pistol'), rifle: gunModel('ar') };
  $('sOnline').style.display = ''; $('sOnline').onclick = () => { initAudio(); openOnline(); };
  $('oHost').onclick = () => connect(true); $('oJoin').onclick = () => connect(false);
  $('oBack').onclick = () => { net.close(); duel = null; $('online').style.display = 'none'; $('screen').style.display = 'flex'; };
  $('quality').style.display = ''; $('quality').textContent = 'Grafik: ' + (high ? 'YÜKSEK' : 'AKICI');
  $('quality').onclick = () => { store.q = high ? 'low' : 'high'; location.reload(); };
  $('loadbox').style.display = 'none';
  requestAnimationFrame(loop);
  window.__game = { player, enemies, input, step, post, startChapter, get state() { return state; }, get clock() { return clock; }, set cine(v) { cine = v; }, camera };
}
boot().catch(e => { console.error(e); $('sText').textContent = 'Yükleme hatası: ' + e.message; });
