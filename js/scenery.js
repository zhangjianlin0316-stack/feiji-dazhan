import * as THREE from "three";

/* =====================================================================
 * 苍穹征途 · 关卡布景（v3）
 * 每关多层地标 + 关卡中段「大场面」。所有布景挂在 world.group 上，
 * world.group 以较慢速度随镜头前移（近景视差减速，缓解晃眼）。
 * ===================================================================== */

const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const side = (a, b) => (Math.random() < 0.5 ? -1 : 1) * rand(a, b);
const RX = [Math.PI / 2, 0, 0];

/* ---------- 几何合并器：同材质合成一个 draw call ---------- */
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
export class Merger {
  constructor() { this.parts = new Map(); }
  add(geom, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    _p.set(p[0], p[1], p[2]);
    _s.set(typeof s === "number" ? s : s[0], typeof s === "number" ? s : s[1], typeof s === "number" ? s : s[2]);
    _m4.compose(_p, _q, _s);
    return this.addM(geom, mat, _m4);
  }
  addM(geom, mat, matrix) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.applyMatrix4(matrix);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  build({ cast = false, receive = true } = {}) {
    const grp = new THREE.Group();
    for (const [mat, list] of this.parts) {
      let n = 0;
      for (const g of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      let o = 0;
      for (const g of list) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count;
        g.dispose();
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      bg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      bg.computeBoundingSphere();
      const m = new THREE.Mesh(bg, mat);
      m.castShadow = cast; m.receiveShadow = receive;
      grp.add(m);
    }
    this.parts.clear();
    return grp;
  }
}

/* ---------- 共享几何 ---------- */
const GC = new Map();
const G = (k, f) => { if (!GC.has(k)) GC.set(k, f()); return GC.get(k); };
const BOX = G("box", () => new THREE.BoxGeometry(1, 1, 1));
const CYL = G("cyl", () => new THREE.CylinderGeometry(1, 1, 1, 12));
const CYL6 = G("cyl6", () => new THREE.CylinderGeometry(1, 1, 1, 6));
const CONE = G("cone", () => new THREE.ConeGeometry(1, 1, 10));
const CONE4 = G("cone4", () => new THREE.ConeGeometry(1, 1, 4));
const CONE6 = G("cone6", () => new THREE.ConeGeometry(1, 1, 6));
const SPH = G("sph", () => new THREE.SphereGeometry(1, 16, 12));
const SPHLO = G("sphlo", () => new THREE.SphereGeometry(1, 10, 7));
const ICO = G("ico", () => new THREE.IcosahedronGeometry(1, 1));
const DODE = G("dode", () => new THREE.DodecahedronGeometry(1, 0));
const PLANE = G("plane", () => new THREE.PlaneGeometry(1, 1));

function jagged(geom, amt, seed = Math.random() * 100) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const p = g.attributes.position;
  const key = new Map();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    if (!key.has(k)) {
      const n = Math.sin(x * 12.9 + seed) * Math.cos(z * 7.3 + seed * 1.7) * 0.5 + Math.sin(y * 5.1 + seed * 0.3) * 0.5;
      key.set(k, 1 + n * amt);
    }
    const f = key.get(k);
    p.setXYZ(i, x * f, y * (1 + (f - 1) * 0.5), z * f);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- 画布贴图 ---------- */
function ctex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}
const TEX = {};
function softTex() {
  return TEX.soft || (TEX.soft = ctex(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }));
}
function puffTex() {
  return TEX.puff || (TEX.puff = ctex(256, 256, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = w / 2 + (Math.random() - 0.5) * w * 0.5, y = h / 2 + (Math.random() - 0.5) * h * 0.32;
      const r = w * (0.12 + Math.random() * 0.16);
      const gr = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(0.6, "rgba(245,240,240,.45)"); gr.addColorStop(1, "rgba(230,230,240,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }));
}
function windowsTex(lit = 0.35, base = "#2a3240", glow = "255,214,150") {
  return ctex(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 4; y += 10) for (let x = 6; x < w - 4; x += 10) {
      const on = Math.random() < lit;
      g.fillStyle = on ? `rgba(${glow},${0.55 + Math.random() * 0.4})` : `rgba(20,26,36,${0.6 + Math.random() * 0.3})`;
      g.fillRect(x, y, 6, 6);
    }
  });
}
function leafTex() {
  return TEX.leaf || (TEX.leaf = ctex(128, 64, (g, w, h) => {
    g.strokeStyle = "#2e6a2a"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h / 2); g.quadraticCurveTo(w / 2, h * 0.3, w, h / 2); g.stroke();
    for (let i = 4; i < w - 6; i += 5) {
      const t = i / w; const len = Math.sin(t * Math.PI) * h * 0.45;
      g.strokeStyle = `rgb(${40 + i % 20},${110 + (i * 3) % 40},${40})`; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(i, h / 2 - 2); g.lineTo(i + 6, h / 2 - len); g.stroke();
      g.beginPath(); g.moveTo(i, h / 2 + 2); g.lineTo(i + 6, h / 2 + len); g.stroke();
    }
  }));
}
function nebulaTex(c1, c2, seed = 1) {
  return ctex(256, 256, (g, w, h) => {
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.pow(Math.random(), 0.7) * w * 0.32;
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.7;
      const r = w * (0.06 + Math.random() * 0.14);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = Math.random() < 0.5 ? c1 : c2;
      gr.addColorStop(0, `rgba(${c},${0.18 + Math.random() * 0.14})`); gr.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.7})`; g.fillRect(Math.random() * w, Math.random() * h, 1.2, 1.2); }
  });
}
function galaxyTex(tint = "200,180,255") {
  return ctex(256, 256, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.16);
    core.addColorStop(0, "rgba(255,240,220,.95)"); core.addColorStop(1, "rgba(255,220,200,0)");
    for (let i = 0; i < 2600; i++) {
      const arm = i % 2, t = Math.random();
      const a = t * 9 + arm * Math.PI + (Math.random() - 0.5) * 0.5;
      const r = t * w * 0.46;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.55;
      g.fillStyle = `rgba(${tint},${(1 - t) * 0.45})`;
      g.fillRect(x, y, 1.6, 1.6);
    }
    g.fillStyle = core; g.fillRect(0, 0, w, h);
  });
}
function stripeTex(c1, c2, n = 8) {
  return ctex(16, 128, (g, w, h) => {
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(0, (i * h) / n, w, h / n + 1); }
  });
}
function lavaFlowTex() {
  return TEX.lavaFlow || (TEX.lavaFlow = ctex(64, 256, (g, w, h) => {
    g.fillStyle = "#3a0a02"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h, x = w / 2 + (Math.random() - 0.5) * w * 0.7;
      const r = 6 + Math.random() * 16;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,190,80,.9)"); gr.addColorStop(0.5, "rgba(255,90,20,.6)"); gr.addColorStop(1, "rgba(120,20,0,0)");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    const e = g.createLinearGradient(0, 0, w, 0);
    e.addColorStop(0, "rgba(20,4,0,1)"); e.addColorStop(0.25, "rgba(0,0,0,0)"); e.addColorStop(0.75, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(20,4,0,1)");
    g.fillStyle = e; g.fillRect(0, 0, w, h);
  }, { repeat: [1, 4] }));
}
function hullTex() {
  return TEX.hull || (TEX.hull = ctex(256, 256, (g, w, h) => {
    g.fillStyle = "#4a5464"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(Math.random() * 16) * 16, y = Math.floor(Math.random() * 16) * 16;
      const ww = 16 * (1 + Math.floor(Math.random() * 4)), hh = 16 * (1 + Math.floor(Math.random() * 3));
      const v = 60 + Math.random() * 40;
      g.fillStyle = `rgb(${v},${v + 8},${v + 20})`; g.fillRect(x, y, ww, hh);
      g.strokeStyle = "rgba(10,14,20,.8)"; g.strokeRect(x + 0.5, y + 0.5, ww - 1, hh - 1);
    }
    g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 2;
    for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: [4, 4] }));
}

/* ---------- 布景注册 ---------- */
function put(world, obj, opt = {}) {
  world.group.add(obj);
  world.recycle.push({ obj, span: opt.span || 1000, x: obj.position.x, y: obj.position.y, onRecycle: opt.onRecycle, spin: opt.spin });
  return obj;
}
function anim(world, obj, fn) { obj.userData.tick = fn; world.ticks.push(obj); return obj; }

/* =====================================================================
 * Lv1 · 云海上空：浮空岛 / 飞艇 / 鸟群 / 积云塔 / 天门 / 天空要塞
 * ===================================================================== */
const L1M = () => ({
  rock: new THREE.MeshStandardMaterial({ color: 0x8a6a58, roughness: 0.9, metalness: 0.05, flatShading: true }),
  rockD: new THREE.MeshStandardMaterial({ color: 0x5a4250, roughness: 0.95, flatShading: true }),
  grass: new THREE.MeshStandardMaterial({ color: 0x6a9a4a, roughness: 0.85, flatShading: true }),
  tree: new THREE.MeshStandardMaterial({ color: 0x3e7a3a, roughness: 0.8, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.8 }),
  roof: new THREE.MeshStandardMaterial({ color: 0xa8342a, roughness: 0.55, metalness: 0.1 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.35, metalness: 0.8 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xe8dcc8, roughness: 0.7 }),
  water: new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: true }),
  hull: new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.5, metalness: 0.3 }),
  hullD: new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 0.6, metalness: 0.4 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xffa040, emissiveIntensity: 0.9 })
});

function skyIsland(mt, size = 1, fancy = true) {
  const mg = new Merger();
  const R = rand(9, 16) * size;
  mg.addM(jagged(new THREE.ConeGeometry(R, R * 1.6, 9, 3), 0.18), mt.rock, new THREE.Matrix4().compose(_p.set(0, -R * 0.8, 0), _q.setFromEuler(_e.set(Math.PI, rand(0, 3), 0)), _s.set(1, 1, 1)));
  for (let i = 0; i < 6; i++) mg.add(CONE6, mt.rockD, [rand(-R, R) * 0.6, -R * rand(1.2, 1.9), rand(-R, R) * 0.6], [Math.PI, 0, 0], [rand(1, 2.4) * size, rand(4, 9) * size, rand(1, 2.4) * size]);
  mg.addM(jagged(new THREE.CylinderGeometry(R * 1.02, R * 0.95, 1.6, 12, 1), 0.08), mt.grass, new THREE.Matrix4().makeTranslation(0, 0.6, 0));
  const nt = irand(4, 9);
  for (let i = 0; i < nt; i++) {
    const a = rand(0, Math.PI * 2), d = rand(0.3, 0.85) * R, h = rand(2.5, 5) * size;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    mg.add(CYL6, mt.wood, [x, 1.4 + h * 0.2, z], [0, 0, 0], [0.18 * size, h * 0.4, 0.18 * size]);
    mg.add(CONE6, mt.tree, [x, 1.4 + h * 0.55, z], [0, 0, 0], [h * 0.32, h * 0.6, h * 0.32]);
    mg.add(CONE6, mt.tree, [x, 1.4 + h * 0.85, z], [0, 0, 0], [h * 0.22, h * 0.45, h * 0.22]);
  }
  if (fancy) {
    // 小型楼阁
    const tx = rand(-0.3, 0.3) * R, tz = rand(-0.3, 0.3) * R;
    for (let k = 0; k < 3; k++) {
      const w = (3.2 - k * 0.8) * size, y0 = 1.4 + k * 2.2 * size;
      mg.add(BOX, mt.wall, [tx, y0 + 0.8 * size, tz], [0, 0, 0], [w, 1.6 * size, w]);
      mg.add(CONE4, mt.roof, [tx, y0 + 2.0 * size, tz], [0, Math.PI / 4, 0], [w * 0.95, 0.9 * size, w * 0.95]);
    }
    mg.add(CYL6, mt.gold, [tx, 1.4 + 7.3 * size, tz], [0, 0, 0], [0.08 * size, 1.4 * size, 0.08 * size]);
  }
  const g = mg.build({ cast: false });
  // 瀑布
  if (fancy && Math.random() < 0.7) {
    const wf = new THREE.Mesh(PLANE, mt.water);
    const a = rand(0, Math.PI * 2);
    wf.scale.set(rand(1.5, 3) * size, R * 2.4, 1);
    wf.position.set(Math.cos(a) * R * 0.98, -R * 1.1, Math.sin(a) * R * 0.98);
    wf.rotation.y = -a + Math.PI / 2;
    g.add(wf);
  }
  return g;
}

function airship(mt, s = 1) {
  const mg = new Merger();
  mg.add(SPH, mt.hull, [0, 0, 0], [0, 0, 0], [5 * s, 5 * s, 18 * s]);
  for (const z of [-10, -4, 2, 8]) mg.add(new THREE.TorusGeometry(1, 0.012, 4, 40), mt.hullD, [0, 0, z * s], [0, 0, 0], [5 * s * Math.sqrt(1 - (z / 18) ** 2), 5 * s * Math.sqrt(1 - (z / 18) ** 2), 1]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    mg.add(BOX, mt.hullD, [Math.cos(a) * 3.2 * s, Math.sin(a) * 3.2 * s, 15 * s], [0, 0, a], [0.3 * s, 4.4 * s, 5 * s]);
  }
  mg.add(BOX, mt.hullD, [0, -5.4 * s, -1 * s], [0, 0, 0], [2.4 * s, 1.6 * s, 7 * s]);
  mg.add(BOX, mt.lamp, [0, -5.4 * s, -1 * s], [0, 0, 0], [2.45 * s, 0.4 * s, 6 * s]);
  mg.add(BOX, mt.roof, [0, 0, 0], [0, 0, 0], [5.06 * s, 0.6 * s, 6 * s]);
  const g = mg.build({ cast: false });
  const props = [];
  for (const x of [-3.6, 3.6]) {
    const p = new THREE.Mesh(BOX, mt.hullD);
    p.scale.set(0.25 * s, 3.2 * s, 0.2 * s);
    p.position.set(x * s, -3.4 * s, 6 * s);
    g.add(p); props.push(p);
  }
  g.userData.props = props;
  return g;
}

function birdFlock(n, color = 0x3a2a2a) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true });
  const wing = G("birdWing", () => { const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.3, 1.4, 0, 0.1, 0, 0, 0.4], 3)); geo.computeVertexNormals(); return geo; });
  const birds = [];
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group();
    const l = new THREE.Mesh(wing, mat), r = new THREE.Mesh(wing, mat);
    r.scale.x = -1;
    b.add(l, r);
    b.position.set((i % 5) * 2.2 - 4 + rand(-0.5, 0.5), rand(-1.5, 1.5), Math.floor(i / 5) * 2.5 + Math.abs((i % 5) - 2) * 1.4);
    b.userData.ph = Math.random() * 6;
    g.add(b); birds.push({ b, l, r });
  }
  g.userData.birds = birds;
  return g;
}

function cloudTower(world, x, z, h, tint) {
  const g = new THREE.Group();
  const tex = puffTex();
  const n = Math.round(h / 22);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tint.clone().offsetHSL(0, 0, -0.06 + (i / n) * 0.08), transparent: true, opacity: 0.85, depthWrite: false, fog: true }));
    const w = rand(80, 130) * (1 - (i / n) * 0.45);
    s.scale.set(w, w * 0.6, 1);
    s.position.set(rand(-14, 14), i * 22, rand(-10, 10));
    g.add(s);
  }
  g.position.set(x, -30, z);
  return put(world, g, { span: 1300, onRecycle: (o) => { o.position.x = side(200, 420); } });
}

function skyGate(mt) {
  // 「天门」：巨型岩石环 + 金色铭环 + 悬挂灯笼，玩家从中穿过
  const mg = new Merger();
  const ring = jagged(new THREE.TorusGeometry(46, 6.5, 10, 48), 0.12);
  mg.addM(ring, mt.rock, new THREE.Matrix4().identity());
  mg.add(new THREE.TorusGeometry(40, 0.9, 8, 64), mt.gold, [0, 0, 2.5]);
  mg.add(new THREE.TorusGeometry(40, 0.9, 8, 64), mt.gold, [0, 0, -2.5]);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.cos(a) * 46, y = Math.sin(a) * 46;
    mg.add(CONE6, mt.rockD, [x * 1.1, y * 1.1, 0], [0, 0, a - Math.PI / 2], [3, 10, 3]);
    if (y > 10) {
      mg.add(CYL6, mt.hullD, [x * 0.86, y * 0.86 - 4, 0], [0, 0, 0], [0.12, 8, 0.12]);
      mg.add(SPHLO, mt.lamp, [x * 0.86, y * 0.86 - 8.8, 0], [0, 0, 0], [1.2, 1.6, 1.2]);
    }
  }
  for (const sx of [-1, 1]) {
    mg.add(BOX, mt.wall, [sx * 52, -44, 0], [0, 0, 0], [12, 30, 12]);
    mg.add(CONE4, mt.roof, [sx * 52, -26, 0], [0, Math.PI / 4, 0], [11, 6, 11]);
  }
  return mg.build({ cast: false });
}

function skyFortress(mt) {
  const g = new THREE.Group();
  const base = skyIsland(mt, 4.2, false);
  g.add(base);
  const mg = new Merger();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, r = 34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    mg.add(CYL, mt.wall, [x, 12, z], [0, 0, 0], [4.2, 22, 4.2]);
    mg.add(CONE, mt.roof, [x, 27, z], [0, 0, 0], [5.2, 9, 5.2]);
    const b = ((i + 1) / 9) * Math.PI * 2;
    const mx = (x + Math.cos(b) * r) / 2, mz = (z + Math.sin(b) * r) / 2;
    mg.add(BOX, mt.wall, [mx, 7, mz], [0, -(a + b) / 2 + Math.PI / 2, 0], [2, 12, 2 * r * Math.sin(Math.PI / 9)]);
  }
  mg.add(CYL, mt.wall, [0, 22, 0], [0, 0, 0], [10, 42, 10]);
  mg.add(CONE, mt.roof, [0, 50, 0], [0, 0, 0], [12, 16, 12]);
  mg.add(CYL6, mt.gold, [0, 62, 0], [0, 0, 0], [0.4, 10, 0.4]);
  for (let k = 0; k < 6; k++) mg.add(BOX, mt.lamp, [Math.cos(k) * 10.1, 30 + k * 2, Math.sin(k) * 10.1], [0, -k, 0], [1.2, 2.2, 0.3]);
  g.add(mg.build({ cast: false }));
  return g;
}

export function decorateSky(world, dense) {
  const mt = L1M();
  const q = world.quality;
  const nIsle = Math.round(9 * dense);
  for (let i = 0; i < nIsle; i++) {
    const isl = skyIsland(mt, rand(0.7, 1.4), q !== "low");
    isl.position.set(side(42, 170), rand(-14, 22), -rand(60, 1050));
    isl.rotation.y = rand(0, 6);
    put(world, isl, { span: 1100, onRecycle: (o) => { o.position.x = side(42, 170); o.position.y = rand(-14, 22); } });
    anim(world, isl, (o, dt, t) => { o.position.y += Math.sin(t * 0.4 + o.id) * 0.6 * dt; });
  }
  const nShip = Math.max(1, Math.round(4 * dense));
  for (let i = 0; i < nShip; i++) {
    const s = airship(mt, rand(0.8, 1.6));
    s.position.set(side(70, 240), rand(24, 70), -rand(100, 1000));
    s.rotation.y = rand(-0.4, 0.4) + (Math.random() < 0.5 ? 0 : Math.PI);
    put(world, s, { span: 1100, onRecycle: (o) => { o.position.x = side(70, 240); } });
    anim(world, s, (o, dt) => { for (const p of o.userData.props) p.rotation.z += dt * 9; o.position.x += Math.sin(o.rotation.y) * dt * 2; });
  }
  const nFlock = Math.round(5 * dense);
  for (let i = 0; i < nFlock; i++) {
    const f = birdFlock(irand(6, 12));
    f.position.set(side(26, 90), rand(8, 30), -rand(80, 900));
    put(world, f, { span: 1000, onRecycle: (o) => { o.position.x = side(26, 90); } });
    anim(world, f, (o, dt, t) => {
      for (const { b, l, r } of o.userData.birds) { const a = Math.sin(t * 5 + b.userData.ph) * 0.6; l.rotation.z = a; r.rotation.z = -a; }
      o.position.x += Math.sign(o.position.x) * dt * 3;
    });
  }
  const tint = new THREE.Color(0xffd8c4);
  const nTow = Math.round(7 * Math.max(0.6, dense));
  for (let i = 0; i < nTow; i++) cloudTower(world, side(200, 420), -rand(300, 1200), rand(110, 220), tint);
  // 大场面 A：天门（开局即可见）
  world.setPiece(() => skyGate(mt), { at: 0, z: -520, x: 0, y: 6, name: "天门" });
  // 大场面 B：天空要塞
  world.setPiece(() => skyFortress(mt), { at: 1200, z: -760, x: 120, y: -20, name: "天空要塞" });
}

/* =====================================================================
 * Lv2 · 海洋与岛屿：椰林岛 / 灯塔 / 帆船货轮 / 海鸥 / 航母编队 / 海岸城市
 * ===================================================================== */
const L2M = () => ({
  sand: new THREE.MeshStandardMaterial({ color: 0xe6d3a0, roughness: 0.95 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x6e6252, roughness: 0.9, flatShading: true }),
  grass: new THREE.MeshStandardMaterial({ color: 0x3f8a3e, roughness: 0.85, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 0.9 }),
  leaf: new THREE.MeshStandardMaterial({ map: leafTex(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 }),
  shallow: new THREE.MeshBasicMaterial({ color: 0x5fd8d0, transparent: true, opacity: 0.38, depthWrite: false }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb8322a, roughness: 0.5 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffd890, emissiveIntensity: 1.0 }),
  beam: new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.035, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  hull: new THREE.MeshStandardMaterial({ color: 0x5a6470, roughness: 0.5, metalness: 0.5 }),
  hullL: new THREE.MeshStandardMaterial({ color: 0x8a949e, roughness: 0.45, metalness: 0.5 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.85 }),
  mark: new THREE.MeshStandardMaterial({ color: 0xf0e8c0, roughness: 0.6, emissive: 0x302810, emissiveIntensity: 0.3 }),
  sail: new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.7, side: THREE.DoubleSide }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }),
  cont: [0xb8322a, 0x2a6ab8, 0xd8a030, 0x2a8a5a, 0xe8e8e8].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2 })),
  wake: new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.3, depthWrite: false }),
  jet: new THREE.MeshStandardMaterial({ color: 0x7a8694, roughness: 0.4, metalness: 0.6 })
});
const SEA = -16;

function palm(mg, mt, x, y, z, h) {
  let px = x, py = y, pz = z;
  const lean = rand(-0.5, 0.5), lz = rand(-0.4, 0.4);
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const t = (i + 1) / segs;
    const nx = x + lean * h * t * t * 0.4, ny = y + h * t, nz = z + lz * h * t * t * 0.4;
    const len = Math.hypot(nx - px, ny - py, nz - pz);
    mg.add(CYL6, mt.trunk, [(px + nx) / 2, (py + ny) / 2, (pz + nz) / 2], [Math.atan2(nz - pz, ny - py), 0, -Math.atan2(nx - px, ny - py)], [0.28 - t * 0.1, len, 0.28 - t * 0.1]);
    px = nx; py = ny; pz = nz;
  }
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rand(-0.2, 0.2);
    const mm = new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeRotationZ(-0.4)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(4.2, 1.6, 1));
    mm.setPosition(px + Math.cos(a) * 1.9, py - 0.6, pz + Math.sin(a) * 1.9);
    mg.addM(PLANE, mt.leaf, mm);
  }
}

function palmIsland(mt, s = 1) {
  const mg = new Merger();
  const R = rand(9, 17) * s;
  mg.addM(jagged(new THREE.CylinderGeometry(R, R * 1.25, 4, 16, 1), 0.12), mt.sand, new THREE.Matrix4().makeTranslation(0, 1, 0));
  mg.addM(jagged(new THREE.ConeGeometry(R * 0.55, R * 0.7, 8, 2), 0.2), mt.rock, new THREE.Matrix4().makeTranslation(rand(-2, 2), 3 + R * 0.3, rand(-2, 2)));
  mg.addM(jagged(new THREE.SphereGeometry(R * 0.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.15), mt.grass, new THREE.Matrix4().makeTranslation(0, 2.6, 0));
  const n = irand(5, 10);
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), d = rand(0.35, 0.8) * R;
    palm(mg, mt, Math.cos(a) * d, 2.8, Math.sin(a) * d, rand(5, 9) * s);
  }
  for (let i = 0; i < 6; i++) mg.add(DODE, mt.rock, [side(R * 0.9, R * 1.2), 0.5, side(R * 0.9, R * 1.2)], [rand(0, 3), rand(0, 3), 0], rand(1, 2.5));
  const g = mg.build({ cast: false });
  const ring = new THREE.Mesh(G("shallowRing", () => new THREE.RingGeometry(0.98, 1.6, 40)), mt.shallow);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.9; ring.scale.setScalar(R * 1.2);
  g.add(ring);
  return g;
}

function lighthouse(mt) {
  const mg = new Merger();
  mg.addM(jagged(new THREE.DodecahedronGeometry(9, 1), 0.2), mt.rock, new THREE.Matrix4().compose(_p.set(0, 0, 0), _q.identity(), _s.set(1, 0.5, 1)));
  for (let i = 0; i < 6; i++) mg.add(CYL, i % 2 ? mt.red : mt.white, [0, 4 + i * 3, 0], [0, 0, 0], [2.4 - i * 0.18, 3, 2.4 - i * 0.18]);
  mg.add(CYL, mt.lamp, [0, 23, 0], [0, 0, 0], [1.4, 2.2, 1.4]);
  mg.add(CONE, mt.red, [0, 25.4, 0], [0, 0, 0], [1.9, 2.6, 1.9]);
  mg.add(BOX, mt.white, [3, 3, 2], [0, 0.3, 0], [5, 3, 4]);
  mg.add(CONE4, mt.red, [3, 5.6, 2], [0, 0.3 + Math.PI / 4, 0], [4, 2, 4]);
  const g = mg.build({ cast: false });
  const beam = new THREE.Group(); beam.position.y = 23;
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(G("lhBeam", () => { const k = new THREE.ConeGeometry(3.2, 34, 16, 1, true); k.translate(0, -17, 0); return k; }), mt.beam);
    c.rotation.z = s * Math.PI / 2;
    beam.add(c);
  }
  g.add(beam);
  g.userData.beam = beam;
  return g;
}

function sailboat(mt) {
  const mg = new Merger();
  mg.add(SPH, mt.white, [0, 0, 0], [0, 0, 0], [1.4, 0.8, 5]);
  mg.add(CYL6, mt.wood, [0, 5, 0], [0, 0, 0], [0.12, 10, 0.12]);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, 0.3, 0, 9.5, 0.2, 0, 1, 4.2], 3));
  sail.setAttribute("normal", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  mg.add(sail, mt.sail);
  const jib = new THREE.BufferGeometry();
  jib.setAttribute("position", new THREE.Float32BufferAttribute([0, 1, -0.3, 0, 9, -0.2, 0, 1, -4.6], 3));
  jib.setAttribute("normal", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  mg.add(jib, mt.sail);
  mg.add(PLANE, mt.wake, [0, 0.1, 9], [-Math.PI / 2, 0, 0], [2.4, 12, 1]);
  return mg.build({ cast: false });
}

function cargoShip(mt) {
  const mg = new Merger();
  mg.add(BOX, mt.hull, [0, 1.5, 0], [0, 0, 0], [9, 4, 60]);
  mg.add(CONE4, mt.hull, [0, 1.5, -31], [Math.PI / 2, Math.PI / 4, 0], [6.4, 4, 4]);
  mg.add(BOX, mt.red, [0, -0.3, 0], [0, 0, 0], [9.1, 0.8, 60]);
  for (let i = 0; i < 18; i++) {
    const r = Math.floor(i / 3), c = i % 3;
    for (let h = 0; h < irand(1, 3); h++) mg.add(BOX, mt.cont[irand(0, 4)], [(c - 1) * 2.8, 4.4 + h * 2.4, -20 + r * 6.5], [0, 0, 0], [2.6, 2.3, 6]);
  }
  mg.add(BOX, mt.white, [0, 7, 24], [0, 0, 0], [8, 8, 6]);
  mg.add(BOX, mt.deck, [0, 9.5, 21], [0, 0, 0], [8.2, 1, 0.2]);
  mg.add(CYL, mt.red, [0, 13, 26], [0, 0, 0], [1.2, 4, 1.2]);
  mg.add(PLANE, mt.wake, [0, 0.15, 45], [-Math.PI / 2, 0, 0], [10, 34, 1]);
  return mg.build({ cast: false });
}

function carrierGroup(mt) {
  const g = new THREE.Group();
  const mg = new Merger();
  // 航母主体
  const hs = new THREE.Shape();
  hs.moveTo(-9, 60); hs.lineTo(-11, -40); hs.quadraticCurveTo(-8, -64, 0, -70); hs.quadraticCurveTo(8, -64, 11, -40); hs.lineTo(9, 60);
  const hull = new THREE.ExtrudeGeometry(hs, { depth: 10, bevelEnabled: false });
  mg.addM(hull, mt.hull, new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0, 9, 0)));
  const dk = new THREE.Shape();
  dk.moveTo(-16, 62); dk.lineTo(-17, -20); dk.lineTo(-12, -50); dk.quadraticCurveTo(0, -72, 12, -50); dk.lineTo(14, 62);
  mg.addM(new THREE.ExtrudeGeometry(dk, { depth: 0.8, bevelEnabled: false }), mt.deck, new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0, 9.8, 0)));
  // 甲板标线
  mg.add(BOX, mt.mark, [0, 9.85, 0], [0, 0, 0], [0.4, 0.05, 120]);
  mg.add(BOX, mt.mark, [-5, 9.85, 20], [0, -0.15, 0], [0.4, 0.05, 70]);
  for (let z = -50; z < 60; z += 8) mg.add(BOX, mt.mark, [0, 9.86, z], [0, 0, 0], [3, 0.05, 0.4]);
  // 舰岛
  mg.add(BOX, mt.hullL, [12, 16, 18], [0, 0, 0], [5, 12, 16]);
  mg.add(BOX, mt.hullL, [12, 24, 16], [0, 0, 0], [4, 5, 9]);
  mg.add(CYL6, mt.hullL, [12, 30, 16], [0, 0, 0], [0.3, 8, 0.3]);
  mg.add(BOX, mt.deck, [12, 32, 16], [0, 0, 0], [5, 0.4, 0.4]);
  mg.add(BOX, mt.lamp, [9.4, 20, 18], [0, 0, 0], [0.2, 1.2, 12]);
  // 舰载机
  for (let i = 0; i < 10; i++) {
    const x = -10 + (i % 2) * 5, z = 30 - Math.floor(i / 2) * 9;
    mg.add(BOX, mt.jet, [x, 10.5, z], [0, 0.5, 0], [0.9, 0.6, 5]);
    mg.add(BOX, mt.jet, [x, 10.5, z + 0.5], [0, 0.5, 0], [5, 0.15, 1.8]);
  }
  mg.add(PLANE, mt.wake, [0, 0.2, 100], [-Math.PI / 2, 0, 0], [18, 70, 1]);
  g.add(mg.build({ cast: false }));
  // 护航驱逐舰
  for (const [x, z] of [[-55, -60], [48, 90]]) {
    const d = new Merger();
    d.add(BOX, mt.hull, [0, 2, 0], [0, 0, 0], [6, 4, 40]);
    d.add(CONE4, mt.hull, [0, 2, -21.5], [Math.PI / 2, Math.PI / 4, 0], [4.2, 4, 3]);
    d.add(BOX, mt.hullL, [0, 6, 4], [0, 0, 0], [4.5, 4, 10]);
    d.add(BOX, mt.hullL, [0, 9.5, 2], [0, 0, 0], [3, 3, 5]);
    d.add(CYL6, mt.hullL, [0, 14, 2], [0, 0, 0], [0.2, 6, 0.2]);
    d.add(CYL, mt.hull, [0, 4.8, -12], [0, 0, 0], [1.4, 1, 1.4]);
    d.add(CYL6, mt.jet, [0, 5, -14], [Math.PI / 2, 0, 0], [0.2, 4, 0.2]);
    d.add(PLANE, mt.wake, [0, 0.2, 36], [-Math.PI / 2, 0, 0], [7, 34, 1]);
    const m = d.build({ cast: false });
    m.position.set(x, 0, z);
    g.add(m);
  }
  return g;
}

function coastCity(mt) {
  const g = new THREE.Group();
  const mats = [0.25, 0.35, 0.45].map((lit, i) => new THREE.MeshStandardMaterial({
    map: windowsTex(lit, ["#4a5868", "#6a7480", "#3a4658"][i], "255,226,170"), roughness: 0.4, metalness: 0.5,
    emissive: 0xffffff, emissiveMap: windowsTex(lit * 0.5, "#000", "255,210,150"), emissiveIntensity: 0.35
  }));
  const mg = new Merger();
  mg.add(BOX, mt.sand, [0, 0, 0], [0, 0, 0], [140, 3, 520]);
  mg.add(BOX, mt.hullL, [70, 1.2, 0], [0, 0, 0], [3, 2.5, 520]);
  for (let i = 0; i < 70; i++) {
    const x = rand(-60, 55), z = rand(-250, 250);
    const h = rand(14, 70) * (1 - Math.abs(x - 10) / 120);
    const w = rand(6, 14);
    mg.add(BOX, mats[irand(0, 2)], [x, h / 2 + 1, z], [0, 0, 0], [w, h, rand(6, 14)]);
    if (Math.random() < 0.2) mg.add(CYL6, mt.hullL, [x, h + 4, z], [0, 0, 0], [0.2, 8, 0.2]);
  }
  for (let i = 0; i < 4; i++) {
    const z = -180 + i * 110;
    mg.add(BOX, mt.red, [74, 14, z], [0, 0, 0], [1.2, 28, 1.2]);
    mg.add(BOX, mt.red, [80, 28, z], [0, 0, 0], [16, 1.2, 1.2]);
    mg.add(BOX, mt.deck, [84, 2, z], [0, 0, 0], [24, 1.2, 8]);
  }
  g.add(mg.build({ cast: false }));
  return g;
}

export function decorateOcean(world, dense) {
  const mt = L2M();
  const n = Math.round(11 * dense);
  for (let i = 0; i < n; i++) {
    const isl = palmIsland(mt, rand(0.8, 1.5));
    isl.position.set(side(36, 140), SEA, -rand(60, 1000));
    isl.rotation.y = rand(0, 6);
    put(world, isl, { span: 1100, onRecycle: (o) => { o.position.x = side(36, 140); } });
  }
  const nl = Math.max(1, Math.round(3 * dense));
  for (let i = 0; i < nl; i++) {
    const lh = lighthouse(mt);
    lh.position.set(side(50, 110), SEA, -rand(200, 1000));
    put(world, lh, { span: 1100 });
    anim(world, lh, (o, dt) => { o.userData.beam.rotation.y += dt * 0.6; });
  }
  const nb = Math.round(6 * dense);
  for (let i = 0; i < nb; i++) {
    const b = Math.random() < 0.65 ? sailboat(mt) : cargoShip(mt);
    b.position.set(side(30, 160), SEA + 0.3, -rand(80, 1000));
    b.rotation.y = rand(-0.25, 0.25);
    put(world, b, { span: 1100, onRecycle: (o) => { o.position.x = side(30, 160); } });
    anim(world, b, (o, dt, t) => { o.position.z -= dt * 6; o.rotation.z = Math.sin(t * 0.9 + o.id) * 0.025; });
  }
  for (let i = 0; i < Math.round(5 * dense); i++) {
    const f = birdFlock(irand(5, 9), 0xf4f4f0);
    f.position.set(side(25, 80), rand(4, 22), -rand(80, 900));
    f.scale.setScalar(0.8);
    put(world, f, { span: 1000 });
    anim(world, f, (o, dt, t) => { for (const { b, l, r } of o.userData.birds) { const a = Math.sin(t * 4 + b.userData.ph) * 0.5; l.rotation.z = a; r.rotation.z = -a; } });
  }
  world.setPiece(() => carrierGroup(mt), { at: 0, z: -560, x: 72, y: SEA, name: "航母编队" });
  world.setPiece(() => coastCity(mt), { at: 1150, z: -820, x: -170, y: SEA + 0.5, name: "海岸城市" });
}

/* =====================================================================
 * Lv3 · 火山熔岩：喷发火山 / 熔岩河 / 黑曜石尖塔 / 火山灰 / 峡谷 / 废墟要塞
 * ===================================================================== */
const L3M = () => ({
  rock: new THREE.MeshStandardMaterial({ color: 0x2e201c, roughness: 0.92, metalness: 0.1, flatShading: true }),
  rockL: new THREE.MeshStandardMaterial({ color: 0x4a3028, roughness: 0.9, flatShading: true }),
  obsid: new THREE.MeshStandardMaterial({ color: 0x14101a, roughness: 0.25, metalness: 0.6, flatShading: true }),
  lava: new THREE.MeshStandardMaterial({ color: 0xff5a10, emissive: 0xff3a08, emissiveIntensity: 1.25, roughness: 0.6 }),
  lavaFlow: new THREE.MeshBasicMaterial({ map: lavaFlowTex(), color: 0xffb080, fog: true }),
  stone: new THREE.MeshStandardMaterial({ color: 0x5a4a44, roughness: 0.85, flatShading: true }),
  banner: new THREE.MeshStandardMaterial({ color: 0x6a1010, roughness: 0.8, side: THREE.DoubleSide }),
  fire: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  smoke: new THREE.SpriteMaterial({ map: puffTex(), color: 0x2a1e1c, transparent: true, opacity: 0.55, depthWrite: false, fog: true })
});
const GROUND = -18;

function volcano(mt, h) {
  const g = new THREE.Group();
  const mg = new Merger();
  const R = h * rand(0.9, 1.2);
  const cone = jagged(new THREE.CylinderGeometry(R * 0.12, R, h, 14, 5, true), 0.12);
  mg.addM(cone, mt.rock, new THREE.Matrix4().makeTranslation(0, h / 2, 0));
  mg.add(CYL, mt.lava, [0, h - 0.5, 0], [0, 0, 0], [R * 0.12, 1, R * 0.12]);
  // 熔岩流（沿山坡）
  const nf = irand(3, 6);
  for (let i = 0; i < nf; i++) {
    const a = rand(0, Math.PI * 2);
    const slope = Math.atan2(R * 0.88, h);
    const len = Math.hypot(R * 0.88, h) * rand(0.5, 0.95);
    const mid = len / 2;
    const x = Math.cos(a) * (R * 0.12 + Math.sin(slope) * mid), z = Math.sin(a) * (R * 0.12 + Math.sin(slope) * mid);
    const m = new THREE.Matrix4().makeRotationY(-a + Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(-slope)).multiply(new THREE.Matrix4().makeScale(rand(1.5, 3.5), len, 1));
    m.setPosition(x * 1.02, h - Math.cos(slope) * mid, z * 1.02);
    mg.addM(PLANE, mt.lavaFlow, m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
  }
  g.add(mg.build({ cast: false }));
  // 喷发烟柱 + 火光
  const plume = new THREE.Group(); plume.position.y = h;
  for (let k = 0; k < 8; k++) {
    const s = new THREE.Sprite(mt.smoke);
    const sz = R * 0.3 + k * R * 0.12;
    s.scale.set(sz, sz, 1);
    s.position.set(Math.sin(k) * k * 1.5, k * R * 0.14 + 4, 0);
    s.userData.base = s.position.y; s.userData.k = k;
    plume.add(s);
  }
  const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xff7a2a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  fire.scale.set(R * 0.5, R * 0.42, 1); fire.position.y = 3;
  plume.add(fire);
  g.add(plume);
  // 熔岩弹（缓慢抛物线）
  const bombs = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(SPHLO, mt.lava);
    b.scale.setScalar(rand(0.8, 1.6));
    b.userData = { t: rand(0, 4), vx: rand(-8, 8), vz: rand(-8, 8), vy: rand(22, 34) };
    g.add(b); bombs.push(b);
  }
  g.userData = { plume, bombs, h, fire };
  return g;
}

function spire(mt, h) {
  const mg = new Merger();
  mg.addM(jagged(new THREE.ConeGeometry(h * 0.16, h, 6, 4), 0.22), mt.obsid, new THREE.Matrix4().makeTranslation(0, h / 2, 0));
  for (let i = 0; i < 3; i++) mg.addM(jagged(new THREE.ConeGeometry(h * 0.07, h * rand(0.35, 0.6), 5, 2), 0.2), mt.obsid, new THREE.Matrix4().makeRotationZ(rand(-0.3, 0.3)).setPosition(rand(-3, 3), h * 0.2, rand(-3, 3)));
  mg.add(BOX, mt.lava, [0, h * 0.35, h * 0.155], [0, 0, rand(-0.2, 0.2)], [0.3, h * 0.4, 0.3]);
  return mg.build({ cast: false });
}

function lavaRiver(mt, len, x) {
  // 蜿蜒熔岩河：沿 z 方向的带状网格
  const seg = 40, w = rand(5, 10);
  const geo = new THREE.PlaneGeometry(w, len, 1, seg);
  const p = geo.attributes.position;
  const ph = rand(0, 6);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + Math.sin(y * 0.02 + ph) * 18 + Math.sin(y * 0.05) * 5);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mt.lavaFlow);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, GROUND + 0.35, 0);
  return m;
}

function canyon(mt, len = 760) {
  const g = new THREE.Group();
  const mg = new Merger();
  for (const s of [-1, 1]) {
    for (let z = 0; z < len; z += 38) {
      const h = rand(55, 95), w = rand(16, 30);
      const geo = jagged(new THREE.BoxGeometry(w, h, 44, 3, 4, 3), 0.16);
      mg.addM(geo, z % 76 ? mt.rock : mt.rockL, new THREE.Matrix4().makeRotationY(rand(-0.15, 0.15)).setPosition(s * (36 + w / 2 + rand(-3, 6)), GROUND + h / 2 - 4, -z));
      // 岩壁熔岩裂缝
      mg.add(BOX, mt.lava, [s * (34.5 + rand(0, 2)), GROUND + rand(10, h * 0.6), -z + rand(-12, 12)], [rand(-0.5, 0.5), 0, rand(-1, 1)], [0.5, rand(6, 18), 0.5]);
      if (Math.random() < 0.5) mg.addM(jagged(new THREE.DodecahedronGeometry(rand(3, 7), 0), 0.2), mt.rockL, new THREE.Matrix4().makeTranslation(s * rand(26, 33), GROUND + 1, -z + rand(-15, 15)));
    }
  }
  // 横跨峡谷的石拱桥（位于飞行区上方）
  for (const zb of [len * 0.35, len * 0.8]) {
    const arch = new THREE.TorusGeometry(40, 3.2, 8, 30, Math.PI);
    mg.addM(jagged(arch, 0.08), mt.stone, new THREE.Matrix4().makeTranslation(0, -6, -zb));
    mg.add(BOX, mt.stone, [0, 36, -zb], [0, 0, 0], [92, 4, 9]);
    for (let x = -42; x <= 42; x += 7) mg.add(BOX, mt.stone, [x, 39.5, -zb], [0, 0, 0], [2.5, 3, 9.2]);
    for (const s of [-1, 1]) mg.add(BOX, mt.banner, [s * 12, 28, -zb + 4.7], [0, 0, 0], [5, 12, 0.1]);
  }
  g.add(mg.build({ cast: false }));
  const river = lavaRiver(mt, len + 200, 0); river.position.z = -len / 2; g.add(river);
  return g;
}

function ruinedFortress(mt) {
  const mg = new Merger();
  mg.addM(jagged(new THREE.CylinderGeometry(70, 90, 26, 16, 2), 0.1), mt.rock, new THREE.Matrix4().makeTranslation(0, GROUND + 9, 0));
  const top = GROUND + 22;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = 52;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const broken = Math.random() < 0.4;
    const th = broken ? rand(8, 16) : rand(22, 34);
    mg.add(CYL6, mt.stone, [x, top + th / 2, z], [0, 0, 0], [5.5, th, 5.5]);
    if (!broken) for (let k = 0; k < 6; k++) mg.add(BOX, mt.stone, [x + Math.cos(k) * 5, top + th + 1.4, z + Math.sin(k) * 5], [0, -k, 0], [2, 2.8, 2]);
    else mg.addM(jagged(new THREE.DodecahedronGeometry(3, 0), 0.3), mt.stone, new THREE.Matrix4().makeTranslation(x + 6, top + 1, z + 3));
    const b = ((i + 1) / 10) * Math.PI * 2;
    if (Math.random() < 0.75) mg.add(BOX, mt.stone, [(x + Math.cos(b) * r) / 2, top + 6, (z + Math.sin(b) * r) / 2], [0, -(a + b) / 2 + Math.PI / 2, 0], [3, rand(6, 13), 2 * r * Math.sin(Math.PI / 10)]);
    mg.add(BOX, mt.lava, [x * 0.9, top + 0.6, z * 0.9], [0, 0, 0], [2, 1.2, 2]);
  }
  mg.add(BOX, mt.stone, [0, top + 14, 0], [0, 0.4, 0], [24, 28, 24]);
  mg.add(BOX, mt.stone, [4, top + 34, 0], [0, 0.4, 0.15], [12, 18, 12]);
  mg.add(BOX, mt.banner, [0, top + 22, 12.3], [0, 0.4, 0], [6, 14, 0.1]);
  mg.add(CYL, mt.lava, [0, top + 0.8, 0], [0, 0, 0], [30, 0.5, 30]);
  return mg.build({ cast: false });
}

const ASH_VERT = `
uniform float uTime; uniform vec3 uCenter; attribute float aSeed; varying float vA;
void main(){
  vec3 p = position;
  p.y = 60.0 - mod(-p.y + uTime * (2.0 + aSeed * 3.0), 80.0);
  p.x += sin(uTime * 0.5 + aSeed * 20.0) * 3.0;
  p.z = uCenter.z + mod(p.z - uCenter.z, 500.0) - 430.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = 0.35 + 0.4 * fract(aSeed * 13.1);
  gl_PointSize = (1.0 + aSeed * 2.0) * (260.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const ASH_FRAG = `
uniform vec3 uColor; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(c)) * vA; gl_FragColor = vec4(uColor, a); }`;

export function addAsh(world, count, color = 0x9a8a84) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = rand(-140, 140); pos[i * 3 + 1] = rand(-20, 60); pos[i * 3 + 2] = rand(-500, 0); seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(color) } }, vertexShader: ASH_VERT, fragmentShader: ASH_FRAG, transparent: true, depthWrite: false });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  world.group.add(p);
  world.embers.push(p);
}

