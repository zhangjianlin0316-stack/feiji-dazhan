import * as THREE from "three";

/* =====================================================================
 * 苍穹征途 · 战机素材库（v3）
 *  - 6 架可选玩家战机（机头朝 -Z）
 *  - 14 种敌方单位（机头朝 +Z，lookAt 时朝向玩家）
 *  - 首领细节增强
 * 全部为程序化 PBR 模型，带面板线、发光涂装条与引擎辉光。
 * ===================================================================== */

const G = new Map();
const geo = (k, f) => { if (!G.has(k)) G.set(k, f()); return G.get(k); };
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, s = 12, open = false) => geo(`c${a},${b},${h},${s},${open}`, () => new THREE.CylinderGeometry(a, b, h, s, 1, open));
const sph = (r, w = 16, h = 12) => geo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const cone = (r, h, s = 12) => geo(`n${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const tor = (r, t, a = 8, b = 32, arc = Math.PI * 2) => geo(`t${r},${t},${a},${b},${arc}`, () => new THREE.TorusGeometry(r, t, a, b, arc));
const lathe = (k, pts, seg = 28) => geo("L" + k + seg, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));

function shapeGeo(key, pts, depth = 0.05, bevel = 0.02) {
  return geo("S" + key, () => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}
/** 右半翼点 (x, fwd) —— fwd>0 指向机头；自动镜像成整片 */
function mirrorPts(right) {
  return right.concat(right.slice().reverse().map(([x, y]) => [-x, y]));
}

function M(geometry, material, o = {}) {
  const m = new THREE.Mesh(geometry, material);
  if (o.p) m.position.set(o.p[0], o.p[1], o.p[2]);
  if (o.order) m.rotation.order = o.order;
  if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]);
  if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]);
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.recv !== false;
  if (o.name) m.name = o.name;
  return m;
}
const RX = [Math.PI / 2, 0, 0];
const RXn = [-Math.PI / 2, 0, 0];

export const stdM = (c, x = {}) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.6, roughness: 0.38, ...x });
export const physM = (c, x = {}) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.7, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18, ...x });
export const emitM = (c, i = 1.2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, metalness: 0.2, roughness: 0.5 });
export const glowM = (c, o = 0.6) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });

/* ---------------- 涂装方案 ---------------- */
export const LIVERIES = {
  p1: { camo: 0x7d8896, body: 0xb4bcc8, accent: 0xd4a017, stripe: 0xc4192e, dark: 0x1a1e26, glass: 0x2a7cff, flame: 0x4ef0ff, glow: 0x5ce1ff },
  p2: { camo: 0x1c2638, body: 0x2a3a54, accent: 0x5ce1ff, stripe: 0xff8a1e, dark: 0x0c1018, glass: 0xff9a3a, flame: 0xff9a3a, glow: 0xffa24a },
  ai1: { camo: 0x4f7c74, body: 0x86b2a8, accent: 0x1fb89a, stripe: 0x0d6b5e, dark: 0x16201e, glass: 0x22ffd0, flame: 0x5dffb2, glow: 0x5dffb2 },
  ai2: { camo: 0x7e7890, body: 0xb2abc2, accent: 0x8a6bff, stripe: 0x5a2a9a, dark: 0x1c1626, glass: 0xa08cff, flame: 0xa08cff, glow: 0xa08cff }
};

/* ---------------- 程序化蒙皮贴图：迷彩 / 面板线 / 铆钉 / 机徽（虚构） ---------------- */
let TEXRES = 1024;
export function setTextureQuality(q) { TEXRES = q === "low" ? 256 : q === "medium" ? 512 : 1024; }
const SKINS = new Map();
const hexs = (c) => "#" + c.toString(16).padStart(6, "0");
function seeded(seed) { let x = seed >>> 0 || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }
function roundel(g, cx, cy, r, L) {
  g.fillStyle = "rgba(255,255,255,0.92)"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = hexs(L.stripe); g.beginPath(); g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.fill();
  g.fillStyle = hexs(L.accent);
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; const rr = i % 2 ? r * 0.3 : r * 0.66; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.closePath(); g.fill();
}
/** span：贴图覆盖的模型宽度（模型空间 x/z ∈ [-span/2, span/2]，俯视平面投影） */
export function makeSkin(L, key, { span = 8, roundels = [], enemy = false } = {}) {
  const k = key + ":" + TEXRES;
  if (SKINS.has(k)) return SKINS.get(k);
  const R = TEXRES, rnd = seeded([...k].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = R; return [c, c.getContext("2d")]; };
  const [cc, g] = mk(), [rc, gr] = mk(), [bc, gb] = mk();
  const U = (x) => (x / span + 0.5) * R, V = (z) => (0.5 - z / span) * R; // CanvasTexture 默认 flipY
  g.fillStyle = hexs(L.body); g.fillRect(0, 0, R, R);
  gr.fillStyle = "rgb(120,120,120)"; gr.fillRect(0, 0, R, R);
  gb.fillStyle = "rgb(128,128,128)"; gb.fillRect(0, 0, R, R);
  // 两色/三色迷彩（柔和的块状斑块）
  if (L.camo != null) {
    g.fillStyle = hexs(L.camo);
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = 0.55 + rnd() * 0.3;
      g.beginPath();
      const cx = rnd() * R, cy = rnd() * R, rr = R * (0.04 + rnd() * 0.09);
      for (let j = 0; j < 7; j++) { const a = (j / 7) * Math.PI * 2; const q = rr * (0.6 + rnd() * 0.6); const x = cx + Math.cos(a) * q * 1.5, y = cy + Math.sin(a) * q; if (j) g.lineTo(x, y); else g.moveTo(x, y); }
      g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
  // 细微色差/污渍
  for (let i = 0; i < 900; i++) {
    const v = rnd();
    g.fillStyle = v > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.045)";
    g.fillRect(rnd() * R, rnd() * R, R * 0.01 * (1 + rnd() * 3), R * 0.004 * (1 + rnd() * 3));
    gr.fillStyle = v > 0.5 ? "rgba(90,90,90,0.25)" : "rgba(170,170,170,0.25)";
    gr.fillRect(rnd() * R, rnd() * R, R * 0.02, R * 0.012);
  }
  // 发动机尾部熏黑
  const soot = g.createLinearGradient(0, V(span * 0.18), 0, V(span * 0.5));
  soot.addColorStop(0, "rgba(20,16,12,0)"); soot.addColorStop(1, "rgba(20,16,12,0.45)");
  g.fillStyle = soot; g.fillRect(U(-0.9), V(span * 0.5), U(0.9) - U(-0.9), V(span * 0.18) - V(span * 0.5));
  // 面板线 + 铆钉
  const lw = Math.max(1, R / 420);
  const step = R / (enemy ? 12 : 16);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < R / step; i++) {
      const p0 = i * step + (rnd() - 0.5) * step * 0.3;
      let a = 0;
      while (a < R) {
        const len = step * (1 + rnd() * 3);
        if (rnd() > 0.25) {
          const x0 = pass ? p0 : a, y0 = pass ? a : p0, x1 = pass ? p0 : a + len, y1 = pass ? a + len : p0;
          g.strokeStyle = "rgba(0,0,0,0.32)"; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
          gb.strokeStyle = "rgb(70,70,70)"; gb.lineWidth = lw * 1.6; gb.beginPath(); gb.moveTo(x0, y0); gb.lineTo(x1, y1); gb.stroke();
          gr.strokeStyle = "rgb(190,190,190)"; gr.lineWidth = lw * 1.4; gr.beginPath(); gr.moveTo(x0, y0); gr.lineTo(x1, y1); gr.stroke();
          if (R >= 512) for (let t = 0; t < len; t += R / 90) {
            const rx = pass ? p0 + lw * 3 : a + t, ry = pass ? a + t : p0 + lw * 3;
            g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(rx, ry, lw * 1.2, lw * 1.2);
            gb.fillStyle = "rgb(175,175,175)"; gb.fillRect(rx, ry, lw * 1.4, lw * 1.4);
          }
        }
        a += len;
      }
    }
  }
  // 机徽 + 走道线
  for (const [x, z, r] of roundels) roundel(g, U(x), V(z), (r / span) * R, L);
  if (!enemy) {
    g.strokeStyle = "rgba(0,0,0,0.25)"; g.setLineDash([R / 120, R / 160]); g.lineWidth = lw;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(U(s * 0.75), V(-0.6)); g.lineTo(U(s * 1.4), V(0.9)); g.stroke(); }
    g.setLineDash([]);
  }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const out = { map: tex(cc, true), roughnessMap: tex(rc, false), bumpMap: tex(bc, false), span };
  SKINS.set(k, out);
  return out;
}
function skinned(mat, sk, bump = 0.6) {
  mat.color.set(0xffffff);
  mat.map = sk.map; mat.roughnessMap = sk.roughnessMap; mat.bumpMap = sk.bumpMap; mat.bumpScale = bump;
  mat.userData.planar = sk.span;
  return mat;
}

let CUR_SKIN = null;
const ROUNDELS = {
  falcon: [[-2.0, 0.6, 0.36], [2.0, 0.6, 0.36]], thunder: [[-2.4, 0.3, 0.36], [2.4, 0.3, 0.36]], mirage: [[-1.6, 1.3, 0.36], [1.6, 1.3, 0.36]],
  dragon: [[-1.8, 0.1, 0.3], [1.8, 0.1, 0.3]], starblade: [[-2.2, 0.85, 0.28], [2.2, 0.85, 0.28]], phoenix: [[-2.3, 0.35, 0.4], [2.3, 0.35, 0.4]]
};
function mats(L, ultraGlass = true) {
  const r = mats0(L, ultraGlass);
  if (CUR_SKIN) { skinned(r.body, CUR_SKIN, 0.5); r.body.metalness = 0.55; r.body.roughness = 0.85; r.body.clearcoat = 0.35; r.body.clearcoatRoughness = 0.35; }
  return r;
}
function mats0(L, ultraGlass = true) {
  return {
    body: physM(L.body, { metalness: 0.68, roughness: 0.3 }),
    flap: physM(L.body, { metalness: 0.6, roughness: 0.4 }),
    accent: physM(L.accent, { metalness: 0.9, roughness: 0.22 }),
    stripe: physM(L.stripe, { metalness: 0.45, roughness: 0.35 }),
    dark: physM(L.dark, { metalness: 0.85, roughness: 0.34, clearcoat: 0.3 }),
    ti: physM(0x6d625a, { metalness: 1, roughness: 0.34, clearcoat: 0.2 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x10141c, metalness: 0.5, roughness: 0.65 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: L.glass, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.66,
      emissive: L.glass, emissiveIntensity: 0.1, clearcoat: 1, clearcoatRoughness: 0.03,
      iridescence: ultraGlass ? 0.5 : 0, iridescenceIOR: 1.35
    }),
    line: emitM(L.glow, 0.9),
    flame: glowM(L.flame, 0.7),
    core: glowM(0xfff4e0, 0.75),
    intake: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.9 })
  };
}

/* ---------------- 通用部件 ---------------- */
function canopy(g, m, z, y, len = 2.4, w = 0.95, h = 0.85) {
  g.add(M(sph(0.36, 36, 22), m.glass, { p: [0, y, z], s: [w, h, len], cast: false }));
  g.add(M(box(0.035, 0.03, 0.36 * len * 1.6), m.ti, { p: [0, y + 0.33 * h, z] }));
  const helmet = M(sph(0.105, 14, 10), stdM(0xf2f2f2, { roughness: 0.4 }), { p: [0, y + 0.08, z + 0.15] });
  helmet.add(M(sph(0.08, 12, 8), emitM(m.glass.color.getHex(), 0.8), { p: [0, 0, -0.05], s: [1.1, 0.7, 0.9], cast: false }));
  g.add(helmet);
}

/** 喷口 + 尾焰（命名 flameL/flameR 供动画），返回尾焰世界局部坐标 */
function engine(g, m, x, y, z, r = 0.25, name = "flameL", { square = false, len = 1.2 } = {}) {
  if (square) {
    g.add(M(box(r * 2.2, r * 1.3, 0.8), m.dark, { p: [x, y, z] }));
    g.add(M(box(r * 2.0, r * 1.1, 0.06), m.ti, { p: [x, y, z + 0.42] }));
    g.add(M(box(r * 1.7, r * 0.8, 0.02), emitM(m.flame.color.getHex(), 1.6), { p: [x, y, z + 0.44], cast: false }));
  } else {
    g.add(M(cyl(r, r * 1.04, 0.9, 24), m.dark, { r: RX, p: [x, y, z] }));
    g.add(M(cyl(r * 0.8, r * 1.04, 0.36, 24, true), m.ti, { r: RX, p: [x, y, z + 0.6] }));
    for (let k = 0; k < 3; k++) g.add(M(tor(r * 0.94, 0.012, 6, 24), m.panel, { p: [x, y, z + 0.42 + k * 0.1] }));
    g.add(M(geo("disc" + r, () => new THREE.CircleGeometry(r * 0.76, 24)), emitM(m.flame.color.getHex(), 1.8), { p: [x, y, z + 0.55], cast: false }));
  }
  const fl = M(cone(r * 0.72, len, 16), m.flame, { p: [x, y, z + 0.45 + len * 0.55], r: RX, cast: false, recv: false, name });
  fl.add(M(cone(r * 0.32, len * 0.55, 12), m.core, { p: [0, len * 0.18, 0], cast: false, recv: false }));
  // 加力激波环（柔和的菱形亮斑）
  const dmat = m.diamond || (m.diamond = glowM(0xfff2d8, 0.32));
  for (let k = 0; k < 3; k++) {
    const d = M(sph(r * (0.34 - k * 0.07), 10, 8), dmat, { p: [0, -len * 0.42 + k * len * 0.27, 0], s: [1, 0.55, 1], cast: false, recv: false });
    fl.add(d);
  }
  g.add(fl);
  return [x, y, z + 0.45 + len];
}

/** 副翼/升降舵（左右成对，可随转弯偏转） */
function ailerons(g, m, { xc, len, hinge, y = 0, chord = 0.3, yaw = 0, pitchOnly = false }) {
  g.userData.ctrl = g.userData.ctrl || { ail: [], rud: [] };
  for (const s of [-1, 1]) {
    const piv = new THREE.Group();
    piv.name = "ctl";
    piv.rotation.order = "YXZ";
    piv.position.set(s * xc, y, hinge);
    piv.rotation.y = s * yaw;
    piv.add(M(box(len, 0.035, chord), m.flap, { p: [0, 0, chord / 2] }));
    piv.add(M(box(len, 0.006, 0.01), m.panel, { p: [0, 0.02, 0.01], cast: false }));
    g.add(piv);
    g.userData.ctrl.ail.push({ o: piv, s, pitchOnly });
  }
}
function rudder(g, m, { x = 0, y0, h, hinge, chord = 0.3, cant = 0 }) {
  g.userData.ctrl = g.userData.ctrl || { ail: [], rud: [] };
  const piv = new THREE.Group();
  piv.name = "ctl";
  piv.position.set(x, y0 + h / 2, hinge);
  piv.rotation.order = "ZYX";
  piv.rotation.z = cant;
  piv.add(M(box(0.045, h, chord), m.flap, { p: [0, 0, chord / 2] }));
  g.add(piv);
  g.userData.ctrl.rud.push({ o: piv });
}

function navLights(g, x, y, z) {
  const l = M(sph(0.05, 10, 8), emitM(0xff3a3a, 1.2), { p: [-x, y, z], cast: false, name: "navL" });
  const r = M(sph(0.05, 10, 8), emitM(0x3aff7a, 1.2), { p: [x, y, z], cast: false, name: "navR" });
  g.add(l, r);
}
function engineLights(g, color, pts, on) {
  if (!on) return;
  pts.slice(0, 2).forEach((pt, i) => {
    const l = new THREE.PointLight(color, 2.0, 14, 2);
    l.position.set(pt[0], pt[1], pt[2] - 0.4);
    l.name = i ? "engLightR" : "engLightL";
    g.add(l);
  });
}
function bands(g, m, zs, r) { for (const z of zs) g.add(M(tor(r, 0.006, 4, 36), m.panel, { p: [0, 0, z] })); }
function missile(g, m, x, y, z, s = 1) {
  const k = new THREE.Group();
  k.add(M(cyl(0.055 * s, 0.055 * s, 0.9 * s, 10), stdM(0xe8e8e8, { metalness: 0.5 }), { r: RX }));
  k.add(M(cone(0.055 * s, 0.2 * s, 10), m.stripe, { r: RXn, p: [0, 0, -0.55 * s] }));
  k.add(M(box(0.22 * s, 0.01, 0.12 * s), m.dark, { p: [0, 0, 0.38 * s] }));
  k.position.set(x, y, z);
  g.add(k);
}

function finish(g, L, exhaust, { radius = 1.35, scale = 0.85, lights = true } = {}) {
  engineLights(g, L.flame, exhaust, lights);
  g.userData.radius = radius;
  g.userData.exhaust = exhaust;
  g.userData.livery = L;
  g.scale.setScalar(scale);
  return g;
}

/* =====================================================================
 * 玩家战机 ×6
 * ===================================================================== */

// 1 · 隼式：F-22 风格，菱形主翼 + 外倾双垂尾 + 矩形推力矢量喷口
function buildFalcon(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const FUSE = [[0, -2.8], [0.08, -2.62], [0.2, -2.3], [0.34, -1.85], [0.46, -1.2], [0.56, -0.4], [0.6, 0.6], [0.58, 1.5], [0.5, 2.1], [0.44, 2.3]];
  g.add(M(lathe("falc", FUSE, 32), m.body, { r: RX, s: [1.25, 1, 0.62] }));
  g.add(M(lathe("falcR", FUSE.slice(0, 4), 32), m.dark, { r: RX, s: [1.25, 1, 0.62], p: [0, 0, 0.002] }));
  // chines
  g.add(M(shapeGeo("falcChine", mirrorPts([[0.05, 2.6], [0.75, 0.6], [0.95, -0.2], [0.05, -0.2]]), 0.03, 0.012), m.body, { r: RXn, p: [0, 0.02, 0] }));
  canopy(g, m, -1.05, 0.3, 2.3);
  // diamond wing
  g.add(M(shapeGeo("falcWing", mirrorPts([[0.4, 1.0], [3.0, -0.9], [3.05, -1.35], [1.3, -1.25], [0.6, -1.55]]), 0.06, 0.025), m.body, { r: RXn, p: [0, -0.02, 0.4] }));
  for (const s of [-1, 1]) {
    g.add(M(box(1.5, 0.012, 0.12), m.stripe, { p: [s * 1.8, 0.05, 0.9], r: [0, -s * 0.62, 0] }));
    g.add(M(box(0.9, 0.01, 0.04), m.line, { p: [s * 1.6, 0.052, 1.2], r: [0, -s * 0.62, 0], cast: false }));
    g.add(M(box(1.7, 0.008, 0.012), m.panel, { p: [s * 1.6, 0.06, 1.55] }));
    g.add(M(box(0.012, 0.008, 1.4), m.panel, { p: [s * 1.0, 0.06, 0.8] }));
    g.add(M(box(0.38, 0.4, 1.3), m.body, { p: [s * 0.72, -0.06, -0.55], r: [0, s * 0.08, 0] }));
    g.add(M(box(0.3, 0.32, 0.04), m.intake, { p: [s * 0.74, -0.06, -1.2] }));
    // canted twin tails
    const fin = M(shapeGeo("falcFin", [[0, 0], [1.0, 0], [1.25, 1.2], [0.85, 1.2]], 0.04, 0.02), m.body, { p: [s * 0.62, 0.22, 1.3], r: [0, -Math.PI / 2, s * -0.45], order: "ZYX" });
    g.add(fin);
    g.add(M(box(0.04, 0.5, 0.05), m.line, { p: [s * 1.05, 1.05, 2.35], r: [0, 0, s * -0.45], cast: false }));
    // stabilisers
    const st = M(shapeGeo("falcStab", [[0, 0.3], [1.3, -0.4], [1.3, -0.75], [0, -0.7]], 0.03, 0.015), m.body, { r: RXn, p: [s * 0.5, -0.02, 2.2] });
    if (s < 0) st.scale.x = -1;
    g.add(st);
    missile(g, m, s * 1.5, -0.16, 0.7);
  }
  const ex = [engine(g, m, -0.3, -0.02, 1.95, 0.24, "flameL", { square: true }), engine(g, m, 0.3, -0.02, 1.95, 0.24, "flameR", { square: true })];
  bands(g, m, [-1.6, -0.6, 0.4, 1.3], 0.56);
  g.add(M(box(0.06, 0.02, 3.2), m.stripe, { p: [0, 0.39, 0.3] }));
  navLights(g, 3.05, 0.03, 0.6);
  ailerons(g, m, { xc: 2.15, len: 1.3, hinge: 1.38, y: -0.02, yaw: -0.06 });
  rudder(g, m, { x: -0.95, y0: 0.35, h: 0.8, hinge: 2.15, chord: 0.26, cant: 0.45 });
  rudder(g, m, { x: 0.95, y0: 0.35, h: 0.8, hinge: 2.15, chord: 0.26, cant: -0.45 });
  return finish(g, L, ex, { lights: o.lights });
}

// 2 · 雷霆：重型攻击机，平直宽翼 + 背负双发 + H 型尾翼 + 满挂弹
function buildThunder(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const FUSE = [[0, -2.6], [0.18, -2.45], [0.36, -2.1], [0.55, -1.4], [0.66, -0.4], [0.68, 0.8], [0.6, 1.8], [0.42, 2.6], [0.3, 2.8]];
  g.add(M(lathe("thun", FUSE, 32), m.body, { r: RX, s: [1.05, 1, 0.9] }));
  g.add(M(lathe("thunR", FUSE.slice(0, 3), 32), m.dark, { r: RX, s: [1.05, 1, 0.9], p: [0, 0, 0.002] }));
  // 30mm cannon
  g.add(M(cyl(0.06, 0.06, 0.8, 8), m.ti, { r: RX, p: [0, -0.2, -2.8] }));
  canopy(g, m, -1.35, 0.5, 1.9, 1.1, 0.95);
  g.add(M(box(0.9, 0.12, 1.4), m.dark, { p: [0, 0.32, -0.3] }));
  // straight wide wing with slight dihedral
  g.add(M(shapeGeo("thunWing", mirrorPts([[0.5, 0.75], [3.4, 0.45], [3.5, 0.2], [3.4, -0.45], [0.5, -0.65]]), 0.09, 0.03), m.body, { r: RXn, p: [0, -0.15, 0.2] }));
  for (const s of [-1, 1]) {
    g.add(M(box(0.08, 0.06, 1.1), m.accent, { p: [s * 3.45, -0.14, 0.15] }));
    g.add(M(box(2.6, 0.012, 0.1), m.stripe, { p: [s * 2.0, -0.09, -0.35] }));
    g.add(M(box(2.2, 0.01, 0.035), m.line, { p: [s * 2.0, -0.088, 0.55], cast: false }));
    for (const px of [1.1, 1.9, 2.7]) {
      g.add(M(box(0.06, 0.18, 0.5), m.dark, { p: [s * px, -0.3, 0.05] }));
      if (px < 2.5) {
        g.add(M(cyl(0.12, 0.12, 1.0, 10), stdM(0x5a6248, { roughness: 0.6 }), { r: RX, p: [s * px, -0.48, 0.0] }));
        g.add(M(cone(0.12, 0.3, 10), m.dark, { r: RXn, p: [s * px, -0.48, -0.65] }));
      } else missile(g, m, s * px, -0.45, 0.0, 1.3);
    }
    // dorsal engine pods
    g.add(M(cyl(0.36, 0.34, 1.7, 24), m.body, { r: RX, p: [s * 0.95, 0.55, 1.25] }));
    g.add(M(cyl(0.3, 0.3, 0.05, 24), m.intake, { r: RX, p: [s * 0.95, 0.55, 0.39] }));
    g.add(M(box(0.12, 0.3, 0.7), m.dark, { p: [s * 0.55, 0.38, 1.2] }));
    // H-tail
    g.add(M(shapeGeo("thunFin", [[0, 0], [0.9, 0], [0.95, 1.1], [0.45, 1.15]], 0.05, 0.02), m.body, { p: [s * 1.55, 0.05, 2.25], r: [0, -Math.PI / 2, 0] }));
    g.add(M(box(0.05, 0.55, 0.06), m.line, { p: [s * 1.56, 0.7, 3.1], cast: false }));
  }
  g.add(M(shapeGeo("thunStab", mirrorPts([[0.2, 0.3], [1.6, 0.25], [1.6, -0.35], [0.2, -0.4]]), 0.05, 0.02), m.body, { r: RXn, p: [0, 0.1, 2.75] }));
  const ex = [engine(g, m, -0.95, 0.55, 2.0, 0.3, "flameL", { len: 1.0 }), engine(g, m, 0.95, 0.55, 2.0, 0.3, "flameR", { len: 1.0 })];
  bands(g, m, [-1.8, -0.8, 0.2, 1.2, 2.0], 0.68);
  navLights(g, 3.52, -0.12, 0.2);
  ailerons(g, m, { xc: 2.5, len: 1.5, hinge: 0.42, y: -0.15, yaw: 0.07 });
  rudder(g, m, { x: -1.55, y0: 0.15, h: 0.85, hinge: 2.92, chord: 0.28 });
  rudder(g, m, { x: 1.55, y0: 0.15, h: 0.85, hinge: 2.92, chord: 0.28 });
  return finish(g, L, ex, { radius: 1.5, lights: o.lights });
}

// 3 · 幻影：无尾三角翼单发截击机，高大单垂尾
function buildMirage(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const FUSE = [[0, -3.0], [0.06, -2.8], [0.16, -2.4], [0.28, -1.8], [0.4, -1.0], [0.48, 0.0], [0.5, 1.2], [0.46, 2.1], [0.4, 2.4]];
  g.add(M(lathe("mir", FUSE, 32), m.body, { r: RX }));
  g.add(M(lathe("mirR", FUSE.slice(0, 4), 32), m.dark, { r: RX, p: [0, 0, 0.002] }));
  g.add(M(cyl(0.012, 0.012, 0.7, 6), m.ti, { r: RX, p: [0, 0, -3.3] }));
  canopy(g, m, -1.3, 0.34, 2.2, 0.85, 0.8);
  // big delta
  g.add(M(shapeGeo("mirWing", mirrorPts([[0.35, 1.2], [2.9, -1.6], [2.9, -1.85], [0.35, -1.9]]), 0.06, 0.025), m.body, { r: RXn, p: [0, -0.06, 0.4] }));
  for (const s of [-1, 1]) {
    g.add(M(box(0.08, 0.06, 0.5), m.accent, { p: [s * 2.88, -0.05, 2.0] }));
    g.add(M(box(2.2, 0.012, 0.11), m.stripe, { p: [s * 1.55, 0.0, 0.85], r: [0, -s * 0.83, 0] }));
    g.add(M(box(1.8, 0.01, 0.035), m.line, { p: [s * 1.45, 0.002, 1.1], r: [0, -s * 0.83, 0], cast: false }));
    g.add(M(box(2.4, 0.008, 0.012), m.panel, { p: [s * 1.5, 0.0, 1.9] }));
    // semi-circular intakes
    g.add(M(cyl(0.22, 0.22, 1.2, 16, false), m.body, { r: RX, p: [s * 0.55, 0.0, -0.6], s: [1, 1, 0.8] }));
    g.add(M(cone(0.2, 0.32, 12), m.dark, { r: RXn, p: [s * 0.55, 0.0, -1.3] }));
    missile(g, m, s * 1.6, -0.18, 1.1);
  }
  // tall single fin
  g.add(M(shapeGeo("mirFin", [[0, 0], [1.6, 0], [1.75, 1.5], [1.2, 1.55]], 0.05, 0.02), m.body, { p: [0, 0.3, 0.8], r: [0, -Math.PI / 2, 0] }));
  g.add(M(box(0.06, 0.08, 1.1), m.line, { p: [0, 1.62, 2.1], cast: false }));
  g.add(M(box(0.07, 0.9, 0.12), m.stripe, { p: [0, 1.0, 2.15] }));
  const ex = [engine(g, m, 0, 0, 2.05, 0.34, "flameL", { len: 1.5 })];
  bands(g, m, [-1.8, -0.8, 0.2, 1.2], 0.5);
  navLights(g, 2.9, -0.05, 1.9);
  ailerons(g, m, { xc: 1.7, len: 2.0, hinge: 1.98, y: -0.06, yaw: 0.02 });
  rudder(g, m, { x: 0, y0: 0.4, h: 1.2, hinge: 2.25, chord: 0.3 });
  return finish(g, L, ex, { radius: 1.3, lights: o.lights });
}

// 4 · 苍龙：前掠翼 + 鸭翼 + 双发（Su-47 风格）
function buildDragon(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const FUSE = [[0, -2.9], [0.07, -2.72], [0.18, -2.4], [0.3, -1.9], [0.44, -1.2], [0.52, -0.3], [0.55, 0.8], [0.5, 1.6], [0.42, 2.2]];
  g.add(M(lathe("drg", FUSE, 32), m.body, { r: RX, s: [1.1, 1, 0.78] }));
  g.add(M(lathe("drgR", FUSE.slice(0, 4), 32), m.dark, { r: RX, s: [1.1, 1, 0.78], p: [0, 0, 0.002] }));
  canopy(g, m, -1.2, 0.32, 2.2);
  // forward-swept wing
  g.add(M(shapeGeo("drgWing", mirrorPts([[0.45, 0.2], [2.4, 0.95], [3.1, 1.35], [3.15, 1.05], [2.4, 0.4], [0.5, -1.4]]), 0.06, 0.025), m.body, { r: RXn, p: [0, -0.03, 0.5] }));
  for (const s of [-1, 1]) {
    g.add(M(box(1.9, 0.012, 0.12), m.stripe, { p: [s * 1.75, 0.03, -0.2], r: [0, s * 0.36, 0] }));
    g.add(M(box(1.6, 0.01, 0.035), m.line, { p: [s * 1.8, 0.032, 0.05], r: [0, s * 0.36, 0], cast: false }));
    g.add(M(box(0.06, 0.07, 0.4), m.accent, { p: [s * 3.12, 0.0, -0.75] }));
    // canards
    const cn = M(shapeGeo("drgCan", [[0, 0.3], [0.9, -0.1], [0.85, -0.3], [0, -0.3]], 0.03, 0.015), m.body, { r: RXn, p: [s * 0.45, 0.12, -1.7] });
    if (s < 0) cn.scale.x = -1;
    g.add(cn);
    g.add(M(box(0.36, 0.42, 1.3), m.body, { p: [s * 0.64, -0.12, -0.4] }));
    g.add(M(box(0.28, 0.32, 0.04), m.intake, { p: [s * 0.64, -0.12, -1.06] }));
    // twin tails, slight cant
    g.add(M(shapeGeo("drgFin", [[0, 0], [1.0, 0], [1.2, 1.1], [0.8, 1.1]], 0.04, 0.02), m.body, { p: [s * 0.55, 0.25, 1.2], r: [0, -Math.PI / 2, s * -0.18], order: "ZYX" }));
    const st = M(shapeGeo("drgStab", [[0, 0.25], [1.25, -0.3], [1.25, -0.6], [0, -0.6]], 0.03, 0.015), m.body, { r: RXn, p: [s * 0.5, -0.02, 2.0] });
    if (s < 0) st.scale.x = -1;
    g.add(st);
    missile(g, m, s * 1.25, -0.16, 0.2);
  }
  const ex = [engine(g, m, -0.34, -0.04, 1.95, 0.26, "flameL"), engine(g, m, 0.34, -0.04, 1.95, 0.26, "flameR")];
  bands(g, m, [-1.6, -0.6, 0.4, 1.3], 0.54);
  g.add(M(box(0.06, 0.02, 3.0), m.accent, { p: [0, 0.44, 0.3] }));
  navLights(g, 3.15, 0.0, -0.9);
  ailerons(g, m, { xc: 2.75, len: 0.85, hinge: -0.5, y: -0.03, yaw: 0.71, chord: 0.26 });
  return finish(g, L, ex, { lights: o.lights });
}

// 5 · 星刃：科幻刃翼 + 环形引擎 + 悬浮尾鳍 + 发光能量核
function buildStarblade(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const FUSE = [[0, -3.1], [0.1, -2.7], [0.22, -2.1], [0.36, -1.2], [0.46, -0.2], [0.5, 0.8], [0.42, 1.7], [0.3, 2.2]];
  g.add(M(lathe("sb", FUSE, 6), m.body, { r: RX, s: [1.2, 1, 0.7] }));
  g.add(M(lathe("sbN", FUSE.slice(0, 3), 6), m.dark, { r: RX, s: [1.2, 1, 0.7], p: [0, 0, 0.002] }));
  canopy(g, m, -1.0, 0.24, 2.4, 0.9, 0.7);
  // split blade wings (upper + lower pairs)
  for (const s of [-1, 1]) {
    for (const [yy, d, k] of [[0.1, 0.14, "a"], [-0.12, -0.16, "b"]]) {
      const w = M(shapeGeo("sbWing" + k, [[0.3, 0.7], [3.2, -0.6], [3.3, -0.9], [2.4, -0.9], [0.3, -0.5]], 0.04, 0.02), m.body, { r: [-Math.PI / 2, -s * d, 0], p: [0, yy, 0.6] });
      if (s < 0) w.scale.x = -1;
      g.add(w);
      g.add(M(box(2.9, 0.025, 0.05), m.line, { p: [s * 1.75, yy + 1.75 * Math.sin(d) + 0.02, 0.62], r: [0, -s * 0.42, s * d], order: "ZYX", cast: false }));
    }
    // floating fins
    const fin = M(shapeGeo("sbFin", [[0, 0], [1.2, 0.1], [0.9, 1.0], [0.5, 1.0]], 0.03, 0.015), m.dark, { p: [s * 0.9, 0.55, 1.4], r: [0, -Math.PI / 2, s * -0.6], order: "ZYX" });
    g.add(fin);
    g.add(M(sph(0.08, 10, 8), m.line, { p: [s * 0.75, 0.45, 1.6], cast: false }));
    // wing-tip emitters
    g.add(M(cyl(0.07, 0.07, 0.7, 10), m.ti, { r: RX, p: [s * 3.25, 0.0, 0.0] }));
    g.add(M(sph(0.07, 10, 8), m.line, { p: [s * 3.25, 0.0, -0.36], cast: false }));
  }
  // energy core
  const coreM = emitM(L.glow, 1.3);
  g.add(M(sph(0.2, 16, 12), coreM, { p: [0, 0.22, 0.5], cast: false, name: "core" }));
  g.add(M(tor(0.3, 0.035, 8, 28), m.ti, { p: [0, 0.22, 0.5], r: RX }));
  // ring engine
  g.add(M(tor(0.55, 0.11, 12, 36), m.dark, { p: [0, 0, 2.15] }));
  g.add(M(tor(0.55, 0.03, 6, 36), m.line, { p: [0, 0, 2.28], cast: false }));
  const ex = [engine(g, m, 0, 0, 1.9, 0.3, "flameL", { len: 1.6 })];
  bands(g, m, [-1.4, -0.4, 0.6], 0.5);
  navLights(g, 3.3, 0.0, 0.1);
  ailerons(g, m, { xc: 2.85, len: 0.9, hinge: 1.24, y: 0.5, chord: 0.26 });
  return finish(g, L, ex, { radius: 1.3, lights: o.lights });
}

// 6 · 凤凰：隐身飞翼（锯齿后缘，无尾翼，扁平喷口）
function buildPhoenix(L, o) {
  const g = new THREE.Group(); const m = mats(L, o.ultra);
  const wingPts = mirrorPts([[0.0, 2.6], [1.2, 1.3], [3.6, -0.9], [3.5, -1.25], [2.6, -0.75], [1.9, -1.35], [1.2, -0.75], [0.5, -1.1]]);
  g.add(M(shapeGeo("phxWing", wingPts, 0.1, 0.06), m.body, { r: RXn, p: [0, -0.06, 0.2] }));
  // centre body blend hump
  g.add(M(sph(1.0, 32, 16), m.body, { p: [0, 0.02, -0.1], s: [1.05, 0.32, 2.2] }));
  g.add(M(sph(0.95, 32, 16), m.dark, { p: [0, -0.05, -1.4], s: [0.5, 0.16, 0.8] }));
  canopy(g, m, -0.9, 0.24, 1.6, 0.9, 0.6);
  for (const s of [-1, 1]) {
    g.add(M(sph(0.5, 20, 12), m.body, { p: [s * 0.75, 0.14, 0.6], s: [0.7, 0.4, 1.6] }));
    g.add(M(box(0.5, 0.06, 0.05), m.intake, { p: [s * 0.75, 0.24, -0.15], r: [0.3, 0, 0] }));
    g.add(M(box(3.2, 0.012, 0.1), m.stripe, { p: [s * 1.9, 0.0, 0.35], r: [0, -s * 0.74, 0] }));
    g.add(M(box(2.8, 0.01, 0.035), m.line, { p: [s * 1.95, 0.002, 0.6], r: [0, -s * 0.74, 0], cast: false }));
    g.add(M(box(1.5, 0.008, 0.012), m.panel, { p: [s * 1.6, 0.005, 1.2] }));
    g.add(M(box(0.08, 0.05, 0.4), m.accent, { p: [s * 3.55, -0.05, 1.1] }));
    missile(g, m, s * 1.1, -0.2, 0.4);
  }
  const ex = [engine(g, m, -0.75, 0.1, 1.45, 0.22, "flameL", { square: true, len: 0.9 }), engine(g, m, 0.75, 0.1, 1.45, 0.22, "flameR", { square: true, len: 0.9 })];
  navLights(g, 3.6, -0.04, 1.0);
  ailerons(g, m, { xc: 3.0, len: 1.0, hinge: 0.9, y: -0.06, yaw: -0.5, chord: 0.28 });
  ailerons(g, m, { xc: 1.55, len: 0.9, hinge: 1.0, y: -0.06, yaw: -0.71, chord: 0.28, pitchOnly: true });
  return finish(g, L, ex, { radius: 1.45, lights: o.lights });
}

/* 战机清单：speed 机动 / power 火力 / armor 初始护盾 / rate 射速 */
export const AIRCRAFT = [
  { id: "falcon", name: "隼式", en: "FALCON", role: "隐身制空", desc: "F-22 风格菱形翼，外倾双垂尾。各项均衡，开局 1 层护盾。", speed: 1.05, power: 1.0, armor: 1, rate: 1.0, build: buildFalcon },
  { id: "thunder", name: "雷霆", en: "THUNDER", role: "重型攻击", desc: "满挂弹的重型攻击机，火力最强、装甲最厚（2 层护盾），机动偏慢。", speed: 0.85, power: 1.25, armor: 2, rate: 0.95, build: buildThunder },
  { id: "mirage", name: "幻影", en: "MIRAGE", role: "三角翼截击", desc: "无尾大三角翼单发截击机，速度与射速出色，但没有初始护盾。", speed: 1.18, power: 0.92, armor: 0, rate: 1.15, build: buildMirage },
  { id: "dragon", name: "苍龙", en: "DRAGON", role: "前掠翼格斗", desc: "前掠翼 + 鸭翼，灵活的格斗机，火力略强于均衡型。", speed: 1.1, power: 1.06, armor: 1, rate: 1.0, build: buildDragon },
  { id: "starblade", name: "星刃", en: "STARBLADE", role: "未来科技", desc: "双层刃翼与环形引擎，最快的机动与高火力，装甲薄弱。", speed: 1.22, power: 1.12, armor: 0, rate: 1.05, build: buildStarblade },
  { id: "phoenix", name: "凤凰", en: "PHOENIX", role: "隐身飞翼", desc: "锯齿后缘飞翼，火力高、1 层护盾，机动中等。", speed: 0.98, power: 1.15, armor: 1, rate: 0.98, build: buildPhoenix }
];
export const AIRCRAFT_BY_ID = Object.fromEntries(AIRCRAFT.map((a) => [a.id, a]));

export function buildAircraft(id, liveryKey = "p1", { lights = true, ultra = true } = {}) {
  const def = AIRCRAFT_BY_ID[id] || AIRCRAFT[0];
  const L = LIVERIES[liveryKey] || LIVERIES.p1;
  CUR_SKIN = makeSkin(L, "ac:" + def.id + ":" + liveryKey, { span: 8, roundels: ROUNDELS[def.id] || [] });
  let g;
  try { g = def.build(L, { lights, ultra }); } finally { CUR_SKIN = null; }
  g.userData.aircraft = def.id;
  return g;
}

/* =====================================================================
 * 敌方单位 ×14（内部按机头 -Z 建模，外层翻转 180°，使 lookAt 时机头朝向玩家）
 * ===================================================================== */
const EC = new Map();
function emats(key, f) { if (!EC.has(key)) EC.set(key, f()); return EC.get(key); }
const ECAMO = (pal) => { const c = new THREE.Color(pal); c.offsetHSL(0, -0.05, -0.08); return c.getHex(); };
function eset(pal, glow = 0xff5a3a) {
  return emats(`set${pal}:${glow}`, () => ({
    body: skinned(stdM(pal, { metalness: 0.6, roughness: 0.9 }), makeSkin({ body: pal, camo: ECAMO(pal), stripe: 0x3a3a3a, accent: glow }, "en:" + pal, { span: 6, enemy: true }), 0.4),
    dark: stdM(0x16141a, { metalness: 0.82, roughness: 0.3 }),
    metal: stdM(0x7a8290, { metalness: 0.9, roughness: 0.28 }),
    panel: stdM(0x0c0e12, { metalness: 0.4, roughness: 0.7 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x220a08, metalness: 0.2, roughness: 0.05, clearcoat: 1, emissive: glow, emissiveIntensity: 0.25 }),
    line: emitM(glow, 1.0),
    eng: glowM(glow, 0.55),
    hot: emitM(glow, 1.6)
  }));
}
function wrapEnemy(inner, radius, extra = {}) {
  const g = new THREE.Group();
  inner.rotation.y = Math.PI;
  g.add(inner);
  g.userData.radius = radius;
  Object.assign(g.userData, extra);
  return g;
}
function hpBar(g, w = 2.2, y = 1.6) {
  const bg = M(box(w, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0x220000 }), { p: [0, y, 0], cast: false, recv: false });
  const fg = M(box(w - 0.06, 0.08, 0.09), new THREE.MeshBasicMaterial({ color: 0x66ff99 }), { p: [0, y, 0], cast: false, recv: false });
  g.add(bg, fg);
  g.userData.hpBar = fg;
  g.userData.hpW = w - 0.06;
}
function rotor(r, blades, mat, hub) {
  const g = new THREE.Group();
  for (let i = 0; i < blades; i++) {
    const b = M(box(r * 2, 0.03, 0.16), mat, { cast: false });
    b.rotation.y = (i / blades) * Math.PI;
    g.add(b);
  }
  if (hub) g.add(M(cyl(0.12, 0.12, 0.16, 10), hub));
  // 模糊盘：转起来更柔和、不闪烁
  g.add(M(geo("rdisc" + r, () => new THREE.CircleGeometry(r, 28)), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), { r: RXn, cast: false }));
  return g;
}

// 1 黄蜂 · 轻型突击机
export function enemyScout(pal = 0x7a8290) {
  const m = eset(pal, 0xff6a3a); const g = new THREE.Group();
  g.add(M(lathe("eScout", [[0, -1.3], [0.12, -1.0], [0.26, -0.4], [0.3, 0.3], [0.24, 0.8], [0.18, 0.95]], 12), m.body, { r: RX }));
  g.add(M(sph(0.16, 12, 8), m.glass, { p: [0, 0.18, -0.35], s: [0.8, 0.7, 2] }));
  g.add(M(shapeGeo("eScoutW", mirrorPts([[0.2, 0.4], [1.2, -0.45], [1.2, -0.65], [0.2, -0.6]]), 0.04, 0.015), m.body, { r: RXn, p: [0, 0, 0.3] }));
  for (const s of [-1, 1]) {
    g.add(M(box(0.7, 0.02, 0.06), m.line, { p: [s * 0.75, 0.03, 0.25], r: [0, -s * 0.7, 0], cast: false }));
    g.add(M(box(0.04, 0.35, 0.3), m.dark, { p: [s * 1.18, 0.12, 0.75] }));
  }
  g.add(M(cyl(0.16, 0.2, 0.4, 10), m.dark, { r: RX, p: [0, 0, 0.95] }));
  g.add(M(cone(0.15, 0.6, 10), m.eng, { r: RX, p: [0, 0, 1.4], cast: false }));
  return wrapEnemy(g, 0.95);
}

// 2 游隼 · 后掠翼战斗机
export function enemyFighter(pal = 0x5a6270) {
  const m = eset(pal, 0xffa030); const g = new THREE.Group();
  g.add(M(lathe("eFight", [[0, -1.9], [0.14, -1.6], [0.3, -1.0], [0.42, -0.2], [0.44, 0.8], [0.36, 1.4]], 14), m.body, { r: RX, s: [1.2, 1, 0.8] }));
  g.add(M(sph(0.22, 14, 10), m.glass, { p: [0, 0.26, -0.75], s: [0.8, 0.7, 2.2] }));
  g.add(M(shapeGeo("eFightW", mirrorPts([[0.3, 0.6], [1.7, -0.6], [1.75, -0.95], [0.3, -0.8]]), 0.05, 0.02), m.body, { r: RXn, p: [0, 0, 0.2] }));
  for (const s of [-1, 1]) {
    g.add(M(shapeGeo("eFightF", [[0, 0], [0.7, 0], [0.85, 0.8], [0.55, 0.8]], 0.04, 0.015), m.body, { p: [s * 0.35, 0.2, 0.9], r: [0, -Math.PI / 2, s * -0.3], order: "ZYX" }));
    g.add(M(box(1.2, 0.02, 0.06), m.line, { p: [s * 1.0, 0.035, 0.25], r: [0, -s * 0.7, 0], cast: false }));
    g.add(M(cyl(0.18, 0.2, 0.6, 12), m.dark, { r: RX, p: [s * 0.26, -0.02, 1.4] }));
    g.add(M(cone(0.15, 0.6, 10), m.eng, { r: RX, p: [s * 0.26, -0.02, 1.95], cast: false }));
    g.add(M(cyl(0.05, 0.05, 0.6, 6), m.metal, { r: RX, p: [s * 1.4, -0.1, -0.1] }));
  }
  g.add(M(box(0.05, 0.02, 2.4), m.panel, { p: [0, 0.36, 0] }));
  return wrapEnemy(g, 1.4);
}

// 3 刺刀 · 前掠翼截击机（俯冲突袭）
export function enemyInterceptor(pal = 0x30343c) {
  const m = eset(pal, 0xffc83a); const g = new THREE.Group();
  g.add(M(lathe("eInt", [[0, -2.3], [0.08, -2.0], [0.2, -1.3], [0.32, -0.4], [0.34, 0.7], [0.28, 1.3]], 10), m.body, { r: RX }));
  g.add(M(sph(0.18, 12, 8), m.glass, { p: [0, 0.2, -0.9], s: [0.8, 0.7, 2.4] }));
  g.add(M(shapeGeo("eIntW", mirrorPts([[0.25, -0.2], [1.5, 0.45], [1.6, 0.25], [0.3, -0.9]]), 0.04, 0.015), m.body, { r: RXn, p: [0, 0, 0.4] }));
  for (const s of [-1, 1]) {
    const c = M(shapeGeo("eIntC", [[0, 0.2], [0.6, -0.1], [0, -0.2]], 0.03, 0.01), m.body, { r: RXn, p: [s * 0.25, 0.06, -1.2] });
    if (s < 0) c.scale.x = -1; g.add(c);
    g.add(M(box(1.1, 0.02, 0.05), m.line, { p: [s * 0.9, 0.03, 0.3], r: [0, s * 0.5, 0], cast: false }));
  }
  g.add(M(shapeGeo("eIntF", [[0, 0], [0.8, 0], [0.95, 0.9], [0.6, 0.9]], 0.04, 0.015), m.dark, { p: [0, 0.25, 0.6], r: [0, -Math.PI / 2, 0] }));
  g.add(M(cyl(0.26, 0.28, 0.6, 12), m.dark, { r: RX, p: [0, 0, 1.45] }));
  g.add(M(cone(0.22, 0.9, 12), m.eng, { r: RX, p: [0, 0, 2.1], cast: false }));
  return wrapEnemy(g, 1.1);
}

// 4 重锤 · 四发螺旋桨飞翼轰炸机
export function enemyBomber(pal = 0x4a5a3a) {
  const m = eset(pal, 0xff8a3a); const g = new THREE.Group(); const spin = [];
  g.add(M(shapeGeo("eBombW", mirrorPts([[0, 1.6], [1.2, 0.9], [4.2, -0.6], [4.1, -1.0], [3.0, -0.8], [2.2, -1.3], [1.2, -0.8], [0.4, -1.2]]), 0.22, 0.1), m.body, { r: RXn, p: [0, 0, 0] }));
  g.add(M(sph(1.0, 24, 14), m.body, { p: [0, 0.1, -0.3], s: [1.1, 0.42, 2.0] }));
  g.add(M(sph(0.4, 16, 10), m.glass, { p: [0, 0.32, -1.3], s: [1.2, 0.55, 1.1] }));
  g.add(M(box(1.2, 0.1, 1.4), m.panel, { p: [0, -0.3, 0.1] }));
  for (const s of [-1, 1]) {
    for (const x of [1.4, 2.6]) {
      const zz = -0.2 + (x - 1.4) * 0.45;
      g.add(M(cyl(0.22, 0.26, 1.2, 14), m.dark, { r: RX, p: [s * x, -0.05, zz] }));
      g.add(M(cone(0.18, 0.3, 12), m.metal, { r: RXn, p: [s * x, -0.05, zz - 0.72] }));
      const pr = rotor(0.7, 4, m.dark);
      pr.rotation.x = Math.PI / 2;
      pr.position.set(s * x, -0.05, zz - 0.8);
      g.add(pr); spin.push({ o: pr, ax: "y", v: 26 });
      g.add(M(sph(0.08, 8, 6), m.hot, { p: [s * x, -0.05, zz + 0.62], cast: false }));
    }
    g.add(M(box(2.8, 0.03, 0.08), m.line, { p: [s * 2.2, 0.13, -0.2], r: [0, -s * 0.46, 0], cast: false }));
    g.add(M(box(0.08, 0.5, 0.6), m.dark, { p: [s * 3.9, 0.25, -0.5] }));
  }
  const outer = wrapEnemy(g, 3.0, { spin });
  hpBar(outer, 3.2, 1.6);
  return outer;
}

// 5 蜻蜓 · 武装直升机（悬停扫射）
export function enemyHeli(pal = 0x4a5a48) {
  const m = eset(pal, 0xffb03a); const g = new THREE.Group(); const spin = [];
  g.add(M(lathe("eHeli", [[0, -1.6], [0.3, -1.4], [0.5, -0.8], [0.55, 0.2], [0.45, 0.9], [0.18, 1.4]], 16), m.body, { r: RX, s: [0.85, 1.1, 1] }));
  g.add(M(sph(0.34, 14, 10), m.glass, { p: [0, 0.25, -1.0], s: [0.85, 0.75, 1.5] }));
  g.add(M(sph(0.3, 14, 10), m.glass, { p: [0, 0.4, -0.45], s: [0.85, 0.75, 1.3] }));
  g.add(M(cyl(0.12, 0.2, 2.6, 10), m.body, { r: RX, p: [0, 0.2, 2.3] }));
  g.add(M(shapeGeo("eHeliF", [[0, 0], [0.6, 0], [0.75, 0.9], [0.4, 0.9]], 0.05, 0.02), m.body, { p: [0, 0.25, 3.3], r: [0, -Math.PI / 2, 0] }));
  g.add(M(box(1.2, 0.05, 0.3), m.body, { p: [0, 0.3, 3.3] }));
  g.add(M(cyl(0.18, 0.22, 0.6, 10), m.dark, { p: [0, 0.75, 0] }));
  g.add(M(cyl(0.05, 0.05, 0.9, 6), m.metal, { r: RX, p: [0, -0.4, -1.6] }));
  for (const s of [-1, 1]) {
    g.add(M(box(1.3, 0.08, 0.4), m.dark, { p: [s * 0.9, -0.05, 0.1] }));
    g.add(M(cyl(0.16, 0.16, 0.9, 10), m.metal, { r: RX, p: [s * 1.45, -0.2, 0.05] }));
    g.add(M(cyl(0.12, 0.12, 0.02, 10), m.hot, { r: RX, p: [s * 1.45, -0.2, -0.41], cast: false }));
    g.add(M(cyl(0.2, 0.22, 0.6, 10), m.dark, { r: RX, p: [s * 0.45, 0.55, 0.4] }));
  }
  g.add(M(box(0.05, 0.02, 1.6), m.line, { p: [0, 0.56, -0.2], cast: false }));
  const main = rotor(2.6, 4, m.dark, m.metal); main.position.set(0, 1.05, 0);
  g.add(main); spin.push({ o: main, ax: "y", v: 16 });
  const tail = rotor(0.5, 2, m.dark); tail.rotation.z = Math.PI / 2; tail.position.set(0.2, 0.55, 3.55);
  g.add(tail); spin.push({ o: tail, ax: "y", v: 30 });
  const outer = wrapEnemy(g, 1.8, { spin });
  hpBar(outer, 2.4, 2.0);
  return outer;
}

// 6 堡垒 · 四涵道重型炮艇
export function enemyGunship(pal = 0x1f8a70) {
  const m = eset(pal, 0xffaa44); const g = new THREE.Group(); const spin = [];
  g.add(M(box(2.0, 0.9, 3.8), m.body, { p: [0, 0, 0.1] }));
  g.add(M(box(1.6, 0.5, 1.4), m.body, { p: [0, 0.1, -2.4], r: [0.25, 0, 0] }));
  g.add(M(box(1.2, 0.3, 0.5), m.glass, { p: [0, 0.35, -2.0] }));
  g.add(M(box(2.4, 0.18, 3.0), m.dark, { p: [0, 0.52, 0.2] }));
  for (const z of [-0.8, 0.2, 1.2]) g.add(M(box(2.05, 0.02, 0.04), m.panel, { p: [0, 0.46, z] }));
  // turret
  const tur = new THREE.Group(); tur.position.set(0, 0.85, -0.4);
  tur.add(M(cyl(0.45, 0.55, 0.35, 14), m.dark));
  for (const x of [-0.14, 0.14]) tur.add(M(cyl(0.06, 0.06, 1.3, 8), m.metal, { r: RX, p: [x, 0.05, -0.7] }));
  g.add(tur);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 1.8, z = sz * 1.3 + 0.2;
    g.add(M(tor(0.62, 0.12, 10, 28), m.dark, { p: [x, 0, z], r: RX }));
    g.add(M(box(0.9, 0.12, 0.2), m.body, { p: [sx * 1.15, 0, z] }));
    const f = rotor(0.55, 5, m.metal); f.position.set(x, 0, z);
    g.add(f); spin.push({ o: f, ax: "y", v: 22 });
    g.add(M(geo("gsGlow", () => new THREE.CircleGeometry(0.5, 20)), m.eng, { p: [x, -0.12, z], r: RX, cast: false }));
  }
  g.add(M(box(0.06, 0.04, 3.4), m.line, { p: [0.95, 0.2, 0.1], cast: false }));
  g.add(M(box(0.06, 0.04, 3.4), m.line, { p: [-0.95, 0.2, 0.1], cast: false }));
  const outer = wrapEnemy(g, 2.4, { spin });
  hpBar(outer, 2.6, 1.7);
  return outer;
}

// 7 蜂群 · 四旋翼无人机
export function enemyDrone(pal = 0x8aa0b8) {
  const m = eset(pal, 0x66ffcc); const g = new THREE.Group(); const spin = [];
  g.add(M(sph(0.32, 14, 10), m.body, { s: [1, 0.55, 1.2] }));
  g.add(M(sph(0.12, 10, 8), m.hot, { p: [0, 0, -0.34], cast: false }));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
    const arm = M(box(0.9, 0.05, 0.08), m.dark, { p: [x / 2, 0, z / 2] }); arm.rotation.y = -a; g.add(arm);
    g.add(M(cyl(0.07, 0.07, 0.12, 8), m.metal, { p: [x, 0.05, z] }));
    const r = rotor(0.28, 2, m.dark); r.position.set(x, 0.12, z);
    g.add(r); spin.push({ o: r, ax: "y", v: 40 + i * 3 });
  }
  g.add(M(tor(0.34, 0.02, 6, 20), m.line, { r: RX, cast: false }));
  return wrapEnemy(g, 0.62, { spin });
}

// 8 怒涛 · 导弹驱逐舰（海面单位，原点为舰桥防空炮位）
export function enemyShip(pal = 0x5a6670) {
  const m = eset(pal, 0xff6a3a); const g = new THREE.Group();
  const hull = emats("shipHull", () => stdM(0x4a525c, { metalness: 0.5, roughness: 0.55 }));
  const deck = emats("shipDeck", () => stdM(0x6a6a62, { metalness: 0.2, roughness: 0.8 }));
  const red = emats("shipRed", () => stdM(0x6a1e1a, { metalness: 0.2, roughness: 0.7 }));
  const Y = -11.2; // 甲板高度（相对原点）
  const hs = new THREE.Shape();
  hs.moveTo(0, -12); hs.quadraticCurveTo(2.6, -6, 2.4, 2); hs.lineTo(2.2, 10); hs.lineTo(-2.2, 10); hs.lineTo(-2.4, 2); hs.quadraticCurveTo(-2.6, -6, 0, -12);
  const hg = geo("shipHullG", () => { const e = new THREE.ExtrudeGeometry(hs, { depth: 2.4, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 1 }); e.computeVertexNormals(); return e; });
  g.add(M(hg, hull, { r: [Math.PI / 2, 0, 0], p: [0, Y, 0] }));
  g.add(M(hg, red, { r: [Math.PI / 2, 0, 0], p: [0, Y - 2.0, 0], s: [0.98, 0.98, 0.25] }));
  g.add(M(box(4.2, 0.1, 19), deck, { p: [0, Y + 0.02, 0.6] }));
  // superstructure stacks
  g.add(M(box(3.2, 2.2, 5), hull, { p: [0, Y + 1.1, 1.5] }));
  g.add(M(box(2.6, 1.8, 3), hull, { p: [0, Y + 3.0, 0.8] }));
  g.add(M(box(2.4, 0.5, 0.2), m.glass, { p: [0, Y + 3.4, -0.72] }));
  g.add(M(box(1.6, 2.6, 1.6), hull, { p: [0, Y + 5.2, 0.8] }));
  g.add(M(cyl(0.12, 0.16, 5.5, 8), m.metal, { p: [0, Y + 8.6, 1.2] }));
  g.add(M(box(2.2, 0.12, 0.12), m.metal, { p: [0, Y + 9.6, 1.2] }));
  const radar = M(box(1.6, 0.5, 0.08), m.dark, { p: [0, Y + 10.6, 1.2] }); g.add(radar);
  g.add(M(cyl(0.7, 0.9, 2.4, 12), m.dark, { p: [0, Y + 1.8, 5.4] }));
  g.add(M(cyl(0.72, 0.72, 0.25, 12), red, { p: [0, Y + 3.0, 5.4] }));
  // forward gun + VLS
  g.add(M(cyl(0.9, 1.0, 0.7, 14), hull, { p: [0, Y + 0.4, -6.5] }));
  g.add(M(cyl(0.12, 0.12, 2.4, 8), m.metal, { r: RX, p: [0, Y + 0.6, -7.8] }));
  for (let i = 0; i < 8; i++) g.add(M(box(0.5, 0.06, 0.5), m.panel, { p: [(i % 4 - 1.5) * 0.6, Y + 0.08, -3.6 + Math.floor(i / 4) * 0.6] }));
  for (const s of [-1, 1]) g.add(M(box(0.04, 0.04, 16), m.line, { p: [s * 2.25, Y - 0.2, 0.8], cast: false }));
  // 舰桥防空炮塔（受击点）
  // 高耸的舰桥塔（逐级收窄），顶端为防空炮塔
  const th = Math.abs(Y + 6.4);
  g.add(M(box(2.0, th * 0.5, 2.6), hull, { p: [0, Y + 6.4 + th * 0.25, 0.8] }));
  g.add(M(box(1.5, th * 0.52, 2.0), hull, { p: [0, Y + 6.4 + th * 0.74, 0.8] }));
  g.add(M(box(2.06, 0.22, 2.66), m.glass, { p: [0, Y + 6.4 + th * 0.4, 0.8] }));
  g.add(M(box(1.56, 0.2, 2.06), m.glass, { p: [0, Y + 6.4 + th * 0.85, 0.8] }));
  g.add(M(box(2.6, 0.08, 0.5), m.metal, { p: [0, Y + 6.4 + th * 0.62, 0.8] }));
  g.add(M(cyl(0.95, 1.05, 0.25, 14), hull, { p: [0, -0.55, 0.8] }));
  const gun = new THREE.Group(); gun.position.set(0, 0, 0.8);
  gun.add(M(sph(0.75, 16, 10), hull, { s: [1, 0.7, 1] }));
  for (const x of [-0.22, 0.22]) gun.add(M(cyl(0.08, 0.08, 1.6, 8), m.metal, { r: RX, p: [x, 0.1, 0.9] }));
  gun.add(M(sph(0.16, 10, 8), m.hot, { p: [0, 0.45, 0], cast: false }));
  g.add(gun);
  // 尾迹
  const wake = M(geo("wake", () => new THREE.PlaneGeometry(5, 16)), emats("wakeM", () => new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.35, depthWrite: false })), { r: RXn, p: [0, Y - 1.6, 17], cast: false });
  g.add(wake);
  const outer = new THREE.Group(); outer.add(g);
  outer.userData = { radius: 2.4, gun, ground: true };
  hpBar(outer, 3.0, 1.6);
  return outer;
}

// 9 熔岩炮台（立于岩柱顶端）
export function enemyLavaTurret() {
  const m = eset(0x3a2620, 0xff5a1a); const g = new THREE.Group();
  const rock = emats("lavaRock", () => stdM(0x2a1c18, { metalness: 0.15, roughness: 0.9, flatShading: true }));
  const vein = emats("lavaVein", () => emitM(0xff4a10, 1.3));
  for (let i = 0; i < 5; i++) {
    const r = 1.6 + i * 0.5;
    const d = M(geo("lrk" + i, () => new THREE.DodecahedronGeometry(r, 0)), rock, { p: [Math.sin(i * 2) * 0.4, -2 - i * 3.2, Math.cos(i) * 0.3], s: [1, 1.3, 1] });
    d.rotation.set(i, i * 0.7, 0); g.add(d);
    g.add(M(box(0.18, 3.0, 0.18), vein, { p: [Math.cos(i * 1.7) * r * 0.85, -2 - i * 3.2, Math.sin(i * 1.7) * r * 0.85], r: [0.2, 0, 0.3], cast: false }));
  }
  const gun = new THREE.Group();
  gun.add(M(cyl(0.9, 1.2, 0.8, 10), m.dark, { p: [0, -0.3, 0] }));
  gun.add(M(sph(0.75, 14, 10), rock, { p: [0, 0.2, 0] }));
  gun.add(M(cyl(0.22, 0.3, 1.8, 10), m.dark, { r: RX, p: [0, 0.3, 1.0] }));
  gun.add(M(cyl(0.16, 0.16, 0.05, 10), vein, { r: RX, p: [0, 0.3, 1.92], cast: false }));
  gun.add(M(tor(0.8, 0.07, 6, 24), vein, { r: RX, p: [0, -0.1, 0], cast: false }));
  g.add(gun);
  g.userData = { radius: 1.3, gun, ground: true };
  return g;
}

// 10 炎翼 · 熔岩飞兽（扇动翅膀）
export function enemyWyrm() {
  const rock = emats("wyrmRock", () => stdM(0x241612, { metalness: 0.2, roughness: 0.85, flatShading: true }));
  const vein = emats("wyrmVein", () => emitM(0xff5a1a, 1.4));
  const wingM = emats("wyrmWing", () => stdM(0x3a1a12, { metalness: 0.1, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x5a1000, emissiveIntensity: 0.35 }));
  const g = new THREE.Group();
  g.add(M(geo("wyB", () => new THREE.IcosahedronGeometry(0.8, 0)), rock, { s: [0.9, 0.7, 1.6] }));
  g.add(M(geo("wyH", () => new THREE.IcosahedronGeometry(0.5, 0)), rock, { p: [0, 0.15, -1.3], s: [0.8, 0.7, 1.2] }));
  for (const s of [-1, 1]) g.add(M(sph(0.09, 8, 6), vein, { p: [s * 0.2, 0.3, -1.75], cast: false }));
  g.add(M(cone(0.12, 0.7, 6), rock, { r: [-0.6, 0, 0], p: [0.25, 0.55, -1.2] }));
  g.add(M(cone(0.12, 0.7, 6), rock, { r: [-0.6, 0, 0], p: [-0.25, 0.55, -1.2] }));
  for (let i = 0; i < 4; i++) g.add(M(geo("wyT" + i, () => new THREE.IcosahedronGeometry(0.35 - i * 0.06, 0)), rock, { p: [0, 0, 1.1 + i * 0.5] }));
  g.add(M(box(0.08, 0.06, 2.6), vein, { p: [0, 0.48, 0.2], cast: false }));
  g.add(M(box(0.6, 0.05, 0.08), vein, { p: [0, 0.3, -0.4], cast: false }));
  const flap = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * 0.5, 0.25, -0.2);
    const w = M(shapeGeo("wyW", [[0, 0.5], [1.2, 0.8], [2.6, 0.3], [2.2, -0.3], [1.6, -0.1], [1.2, -0.6], [0.6, -0.3], [0, -0.4]], 0.03, 0.01), wingM, { r: RXn });
    if (s < 0) w.scale.x = -1;
    piv.add(w);
    piv.add(M(box(2.4, 0.06, 0.06), vein, { p: [s * 1.2, 0.03, -0.45], r: [0, -s * 0.1, 0], cast: false }));
    g.add(piv); flap.push({ o: piv, s });
  }
  return wrapEnemy(g, 1.4, { flap });
}

// 11 星蝠 · X 翼太空战机
export function enemyStarBat(pal = 0x3a4060) {
  const m = eset(pal, 0xffb030); const g = new THREE.Group();
  g.add(M(lathe("eSB", [[0, -2.2], [0.1, -1.9], [0.26, -1.0], [0.34, 0.2], [0.34, 1.2], [0.26, 1.5]], 8), m.body, { r: RX }));
  g.add(M(sph(0.2, 12, 8), m.glass, { p: [0, 0.22, -0.4], s: [0.8, 0.7, 1.8] }));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(0, 0, 0.7); piv.rotation.z = sx * sy * 0.32 * (sx > 0 ? 1 : 1) + (sy > 0 ? 0 : 0);
    const w = M(box(2.2, 0.05, 0.8), m.body, { p: [sx * 1.25, 0, 0] });
    piv.add(w);
    piv.add(M(box(2.0, 0.03, 0.06), m.line, { p: [sx * 1.25, 0.03, -0.38], cast: false }));
    piv.add(M(cyl(0.14, 0.16, 1.0, 10), m.dark, { r: RX, p: [sx * 0.75, sy * 0.12, 0.2] }));
    piv.add(M(cone(0.12, 0.6, 10), m.eng, { r: RX, p: [sx * 0.75, sy * 0.12, 0.95], cast: false }));
    piv.add(M(cyl(0.04, 0.04, 1.4, 6), m.metal, { r: RX, p: [sx * 2.3, 0, -0.6] }));
    piv.rotation.z = sy * sx * 0.3;
    g.add(piv);
  }
  return wrapEnemy(g, 1.5);
}

// 12 飞碟 · 外星侦察碟（灯环旋转）
export function enemySaucer(pal = 0xb8c4d4) {
  const m = eset(pal, 0x66aaff); const g = new THREE.Group(); const spin = [];
  g.add(M(lathe("eSau", [[0.0, -0.35], [0.9, -0.3], [1.55, -0.08], [1.6, 0.0], [1.2, 0.16], [0.6, 0.3], [0.0, 0.32]], 32), m.body, {}));
  g.add(M(sph(0.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m.glass, { p: [0, 0.28, 0], s: [1, 0.75, 1] }));
  g.add(M(sph(0.25, 12, 8), m.hot, { p: [0, -0.35, 0], s: [1, 0.4, 1], cast: false }));
  const ring = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ring.add(M(sph(0.08, 8, 6), m.line, { p: [Math.cos(a) * 1.45, -0.02, Math.sin(a) * 1.45], cast: false }));
  }
  g.add(ring); spin.push({ o: ring, ax: "y", v: 1.6 });
  g.add(M(tor(1.2, 0.03, 6, 40), m.panel, { r: RX, p: [0, 0.12, 0] }));
  g.add(M(tor(0.8, 0.02, 6, 40), m.panel, { r: RX, p: [0, 0.26, 0] }));
  return wrapEnemy(g, 1.6, { spin });
}

// 13 哨塔 · 母舰船体双管炮塔（立于塔柱）
export function enemyHullTurret() {
  const m = eset(0x3a4250, 0xff9a2a); const g = new THREE.Group();
  g.add(M(cyl(0.7, 1.4, 8.5, 8), m.dark, { p: [0, -4.8, 0] }));
  for (let i = 0; i < 4; i++) g.add(M(tor(0.85 + i * 0.12, 0.06, 6, 16), m.metal, { r: RX, p: [0, -2 - i * 2, 0] }));
  g.add(M(box(0.12, 7, 0.12), m.line, { p: [0.9, -5, 0], r: [0, 0, 0.08], cast: false }));
  const gun = new THREE.Group();
  gun.add(M(cyl(1.0, 1.1, 0.5, 12), m.body, { p: [0, -0.2, 0] }));
  gun.add(M(sph(0.75, 16, 10), m.body, { p: [0, 0.2, 0], s: [1, 0.7, 1.1] }));
  for (const x of [-0.25, 0.25]) gun.add(M(cyl(0.09, 0.11, 1.6, 8), m.metal, { r: RX, p: [x, 0.25, 0.9] }));
  gun.add(M(sph(0.16, 10, 8), m.hot, { p: [0, 0.55, 0.3], cast: false }));
  g.add(gun);
  g.userData = { radius: 1.2, gun, ground: true };
  return g;
}

// 14 虚空鳐 · 外星生物战机（滑翔、翼缘发光）
export function enemyVoidRay(pal = 0x2a3040) {
  const m = eset(pal, 0x4ad8ff); const g = new THREE.Group();
  g.add(M(sph(0.8, 20, 12), m.body, { s: [0.9, 0.35, 1.5] }));
  g.add(M(sph(0.22, 12, 8), m.hot, { p: [0, 0.2, -0.6], cast: false }));
  const flap = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * 0.5, 0, 0);
    const w = M(shapeGeo("vrW", [[0, 1.0], [1.4, 0.3], [2.6, -0.4], [1.2, -0.6], [0, -0.9]], 0.06, 0.03), m.body, { r: RXn });
    if (s < 0) w.scale.x = -1;
    piv.add(w);
    piv.add(M(box(2.6, 0.04, 0.05), m.line, { p: [s * 1.3, 0.05, 0.25], r: [0, s * 0.44, 0], cast: false }));
    g.add(piv); flap.push({ o: piv, s, amp: 0.22, f: 2.2 });
  }
  g.add(M(cyl(0.04, 0.1, 2.8, 6), m.body, { r: RX, p: [0, 0, 2.0] }));
  g.add(M(sph(0.08, 8, 6), m.line, { p: [0, 0, 3.4], cast: false }));
  return wrapEnemy(g, 1.6, { flap });
}

/* =====================================================================
 * 首领细节增强：在原模型上叠加面板线、灯带、炮塔、天线等
 * ===================================================================== */
export function enrichBoss(level, g) {
  const lineC = [0, 0x66ddff, 0x44e0ff, 0xff6a20, 0xaa66ff, 0x44ffee][level];
  const line = emitM(lineC, 1.1);
  const dark = stdM(0x1a1e26, { metalness: 0.85, roughness: 0.3 });
  const metal = stdM(0x8a94a4, { metalness: 0.9, roughness: 0.25 });
  const add = (geom, mat, o) => g.add(M(geom, mat, o));
  if (level === 1) {
    for (let z = -12; z <= 12; z += 3) add(box(14.1, 0.04, 0.06), dark, { p: [0, 0.81, z] });
    for (const s of [-1, 1]) {
      add(box(0.12, 0.08, 26), line, { p: [s * 7.05, 0.2, 0], cast: false });
      for (let z = -10; z <= 10; z += 5) {
        const t = new THREE.Group(); t.position.set(s * 6.2, 1.0, z);
        t.add(M(cyl(0.45, 0.55, 0.4, 12), dark));
        for (const x of [-0.12, 0.12]) t.add(M(cyl(0.06, 0.06, 1.2, 8), metal, { r: RX, p: [x, 0.15, -0.6] }));
        g.add(t);
      }
    }
    for (let i = 0; i < 6; i++) add(box(0.7, 0.05, 2.2), stdM(0xd8d8d0, { roughness: 0.6 }), { p: [-2 + (i % 2) * 1.2, 0.98, -9 + Math.floor(i / 2) * 3.2] });
    add(cyl(0.05, 0.05, 3, 6), metal, { p: [3.2, 6.8, 6] });
    add(box(1.4, 0.4, 0.06), dark, { p: [3.2, 7.6, 6] });
  } else if (level === 2) {
    for (let i = 0; i < 9; i++) add(cone(0.35, 1.6, 6), dark, { p: [0, 1.6, -7 + i * 1.8], r: [-0.4, 0, 0] });
    for (const s of [-1, 1]) {
      add(box(9, 0.06, 0.1), line, { p: [s * 6.5, 0.45, 1.2], cast: false });
      for (let i = 0; i < 4; i++) add(sph(0.35, 10, 8), line, { p: [s * (3 + i * 2.2), -0.2, 2.4], cast: false });
      add(cyl(0.5, 0.7, 2.4, 12), dark, { r: RX, p: [s * 9.5, 0.2, 2.2] });
    }
  } else if (level === 3) {
    const vein = emitM(0xff4a10, 1.4);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      add(box(0.18, 0.18, 4 + (i % 3)), vein, { p: [Math.cos(a) * 6.5, Math.sin(i) * 2, Math.sin(a) * 8], r: [0.3, a, 0.4], cast: false });
    }
    for (const s of [-1, 1]) {
      add(geo("bvHorn", () => new THREE.ConeGeometry(1.0, 6, 6)), dark, { p: [s * 5, 6, -2], r: [-0.4, 0, s * -0.5] });
      add(sph(0.6, 10, 8), vein, { p: [s * 2.2, 3.4, -7.5], cast: false });
    }
  } else if (level === 4) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      add(box(0.3, 0.9, 1.2), metal, { p: [Math.cos(a) * 7.8, 0, Math.sin(a) * 7.8], r: [0, -a, 0] });
      add(sph(0.16, 8, 6), line, { p: [Math.cos(a) * 8.4, 0.3, Math.sin(a) * 8.4], cast: false });
    }
    for (const s of [-1, 1]) add(cyl(0.12, 0.12, 6, 8), metal, { p: [s * 2, 3.5, 0] });
    add(sph(1.6, 20, 12), stdM(0x2a3040, { metalness: 0.9, roughness: 0.2 }), { p: [0, -1.6, 0], s: [1.6, 0.6, 1.6] });
  } else {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      add(box(0.2, 0.2, 2.2), line, { p: [Math.cos(a) * 9.2, -3.2, Math.sin(a) * 9.2], r: [0, -a, 0], cast: false });
      add(box(0.8, 1.4, 0.8), dark, { p: [Math.cos(a) * 8.2, -2.6, Math.sin(a) * 8.2] });
    }
    add(tor(9.5, 0.25, 8, 64), metal, { r: RX, p: [0, -3.3, 0] });
  }
  return g;
}

/* ---------------- 合批：把静态零件按材质合并，大幅减少 draw call ---------------- */
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
export function compactModel(root, min = 4) {
  const keep = new Set();
  const ud = root.userData || {};
  for (const s of ud.spin || []) keep.add(s.o);
  for (const f of ud.flap || []) keep.add(f.o);
  if (ud.gun) keep.add(ud.gun);
  if (ud.hpBar) keep.add(ud.hpBar);
  root.traverse((o) => { if (o !== root && (o.name || o.isLight || o.isSprite || o.isPoints || o.isLine || o.isInstancedMesh || o.userData.keep)) keep.add(o); });
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const buckets = new Map();
  const victims = [];
  const walk = (o) => {
    for (const c of o.children) {
      if (keep.has(c)) continue;
      if (c.isMesh && !c.isSkinnedMesh && !Array.isArray(c.material) && c.geometry?.attributes?.normal && c.visible && c.children.length === 0) {
        victims.push(c);
      }
      walk(c);
    }
  };
  walk(root);
  for (const k of keep) if (!k.isMesh && !k.isLight && k.children?.length > 1 && k !== ud.hpBar) compactModel(k, 2);
  _inv.copy(root.matrixWorld).invert(); // 递归会覆盖共享的 _inv，这里恢复
  if (victims.length < min) return root;
  for (const m of victims) {
    _rel.multiplyMatrices(_inv, m.matrixWorld);
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(_rel);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (_rel.determinant() < 0) {
      for (const k of ["position", "normal", "uv"]) {
        const a = g.attributes[k], n = a.itemSize, arr = a.array;
        for (let t = 0; t + 2 < a.count; t += 3) for (let j = 0; j < n; j++) { const x = arr[(t + 1) * n + j]; arr[(t + 1) * n + j] = arr[(t + 2) * n + j]; arr[(t + 2) * n + j] = x; }
      }
    }
    const key = m.material;
    if (!buckets.has(key)) buckets.set(key, { list: [], cast: false, recv: false, order: m.renderOrder });
    const b = buckets.get(key);
    b.list.push(g); b.cast ||= m.castShadow; b.recv ||= m.receiveShadow;
  }
  for (const m of victims) {
    m.parent.remove(m);
  }
  for (const [mat, b] of buckets) {
    let n = 0;
    for (const g of b.list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of b.list) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      uv.set(g.attributes.uv.array, o * 2);
      o += g.attributes.position.count;
      g.dispose();
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    if (mat.userData && mat.userData.planar) {
      // 俯视平面投影 UV：面板线 / 迷彩 / 机徽在机身与机翼上连续
      const sp = mat.userData.planar;
      for (let i = 0; i < n; i++) { uv[i * 2] = pos[i * 3] / sp + 0.5; uv[i * 2 + 1] = 0.5 + pos[i * 3 + 2] / sp; }
    }
    bg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    bg.computeBoundingSphere();
    const mesh = new THREE.Mesh(bg, mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.renderOrder = b.order;
    root.add(mesh);
  }
  // 清理空分组
  const empties = [];
  root.traverse((o) => { if (o !== root && o.isGroup && !keep.has(o) && o.children.length === 0) empties.push(o); });
  for (const e of empties) e.parent?.remove(e);
  return root;
}

/* 补给运输机：慢速飞过，被击落后掉落补给箱（必掉 2 个道具） */
export function enemySupply() {
  const m = eset(0x6a7058, 0xffc23a); const g = new THREE.Group(); const spin = [];
  const crateM = emats("supplyCrate", () => stdM(0xc8a060, { metalness: 0.15, roughness: 0.7 }));
  const crateB = emats("supplyBand", () => stdM(0x3a2e1a, { metalness: 0.5, roughness: 0.5 }));
  const FUSE = [[0, -2.2], [0.35, -2.0], [0.6, -1.4], [0.72, -0.4], [0.72, 1.2], [0.5, 2.0], [0.2, 2.5], [0, 2.6]];
  g.add(M(lathe("supF", FUSE, 20), m.body, { r: RX, s: [1.1, 1, 0.9] }));
  g.add(M(box(5.6, 0.12, 0.9), m.body, { p: [0, 0.45, 0.1] }));
  g.add(M(box(2.2, 0.08, 0.6), m.body, { p: [0, 0.3, 2.3] }));
  g.add(M(box(0.08, 0.9, 0.7), m.body, { p: [0, 0.8, 2.3] }));
  for (const s of [-1, 1]) {
    g.add(M(cyl(0.28, 0.28, 1.0, 14), m.dark, { r: RX, p: [s * 1.7, 0.35, -0.2] }));
    const r = rotor(0.75, 3, m.dark); r.rotation.x = Math.PI / 2; r.position.set(s * 1.7, 0.35, -0.75);
    g.add(r); spin.push({ o: r, ax: "y", v: 30 });
    g.add(M(sph(0.07, 8, 6), m.hot, { p: [s * 2.8, 0.5, 0.1], cast: false }));
  }
  // 吊挂补给箱
  const crate = new THREE.Group(); crate.position.set(0, -1.25, 0.2);
  crate.add(M(box(1.3, 0.9, 1.3), crateM));
  for (const y of [-0.3, 0.3]) crate.add(M(box(1.34, 0.1, 1.34), crateB, { p: [0, y, 0] }));
  crate.add(M(box(0.5, 0.5, 0.02), emats("supplyMark", () => emitM(0xffc23a, 0.6)), { p: [0, 0, 0.67], cast: false }));
  g.add(crate);
  for (const s of [-1, 1]) g.add(M(cyl(0.015, 0.015, 0.9, 4), m.metal, { p: [s * 0.5, -0.55, 0.2] }));
  return wrapEnemy(g, 1.9, { spin });
}
