import * as THREE from 'three';

/* yan profilden kalınlık verilmiş, pahlı silah parçaları. Koordinat: z = ileri, y = yukarı */
function prof(pts, width, mat, bevel = .0025) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const depth = Math.max(.001, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

function scratched(base, rough) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const r = document.createElement('canvas'); r.width = r.height = 256; const h = r.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); h.fillStyle = `rgb(${rough},${rough},${rough})`; h.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = Math.random(); g.fillStyle = v < .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.12)'; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * (v < .04 ? 26 : 2), 1);
    h.fillStyle = v < .5 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.3)'; h.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  const t = (cv, srgb) => { const x = new THREE.CanvasTexture(cv); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(7, 7); if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  return { map: t(c, true), roughnessMap: t(r) };
}

let M;
function mats() {
  return M ||= {
    silver: new THREE.MeshStandardMaterial({ ...scratched('#a9adb3', 105), metalness: .95, roughness: .8, envMapIntensity: 2.6 }),
    steel: new THREE.MeshStandardMaterial({ ...scratched('#4a4d53', 120), metalness: .9, roughness: .8, envMapIntensity: 2.2 }),
    black: new THREE.MeshStandardMaterial({ ...scratched('#1c1d20', 140), metalness: .7, roughness: .75, envMapIntensity: 1.6 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: .85 }),
    tan: new THREE.MeshStandardMaterial({ ...scratched('#5d5142', 190), metalness: .15, roughness: .9 }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(8, .2, .1) }),
  };
}