export function decorateVolcano(world, dense) {
  const mt = L3M();
  const nv = Math.max(2, Math.round(6 * dense));
  for (let i = 0; i < nv; i++) {
    const v = volcano(mt, rand(70, 140));
    v.position.set(side(110, 260), GROUND - 4, -rand(150, 1100));
    put(world, v, { span: 1200, onRecycle: (o) => { o.position.x = side(110, 260); } });
    anim(world, v, (o, dt, t) => {
      const u = o.userData;
      for (const s of u.plume.children) if (s.isSprite && s.userData.k != null) {
        s.position.y = u.plume.position.y * 0 + s.userData.base + Math.sin(t * 0.3 + s.userData.k) * 2;
        s.material.rotation = t * 0.02 * (s.userData.k % 2 ? 1 : -1);
      }
      u.fire.material.opacity = 0.45 + Math.sin(t * 0.7 + o.id) * 0.08;
      for (const b of u.bombs) {
        const d = b.userData; d.t += dt;
        const T = d.t % 4.5;
        b.position.set(d.vx * T, u.h + d.vy * T - 6 * T * T, d.vz * T);
        b.visible = b.position.y > 0;
      }
    });
  }
  const ns = Math.round(14 * dense);
  for (let i = 0; i < ns; i++) {
    const s = spire(mt, rand(28, 70));
    s.position.set(side(32, 100), GROUND, -rand(60, 1000));
    put(world, s, { span: 1050, onRecycle: (o) => { o.position.x = side(32, 100); } });
  }
  for (let i = 0; i < Math.max(1, Math.round(3 * dense)); i++) {
    const r = lavaRiver(mt, 380, side(30, 90));
    r.position.z = -rand(100, 900);
    put(world, r, { span: 1000 });
  }
  anim(world, new THREE.Object3D(), () => { mt.lavaFlow.map.offset.y = -world.time * 0.05; });
  addAsh(world, Math.round(900 * dense));
  world.setPiece(() => canyon(mt), { at: 0, z: -360, x: 0, y: 0, name: "熔岩峡谷" });
  world.setPiece(() => ruinedFortress(mt), { at: 1300, z: -820, x: -120, y: 0, name: "废墟要塞" });
}

