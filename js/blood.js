import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rnd = (a = 1) => (Math.random() - .5) * a;

/* düzensiz sıçrama lekesi dokusu */
function splatTex(blobs, spread) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  g.fillStyle = '#fff';
  for (let i = 0; i < blobs; i++) { const a = Math.random() * 7, d = Math.random() * 18; dot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 9 + Math.random() * 15); }
  for (let i = 0; i < spread; i++) {
    const a = Math.random() * 7, d = 26 + Math.random() * 34; dot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, .8 + Math.random() * 3.2);
    if (i % 4 === 0) { g.strokeStyle = '#fff'; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(64 + Math.cos(a) * 18, 64 + Math.sin(a) * 18); g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); g.stroke(); }
  }
  return new THREE.CanvasTexture(c);
}

export function makeBlood(scene, getWalls) {
  /* havada uçan damlalar: tek çizim çağrısı */
  const N = 700;
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshStandardMaterial({ color: 0x7a0306, roughness: .15, emissive: 0x240000 }), N);
  drops.frustumCulled = false; scene.add(drops);
  const P = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, size: 0 }));
  const d = new THREE.Object3D(); let next = 0;
  const hide = i => { d.scale.setScalar(0); d.updateMatrix(); drops.setMatrixAt(i, d.matrix); };
  for (let i = 0; i < N; i++) hide(i);

  /* yer ve duvar lekeleri: eskisi geri dönüştürülür */
  const maps = [splatTex(9, 45), splatTex(14, 25), splatTex(5, 70)];
  const mats = maps.map(map => new THREE.MeshStandardMaterial({ color: 0x4a0204, alphaMap: map, transparent: true, depthWrite: false, roughness: .12, metalness: .1, polygonOffset: true, polygonOffsetFactor: -4 }));
  const quad = new THREE.PlaneGeometry(1, 1), decals = []; let used = 0;
  function decal(pos, normal, size) {
    let m = decals[used % 140];
    if (!m) { m = new THREE.Mesh(quad, mats[0]); m.receiveShadow = true; decals.push(m); scene.add(m); }
    used++;
    m.visible = true; m.material = mats[Math.random() * 3 | 0];
    m.position.copy(pos).addScaledVector(normal, .012 + (used % 20) * .0002);
    m.quaternion.setFromUnitVectors(Z, normal); m.rotateZ(Math.random() * 7); m.scale.setScalar(size);
    return m;
  }

  /* duvardan aşağı süzülen izler */
  const dripGeo = new THREE.PlaneGeometry(1, 1); dripGeo.translate(0, -.5, 0); // üst kenardan uzar
  const dripMat = new THREE.MeshStandardMaterial({ color: 0x5a0204, roughness: .08, transparent: true, opacity: .92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
  const drips = []; let dripN = 0;
  function drip(point, normal, size) {
    const side = new THREE.Vector3().crossVectors(UP, normal).normalize();
    for (let i = 0; i < 2; i++) {
      let s = drips[dripN % 60];
      if (!s) { s = { mesh: new THREE.Mesh(dripGeo, dripMat) }; drips.push(s); scene.add(s.mesh); }
      dripN++;
      s.mesh.visible = true; s.mesh.position.copy(point).addScaledVector(side, rnd(size * .6)).addScaledVector(normal, .016); s.mesh.position.y += rnd(size * .3);
      s.mesh.rotation.set(0, Math.atan2(normal.x, normal.z), 0);
      s.w = .008 + Math.random() * .014; s.len = 0; s.max = Math.min(s.mesh.position.y - .02, .2 + Math.random() * .8); s.speed = .12 + Math.random() * .3;
      s.mesh.scale.set(s.w, .001, 1);
    }
  }
  /* vurulan noktada, giysinin üstünde kalan ıslak yara lekesi */
  const woundMat = new THREE.MeshStandardMaterial({ color: 0x5c0305, alphaMap: maps[0], transparent: true, depthWrite: false, roughness: .1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6 });
  const spurts = [], pools = [], puddles = []; let puddleN = 0;
  const poolMat = mats[1].clone(); poolMat.color.set(0x4a0204); poolMat.roughness = .05;
  function puddle(pos) { // birikintiler sıçrama lekeleriyle silinmesin diye ayrı tutulur
    let m = puddles[puddleN % 16];
    if (!m) { m = new THREE.Mesh(quad, poolMat); m.receiveShadow = true; puddles.push(m); scene.add(m); }
    puddleN++; m.visible = true; m.position.set(pos.x, .02 + (puddleN % 16) * .0003, pos.z); m.rotation.set(-Math.PI / 2, 0, Math.random() * 7); m.scale.setScalar(.1);
    return m;
  }
  function emit(at, dir, count, speed, spread) {
    for (let i = 0; i < count; i++) {
      const q = P[next]; next = (next + 1) % N;
      q.p.copy(at);
      q.v.set(rnd(spread), rnd(spread), rnd(spread)).add(dir).multiplyScalar(speed * (.35 + Math.random()));
      q.life = .5 + Math.random() * .8; q.size = .0045 + Math.random() * .007;
    }
  }

  return {
    /* kurşun yarası: arkadan fışkırma + önden sıçrama; bone verilirse yara bir süre fışkırmaya devam eder */
    hit(at, dir, { head = false, kill = false, bone = null } = {}) {
      const out = dir.clone().negate().setY(dir.y * -.3).normalize(); // yaranın ağzından dışarı
      emit(at, out, head ? 26 : kill ? 20 : 15, 1.7, .28);
      if (bone) {
        const local = bone.worldToLocal(at.clone());
        if (head || kill) spurts.push({ bone, local, dir: out, t: head ? .7 : .5, tick: 0 });
        spurts.push({ bone, local, t: 4.5, tick: .15, slow: true }); // yaradan sızıp damlar
      }
    },
    stain(bone, at, normal, size) {
      const m = new THREE.Mesh(quad, woundMat);
      m.position.copy(at); m.quaternion.setFromUnitVectors(Z, normal); m.rotateZ(Math.random() * 7); m.scale.setScalar(size);
      scene.add(m); m.updateMatrixWorld(true); bone.attach(m); return m;
    },
    /* merminin arkasındaki duvara sıçrayan leke */
    wall(point, normal, size) { decal(point, normal, size); if (Math.abs(normal.y) < .5) drip(point, normal, size); },
    /* ölen kişinin altında yayılan kan */
    pool(bone) { pools.push({ bone, t: 0, delay: 1, mesh: null }); },
    update(dt, mistAt) {
      for (let i = spurts.length - 1; i >= 0; i--) {
        const s = spurts[i]; s.t -= dt; s.tick -= dt;
        if (s.slow) { if (s.tick <= 0) { s.tick = .09 + Math.random() * .16; emit(s.bone.localToWorld(s.local.clone()), new THREE.Vector3(0, -1, 0), 1, .35, .08); } }
        else if (s.tick <= 0) { // nabız gibi fışkırır
          s.tick = .05;
          const pulse = Math.max(0, Math.sin(s.t * 17));
          if (pulse > .35) emit(s.bone.localToWorld(s.local.clone()), s.dir, 2, .5 + pulse * Math.min(1, s.t), .14);
        }
        if (s.t <= 0) spurts.splice(i, 1);
      }
      for (let i = pools.length - 1; i >= 0; i--) {
        const s = pools[i];
        if ((s.delay -= dt) > 0) continue;
        if (!s.mesh) s.mesh = puddle(s.bone.getWorldPosition(new THREE.Vector3()));
        s.t += dt; s.mesh.scale.setScalar(.1 + 1.5 * Math.sqrt(Math.min(1, s.t / 6)) * .7);
        if (s.t > 5) pools.splice(i, 1);
      }
      for (const s of drips) if (s.mesh.visible && s.len < s.max) {
        s.len = Math.min(s.max, s.len + s.speed * dt * (1 - s.len / s.max * .8 + .05)); s.mesh.scale.y = Math.max(.001, s.len);
      }
      const walls = getWalls().filter(b => b.y1 >= 2);
      for (let i = 0; i < N; i++) {
        const q = P[i]; if (q.life <= 0) continue;
        q.life -= dt; q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt);
        for (const b of walls) {
          if (q.p.x <= b.x0 || q.p.x >= b.x1 || q.p.z <= b.z0 || q.p.z >= b.z1 || q.p.y >= b.y1) continue;
          // hangi yüzden girdi?
          const px = q.p.x - q.v.x * dt, pz = q.p.z - q.v.z * dt, n = new THREE.Vector3();
          if (px <= b.x0) { q.p.x = b.x0; n.set(-1, 0, 0); } else if (px >= b.x1) { q.p.x = b.x1; n.set(1, 0, 0); }
          else if (pz <= b.z0) { q.p.z = b.z0; n.set(0, 0, -1); } else if (pz >= b.z1) { q.p.z = b.z1; n.set(0, 0, 1); } else break;
          if (Math.random() < .35) { decal(q.p, n, .035 + q.size * 6); if (Math.random() < .12) drip(q.p, n, .1); }
          q.life = 0; break;
        }
        if (q.p.y <= .015) { if (Math.random() < .35) decal(q.p.setY(0), UP, .035 + q.size * 6); q.life = 0; }
        if (q.life <= 0) { hide(i); continue; }
        const sp = q.v.length();
        d.position.copy(q.p); d.quaternion.setFromUnitVectors(Z, q.v.clone().divideScalar(sp || 1));
        d.scale.set(q.size, q.size, q.size * (1 + sp * .45)); d.updateMatrix(); drops.setMatrixAt(i, d.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    },
    clear() {
      spurts.length = pools.length = 0; drips.forEach(s => s.mesh.visible = false);
      P.forEach((q, i) => { q.life = 0; hide(i); }); drops.instanceMatrix.needsUpdate = true;
      decals.forEach(m => m.visible = false); puddles.forEach(m => m.visible = false);
    },
  };
}
