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
function cyl(rt, rb, h, s = 10) { return geo(`c:${rt}:${rb}:${h}:${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s)); }
function sph(r, w = 12, h = 8) { return geo(`s:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h)); }
function cone(r, h, s = 10) { return geo(`n:${r}:${h}:${s}`, () => new THREE.ConeGeometry(r, h, s)); }

/** Fuselage points along +Y then we rotate to -Z. */
function latheFuselage(pts, seg = 12) {
  const key = "lathe:" + pts.flat().join(",");
  return geo(key, () => {
    const v = pts.map((p) => new THREE.Vector2(p[0], p[1]));
    return new THREE.LatheGeometry(v, seg);
  });
}

export function createPlayerJet() {
  const g = new THREE.Group();
  const body = std(0xefe7d4, { metalness: 0.72, roughness: 0.28 });
  const gold = std(0xd4a017, { metalness: 0.85, roughness: 0.22 });
  const red = std(0xc4192e, { metalness: 0.45, roughness: 0.4 });
  const dark = std(0x1a1e26, { metalness: 0.9, roughness: 0.3 });
  const canopy = new THREE.MeshPhysicalMaterial({
    color: 0x1470ff, metalness: 0.15, roughness: 0.06,
    transparent: true, opacity: 0.78, emissive: 0x062050, emissiveIntensity: 0.35,
    clearcoat: 1, clearcoatRoughness: 0.1
  });
  const glow = addGlow(0x4ef0ff, 2.2);

  const fusePts = [[0.02, 2.4], [0.18, 2.0], [0.42, 1.2], [0.5, 0.2], [0.45, -0.8], [0.32, -1.6], [0.2, -2.0], [0.05, -2.2]];
  const fuse = mesh(latheFuselage(fusePts, 16), body, { rot: [Math.PI / 2, 0, 0] });
  g.add(fuse);

  g.add(mesh(box(0.08, 0.08, 3.8), red, { pos: [0, 0.42, 0.1] }));
  g.add(mesh(sph(0.42, 14, 10), canopy, { pos: [0, 0.38, 0.15], scale: [0.85, 0.55, 1.15] }));

  const wing = mesh(box(4.6, 0.08, 1.35), body, { pos: [0, 0, 0.35] });
  wing.geometry = geo("wing", () => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.7); sh.lineTo(2.5, -0.15); sh.lineTo(2.35, -0.55); sh.lineTo(0, -0.7); sh.lineTo(-2.35, -0.55); sh.lineTo(-2.5, -0.15); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false });
  });
  wing.rotation.set(-Math.PI / 2, 0, 0);
  wing.position.set(0, 0, 0.2);
  g.add(wing);

  g.add(mesh(box(0.08, 0.85, 1.05), body, { pos: [0, 0.45, 1.55] }));
  g.add(mesh(box(1.5, 0.07, 0.55), body, { pos: [0, 0.15, 1.7] }));
  g.add(mesh(box(0.7, 0.05, 0.25), gold, { pos: [1.6, 0.06, 0.1] }));
  g.add(mesh(box(0.7, 0.05, 0.25), gold, { pos: [-1.6, 0.06, 0.1] }));

  const engL = mesh(cyl(0.22, 0.26, 1.15, 12), dark, { pos: [0.72, -0.12, 1.15], rot: [Math.PI / 2, 0, 0] });
  const engR = mesh(cyl(0.22, 0.26, 1.15, 12), dark, { pos: [-0.72, -0.12, 1.15], rot: [Math.PI / 2, 0, 0] });
  g.add(engL, engR);

  const flameL = mesh(cone(0.2, 0.9, 10), glow, { pos: [0.72, -0.12, 1.85], rot: [Math.PI / 2, 0, 0], cast: false, receive: false });
  const flameR = mesh(cone(0.2, 0.9, 10), glow, { pos: [-0.72, -0.12, 1.85], rot: [Math.PI / 2, 0, 0], cast: false, receive: false });
  flameL.name = "flameL"; flameR.name = "flameR";
  g.add(flameL, flameR);

  const lightL = new THREE.PointLight(0x4ef0ff, 2.4, 16, 2);
  lightL.position.set(0.72, -0.12, 1.9);
  const lightR = new THREE.PointLight(0x4ef0ff, 2.4, 16, 2);
  lightR.position.set(-0.72, -0.12, 1.9);
  lightL.name = "engLightL"; lightR.name = "engLightR";
  g.add(lightL, lightR);

  g.userData.radius = 1.35;
  g.scale.setScalar(0.85);
  return g;
}

export function createWingman() {
  const g = createPlayerJet();
  g.scale.setScalar(0.45);
  g.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.material.type === "MeshStandardMaterial") {
      if (o.material.color.getHex() === 0xefe7d4) o.material = std(0x9ad0ff, { metalness: 0.7, roughness: 0.3 });
    }
  });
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
  const glow = emit(0xff3366, 2.6);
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

/* ---------------- pickups ---------------- */

export const PICKUP_STYLE = {
  spread: { color: 0xff9944, name: "散射" },
  laser: { color: 0xff4466, name: "激光" },
  missile: { color: 0xcc66ff, name: "追踪导弹" },
  shield: { color: 0x44eeff, name: "护盾" },
  wingman: { color: 0x4aa8ff, name: "僚机" },
  bomb: { color: 0xffe066, name: "炸弹" },
  life: { color: 0x55ff99, name: "加血" },
  slow: { color: 0xeef6ff, name: "时间减速" },
  magnet: { color: 0xffcc33, name: "磁吸金币" }
};

export function createPickup(type) {
  const g = new THREE.Group();
  const style = PICKUP_STYLE[type] || PICKUP_STYLE.spread;
  const mat = emit(style.color, 1.8);
  const shell = new THREE.MeshStandardMaterial({
    color: style.color, metalness: 0.4, roughness: 0.25,
    transparent: true, opacity: 0.55, emissive: style.color, emissiveIntensity: 0.6
  });
  g.add(mesh(geo("oct", () => new THREE.OctahedronGeometry(0.7, 0)), mat));
  g.add(mesh(geo("torusp", () => new THREE.TorusGeometry(0.85, 0.07, 8, 20)), shell, { rot: [Math.PI / 2, 0, 0] }));
  const light = new THREE.PointLight(style.color, 1.6, 12, 2);
  g.add(light);
  g.userData.type = type;
  g.userData.radius = 1.1;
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

export function createBullet(color = 0x66ffff, scale = 1) {
  const g = new THREE.Group();
  const mat = addGlow(color, 2);
  const core = emit(color, 3);
  g.add(mesh(sph(0.16 * scale, 8, 6), core, { cast: false, receive: false }));
  g.add(mesh(cyl(0.09 * scale, 0.04 * scale, 0.7 * scale, 6), mat, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.2 * scale], cast: false, receive: false }));
  g.userData.radius = 0.25 * scale;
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
    color: 0xff5577, transparent: true, opacity: 0.75,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const mat2 = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.9,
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

export function createShieldMesh() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x66eeff, transparent: true, opacity: 0.18,
    emissive: 0x2288aa, emissiveIntensity: 0.6,
    roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide
  });
  const m = mesh(sph(2.2, 20, 14), mat, { cast: false, receive: false });
  m.visible = false;
  return m;
}