/* =====================================================================
 * Lv4 · 太空星云：星云团 / 遥远星系 / 小行星带 / 卫星 / 空间站 / 巨舰残骸
 * ===================================================================== */
const L4M = () => ({
  rock: new THREE.MeshStandardMaterial({ color: 0x6a6058, roughness: 0.9, metalness: 0.15, flatShading: true }),
  rockD: new THREE.MeshStandardMaterial({ color: 0x3e3834, roughness: 0.95, flatShading: true }),
  hull: new THREE.MeshStandardMaterial({ map: hullTex(), color: 0xb0b8c8, roughness: 0.4, metalness: 0.75 }),
  hullD: new THREE.MeshStandardMaterial({ color: 0x2a3040, roughness: 0.45, metalness: 0.8 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x1a2a5a, roughness: 0.25, metalness: 0.6, emissive: 0x0a1430, emissiveIntensity: 0.6 }),
  light: new THREE.MeshStandardMaterial({ color: 0x9ad8ff, emissive: 0x6ac8ff, emissiveIntensity: 1.1 }),
  warm: new THREE.MeshStandardMaterial({ color: 0xffc080, emissive: 0xffa050, emissiveIntensity: 1.0 }),
  eng: new THREE.MeshBasicMaterial({ color: 0x6aa8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
  burn: new THREE.MeshStandardMaterial({ color: 0x1a1010, roughness: 0.9, emissive: 0x401008, emissiveIntensity: 0.5 })
});

function billboardLayer(world, tex, { w, h, dist, x, y, par, color = 0xffffff, opacity = 0.6, add = true, rot = 0 }) {
  const m = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, fog: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.scale.set(w, h, 1);
  m.rotation.z = rot;
  m.renderOrder = -4;
  m.frustumCulled = false;
  world.group.add(m);
  // v6：俯视镜头下星云/星系平铺在战斗平面下方深处
  world.layers.push({ obj: m, dist, y, par, xOff: x, td: { x: x * 0.32, y: -360 - Math.random() * 180, dz: -60 + (Math.random() - 0.5) * 260, flat: true, rot } });
  return m;
}

function asteroidBelt(mt, n, xr) {
  const g = new THREE.Group();
  const geo = jagged(new THREE.IcosahedronGeometry(1, 0), 0.3);
  const im = new THREE.InstancedMesh(geo, mt.rock, n);
  const im2 = new THREE.InstancedMesh(geo, mt.rockD, Math.round(n / 2));
  const m = new THREE.Matrix4();
  for (const [mesh, cnt] of [[im, n], [im2, Math.round(n / 2)]]) {
    for (let i = 0; i < cnt; i++) {
      const s = Math.pow(Math.random(), 2.2) * 9 + 0.8;
      _e.set(rand(0, 6), rand(0, 6), rand(0, 6)); _q.setFromEuler(_e);
      m.compose(_p.set(side(xr[0], xr[1]), rand(-30, 40) * (Math.random() < 0.7 ? 0.4 : 1), -rand(0, 500)), _q, _s.set(s, s * rand(0.6, 1), s * rand(0.7, 1.2)));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}

function satellite(mt) {
  const mg = new Merger();
  mg.add(CYL, mt.hull, [0, 0, 0], [0, 0, Math.PI / 2], [1.2, 4, 1.2]);
  mg.add(BOX, mt.panel, [-7, 0, 0], [0, 0, 0], [9, 0.1, 3]);
  mg.add(BOX, mt.panel, [7, 0, 0], [0, 0, 0], [9, 0.1, 3]);
  mg.add(CYL6, mt.hullD, [0, 2.4, 0], [0, 0, 0], [0.1, 3, 0.1]);
  mg.add(SPH, mt.hullD, [0, 4, 0], [0, 0, 0], [1.4, 0.4, 1.4]);
  mg.add(SPHLO, mt.light, [2.1, 0, 0], [0, 0, 0], 0.25);
  return mg.build({ cast: false });
}

function spaceStation(mt) {
  // 巨型环形空间站，玩家从环心穿过
  const g = new THREE.Group();
  const mg = new Merger();
  const R = 58;
  mg.add(new THREE.TorusGeometry(R, 4.5, 14, 72), mt.hull);
  mg.add(new THREE.TorusGeometry(R + 4.6, 0.5, 6, 96), mt.light, [0, 0, 2.5]);
  mg.add(new THREE.TorusGeometry(R + 4.6, 0.5, 6, 96), mt.light, [0, 0, -2.5]);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    mg.add(BOX, i % 3 ? mt.hullD : mt.hull, [c * (R + 6), s * (R + 6), 0], [0, 0, a], [5, 4, 9]);
    mg.add(BOX, mt.warm, [c * (R + 8.6), s * (R + 6.5), 0], [0, 0, a], [0.4, 3, 7]);
    if (i % 4 === 0) {
      mg.add(BOX, mt.hullD, [c * (R + 20), s * (R + 20), 0], [0, 0, a], [26, 1, 1]);
      mg.add(BOX, mt.panel, [c * (R + 26), s * (R + 26), 0], [0, 0, a + Math.PI / 2], [10, 0.2, 20]);
    }
    if (i % 6 === 3) mg.add(CYL, mt.hull, [c * (R + 2), s * (R + 2), -10], [Math.PI / 2, 0, 0], [3, 16, 3]);
  }
  g.add(mg.build({ cast: false }));
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(R - 7, 0.6, 6, 96), mt.eng);
  g.add(ring2);
  g.userData.ring2 = ring2;
  return g;
}

function derelict(mt) {
  // 巨舰残骸：长 320 的战列舰
  const mg = new Merger();
  mg.add(BOX, mt.hull, [0, 0, 0], [0, 0, 0], [34, 18, 260]);
  mg.add(CONE4, mt.hull, [0, 0, -150], [-Math.PI / 2, Math.PI / 4, 0], [24, 40, 13]);
  mg.add(BOX, mt.hullD, [0, 12, 30], [0, 0, 0], [22, 8, 120]);
  mg.add(BOX, mt.hull, [0, 24, 60], [0, 0, 0], [14, 18, 26]);
  mg.add(BOX, mt.hullD, [0, 36, 64], [0, 0, 0], [20, 4, 10]);
  for (let i = 0; i < 6; i++) {
    const z = -90 + i * 26;
    mg.add(CYL, mt.hullD, [0, 10.5, z], [0, 0, 0], [5, 3, 5]);
    for (const x of [-1.4, 1.4]) mg.add(CYL6, mt.hull, [x, 11.5, z - 7], [Math.PI / 2, 0, 0], [0.7, 14, 0.7]);
  }
  for (let z = -120; z < 130; z += 12) for (const s of [-1, 1]) {
    mg.add(BOX, Math.random() < 0.55 ? mt.light : mt.hullD, [s * 17.1, rand(-6, 6), z], [0, 0, 0], [0.3, 0.8, rand(3, 7)]);
  }
  // 破损区
  for (let i = 0; i < 12; i++) mg.addM(jagged(new THREE.DodecahedronGeometry(rand(3, 8), 0), 0.4), mt.burn, new THREE.Matrix4().makeTranslation(rand(-14, 14), rand(-8, 9), rand(-20, 40)));
  for (const [x, y] of [[-9, -5], [9, -5], [-9, 6], [9, 6]]) {
    mg.add(CYL, mt.hullD, [x, y, 134], [Math.PI / 2, 0, 0], [5, 10, 5]);
    mg.add(new THREE.CircleGeometry(4.2, 24), mt.eng, [x, y, 139.2]);
  }
  return mg.build({ cast: false });
}

export function decorateSpace(world, dense) {
  const mt = L4M();
  const nb = [["160,60,200", "60,120,255"], ["255,110,90", "180,60,160"], ["60,200,220", "90,80,255"]];
  for (let i = 0; i < 5; i++) {
    const [a, b] = nb[i % 3];
    billboardLayer(world, nebulaTex(a, b, i), { w: rand(700, 1100), h: rand(500, 800), dist: rand(980, 1150), x: side(150, 650), y: rand(-80, 220), par: 0.02, opacity: 0.42, rot: rand(0, 3) });
    if (i >= 2) world.layers[world.layers.length - 1].td = false; // v6：俯视下只保留 2 层星云（全屏叠加层太多会拖慢填充率）
  }
  billboardLayer(world, galaxyTex("200,180,255"), { w: 240, h: 240, dist: 1180, x: -380, y: 260, par: 0.01, opacity: 0.6, rot: 0.5 });
  billboardLayer(world, galaxyTex("255,210,170"), { w: 150, h: 150, dist: 1180, x: 460, y: 140, par: 0.01, opacity: 0.5, rot: -0.8 });
  billboardLayer(world, galaxyTex("170,220,255"), { w: 110, h: 110, dist: 1180, x: 80, y: 330, par: 0.01, opacity: 0.45, rot: 1.6 });
  for (let k = 0; k < 2; k++) {
    const belt = asteroidBelt(mt, Math.round(140 * dense), [40, 220]);
    belt.position.z = -k * 520;
    put(world, belt, { span: 1040 });
  }
  for (let i = 0; i < Math.round(4 * dense); i++) {
    const s = satellite(mt);
    s.position.set(side(40, 120), rand(-10, 40), -rand(100, 1000));
    put(world, s, { span: 1100 });
    anim(world, s, (o, dt) => { o.rotation.y += dt * 0.15; o.rotation.z += dt * 0.05; });
  }
  world.setPiece(() => spaceStation(mt), { at: 0, z: -560, x: 0, y: 4, name: "环形空间站", tick: (o, dt) => { o.rotation.z += dt * 0.05; o.userData.ring2.rotation.z -= dt * 0.2; } });
  world.setPiece(() => derelict(mt), { at: 1300, z: -900, x: -130, y: -30, name: "巨舰残骸", tick: (o, dt) => { o.rotation.z += dt * 0.01; } });
}

/* =====================================================================
 * Lv5 · 母舰船体：堑壕飞行（无顶），船体凸起、能量导管、塔楼、远方上层建筑
 * ===================================================================== */
const L5M = () => ({
  hull: new THREE.MeshStandardMaterial({ map: hullTex(), color: 0x9aa6b8, roughness: 0.55, metalness: 0.4, emissive: 0x0c1622, emissiveIntensity: 1 }),
  hullD: new THREE.MeshStandardMaterial({ color: 0x2a323e, roughness: 0.6, metalness: 0.45 }),
  rib: new THREE.MeshStandardMaterial({ color: 0x7a8a9c, roughness: 0.4, metalness: 0.55 }),
  conduit: new THREE.MeshStandardMaterial({ color: 0x0a2a2a, emissive: 0x2ad8c8, emissiveIntensity: 0.9, roughness: 0.3 }),
  conduitR: new THREE.MeshStandardMaterial({ color: 0x2a0a18, emissive: 0xff8a2a, emissiveIntensity: 0.8, roughness: 0.3 }),
  window: new THREE.MeshStandardMaterial({ color: 0x0a1a1a, emissive: 0x6af0e0, emissiveIntensity: 0.55 }),
  pipe: new THREE.MeshStandardMaterial({ color: 0x4a5260, roughness: 0.45, metalness: 0.5 })
});
// v6：堑壕整体下沉到战斗平面以下（俯视时从上方看进堑壕），并加宽到接近整个战场
const FLOOR = -36, WALL = 30, TOP = -6;

function trenchSeg(mt, i, dense) {
  const mg = new Merger();
  const L = 80;
  mg.add(BOX, mt.hull, [0, FLOOR - 0.5, 0], [0, 0, 0], [WALL * 2 + 2, 1, L]);
  for (const s of [-1, 1]) {
    mg.add(BOX, mt.hull, [s * (WALL + 1), (FLOOR + TOP) / 2, 0], [0, 0, 0], [2, TOP - FLOOR, L]);
    // 外侧船体表面
    mg.add(BOX, mt.hull, [s * (WALL + 2 + 150), TOP - 0.5, 0], [0, 0, 0], [300, 1, L]);
    // 壁面阶梯与凸起
    mg.add(BOX, mt.hullD, [s * (WALL - 0.6), FLOOR + 3, 0], [0, 0, 0], [1.4, 6, L]);
    mg.add(BOX, mt.rib, [s * (WALL - 0.9), FLOOR + 6.3, 0], [0, 0, 0], [0.8, 0.6, L]);
    // 能量导管（缓慢呼吸发光）
    mg.add(CYL, s < 0 ? mt.conduit : mt.conduitR, [s * (WALL - 1.6), FLOOR + 8.5, 0], [Math.PI / 2, 0, 0], [0.55, L, 0.55]);
    mg.add(CYL, mt.pipe, [s * (WALL - 1.0), FLOOR + 12, 0], [Math.PI / 2, 0, 0], [0.4, L, 0.4]);
    mg.add(CYL, mt.pipe, [s * (WALL - 0.9), FLOOR + 13.2, 0], [Math.PI / 2, 0, 0], [0.3, L, 0.3]);
    for (let z = -L / 2 + 5; z < L / 2; z += 10) {
      mg.add(BOX, mt.rib, [s * (WALL - 0.5), (FLOOR + TOP) / 2, z], [0, 0, 0], [1, TOP - FLOOR, 1.2]);
      mg.add(CYL, mt.rib, [s * (WALL - 1.6), FLOOR + 8.5, z], [Math.PI / 2, 0, 0], [0.8, 0.8, 0.8]);
      mg.add(BOX, mt.window, [s * (WALL - 0.05), FLOOR + 17 + (z % 20 ? 0 : 2), z + 5], [0, 0, 0], [0.12, 1.2, 4.5]);
      // 墙面 greeble
      for (let k = 0; k < 2 + Math.round(2 * dense); k++) mg.add(BOX, Math.random() < 0.5 ? mt.hullD : mt.pipe, [s * (WALL - rand(0.2, 0.9)), rand(FLOOR + 14, TOP - 1), z + rand(-4, 4)], [0, 0, 0], [rand(0.4, 1.4), rand(0.6, 3), rand(1, 4)]);
    }
  }
  // 地面 greeble + 中央导轨
  mg.add(BOX, mt.conduit, [0, FLOOR + 0.06, 0], [0, 0, 0], [0.8, 0.1, L]);
  for (let k = 0; k < Math.round(28 * dense); k++) {
    const x = side(2, WALL - 3);
    mg.add(BOX, Math.random() < 0.6 ? mt.hullD : mt.rib, [x, FLOOR + 0.4, rand(-L / 2, L / 2)], [0, 0, 0], [rand(1, 4), rand(0.4, 1.6), rand(1, 6)]);
  }
  // 堑壕上方横梁（在飞行区上方）
  if (i % 2 === 0) {
    mg.add(BOX, mt.rib, [0, TOP + 2, 0], [0, 0, 0], [WALL * 2 + 4, 2.2, 3]);
    mg.add(BOX, mt.window, [0, TOP + 0.8, 1.55], [0, 0, 0], [WALL * 2, 0.3, 0.1]);
  }
  // 外侧船体：塔楼、穹顶、天线
  for (const s of [-1, 1]) {
    for (let k = 0; k < Math.round(4 * dense) + 1; k++) {
      const x = s * rand(WALL + 12, 160), z = rand(-L / 2, L / 2);
      const t = Math.random();
      if (t < 0.4) { const h = rand(2, 6.5); mg.add(BOX, mt.hullD, [x, TOP + h / 2, z], [0, 0, 0], [rand(6, 16), h, rand(6, 16)]); mg.add(BOX, mt.window, [x, TOP + h * 0.7, z], [0, 0, 0], [rand(6.2, 8), 0.6, rand(6.2, 8)]); }
      else if (t < 0.7) mg.add(SPH, mt.hull, [x, TOP, z], [0, 0, 0], [rand(5, 12), rand(1.5, 3.5), rand(5, 12)]);
      else { const h = rand(3, 7); mg.add(CYL6, mt.rib, [x, TOP + h / 2, z], [0, 0, 0], [0.5, h, 0.5]); mg.add(SPHLO, mt.conduitR, [x, TOP + h, z], [0, 0, 0], 0.9); }
    }
  }
  return mg.build({ cast: false });
}

function superstructure(mt) {
  // 远方上层建筑（视差层）：巨型尖塔群 + 反应堆环
  const mg = new Merger();
  for (let i = 0; i < 14; i++) {
    const x = (i - 6.5) * 70 + rand(-20, 20), h = rand(120, 340);
    mg.add(BOX, mt.hullD, [x, h / 2 - 60, rand(-40, 40)], [0, rand(0, 1), 0], [rand(20, 50), h, rand(20, 50)]);
    mg.add(CONE4, mt.hullD, [x, h - 60 + 30, 0], [0, 0.7, 0], [18, 60, 18]);
    for (let k = 0; k < 4; k++) mg.add(BOX, mt.window, [x, rand(-20, h - 80), rand(-30, 30)], [0, 0, 0], [rand(22, 52), 1.6, rand(22, 52)]);
  }
  mg.add(new THREE.TorusGeometry(160, 9, 10, 80), mt.rib, [0, 160, -60]);
  mg.add(new THREE.TorusGeometry(150, 2.5, 6, 80), mt.conduit, [0, 160, -56]);
  const g = mg.build({ cast: false });
  g.traverse((o) => { if (o.material) o.material = o.material.clone(); if (o.material) o.material.fog = false; });
  return g;
}

function energyGate(mt) {
  const mg = new Merger();
  for (const s of [-1, 1]) {
    mg.add(BOX, mt.hullD, [s * 17.4, 6, 0], [0, 0, 0], [1.6, 36, 6]);
    mg.add(CYL, mt.conduit, [s * 16.5, 6, 0], [0, 0, 0], [0.35, 32, 0.35]);
  }
  mg.add(BOX, mt.hullD, [0, 25, 0], [0, 0, 0], [38, 3, 6]);
  mg.add(BOX, mt.conduitR, [0, 23.3, 0], [0, 0, 0], [32, 0.4, 0.4]);
  const g = mg.build({ cast: false });
  const field = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ color: 0x44ffee, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  field.scale.set(28, 30, 1); field.position.y = 4;
  g.add(field);
  return g;
}

export function buildTrench(world, dense) {
  const mt = L5M();
  const segs = 11;
  for (let i = 0; i < segs; i++) {
    const seg = trenchSeg(mt, i, dense);
    seg.position.z = -i * 80;
    world.group.add(seg);
    world.recycle.push({ obj: seg, span: segs * 80, step: 80 });
  }
  const ss = superstructure(mt);
  world.group.add(ss);
  world.layers.push({ obj: ss, dist: 900, y: 0, par: 0.04, td: false });
  anim(world, new THREE.Object3D(), () => {
    const k = 0.75 + Math.sin(world.time * 0.9) * 0.2;
    mt.conduit.emissiveIntensity = k; mt.conduitR.emissiveIntensity = 0.55 + Math.sin(world.time * 0.7 + 1) * 0.18;
  });
  for (let i = 0; i < 4; i++) world.setPiece(() => { const g = energyGate(mt); g.scale.set(WALL / 18, 1, 1); return g; }, { at: 0, z: -240 - i * 260, x: 0, y: FLOOR + 12, name: "能量闸门" });
  // 光照：沿堑壕的柔和点光（挂在 group 上随堑壕走）
  for (let i = 0; i < 6; i++) {
    const l = new THREE.PointLight(i % 2 ? 0x44ffee : 0xffa040, 1.6, 80, 1.6);
    l.position.set(i % 2 ? 20 : -20, FLOOR + 14, -i * 90);
    world.group.add(l);
    world.recycle.push({ obj: l, span: 540, step: 90 });
  }
}