export function gunModel(kind) {
  const m = mats(), g = new THREE.Group();
  const add = o => (g.add(o), o);
  const box = (w, h, d, x, y, z, mat, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; return add(o); };
  const tube = (r, l, x, y, z, mat, seg = 20) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), mat); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); o.castShadow = true; return add(o); };

  if (kind === 'knife') { // taktik bıçak: z = uç yönü
    add(prof([[.02, -.014], [.15, -.014], [.215, .012], [.17, .02], [.02, .02]], .006, m.silver, .0022));
    box(.0075, .004, .1, 0, .006, .085, m.steel);
    for (let i = 0; i < 6; i++) box(.0065, .005, .005, 0, .022, .035 + i * .009, m.steel);          // tırtıklar
    box(.018, .05, .012, 0, .002, .016, m.black);                                                     // balçak
    add(prof([[-.1, -.015], [.012, -.016], [.012, .018], [-.1, .016]], .026, m.rubber, .006));        // sap
    box(.022, .034, .014, 0, 0, -.105, m.steel);
    g.userData = {};
  } else if (kind === 'pistol') {
    // ağır kalibre, üçgen namlulu gümüş tabanca
    add(prof([[-.065, .038], [.075, .038], [.075, .078], [.068, .086], [-.058, .086], [-.068, .072]], .036, m.silver, .004));      // sürgü
    add(prof([[.075, .04], [.19, .044], [.19, .078], [.17, .086], [.075, .086]], .026, m.silver, .006));                          // namlu
    box(.012, .006, .17, 0, .0885, .095, m.steel);
    for (let i = 0; i < 9; i++) box(.0135, .0025, .006, 0, .0915, .02 + i * .017, m.black);                                       // ray dişleri
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(.002, .034, .0045, s * .0182, .063, -.05 + i * .0085, m.black);     // tırtıllar
    box(.002, .013, .035, .0182, .07, .025, m.black);                                                                            // kovan penceresi
    add(prof([[-.06, .012], [.085, .012], [.12, .022], [.12, .038], [-.06, .038]], .03, m.steel));                                // gövde
    add(prof([[-.06, .015], [-.008, .015], [-.03, -.095], [-.088, -.09], [-.075, -.02], [-.072, .012]], .033, m.rubber, .006));   // kabza
    add(prof([[-.085, -.09], [-.028, -.096], [-.03, -.108], [-.09, -.102]], .036, m.steel));                                      // şarjör dibi
    const guard = new THREE.Mesh(new THREE.TorusGeometry(.025, .0045, 8, 20, Math.PI), m.steel); guard.rotation.set(0, Math.PI / 2, Math.PI); guard.position.set(0, .012, .022); add(guard);
    add(prof([[.01, .012], [.017, .012], [.012, -.005], [.02, -.012], [.012, -.013], [.005, -.002]], .007, m.black, .0012));     // tetik
    add(prof([[-.07, .055], [-.082, .082], [-.09, .08], [-.082, .06], [-.072, .04]], .01, m.black, .0015));                      // horoz
    for (const s of [-1, 1]) box(.006, .011, .008, s * .008, .0925, -.052, m.black);                                              // arka gez
    box(.004, .01, .009, 0, .093, .18, m.black); box(.0025, .0025, .002, 0, .0965, .1745, m.red);                                // arpacık
    for (const s of [-.008, .008]) { const d = new THREE.Mesh(new THREE.SphereGeometry(.0012, 6, 4), m.red); d.position.set(s, .095, -.0565); add(d); }
    tube(.0075, .004, 0, .062, .191, m.rubber);
    g.userData = { muzzle: new THREE.Vector3(0, .062, .2), left: new THREE.Vector3(.004, -.045, -.012), sight: .095, port: new THREE.Vector3(.02, .07, .02) };
  } else if (kind === 'ar') {
    // siyah taktik tüfek: delikli el kundağı, şeffaf şarjör, iskelet dipçik
    const clear = new THREE.MeshStandardMaterial({ color: 0x9aa4ac, transparent: true, opacity: .42, roughness: .12, metalness: .1, depthWrite: false });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: .9, roughness: .3 });
    add(prof([[-.085, .028], [.13, .028], [.14, .05], [.14, .082], [-.075, .082], [-.092, .065]], .042, m.black, .004));       // üst gövde
    add(prof([[-.08, -.012], [-.01, -.012], [.005, -.03], [.085, -.03], [.095, .028], [-.085, .028]], .036, m.black, .004));  // alt gövde, şarjör yuvası
    tube(.027, .25, 0, .056, .265, m.black, 8);                                                                               // sekizgen el kundağı
    for (let i = 0; i < 6; i++) for (const a of [-1, 0, 1]) { const x = [-.0262, 0, .0262][a + 1], y = a ? .056 : .0298; box(a ? .003 : .012, a ? .011 : .003, .024, x, y, .165 + i * .038, m.rubber); }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(.003, .007, .018, s * .019, .075, .165 + i * .038, m.rubber);
    box(.02, .006, .47, 0, .086, .155, m.black);
    for (let i = 0; i < 29; i++) box(.023, .005, .008, 0, .0915, -.072 + i * .016, m.steel);                                  // ray dişleri
    tube(.0095, .13, 0, .056, .45, m.steel); tube(.014, .03, 0, .056, .405, m.black); tube(.0145, .06, 0, .056, .54, m.black);
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) box(.004, .018, .006, s * .013, .056, .525 + i * .015, m.rubber);     // alev gizleyen yarıkları
    // şeffaf, hafif kavisli şarjör ve içindeki mermiler
    add(prof([[.012, -.028], [.08, -.028], [.09, -.095], [.108, -.165], [.042, -.178], [.022, -.1]], .024, clear, .002));
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.0055, .0055, .048, 8), brass); c.rotation.x = Math.PI / 2; c.position.set(i % 2 ? .003 : -.003, -.042 - i * .0145, .048 + i * i * .00033); add(c); }
    add(prof([[.04, -.174], [.11, -.161], [.113, -.176], [.042, -.19]], .03, m.black));
    add(prof([[-.052, -.01], [-.012, -.01], [-.022, -.04], [-.028, -.052], [-.046, -.108], [-.088, -.1], [-.07, -.05]], .03, m.rubber, .007));  // kabza
    const guard = new THREE.Mesh(new THREE.TorusGeometry(.024, .0035, 8, 18, Math.PI), m.black); guard.rotation.set(0, Math.PI / 2, Math.PI); guard.position.set(0, -.012, .006); add(guard);
    box(.006, .022, .006, 0, -.024, .004, m.steel, -.25);
    // dipçik borusu + içi boş dipçik
    tube(.015, .15, 0, .05, -.165, m.black); tube(.021, .014, 0, .05, -.095, m.steel);
    add(prof([[-.175, .072], [-.305, .078], [-.31, .052], [-.175, .046]], .038, m.black, .005));
    add(prof([[-.19, .048], [-.215, .048], [-.3, -.04], [-.28, -.052]], .026, m.black, .004));
    add(prof([[-.275, .05], [-.31, .055], [-.312, -.062], [-.27, -.058], [-.272, -.035], [-.29, -.03]], .036, m.black, .004));
    box(.042, .142, .012, 0, .006, -.316, m.rubber);
    box(.004, .012, .036, .023, .062, .03, m.steel); box(.012, .008, .016, .027, .07, -.07, m.steel);
    // katlanır gez ve arpacık
    add(prof([[-.075, .093], [-.045, .093], [-.055, .118], [-.068, .118]], .022, m.black, .002));
    const peep = new THREE.Mesh(new THREE.TorusGeometry(.0095, .0028, 8, 20), m.black); peep.position.set(0, .128, -.062); add(peep);
    add(prof([[.355, .093], [.39, .093], [.378, .112], [.368, .112]], .022, m.black, .002));
    box(.003, .022, .003, 0, .117, .373, m.black); box(.0022, .0022, .002, 0, .128, .371, m.red);
    for (const s of [-1, 1]) box(.003, .024, .01, s * .01, .12, .373, m.black);
    g.userData = { muzzle: new THREE.Vector3(0, .056, .575), left: new THREE.Vector3(0, .03, .29), sight: .128, port: new THREE.Vector3(.028, .06, .03) };
  } else {
    // modern karabina
    add(prof([[-.085, .02], [.155, .02], [.165, .045], [.165, .082], [-.085, .082], [-.095, .06]], .046, m.black, .004));        // üst/alt gövde
    add(prof([[-.075, -.012], [.07, -.012], [.115, -.008], [.115, .022], [-.085, .022]], .038, m.steel));
    add(prof([[.165, .025], [.4, .03], [.41, .045], [.41, .082], [.165, .082]], .048, m.tan, .008));                              // el kundağı
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) box(.003, .012, .025, s * .024, .055, .19 + i * .037, m.rubber);
    box(.022, .007, .5, 0, .086, .155, m.steel);
    for (let i = 0; i < 22; i++) box(.024, .004, .009, 0, .091, -.08 + i * .022, m.black);
    tube(.01, .2, 0, .056, .5, m.black); tube(.015, .022, 0, .056, .47, m.steel); tube(.016, .065, 0, .056, .615, m.black);
    for (let i = 0; i < 3; i++) box(.034, .006, .008, 0, .056, .598 + i * .017, m.rubber);
    add(prof([[.045, -.008], [.115, -.008], [.128, -.07], [.16, -.155], [.095, -.17], [.062, -.085]], .028, m.black, .003));     // eğik şarjör
    add(prof([[-.055, -.008], [-.012, -.008], [-.045, -.105], [-.09, -.095], [-.072, -.03]], .03, m.rubber, .006));               // kabza
    const guard = new THREE.Mesh(new THREE.TorusGeometry(.024, .0035, 8, 18, Math.PI), m.steel); guard.rotation.set(0, Math.PI / 2, Math.PI); guard.position.set(0, -.01, .012); add(guard);
    box(.006, .022, .006, 0, -.022, .008, m.black, -.25);
    tube(.016, .13, 0, .052, -.155, m.steel);                                                                                     // dipçik borusu
    add(prof([[-.16, .08], [-.29, .082], [-.3, -.045], [-.265, -.05], [-.22, .015], [-.16, .025]], .036, m.black, .006));        // dipçik
    box(.04, .13, .012, 0, .018, -.305, m.rubber);
    box(.004, .009, .03, .025, .062, .03, m.rubber); box(.012, .01, .018, .03, .07, -.075, m.black);                              // pencere, kurma kolu
    // kırmızı nokta nişangâh
    box(.028, .016, .07, 0, .1, .06, m.black); box(.01, .012, .024, 0, .112, .06, m.black);
    for (const z of [.035, .085]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(.026, .0045, 10, 28), m.black); ring.position.set(0, .138, z); add(ring); }
    for (const x of [-.026, .026]) box(.006, .012, .05, x, .138, .06, m.black);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.0016, 8, 6), m.red); dot.position.set(0, .138, .06); add(dot);
    box(.008, .026, .01, 0, .105, .39, m.black);
    g.userData = { muzzle: new THREE.Vector3(0, .056, .66), left: new THREE.Vector3(0, .028, .29), sight: .138, port: new THREE.Vector3(.03, .06, .03) };
  }
  if (kind === 'pistol') { // biraz daha iri görünsün
    const u = g.userData; g.children.forEach(o => { o.position.multiplyScalar(1.18); o.scale.multiplyScalar(1.18); });
    u.muzzle.multiplyScalar(1.18); u.left.multiplyScalar(1.18); u.port.multiplyScalar(1.18); u.sight *= 1.18;
  }
  return g;
}
