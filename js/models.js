import * as THREE from "three";

const geoCache = new Map();
function geo(key, factory) {
  if (!geoCache.has(key)) geoCache.set(key, factory());
  return geoCache.get(key);
}

export function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color, metalness: 0.55, roughness: 0.38, ...extra
  });
}

export function phys(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 0.75, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, ...extra
  });
}

export function emit(color, intensity = 1.5) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, metalness: 0.2, roughness: 0.45
  });
}

export function addGlow(color, intensity = 2) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: Math.min(1, intensity * 0.4),
    blending: THREE.AdditiveBlending, depthWrite: false
  });
}

function mesh(geometry, material, { pos, rot, scale, cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function box(w, h, d) { return geo(`b:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d)); }
function cyl(rt, rb, h, s = 10, open = false) { return geo(`c:${rt}:${rb}:${h}:${s}:${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open)); }
function sph(r, w = 12, h = 8) { return geo(`s:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h)); }
function cone(r, h, s = 10) { return geo(`n:${r}:${h}:${s}`, () => new THREE.ConeGeometry(r, h, s)); }

function lathe(key, pts, seg = 12) {
  return geo("lathe:" + key + seg, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));
}

function extrudeShape(key, draw, depth = 0.06, bevel = 0.025) {
  return geo("ex:" + key, () => {
    const sh = new THREE.Shape();
    draw(sh);
    const g = new THREE.ExtrudeGeometry(sh, {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10
    });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}

/* ---------------- 战机（高精度 PBR） ---------------- */

export const JET_SCHEMES = {
  p1: { body: 0xeceff3, accent: 0xd4a017, stripe: 0xc4192e, dark: 0x1a1e26, glass: 0x1a6cff, flame: 0x4ef0ff },
  p2: { body: 0x23324a, accent: 0x5ce1ff, stripe: 0xff8a1e, dark: 0x0c1018, glass: 0xff9a3a, flame: 0xff9a3a },
  ai1: { body: 0x9fe8d8, accent: 0x1fb89a, stripe: 0x0d6b5e, dark: 0x16201e, glass: 0x22ffd0, flame: 0x5dffb2 },
  ai2: { body: 0xe9c9ff, accent: 0x8a6bff, stripe: 0x5a2a9a, dark: 0x1c1626, glass: 0xa08cff, flame: 0xa08cff },
  wing: { body: 0x9ad0ff, accent: 0xd4a017, stripe: 0x2a6acc, dark: 0x1a1e26, glass: 0x1a6cff, flame: 0x4ef0ff }
};

const FUSE = [[0.0, -2.75], [0.06, -2.62], [0.16, -2.35], [0.28, -1.95], [0.4, -1.4], [0.5, -0.7], [0.55, 0.1], [0.56, 0.8], [0.52, 1.45], [0.44, 2.0], [0.38, 2.3]];

export function createJet(schemeKey = "p1", { lights = true } = {}) {
  const S = JET_SCHEMES[schemeKey] || JET_SCHEMES.p1;
  const g = new THREE.Group();
  const body = phys(S.body, { metalness: 0.72, roughness: 0.26 });
  const accent = phys(S.accent, { metalness: 0.9, roughness: 0.2 });
  const stripe = phys(S.stripe, { metalness: 0.45, roughness: 0.35 });
  const dark = phys(S.dark, { metalness: 0.9, roughness: 0.32, clearcoat: 0.4 });
  const titanium = phys(0x6d625a, { metalness: 1, roughness: 0.34, clearcoat: 0.2 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x141820, metalness: 0.6, roughness: 0.6 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: S.glass, metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.62,
    emissive: S.glass, emissiveIntensity: 0.12, clearcoat: 1, clearcoatRoughness: 0.02,
    iridescence: 0.6, iridescenceIOR: 1.4, envMapIntensity: 1.6
  });
  const flameMat = addGlow(S.flame, 2.2);
  const flameCore = addGlow(0xffffff, 2.4);

  // fuselage (nose at -Z)
  g.add(mesh(lathe("fuse", FUSE, 36), body, { rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(lathe("radome", [[0.0, -2.75], [0.06, -2.62], [0.16, -2.35], [0.22, -2.15]], 36), dark, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.001] }));
  g.add(mesh(cyl(0.015, 0.015, 0.6, 6), titanium, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, -3.0] }));
  // dorsal spine
  g.add(mesh(box(0.22, 0.14, 2.4), body, { pos: [0, 0.46, 0.75] }));
  g.add(mesh(box(0.06, 0.02, 3.4), stripe, { pos: [0, 0.54, 0.2] }));

  // cockpit glass + frame + pilot
  g.add(mesh(sph(0.36, 40, 24), glass, { pos: [0, 0.38, -0.95], scale: [0.95, 0.85, 2.4], cast: false }));
  for (const z of [-0.45, -1.35]) {
    g.add(mesh(geo("canopyArch", () => new THREE.TorusGeometry(0.34, 0.022, 8, 28, Math.PI)), titanium, { pos: [0, 0.38, z], rot: [0, 0, 0] }));
  }
  g.add(mesh(box(0.035, 0.03, 1.7), titanium, { pos: [0, 0.71, -0.95] }));
  const helmet = mesh(sph(0.11, 16, 12), std(0xf2f2f2, { roughness: 0.4 }), { pos: [0, 0.48, -0.8] });
  helmet.add(mesh(sph(0.085, 16, 10), emit(S.glass, 1.2), { pos: [0, 0, -0.05], scale: [1.1, 0.7, 0.9], cast: false }));
  g.add(helmet);

  // main wings (bevelled, swept)
  const wing = extrudeShape("wingMain", (sh) => {
    sh.moveTo(0.35, 0.9); sh.lineTo(1.4, 0.05); sh.lineTo(3.0, -0.7); sh.lineTo(3.0, -1.05);
    sh.lineTo(0.35, -1.25); sh.lineTo(-0.35, -1.25); sh.lineTo(-3.0, -1.05); sh.lineTo(-3.0, -0.7);
    sh.lineTo(-1.4, 0.05); sh.lineTo(-0.35, 0.9); sh.closePath();
  }, 0.05, 0.03);
  g.add(mesh(wing, body, { rot: [-Math.PI / 2, 0, 0], pos: [0, -0.02, 0.35] }));
  // wing stripes, panel lines and gold tips
  for (const s of [-1, 1]) {
    g.add(mesh(box(1.1, 0.012, 0.16), stripe, { pos: [s * 1.9, 0.055, 0.95], rot: [0, s * 0.28, 0] }));
    g.add(mesh(box(0.06, 0.07, 0.38), accent, { pos: [s * 3.0, 0.0, 1.22] }));
    g.add(mesh(box(1.6, 0.008, 0.012), panel, { pos: [s * 1.4, 0.06, 1.25] }));
    g.add(mesh(box(0.012, 0.008, 1.2), panel, { pos: [s * 1.05, 0.06, 0.95] }));
    g.add(mesh(box(0.7, 0.04, 0.05), dark, { pos: [s * 2.2, -0.03, 1.55] })); // flaps hinge
    // canards
    const can = extrudeShape("canard", (sh) => { sh.moveTo(0, 0.25); sh.lineTo(0.75, -0.15); sh.lineTo(0.7, -0.3); sh.lineTo(0, -0.3); sh.closePath(); }, 0.03, 0.015);
    const cm = mesh(can, body, { rot: [-Math.PI / 2, 0, 0], pos: [s * 0.4, 0.12, -1.55] });
    if (s < 0) cm.scale.x = -1;
    g.add(cm);
    // intakes
    g.add(mesh(box(0.34, 0.42, 1.2), body, { pos: [s * 0.58, -0.08, -0.3] }));
    g.add(mesh(box(0.26, 0.32, 0.05), new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.9 }), { pos: [s * 0.58, -0.08, -0.92] }));
    // canted twin tails
    const fin = extrudeShape("fin", (sh) => { sh.moveTo(0, 0); sh.lineTo(0.95, 0); sh.lineTo(1.05, 1.15); sh.lineTo(0.7, 1.15); sh.closePath(); }, 0.04, 0.02);
    const fm = mesh(fin, body, { pos: [s * 0.42, 0.32, 1.25], rot: [0, -Math.PI / 2, s * -0.32] });
    g.add(fm);
    g.add(mesh(box(0.05, 0.3, 0.06), stripe, { pos: [s * 0.62, 1.2, 2.25], rot: [0, 0, s * -0.32] }));
    // horizontal stabilisers
    const stab = extrudeShape("stab", (sh) => { sh.moveTo(0, 0.35); sh.lineTo(1.1, -0.15); sh.lineTo(1.1, -0.42); sh.lineTo(0, -0.45); sh.closePath(); }, 0.03, 0.015);
    const sm = mesh(stab, body, { rot: [-Math.PI / 2, 0, 0], pos: [s * 0.45, 0.0, 2.05] });
    if (s < 0) sm.scale.x = -1;
    g.add(sm);
    // underwing missiles
    const mis = new THREE.Group();
    mis.add(mesh(cyl(0.055, 0.055, 0.9, 10), std(0xe8e8e8, { metalness: 0.5 }), { rot: [Math.PI / 2, 0, 0] }));
    mis.add(mesh(cone(0.055, 0.2, 10), stripe, { rot: [-Math.PI / 2, 0, 0], pos: [0, 0, -0.55] }));
    mis.add(mesh(box(0.22, 0.01, 0.12), dark, { pos: [0, 0, 0.38] }));
    mis.position.set(s * 1.75, -0.16, 0.6);
    g.add(mis);
    // engine housing + titanium nozzle + glow disc
    const ex = s * 0.3;
    g.add(mesh(cyl(0.25, 0.26, 0.9, 28), dark, { rot: [Math.PI / 2, 0, 0], pos: [ex, -0.04, 1.95] }));
    g.add(mesh(cyl(0.2, 0.26, 0.38, 28, true), titanium, { rot: [Math.PI / 2, 0, 0], pos: [ex, -0.04, 2.55] }));
    for (let k = 0; k < 3; k++) g.add(mesh(geo("nozRing", () => new THREE.TorusGeometry(0.235, 0.012, 6, 28)), panel, { pos: [ex, -0.04, 2.4 + k * 0.1] }));
    const disc = mesh(geo("nozDisc", () => new THREE.CircleGeometry(0.19, 28)), emit(S.flame, 3.2), { pos: [ex, -0.04, 2.5], cast: false });
    disc.name = s > 0 ? "nozzleR" : "nozzleL";
    g.add(disc);
    const flame = mesh(cone(0.18, 1.2, 16), flameMat, { pos: [ex, -0.04, 3.25], rot: [Math.PI / 2, 0, 0], cast: false, receive: false });
    flame.name = s > 0 ? "flameR" : "flameL";
    const core = mesh(cone(0.08, 0.7, 12), flameCore, { pos: [0, 0.2, 0], cast: false, receive: false });
    flame.add(core);
    g.add(flame);
    // nav lights
    const nav = mesh(sph(0.05, 10, 8), emit(s < 0 ? 0xff2a2a : 0x2aff6a, 4), { pos: [s * 3.02, 0.03, 0.85], cast: false });
    nav.name = s < 0 ? "navL" : "navR";
    g.add(nav);
  }
  // ventral fins + belly panel lines
  g.add(mesh(box(0.5, 0.012, 2.6), panel, { pos: [0, -0.54, 0.3] }));
  for (const z of [-1.6, -0.6, 0.4, 1.3]) g.add(mesh(geo("fuseBand", () => new THREE.TorusGeometry(0.535, 0.006, 4, 36)), panel, { pos: [0, 0, z] }));

  if (lights) {
    for (const s of [-1, 1]) {
      const l = new THREE.PointLight(S.flame, 2.4, 16, 2);
      l.position.set(s * 0.3, -0.04, 2.9);
      l.name = s < 0 ? "engLightL" : "engLightR";
      g.add(l);
    }
  }
  g.userData.radius = 1.35;
  g.userData.scheme = S;
  g.scale.setScalar(0.85);
  return g;
}

export function createPlayerJet() { return createJet("p1"); }

export function createWingman() {
  const g = createJet("wing", { lights: false });
  g.scale.setScalar(0.42);
  g.userData.radius = 0.7;
  return g;
}

export function createScout(palette = 0xc62828) {
  const g = new THREE.Group();
  const body = std(palette, { metalness: 0.6, roughness: 0.35 });
  const dark = std(0x1a1214, { metalness: 0.8, roughness: 0.3 });
  const glow = addGlow(0xff6644, 2);
  g.add(mesh(cone(0.35, 1.6, 8), body, { rot: [-Math.PI / 2, 0, 0], pos: [0, 0, -0.4] }));
  g.add(mesh(box(1.8, 0.06, 0.5), body, { pos: [0, 0, 0.15] }));
  g.add(mesh(cyl(0.16, 0.2, 0.5, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [0, -0.05, 0.7] }));
  g.add(mesh(cone(0.14, 0.45, 8), glow, { rot: [Math.PI / 2, 0, 0], pos: [0, -0.05, 1.0], cast: false }));
  g.userData.radius = 0.9;
  return g;
}

export function createFighter(palette = 0x6c2bd9) {
  const g = new THREE.Group();
  const body = std(palette, { metalness: 0.65, roughness: 0.32 });
  const dark = std(0x16141c, { metalness: 0.85, roughness: 0.28 });
  const accent = std(0xe8d37a, { metalness: 0.7, roughness: 0.3 });
  const glow = addGlow(0xff66ee, 2);
  g.add(mesh(cyl(0.28, 0.42, 2.2, 8), body, { rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cone(0.28, 0.8, 8), body, { rot: [-Math.PI / 2, 0, 0], pos: [0, 0, -1.5] }));
  g.add(mesh(box(2.8, 0.08, 0.9), body, { pos: [0, 0, 0.1] }));
  g.add(mesh(box(0.08, 0.7, 0.7), body, { pos: [0, 0.3, 0.85] }));
  g.add(mesh(box(0.5, 0.06, 0.2), accent, { pos: [1.1, 0.06, -0.1] }));
  g.add(mesh(cyl(0.18, 0.22, 0.7, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [0.55, -0.1, 1.0] }));
  g.add(mesh(cyl(0.18, 0.22, 0.7, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [-0.55, -0.1, 1.0] }));
  g.add(mesh(cone(0.16, 0.5, 8), glow, { rot: [Math.PI / 2, 0, 0], pos: [0.55, -0.1, 1.4], cast: false }));
  g.add(mesh(cone(0.16, 0.5, 8), glow, { rot: [Math.PI / 2, 0, 0], pos: [-0.55, -0.1, 1.4], cast: false }));
  g.userData.radius = 1.4;
  return g;
}

export function createGunship(palette = 0x1f8a70) {
  const g = new THREE.Group();
  const body = std(palette, { metalness: 0.58, roughness: 0.4 });
  const dark = std(0x121816, { metalness: 0.85, roughness: 0.3 });
  const glow = addGlow(0xffaa44, 2);
  const armor = std(0x2a3a32, { metalness: 0.7, roughness: 0.45 });
  g.add(mesh(box(2.2, 0.9, 3.6), body, { pos: [0, 0, 0.2] }));
  g.add(mesh(box(3.6, 0.2, 1.6), armor, { pos: [0, 0.15, 0.2] }));
  g.add(mesh(cyl(0.35, 0.5, 1.4, 8), body, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, -2.0] }));
  g.add(mesh(cyl(0.25, 0.25, 0.9, 8), dark, { pos: [0, 0.7, -0.4] }));
  g.add(mesh(sph(0.28, 10, 8), dark, { pos: [0, 1.15, -0.4] }));
  g.add(mesh(cyl(0.28, 0.32, 1.1, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [1.1, -0.2, 1.6] }));
  g.add(mesh(cyl(0.28, 0.32, 1.1, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [-1.1, -0.2, 1.6] }));
  g.add(mesh(cone(0.24, 0.7, 8), glow, { rot: [Math.PI / 2, 0, 0], pos: [1.1, -0.2, 2.25], cast: false }));
  g.add(mesh(cone(0.24, 0.7, 8), glow, { rot: [Math.PI / 2, 0, 0], pos: [-1.1, -0.2, 2.25], cast: false }));
  const hpBg = mesh(box(2.2, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0x220000 }), { pos: [0, 1.5, 0], cast: false, receive: false });
  const hpFg = mesh(box(2.14, 0.08, 0.09), new THREE.MeshBasicMaterial({ color: 0x66ff99 }), { pos: [0, 1.5, 0], cast: false, receive: false });
  hpFg.name = "hpFg";
  g.add(hpBg, hpFg);
  g.userData.radius = 2.2;
  g.userData.hpBar = hpFg;
  return g;
}

export function createDrone() {
  const g = new THREE.Group();
  const body = std(0x8aa0b8, { metalness: 0.8, roughness: 0.25 });
  const glow = emit(0x66ffcc, 1.8);
  g.add(mesh(sph(0.32, 10, 8), body));
  g.add(mesh(box(0.9, 0.06, 0.2), body));
  g.add(mesh(sph(0.12, 8, 6), glow, { pos: [0, 0, -0.28], cast: false }));
  g.userData.radius = 0.55;
  return g;
}

export function createSaucer() {
  const g = new THREE.Group();
  const body = std(0xb8c4d4, { metalness: 0.85, roughness: 0.22 });
  const ring = std(0x3a4a66, { metalness: 0.8, roughness: 0.3 });
  const glow = emit(0x66aaff, 2);
  g.add(mesh(sph(0.7, 16, 10), body, { scale: [1.5, 0.4, 1.5] }));
  g.add(mesh(geo("torus1", () => new THREE.TorusGeometry(1.15, 0.08, 8, 24)), ring, { rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(sph(0.28, 10, 8), glow, { pos: [0, 0.22, 0], cast: false }));
  g.userData.radius = 1.3;
  return g;
}

export function createTurret() {
  const g = new THREE.Group();
  const body = std(0x4a5560, { metalness: 0.75, roughness: 0.35 });
  const glow = emit(0xff4466, 1.6);
  g.add(mesh(cyl(0.55, 0.7, 0.4, 8), body));
  g.add(mesh(sph(0.4, 10, 8), body, { pos: [0, 0.35, 0] }));
  g.add(mesh(cyl(0.1, 0.1, 0.9, 8), body, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.4, -0.5] }));
  g.add(mesh(sph(0.12, 8, 6), glow, { pos: [0, 0.45, -0.15], cast: false }));
  g.userData.radius = 0.9;
  return g;
}

/* ---------------- bosses ---------------- */

export function createBossSkyCarrier() {
  const g = new THREE.Group();
  const hull = std(0xc9c2b0, { metalness: 0.7, roughness: 0.35 });
  const deck = std(0x8a8476, { metalness: 0.5, roughness: 0.5 });
  const dark = std(0x1c2228, { metalness: 0.85, roughness: 0.3 });
  const gold = std(0xd4a017, { metalness: 0.8, roughness: 0.28 });
  const glow = addGlow(0x66ddff, 2);
  g.add(mesh(box(14, 1.6, 28), hull, { pos: [0, 0, 0] }));
  g.add(mesh(box(12.5, 0.15, 26), deck, { pos: [0, 0.88, 0] }));
  g.add(mesh(box(3.2, 2.4, 8), hull, { pos: [3.2, 1.8, 4] }));
  g.add(mesh(box(1.6, 3.2, 1.6), dark, { pos: [3.2, 3.4, 6] }));
  g.add(mesh(cyl(0.2, 0.2, 2.2, 8), gold, { pos: [3.2, 5.2, 6] }));
  for (const x of [-5, -2, 2, 5]) {
    g.add(mesh(cyl(0.45, 0.55, 2.2, 10), dark, { rot: [Math.PI / 2, 0, 0], pos: [x, -0.4, 13] }));
    g.add(mesh(cone(0.4, 1.6, 10), glow, { rot: [Math.PI / 2, 0, 0], pos: [x, -0.4, 14.6], cast: false }));
  }
  for (const z of [-8, 0, 8]) {
    const t = mesh(cyl(0.35, 0.35, 0.8, 8), dark, { pos: [-5.8, 1.3, z] });
    t.add(mesh(cyl(0.12, 0.12, 1.1, 8), dark, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.3, -0.4] }));
    g.add(t);
  }
  g.add(mesh(box(10, 0.08, 0.4), gold, { pos: [0, 0.95, -2] }));
  const core = mesh(sph(0.6, 12, 8), emit(0xffaa44, 2), { pos: [0, 0.5, -8], cast: false });
  core.name = "core";
  g.add(core);
  g.userData.radius = 12;
  return g;
}

export function createBossLeviathan() {
  const g = new THREE.Group();
  const skin = std(0x1a6a7a, { metalness: 0.45, roughness: 0.4 });
  const belly = std(0x0d3040, { metalness: 0.5, roughness: 0.45 });
  const glow = emit(0x44e0ff, 2);
  const gold = std(0xc9a44a, { metalness: 0.7, roughness: 0.3 });
  g.add(mesh(sph(5.5, 18, 12), skin, { scale: [1.6, 0.55, 2.3] }));
  g.add(mesh(sph(4.2, 14, 10), belly, { pos: [0, -0.8, 0], scale: [1.5, 0.4, 2.1] }));
  g.add(mesh(cone(1.6, 6, 10), skin, { rot: [-Math.PI / 2, 0, 0], pos: [0, 0.2, -11] }));
  // wings
  g.add(mesh(box(22, 0.25, 6), skin, { pos: [0, 0.3, 0], rot: [0, 0, 0] }));
  g.add(mesh(box(6, 0.2, 8), skin, { pos: [0, 0.2, 8], scale: [0.6, 1, 1] }));
  for (const x of [-4, -1.5, 1.5, 4]) {
    g.add(mesh(sph(0.45, 8, 6), glow, { pos: [x, -0.6, 2], cast: false }));
  }
  g.add(mesh(sph(1.0, 10, 8), glow, { pos: [0, 0.6, -6], cast: false }));
  g.add(mesh(box(2.2, 0.15, 0.4), gold, { pos: [0, 1.6, -4] }));
  g.userData.radius = 13;
  return g;
}

export function createBossVolcano() {
  const g = new THREE.Group();
  const rock = std(0x2a1a16, { metalness: 0.3, roughness: 0.7 });
  const lava = emit(0xff5520, 2.4);
  const dark = std(0x120c0a, { metalness: 0.5, roughness: 0.55 });
  g.add(mesh(sph(6, 14, 10), rock, { scale: [1.3, 0.9, 1.6] }));
  g.add(mesh(cone(4.5, 7, 8), rock, { pos: [0, 4, 1] }));
  g.add(mesh(cyl(1.2, 1.6, 1.4, 8), lava, { pos: [0, 7.2, 1] }));
  const core = mesh(sph(1.6, 12, 8), lava, { pos: [0, 2, -2], cast: false });
  core.name = "core";
  g.add(core);
  for (const a of [0, 1, 2, 3, 4]) {
    const ang = (a / 5) * Math.PI * 2;
    g.add(mesh(cone(0.8, 3.2, 6), dark, { pos: [Math.cos(ang) * 5, 1.5, Math.sin(ang) * 4], rot: [0.5, ang, 0] }));
  }
  g.add(mesh(box(16, 0.6, 3.5), rock, { pos: [0, 0, 1] }));
  g.userData.radius = 12;
  return g;
}

export function createBossDreadnought() {
  const g = new THREE.Group();
  const hull = std(0x8a94a8, { metalness: 0.88, roughness: 0.2 });
  const dark = std(0x151820, { metalness: 0.9, roughness: 0.25 });
  const glow = emit(0xaa66ff, 2.2);
  g.add(mesh(sph(4.5, 20, 14), hull, { scale: [1.8, 0.45, 1.8] }));
  g.add(mesh(sph(2.2, 16, 12), hull, { pos: [0, 1.2, 0] }));
  const ring = mesh(geo("bossring", () => new THREE.TorusGeometry(7.2, 0.28, 10, 48)), emit(0x8866ff, 1.8), { rot: [Math.PI / 2, 0, 0] });
  ring.name = "ring";
  g.add(ring);
  const ring2 = mesh(geo("bossring2", () => new THREE.TorusGeometry(5.4, 0.16, 8, 40)), emit(0x66ccff, 1.6), { rot: [0.4, 0, 0] });
  ring2.name = "ring2";
  g.add(ring2);
  const core = mesh(sph(1.3, 16, 12), glow, { pos: [0, 0, 0], cast: false });
  core.name = "core";
  g.add(core);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(box(0.5, 0.5, 2.4), dark, { pos: [Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2], rot: [0, -a, 0] }));
  }
  g.userData.radius = 9;
  return g;
}

export function createBossCore() {
  const g = new THREE.Group();
  const metal = std(0x3a4250, { metalness: 0.85, roughness: 0.28 });
  const dark = std(0x0c1016, { metalness: 0.9, roughness: 0.25 });
  const glow = emit(0xff8a1a, 2.4);
  const cyan = emit(0x44ffee, 2);
  const core = mesh(sph(3.2, 24, 16), glow, { cast: false });
  core.name = "core";
  g.add(core);
  g.add(mesh(geo("ico", () => new THREE.IcosahedronGeometry(4.4, 1)), new THREE.MeshStandardMaterial({
    color: 0x223044, metalness: 0.7, roughness: 0.25, transparent: true, opacity: 0.35, emissive: 0x112233, emissiveIntensity: 0.4, wireframe: true
  })));
  const ring = mesh(geo("corering", () => new THREE.TorusGeometry(6.5, 0.35, 10, 48)), cyan, { rot: [Math.PI / 2, 0, 0] });
  ring.name = "ring";
  g.add(ring);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const arm = mesh(box(1.1, 1.1, 7), metal, { pos: [Math.cos(a) * 7, 0, Math.sin(a) * 7], rot: [0, -a, 0] });
    arm.add(mesh(sph(0.5, 8, 6), glow, { pos: [0, 0, -3.6], cast: false }));
    g.add(arm);
  }
  g.add(mesh(cyl(8, 8, 0.4, 24), dark, { pos: [0, -3.5, 0] }));
  g.userData.radius = 11;
  return g;
}

/* ---------------- 道具 ---------------- */
// dur: 持续时间（秒），0 = 立即生效 / 叠加型
export const PICKUP_STYLE = {
  power:    { color: 0xffd23a, name: "火力等级", icon: "P",  shape: "power",   dur: 0,  desc: "主炮升一级（最高 5 级）" },
  spread:   { color: 0xff9944, name: "散射", icon: "散", shape: "fan",     dur: 0,  desc: "扇形弹幕，可叠 3 级" },
  laser:    { color: 0xff9a1a, name: "激光", icon: "激", shape: "prism",   dur: 0,  desc: "持续穿透光束，可叠 2 级" },
  missile:  { color: 0xd4dce6, name: "追踪导弹", icon: "导", shape: "rocket",  dur: 0,  desc: "自动锁定敌机，可叠 2 级" },
  shield:   { color: 0x44eeff, name: "护盾", icon: "盾", shape: "ico",     dur: 0,  desc: "抵挡 3 次伤害" },
  wingman:  { color: 0x4aa8ff, name: "僚机", icon: "僚", shape: "plane",   dur: 0,  desc: "小型护航僚机" },
  bomb:     { color: 0xffe066, name: "炸弹", icon: "弹", shape: "bomb",    dur: 0,  desc: "全屏炸弹 +1" },
  life:     { color: 0x55ff99, name: "加血", icon: "血", shape: "heart",   dur: 0,  desc: "生命 +1" },
  slow:     { color: 0xeef6ff, name: "时间减速", icon: "缓", shape: "hourglass", dur: 6, desc: "敌方时间流速降低" },
  magnet:   { color: 0xffcc33, name: "磁吸金币", icon: "磁", shape: "magnet",  dur: 14, desc: "远距离吸取金币与道具" },
  chain:    { color: 0x8fd8ff, name: "闪电链", icon: "电", shape: "bolt",    dur: 14, desc: "闪电在敌群间连锁跳跃" },
  plasma:   { color: 0x7a5cff, name: "等离子穿透炮", icon: "浆", shape: "orb", dur: 14, desc: "巨型等离子弹贯穿一切" },
  blades:   { color: 0xc0f0ff, name: "环绕飞刃", icon: "刃", shape: "shuriken", dur: 18, desc: "飞刃环绕切割敌机并抵消子弹" },
  freeze:   { color: 0x9ff4ff, name: "冰冻弹", icon: "冰", shape: "crystal", dur: 12, desc: "命中冻结敌人行动" },
  flame:    { color: 0xff6a1a, name: "火焰喷射", icon: "焰", shape: "flame",   dur: 10, desc: "近距离烈焰高额伤害" },
  blackhole:{ color: 0x5a4aff, name: "黑洞炸弹", icon: "洞", shape: "blackhole", dur: 0, desc: "前方生成黑洞吞噬一切" },
  mirror:   { color: 0xa8ffef, name: "分身镜像", icon: "影", shape: "twin",    dur: 15, desc: "两架幻影分身同步开火" },
  star:     { color: 0xfff27a, name: "无敌星", icon: "星", shape: "star",    dur: 8,  desc: "无敌并可撞毁敌机" },
  double:   { color: 0xe8ff4a, name: "双倍得分", icon: "倍", shape: "x2",      dur: 20, desc: "得分翻倍" },
  rapid:    { color: 0x66ffd2, name: "极速射击", icon: "速", shape: "chevron", dur: 12, desc: "射速大幅提升" },
  reflect:  { color: 0x5effa0, name: "护盾反弹", icon: "反", shape: "hexshield", dur: 10, desc: "敌弹被反射回去" },
  ult:      { color: 0xffb347, name: "能量充能", icon: "能", shape: "battery", dur: 0,  desc: "大招能量 +60%" },
  revive:   { color: 0x9dff5a, name: "复活之心", icon: "生", shape: "cross",   dur: 0,  desc: "复活倒下的队友（无人倒下则 +1 命）" }
};

const iconTexCache = new Map();
export function iconTexture(type) {
  if (iconTexCache.has(type)) return iconTexCache.get(type);
  const st = PICKUP_STYLE[type] || PICKUP_STYLE.spread;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const col = "#" + st.color.toString(16).padStart(6, "0");
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  grd.addColorStop(0, "rgba(10,16,30,0.95)");
  grd.addColorStop(0.75, "rgba(10,16,30,0.85)");
  grd.addColorStop(1, "rgba(10,16,30,0)");
  g.fillStyle = grd;
  g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
  g.lineWidth = 6; g.strokeStyle = col;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.fillStyle = col;
  g.font = "bold 62px 'Noto Sans CJK SC','Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = col; g.shadowBlur = 14;
  g.fillText(st.icon, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  iconTexCache.set(type, t);
  return t;
}

function star2D(sh, n, r1, r2) {
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  sh.closePath();
}

function pickupCore(shape, mat, dark) {
  const g = new THREE.Group();
  const add = (geom, m = mat, o = {}) => { const x = mesh(geom, m, { cast: false, ...o }); g.add(x); return x; };
  switch (shape) {
    case "power": add(geo("pk-dodeca", () => new THREE.DodecahedronGeometry(0.62, 0))); break;
    case "fan": for (const a of [-0.5, 0, 0.5]) add(cone(0.18, 0.9, 12), mat, { rot: [0, 0, a], pos: [Math.sin(-a) * 0.35, 0.1, 0] }); break;
    case "prism": add(cyl(0.32, 0.32, 1.3, 3)); add(cyl(0.12, 0.12, 1.5, 3), dark); break;
    case "rocket": add(cyl(0.18, 0.18, 0.8, 16)); add(cone(0.18, 0.4, 16), mat, { pos: [0, 0.6, 0] }); add(box(0.7, 0.2, 0.05), dark, { pos: [0, -0.35, 0] }); break;
    case "ico": add(geo("pk-ico", () => new THREE.IcosahedronGeometry(0.62, 1))); break;
    case "plane": add(cone(0.22, 1.0, 12), mat, { rot: [Math.PI / 2, 0, 0] }); add(box(1.2, 0.06, 0.35)); add(box(0.5, 0.05, 0.2), mat, { pos: [0, 0, 0.4] }); break;
    case "bomb": add(sph(0.5, 24, 16)); add(cyl(0.12, 0.12, 0.3, 10), dark, { pos: [0, 0.55, 0] }); break;
    case "heart": add(extrudeShape("pk-heart", (sh) => {
      sh.moveTo(0, -0.55); sh.bezierCurveTo(-0.9, 0.0, -0.45, 0.75, 0, 0.32); sh.bezierCurveTo(0.45, 0.75, 0.9, 0.0, 0, -0.55);
    }, 0.25, 0.08)); break;
    case "hourglass": add(cone(0.42, 0.55, 16), mat, { pos: [0, 0.28, 0], rot: [Math.PI, 0, 0] }); add(cone(0.42, 0.55, 16), mat, { pos: [0, -0.28, 0] }); add(cyl(0.48, 0.48, 0.06, 16), dark, { pos: [0, 0.58, 0] }); add(cyl(0.48, 0.48, 0.06, 16), dark, { pos: [0, -0.58, 0] }); break;
    case "magnet": add(geo("pk-mag", () => new THREE.TorusGeometry(0.42, 0.14, 12, 24, Math.PI)), mat, { rot: [0, 0, Math.PI] }); add(box(0.28, 0.25, 0.28), dark, { pos: [-0.42, 0.1, 0] }); add(box(0.28, 0.25, 0.28), dark, { pos: [0.42, 0.1, 0] }); break;
    case "bolt": add(extrudeShape("pk-bolt", (sh) => { sh.moveTo(0.15, 0.75); sh.lineTo(-0.35, 0.0); sh.lineTo(-0.02, 0.0); sh.lineTo(-0.2, -0.75); sh.lineTo(0.38, 0.1); sh.lineTo(0.04, 0.1); sh.closePath(); }, 0.18, 0.05)); break;
    case "orb": add(sph(0.45, 28, 18)); add(geo("pk-orbring", () => new THREE.TorusGeometry(0.66, 0.05, 8, 36)), mat, { rot: [1.1, 0, 0] }); add(geo("pk-orbring", () => new THREE.TorusGeometry(0.66, 0.05, 8, 36)), mat, { rot: [-1.1, 0.6, 0] }); break;
    case "shuriken": add(extrudeShape("pk-shuri", (sh) => star2D(sh, 4, 0.75, 0.2), 0.08, 0.03)); add(cyl(0.12, 0.12, 0.2, 12), dark, { rot: [Math.PI / 2, 0, 0] }); break;
    case "crystal": add(geo("pk-oct", () => new THREE.OctahedronGeometry(0.5, 0)), mat, { scale: [0.7, 1.5, 0.7] }); add(geo("pk-oct", () => new THREE.OctahedronGeometry(0.5, 0)), mat, { scale: [0.35, 0.8, 0.35], pos: [0.45, -0.2, 0], rot: [0, 0, -0.5] }); add(geo("pk-oct", () => new THREE.OctahedronGeometry(0.5, 0)), mat, { scale: [0.35, 0.8, 0.35], pos: [-0.45, -0.2, 0], rot: [0, 0, 0.5] }); break;
    case "flame": add(lathe("pk-flame", [[0, -0.55], [0.38, -0.35], [0.42, -0.05], [0.25, 0.3], [0.08, 0.6], [0, 0.75]], 20)); break;
    case "blackhole": add(sph(0.38, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })); add(geo("pk-disk", () => new THREE.TorusGeometry(0.62, 0.1, 8, 40)), mat, { rot: [1.3, 0, 0], scale: [1, 1, 0.3] }); break;
    case "twin": add(geo("pk-tet", () => new THREE.TetrahedronGeometry(0.42, 0)), mat, { pos: [-0.32, 0, 0] }); add(geo("pk-tet", () => new THREE.TetrahedronGeometry(0.42, 0)), mat, { pos: [0.32, 0, 0], rot: [Math.PI, 0, 0] }); break;
    case "star": add(extrudeShape("pk-star", (sh) => star2D(sh, 5, 0.75, 0.32), 0.22, 0.06)); break;
    case "x2": add(geo("pk-ring2", () => new THREE.TorusGeometry(0.38, 0.1, 10, 28)), mat, { pos: [-0.22, 0, 0] }); add(geo("pk-ring2", () => new THREE.TorusGeometry(0.38, 0.1, 10, 28)), mat, { pos: [0.22, 0, 0], rot: [0, Math.PI / 2, 0] }); break;
    case "chevron": for (const y of [-0.3, 0.05, 0.4]) add(extrudeShape("pk-chev", (sh) => { sh.moveTo(-0.5, -0.15); sh.lineTo(0, 0.2); sh.lineTo(0.5, -0.15); sh.lineTo(0.5, 0.05); sh.lineTo(0, 0.4); sh.lineTo(-0.5, 0.05); sh.closePath(); }, 0.12, 0.03), mat, { pos: [0, y - 0.1, 0] }); break;
    case "hexshield": add(cyl(0.62, 0.62, 0.16, 6), mat, { rot: [Math.PI / 2, 0, 0] }); add(cyl(0.38, 0.38, 0.2, 6), dark, { rot: [Math.PI / 2, 0, 0] }); break;
    case "battery": add(cyl(0.3, 0.3, 0.9, 20)); add(cyl(0.14, 0.14, 0.15, 12), dark, { pos: [0, 0.52, 0] }); for (const y of [-0.25, 0, 0.25]) add(geo("pk-bring", () => new THREE.TorusGeometry(0.31, 0.03, 6, 24)), dark, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }); break;
    case "cross": add(box(0.32, 1.0, 0.3)); add(box(1.0, 0.32, 0.3)); break;
    default: add(geo("oct", () => new THREE.OctahedronGeometry(0.7, 0)));
  }
  return g;
}

const labelTexCache = new Map();
export function labelTexture(type) {
  if (labelTexCache.has(type)) return labelTexCache.get(type);
  const st = PICKUP_STYLE[type] || PICKUP_STYLE.spread;
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  const col = "#" + st.color.toString(16).padStart(6, "0");
  g.fillStyle = "rgba(6,12,24,0.78)";
  const r = 22;
  g.beginPath(); g.moveTo(r, 6); g.arcTo(250, 6, 250, 58, r); g.arcTo(250, 58, 6, 58, r); g.arcTo(6, 58, 6, 6, r); g.arcTo(6, 6, 250, 6, r); g.closePath(); g.fill();
  g.lineWidth = 3; g.strokeStyle = col; g.stroke();
  g.font = "bold 34px 'Noto Sans CJK SC','Noto Sans SC','PingFang SC','Microsoft YaHei',sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#ffffff"; g.shadowColor = col; g.shadowBlur = 10;
  g.fillText(st.name, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  labelTexCache.set(type, t);
  return t;
}
let haloTex = null;
function softHaloTex() {
  if (haloTex) return haloTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.55)"); grd.addColorStop(0.45, "rgba(255,255,255,0.18)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

export function createPickup(type, { light = true } = {}) {
  const g = new THREE.Group();
  const style = PICKUP_STYLE[type] || PICKUP_STYLE.spread;
  const mat = new THREE.MeshPhysicalMaterial({
    color: style.color, emissive: style.color, emissiveIntensity: 1.25,
    metalness: 0.5, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05
  });
  const dark = phys(0x1a1e28, { metalness: 0.9, roughness: 0.3 });
  const core = pickupCore(style.shape, mat, dark);
  core.name = "core";
  g.add(core);
  const shell = new THREE.MeshPhysicalMaterial({
    color: style.color, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.18,
    emissive: style.color, emissiveIntensity: 0.25, clearcoat: 1, depthWrite: false
  });
  g.add(mesh(sph(1.05, 28, 18), shell, { cast: false, receive: false }));
  const ring = mesh(geo("torusp", () => new THREE.TorusGeometry(1.12, 0.045, 8, 48)), addGlow(style.color, 2), { rot: [Math.PI / 2, 0, 0], cast: false });
  ring.name = "ring";
  g.add(ring);
  const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(type), transparent: true, depthWrite: false }));
  icon.scale.setScalar(1.05);
  icon.position.set(0, 1.75, 0);
  g.add(icon);
  // 柔和光晕（不闪烁，只做缓慢呼吸）
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softHaloTex(), color: style.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(4.2); halo.name = "halo"; halo.renderOrder = 5;
  g.add(halo);
  // 中文名称标签
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(type), transparent: true, depthWrite: false, depthTest: false }));
  label.scale.set(3.4, 0.85, 1); label.position.set(0, -1.9, 0); label.renderOrder = 30; label.name = "label";
  g.add(label);
  icon.material.depthTest = false; icon.renderOrder = 31;
  if (light) g.add(new THREE.PointLight(style.color, 1.6, 12, 2));
  g.scale.setScalar(1.6);
  g.userData.type = type;
  g.userData.radius = 1.6;
  return g;
}

/* ---------------- 新武器模型 ---------------- */
export function createBlade(color = 0xc0f0ff) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.12, clearcoat: 1, emissive: color, emissiveIntensity: 0.6 });
  g.add(mesh(extrudeShape("blade", (sh) => star2D(sh, 3, 0.9, 0.22), 0.06, 0.03), m, { rot: [Math.PI / 2, 0, 0], cast: false }));
  g.add(mesh(geo("bladeGlow", () => new THREE.RingGeometry(0.55, 1.05, 32)), addGlow(color, 1.2), { rot: [-Math.PI / 2, 0, 0], cast: false }));
  return g;
}

export function createPlasma(color = 0x7a5cff) {
  const g = new THREE.Group();
  g.add(mesh(sph(0.45, 20, 14), emit(0xe8e0ff, 4), { cast: false }));
  g.add(mesh(sph(0.9, 20, 14), addGlow(color, 1.4), { cast: false }));
  g.add(mesh(cyl(0.6, 0.05, 2.4, 14), addGlow(color, 0.9), { rot: [-Math.PI / 2, 0, 0], pos: [0, 0, 1.3], cast: false }));
  return g;
}

export function createBlackHole() {
  const g = new THREE.Group();
  g.add(mesh(sph(2.2, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }), { cast: false }));
  const disk = mesh(geo("bhDisk", () => new THREE.RingGeometry(2.6, 7.5, 64, 2)), new THREE.MeshBasicMaterial({ color: 0x6a4cff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }), { rot: [-1.2, 0, 0], cast: false });
  disk.name = "disk";
  g.add(disk);
  const disk2 = mesh(geo("bhDisk2", () => new THREE.RingGeometry(2.3, 4.2, 64, 1)), new THREE.MeshBasicMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }), { rot: [-1.2, 0, 0], cast: false });
  disk2.name = "disk2";
  g.add(disk2);
  g.add(mesh(sph(3.0, 32, 20), new THREE.MeshBasicMaterial({ color: 0x6a2aff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false }), { cast: false }));
  g.add(new THREE.PointLight(0x6a4cff, 12, 60, 1.6));
  return g;
}

export function createMirrorGhost(baseColor = 0xa8ffef) {
  const g = createJet("p1", { lights: false });
  const ghost = new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false });
  g.traverse((o) => { if (o.isMesh) { o.material = ghost; o.castShadow = false; } });
  g.scale.setScalar(0.7);
  return g;
}

export function createUltBeam(color = 0xffb347) {
  const g = new THREE.Group();
  const outer = mesh(cyl(2.2, 1.2, 1, 24, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), { rot: [Math.PI / 2, 0, 0], cast: false });
  const inner = mesh(cyl(0.8, 0.5, 1, 16, true), new THREE.MeshBasicMaterial({ color: 0xfff0d8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), { rot: [Math.PI / 2, 0, 0], cast: false });
  outer.name = "outer"; inner.name = "inner";
  g.add(outer, inner);
  g.visible = false;
  return g;
}

export function createCoin() {
  const g = new THREE.Group();
  const mat = std(0xffd24a, { metalness: 0.9, roughness: 0.18, emissive: 0xaa7700, emissiveIntensity: 0.45 });
  g.add(mesh(cyl(0.38, 0.38, 0.1, 16), mat, { rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(geo("torusc", () => new THREE.TorusGeometry(0.38, 0.05, 8, 16)), mat, { rot: [Math.PI / 2, 0, 0] }));
  g.userData.radius = 0.7;
  g.userData.type = "coin";
  return g;
}

const bulletMats = new Map();
export function createBullet(color = 0x66ffff, scale = 1) {
  const g = new THREE.Group();
  if (!bulletMats.has(color)) bulletMats.set(color, [
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45), transparent: true, opacity: 0.78, depthWrite: false })
  ]);
  const [mat, core] = bulletMats.get(color);
  g.add(mesh(cyl(0.07 * scale, 0.07 * scale, 0.55 * scale, 6), core, { rot: [Math.PI / 2, 0, 0], cast: false, receive: false }));
  g.add(mesh(cyl(0.12 * scale, 0.03 * scale, 1.2 * scale, 6), mat, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.45 * scale], cast: false, receive: false }));
  g.userData.radius = 0.25 * scale;
  return g;
}

/* 敌弹：柔和暖色内核 + 深色描边环（亮背景上也清晰，但不刺眼） */
let _ebTex = null;
function ebRingTex() {
  if (_ebTex) return _ebTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,0)"); r.addColorStop(0.36, "rgba(0,0,0,0)"); r.addColorStop(0.46, "rgba(12,4,6,.85)");
  r.addColorStop(0.72, "rgba(12,4,6,.55)"); r.addColorStop(1, "rgba(12,4,6,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  _ebTex = new THREE.CanvasTexture(c); _ebTex.colorSpace = THREE.SRGBColorSpace;
  return _ebTex;
}
const ebMats = new Map();
/* 敌弹统一样式：品红/粉红发光体 + 白色内核 + 深色描边，固定屏幕尺寸、永远绘制在场景之上 */
const EB_COLOR = "255,46,160";
function ebOrbTex() {
  if (_ebOrb) return _ebOrb;
  const c = document.createElement("canvas"); c.width = c.height = 96;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.2, "rgba(255,255,255,1)");
  r.addColorStop(0.3, `rgba(${EB_COLOR},1)`); r.addColorStop(0.52, `rgba(${EB_COLOR},1)`);
  r.addColorStop(0.6, "rgba(30,0,18,0.95)"); r.addColorStop(0.7, "rgba(30,0,18,0.75)");
  r.addColorStop(0.78, `rgba(${EB_COLOR},0.28)`); r.addColorStop(1, `rgba(${EB_COLOR},0)`);
  g.fillStyle = r; g.fillRect(0, 0, 96, 96);
  _ebOrb = new THREE.CanvasTexture(c); _ebOrb.colorSpace = THREE.SRGBColorSpace;
  return _ebOrb;
}
function ebNeedleTex() {
  if (_ebNeedle) return _ebNeedle;
  const c = document.createElement("canvas"); c.width = 48; c.height = 128;
  const g = c.getContext("2d");
  const cap = (w, h, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(24, 64, w, h, 0, 0, Math.PI * 2); g.fill(); };
  const glow = g.createRadialGradient(24, 64, 0, 24, 64, 60);
  glow.addColorStop(0, `rgba(${EB_COLOR},0.35)`); glow.addColorStop(1, `rgba(${EB_COLOR},0)`);
  g.fillStyle = glow; g.fillRect(0, 0, 48, 128);
  cap(15, 56, "rgba(30,0,18,0.95)");
  cap(11, 51, `rgb(${EB_COLOR})`);
  cap(5, 40, "#ffffff");
  _ebNeedle = new THREE.CanvasTexture(c); _ebNeedle.colorSpace = THREE.SRGBColorSpace;
  return _ebNeedle;
}
let _ebOrb = null, _ebNeedle = null, _ebOrbMat = null;
export const ENEMY_BULLET_HEX = 0xff2ea0;
export function createEnemyBullet(kind = "orb", big = false) {
  const g = new THREE.Group();
  let sp;
  if (kind === "needle") {
    sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ebNeedleTex(), transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false }));
    sp.scale.set(0.017, 0.044, 1);
    g.userData.needle = sp;
  } else {
    if (!_ebOrbMat) _ebOrbMat = new THREE.SpriteMaterial({ map: ebOrbTex(), transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false });
    sp = new THREE.Sprite(_ebOrbMat);
    sp.scale.setScalar(big ? 0.05 : 0.036);
  }
  sp.renderOrder = 60;
  g.add(sp);
  g.userData.radius = 0.25;
  return g;
}

export function createMissile() {
  const g = new THREE.Group();
  const body = std(0xeeeeee, { metalness: 0.7, roughness: 0.3 });
  const glow = addGlow(0xff8844, 2);
  g.add(mesh(cyl(0.1, 0.1, 0.7, 6), body, { rot: [Math.PI / 2, 0, 0] }));
  g.add(mesh(cone(0.1, 0.25, 6), std(0xc41e3a), { rot: [-Math.PI / 2, 0, 0], pos: [0, 0, -0.45] }));
  g.add(mesh(cone(0.1, 0.35, 6), glow, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.45], cast: false }));
  g.userData.radius = 0.3;
  return g;
}

export function createLaserBeam() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffb040, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const mat2 = new THREE.MeshBasicMaterial({
    color: 0xfff2c8, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const g = new THREE.Group();
  const outer = mesh(cyl(0.28, 0.18, 1, 10), mat, { rot: [Math.PI / 2, 0, 0], cast: false, receive: false });
  const inner = mesh(cyl(0.1, 0.08, 1, 8), mat2, { rot: [Math.PI / 2, 0, 0], cast: false, receive: false });
  outer.name = "outer"; inner.name = "inner";
  g.add(outer, inner);
  g.visible = false;
  return g;
}

let _hexTex = null;
function hexTex() {
  if (_hexTex) return _hexTex;
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#101010"; g.fillRect(0, 0, 256, 256);
  const R = 18, h = Math.sqrt(3) * R;
  g.lineWidth = 2.5; g.strokeStyle = "#ffffff";
  for (let row = -1; row < 256 / h + 1; row++) for (let col = -1; col < 256 / (1.5 * R) + 1; col++) {
    const cx = col * 1.5 * R, cy = row * h + (col % 2 ? h / 2 : 0);
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; const x = cx + Math.cos(a) * (R - 2), y = cy + Math.sin(a) * (R - 2); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.stroke();
  }
  _hexTex = new THREE.CanvasTexture(c);
  _hexTex.wrapS = _hexTex.wrapT = THREE.RepeatWrapping;
  _hexTex.repeat.set(4, 2);
  return _hexTex;
}
export function createShieldMesh() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x66eeff, transparent: true, opacity: 0.35, alphaMap: hexTex(),
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  });
  const m = mesh(sph(2.2, 32, 20), mat, { cast: false, receive: false });
  const inner = new THREE.MeshBasicMaterial({ color: 0x66eeff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false });
  m.add(mesh(sph(2.12, 24, 16), inner, { cast: false, receive: false }));
  m.userData.inner = inner;
  m.visible = false;
  return m;
}
