import * as THREE from "three";
import { Merger } from "./scenery.js";

/* =====================================================================
 * v7 新增关卡场景：雷暴都市 / 沙漠峡谷 / 极地冰原 / 丛林遗迹 / 平流层边缘 / 异次元裂隙
 * 俯视镜头：地面是一张随镜头卷动的程序化贴图大地，上面散布合并后的 3D 地标（低于战斗平面），
 * 加天气粒子与关卡中段的大场面。全部程序化生成，没有外部素材。
 * ===================================================================== */

const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const side = (a, b) => (Math.random() < 0.5 ? -1 : 1) * rand(a, b);
const pick = (a) => a[(Math.random() * a.length) | 0];
const GC = {};
const G = (k, f) => GC[k] || (GC[k] = f());
const BOX = G("box", () => new THREE.BoxGeometry(1, 1, 1));
const CYL = G("cyl", () => new THREE.CylinderGeometry(1, 1, 1, 12));
const CYL6 = G("cyl6", () => new THREE.CylinderGeometry(1, 1, 1, 6));
const CONE = G("cone", () => new THREE.ConeGeometry(1, 1, 10));
const CONE4 = G("cone4", () => new THREE.ConeGeometry(1, 1, 4));
const CONE6 = G("cone6", () => new THREE.ConeGeometry(1, 1, 6));
const SPH = G("sph", () => new THREE.SphereGeometry(1, 14, 10));
const SPHLO = G("sphlo", () => new THREE.SphereGeometry(1, 8, 6));
const ICO = G("ico", () => new THREE.IcosahedronGeometry(1, 0));
const OCT = G("oct", () => new THREE.OctahedronGeometry(1, 0));
const DODE = G("dode", () => new THREE.DodecahedronGeometry(1, 0));
const PLANE = G("plane", () => new THREE.PlaneGeometry(1, 1));
const RX = -Math.PI / 2;

function ctex(w, h, draw, { repeat = [1, 1], srgb = true, wrap = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 8;
  return t;
}
/* 可平铺的随机点 / 斑块：在四周镜像绘制，保证贴图无缝 */
function tiled(g, w, h, x, y, f) { for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) f(x + dx, y + dy); }
function blob(g, w, h, x, y, r, col) {
  tiled(g, w, h, x, y, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, "0)")); g.fillStyle = gr; g.fillRect(X - r, Y - r, r * 2, r * 2); });
}
function noiseFill(g, w, h, base, amt = 18, n = 9000) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * amt / 255})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
}

/* 地面：平面跟随镜头，贴图偏移与卷动同步 */
function groundPlane(world, { map, emap = null, y, W = 1000, H = 1400, color = 0xffffff, rough = 0.92, metal = 0, emissive = 0xffffff, ei = 1, basic = false, opacity = 1, add = false, drift = 0, ahead = 300 }) {
  const mat = basic
    ? new THREE.MeshBasicMaterial({ map, color, transparent: opacity < 1 || add, opacity, depthWrite: !(add || opacity < 1), blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })
    : new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: metal, emissiveMap: emap, emissive: emap ? emissive : 0x000000, emissiveIntensity: ei });
  const m = new THREE.Mesh(PLANE, mat);
  m.scale.set(W, H, 1);
  m.rotation.x = RX;
  m.position.y = y;
  m.receiveShadow = !basic;
  m.frustumCulled = false;
  m.renderOrder = add ? -2 : -6;
  world.group.add(m);
  world.grounds.push({ mesh: m, texs: [map, emap].filter(Boolean), H, y, drift, ahead });
  return m;
}
function put(world, obj, opt = {}) {
  world.group.add(obj);
  world.recycle.push({ obj, span: opt.span || 1000, x: obj.position.x, y: obj.position.y, onRecycle: opt.onRecycle, spin: opt.spin });
  return obj;
}
function anim(world, obj, fn) { obj.userData.tick = fn; world.ticks.push(obj); return obj; }

/* 天气粒子：在镜头周围的盒子里循环，随风向屏幕下方 / 侧向漂移（雨、雪、沙、孢子、虚空尘） */
const WX_VERT = `
uniform float uTime; uniform vec3 uCenter; uniform vec2 uWind; uniform float uSize; uniform float uY0; uniform float uY1;
attribute float aSeed; varying float vA;
void main(){
  vec3 p = position;
  float sp = 0.6 + aSeed * 0.8;
  p.z = uCenter.z + mod(p.z + uTime * uWind.y * sp - uCenter.z + 400.0, 420.0) - 360.0;
  p.x = uCenter.x + mod(p.x + uTime * uWind.x * sp + sin(uTime * 0.7 + aSeed * 40.0) * 2.0 - uCenter.x + 150.0, 300.0) - 150.0;
  p.y = mix(uY0, uY1, fract(aSeed * 7.13));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = 0.35 + 0.65 * fract(aSeed * 13.7);
  gl_PointSize = uSize * (0.7 + aSeed) * (240.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const WX_FRAG = `
uniform vec3 uColor; uniform float uOpacity; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(c)) * vA * uOpacity; gl_FragColor = vec4(uColor, a); }`;
function weather(world, { count, color, wind = [0, 30], size = 2, y0 = -30, y1 = 0, opacity = 0.7, add = false }) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = rand(-150, 150); pos[i * 3 + 1] = 0; pos[i * 3 + 2] = rand(-420, 0); seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(color) }, uWind: { value: new THREE.Vector2(wind[0], wind[1]) }, uSize: { value: size }, uY0: { value: y0 }, uY1: { value: y1 }, uOpacity: { value: opacity } },
    vertexShader: WX_VERT, fragmentShader: WX_FRAG, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending
  });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  world.group.add(p);
  world.embers.push(p);   // world.update 会推进 uTime 并设置 uCenter
  return p;
}
function tintClouds(world, from, color, op) { for (let i = from; i < world.clouds.length; i++) { world.clouds[i].color.set(color); if (op != null) world.clouds[i].op = op * rand(0.7, 1.1); } }
function glow(color, ei = 1.2) { return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: ei, roughness: 0.5 }); }
function addMat(color, opacity = 0.5) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); }

/* =====================================================================
 * Lv3 · 雷暴都市：夜色城市 / 霓虹街道 / 探照灯 / 雷暴闪电 / 电视塔 / 高架桥 / 体育场
 * ===================================================================== */
function cityGroundTex() {
  const W = 1024;
  const base = ctex(W, W, (g, w, h) => {
    noiseFill(g, w, h, "#161a22", 22, 14000);
    // 街区地块
    for (let bx = 0; bx < 4; bx++) for (let by = 0; by < 4; by++) {
      const x = bx * 256 + 26, y = by * 256 + 26;
      g.fillStyle = pick(["#20242e", "#1c222a", "#252830", "#1a2026"]); g.fillRect(x, y, 204, 204);
      for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(${pick(["40,46,60", "30,34,44", "52,56,66"])},0.9)`; g.fillRect(x + rand(0, 150), y + rand(0, 150), rand(20, 60), rand(20, 60)); }
      if (Math.random() < 0.25) { g.fillStyle = "#1c3020"; g.fillRect(x + 20, y + 20, 160, 160); }   // 公园
    }
    // 道路与车道线
    g.fillStyle = "#0c0e12";
    for (let i = 0; i < 4; i++) { g.fillRect(i * 256 - 14, 0, 28, h); g.fillRect(0, i * 256 - 14, w, 28); }
    g.strokeStyle = "rgba(230,190,90,.55)"; g.setLineDash([10, 12]); g.lineWidth = 2;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(i * 256, 0); g.lineTo(i * 256, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 256); g.lineTo(w, i * 256); g.stroke(); }
    g.setLineDash([]);
  }, { repeat: [3, 4] });
  const emap = ctex(W, W, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 32; k++) {
      blob(g, w, h, i * 256 + 18, k * 32, 9, "rgba(255,170,80,.75)");
      blob(g, w, h, k * 32, i * 256 + 18, 9, "rgba(255,170,80,.75)");
    }
    // 车流光带（白色车头灯 / 红色尾灯）
    for (let n = 0; n < 160; n++) {
      const vert = Math.random() < 0.5, lane = irand(0, 3) * 256 + (Math.random() < 0.5 ? -6 : 6), at = rand(0, w), len = rand(8, 26);
      g.fillStyle = Math.random() < 0.5 ? "rgba(255,250,230,.9)" : "rgba(255,60,50,.85)";
      if (vert) g.fillRect(lane - 1.5, at, 3, len); else g.fillRect(at, lane - 1.5, len, 3);
    }
    // 窗户 / 霓虹招牌的地面反光
    for (let n = 0; n < 70; n++) blob(g, w, h, rand(0, w), rand(0, h), rand(6, 16), pick(["rgba(255,80,200,.55)", "rgba(80,220,255,.55)", "rgba(255,210,120,.45)"]));
  }, { repeat: [3, 4] });
  return { base, emap };
}
function cityMats() {
  const win = (lit) => ctex(128, 256, (g, w, h) => {
    g.fillStyle = "#1e2430"; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 4; y += 10) for (let x = 6; x < w - 4; x += 10) {
      const on = Math.random() < lit;
      g.fillStyle = on ? `rgba(${pick(["255,214,150", "200,230,255", "255,240,200"])},${0.6 + Math.random() * 0.4})` : `rgba(14,18,26,.9)`;
      g.fillRect(x, y, 6, 6);
    }
  }, { wrap: false });
  const w1 = win(0.48), w2 = win(0.3);
  return {
    t1: new THREE.MeshStandardMaterial({ map: w1, emissiveMap: w1, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.45, metalness: 0.5, color: 0x9aa4b8 }),
    t2: new THREE.MeshStandardMaterial({ map: w2, emissiveMap: w2, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.35, metalness: 0.65, color: 0x7a8aa8 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.85, metalness: 0.2 }),
    roof2: new THREE.MeshStandardMaterial({ color: 0x3a4050, roughness: 0.7, metalness: 0.3 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x3a3e48, roughness: 0.6, emissive: 0x204060, emissiveIntensity: 0.3 }),
    red: glow(0xff3030, 1.6), cyan: glow(0x40e0ff, 1.4), pink: glow(0xff40c0, 1.4), amber: glow(0xffb040, 1.3),
    steel: new THREE.MeshStandardMaterial({ color: 0x8a92a0, roughness: 0.35, metalness: 0.85 }),
    beam: addMat(0xbfd8ff, 0.07)
  };
}
function cityBlock(mt, Y) {
  const mg = new Merger();
  const n = irand(5, 9);
  for (let i = 0; i < n; i++) {
    const w = rand(3.5, 7.5), d = rand(3.5, 7.5), h = Math.random() < 0.2 ? rand(26, 40) : rand(6, 20);
    const x = rand(-12, 12), z = rand(-12, 12);
    mg.add(BOX, Math.random() < 0.5 ? mt.t1 : mt.t2, [x, Y + h / 2, z], [0, 0, 0], [w, h, d]);
    mg.add(BOX, mt.roof, [x, Y + h + 0.3, z], [0, 0, 0], [w * 0.98, 0.6, d * 0.98]);
    if (Math.random() < 0.6) mg.add(BOX, mt.roof2, [x + rand(-w / 4, w / 4), Y + h + 1.2, z + rand(-d / 4, d / 4)], [0, 0, 0], [rand(2, 4), 1.4, rand(2, 4)]);
    if (h > 28) { mg.add(CYL, mt.steel, [x, Y + h + 4, z], [0, 0, 0], [0.25, 7, 0.25]); mg.add(SPHLO, mt.red, [x, Y + h + 7.6, z], [0, 0, 0], 0.6); }
    if (Math.random() < 0.25) mg.add(CYL, mt.pad, [x, Y + h + 0.7, z], [0, 0, 0], [Math.min(w, d) * 0.4, 0.2, Math.min(w, d) * 0.4]);
    if (Math.random() < 0.45) mg.add(BOX, pick([mt.pink, mt.cyan, mt.amber]), [x + w / 2 + 0.1, Y + h * rand(0.5, 0.85), z], [0, 0, 0], [0.2, rand(2, 5), rand(3, 6)]);
  }
  return mg.build();
}
function tvTower(mt, Y) {
  const g = new Merger();
  g.add(CYL, mt.steel, [0, Y + 24, 0], [0, 0, 0], [2.2, 48, 2.2]);
  g.add(SPH, mt.t2, [0, Y + 40, 0], [0, 0, 0], [7, 4.5, 7]);
  g.add(CYL, mt.cyan, [0, Y + 40, 0], [0, 0, 0], [7.2, 0.6, 7.2]);
  g.add(SPH, mt.t1, [0, Y + 26, 0], [0, 0, 0], 3.6);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; g.add(BOX, mt.steel, [Math.cos(a) * 5, Y + 6, Math.sin(a) * 5], [0, -a, 0.35], [1.2, 14, 1.2]); }
  g.add(CYL, mt.steel, [0, Y + 52, 0], [0, 0, 0], [0.3, 10, 0.3]);
  g.add(SPHLO, mt.red, [0, Y + 57, 0], [0, 0, 0], 0.9);
  const o = g.build(); o.userData.label = "雷暴电视塔"; return o;
}
function skyway(mt, Y) {
  const grp = new THREE.Group();
  const mg = new Merger();
  mg.add(BOX, mt.roof2, [0, Y + 16, 0], [0, 0, 0], [420, 1.6, 10]);
  for (let x = -200; x <= 200; x += 25) mg.add(BOX, mt.roof, [x, Y + 8, 0], [0, 0, 0], [2.5, 16, 3]);
  for (const s of [-1, 1]) for (let x = -200; x <= 200; x += 6) mg.add(BOX, mt.amber, [x, Y + 17.2, s * 4.6], [0, 0, 0], [0.4, 0.4, 0.4]);
  grp.add(mg.build());
  const cars = new THREE.Group(); cars.name = "cars";
  const head = new THREE.MeshBasicMaterial({ color: 0xfff6d8 }), tail = new THREE.MeshBasicMaterial({ color: 0xff3a30 });
  for (let i = 0; i < 26; i++) { const c = new THREE.Mesh(BOX, i % 2 ? head : tail); c.name = "car"; c.scale.set(2.2, 0.5, 1); c.position.set(rand(-200, 200), Y + 17.2, i % 2 ? 2 : -2); c.userData.v = (i % 2 ? 1 : -1) * rand(18, 30); cars.add(c); }
  grp.add(cars);
  grp.userData.cars = cars;
  return grp;
}
function stadium(mt, Y) {
  const mg = new Merger();
  mg.add(new THREE.TorusGeometry(26, 5, 8, 32), mt.roof2, [0, Y + 6, 0], [Math.PI / 2, 0, 0], [1, 1.3, 1]);
  mg.add(CYL, new THREE.MeshStandardMaterial({ color: 0x2a6a3a, roughness: 0.9 }), [0, Y + 1, 0], [0, 0, 0], [24, 1, 30]);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; mg.add(CYL, mt.steel, [Math.cos(a) * 34, Y + 14, Math.sin(a) * 42], [0, 0, 0], [0.6, 28, 0.6]); mg.add(BOX, mt.amber, [Math.cos(a) * 34, Y + 28.5, Math.sin(a) * 42], [0, -a, 0], [5, 2.5, 0.6]); }
  return mg.build();
}
function buildCity(world, shadows, dense, info) {
  const Y = info.tdGround;
  const sunDir = new THREE.Vector3(0.25, 0.6, -1);
  world.makeSky(0x04060e, 0x1a2238, 0x0a0e18, sunDir, 0x8899cc, 0);
  world.lights({ hemiSky: 0x8a9ac8, hemiGround: 0x1a2030, hemiInt: 1.0, amb: 0.42, sunColor: 0xa8b8ff, sunInt: 1.15, sunDir, shadows });
  const { base, emap } = cityGroundTex();
  groundPlane(world, { map: base, emap, y: Y, rough: 0.75, metal: 0.25, color: 0xb0b6c4, ei: 1.25 });
  const mt = cityMats();
  const nb = Math.round(40 * dense);
  for (let i = 0; i < nb; i++) {
    const b = cityBlock(mt, Y);
    b.position.set(rand(-170, 170), 0, -rand(40, 1000));
    put(world, b, { span: 1000, onRecycle: (o) => { o.position.x = rand(-170, 170); o.rotation.y = pick([0, Math.PI / 2]); } });
  }
  // 探照灯光柱：从楼顶扫向夜空（俯视下呈淡蓝色扫动的扇形）
  for (let i = 0; i < Math.round(5 * dense); i++) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.ConeGeometry(4, 60, 16, 1, true), mt.beam);
    beam.position.y = 30; beam.name = "beam";
    const piv = new THREE.Group(); piv.name = "piv"; piv.position.y = Y + 20; piv.add(beam); piv.rotation.z = 0.9;
    g.add(piv);
    g.position.set(side(30, 150), 0, -rand(40, 900));
    put(world, g, { span: 900 });
    const ph = rand(0, 6);
    anim(world, g, (o, dt, t) => { const p = o.getObjectByName("piv"); p.rotation.y = t * 0.35 + ph; p.rotation.z = 0.75 + Math.sin(t * 0.5 + ph) * 0.2; });
  }
  // 雷暴云（低空暗云）
  const c0 = world.clouds.length;
  for (let i = 0; i < 16 * dense; i++) world.addCloud(side(30, 200), rand(-14, -4), -rand(40, 900), 1.2);
  tintClouds(world, c0, 0x5a6278, 0.45);
  weather(world, { count: Math.round(1600 * dense), color: 0xa8c8ff, wind: [-6, 95], size: 1.6, y0: -26, y1: 2, opacity: 0.55 });
  // 闪电：间隔 5~10 秒，柔和地照亮全场（不刺眼），地面出现一道分叉的电光
  const boltMat = new THREE.LineBasicMaterial({ color: 0xd8e8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = []; let x = 0, z = 0;
  for (let i = 0; i < 14; i++) { const nx = x + rand(-6, 6), nz = z - rand(5, 9); pts.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(nx, 0, nz)); if (Math.random() < 0.3) pts.push(new THREE.Vector3(nx, 0, nz), new THREE.Vector3(nx + rand(-10, 10), 0, nz - rand(4, 10))); x = nx; z = nz; }
  const bolt = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), boltMat);
  bolt.position.y = Y + 30;
  world.group.add(bolt);
  let next = rand(3, 6), flash = 0;
  const amb0 = world.amb.intensity, hemi0 = world.hemi.intensity;
  anim(world, new THREE.Object3D(), (o, dt) => {
    next -= dt;
    if (next <= 0) { next = rand(5, 10); flash = 1; bolt.position.x = side(10, 60); bolt.position.z = world.lp - rand(40, 110); bolt.rotation.y = rand(-0.5, 0.5); }
    flash = Math.max(0, flash - dt * 3.2);
    const k = flash * flash;
    world.amb.intensity = amb0 + k * 0.55;
    world.hemi.intensity = hemi0 + k * 0.5;
    boltMat.opacity = Math.min(1, k * 1.4);
  });
  world.setPiece(() => tvTower(mt, Y), { at: 250, z: -380, x: 70, name: "雷暴电视塔" });
  world.setPiece(() => skyway(mt, Y), { at: 1100, z: -420, x: 0, name: "城市高架", tick: (o, dt) => { for (const c of o.userData.cars.children) { c.position.x += c.userData.v * dt; if (c.position.x > 200) c.position.x -= 400; if (c.position.x < -200) c.position.x += 400; } } });
  world.setPiece(() => stadium(mt, Y), { at: 1900, z: -400, x: -60, name: "体育场" });
}

/* =====================================================================
 * Lv4 · 沙漠峡谷：沙丘 / 台地 / 峡谷岩壁 / 绿洲 / 金字塔 / 方尖碑阵 / 沉睡巨舰
 * ===================================================================== */
function sandTex() {
  return ctex(1024, 1024, (g, w, h) => {
    noiseFill(g, w, h, "#d6ad72", 26, 22000);
    for (let i = 0; i < 40; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(60, 180), pick(["rgba(232,196,140,.5)", "rgba(190,140,86,.45)", "rgba(240,210,160,.4)"]));
    // 沙丘波纹（周期性正弦，无缝）
    for (let k = 0; k < 70; k++) {
      const y0 = rand(0, h), amp = rand(6, 20), ph = rand(0, 6.28), dark = Math.random() < 0.5;
      g.strokeStyle = dark ? "rgba(150,100,56,.28)" : "rgba(255,236,196,.35)"; g.lineWidth = rand(1.5, 4);
      for (const dy of [-h, 0, h]) { g.beginPath(); for (let x = 0; x <= w; x += 8) { const y = y0 + dy + Math.sin(x / w * Math.PI * 2 * 3 + ph) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    }
    // 干涸河床
    g.strokeStyle = "rgba(140,96,60,.5)"; g.lineWidth = 16;
    for (const dx of [-w, 0, w]) { g.beginPath(); for (let y = 0; y <= h; y += 8) { const x = dx + w * 0.62 + Math.sin(y / h * Math.PI * 2) * 90 + Math.sin(y / h * Math.PI * 6) * 20; y ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${pick(["120,84,50", "90,64,40", "160,120,80"])},.6)`; const x = rand(0, w), y = rand(0, h), r = rand(1, 4); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }, { repeat: [3, 4] });
}
function desertMats() {
  const strata = ctex(64, 256, (g, w, h) => { const cols = ["#b0623a", "#c8804a", "#a0522e", "#d89a5c", "#8a4428", "#c07040", "#e0aa70"]; let y = 0; while (y < h) { const t = rand(8, 30); g.fillStyle = pick(cols); g.fillRect(0, y, w, t); y += t; } }, { wrap: false });
  return {
    rock: new THREE.MeshStandardMaterial({ map: strata, color: 0xffffff, roughness: 0.95, flatShading: true }),
    rockT: new THREE.MeshStandardMaterial({ color: 0xc89060, roughness: 0.95, flatShading: true }),
    sand: new THREE.MeshStandardMaterial({ color: 0xe0bc84, roughness: 1, flatShading: true }),
    stone: new THREE.MeshStandardMaterial({ color: 0xd8c098, roughness: 0.8, flatShading: true }),
    gold: new THREE.MeshStandardMaterial({ color: 0xe0b050, roughness: 0.3, metalness: 0.85 }),
    green: new THREE.MeshStandardMaterial({ color: 0x4a8a3a, roughness: 0.8, flatShading: true }),
    cactus: new THREE.MeshStandardMaterial({ color: 0x5a8a4a, roughness: 0.8 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x7a5030, roughness: 0.9 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2a9ab8, roughness: 0.1, metalness: 0.3, emissive: 0x0a3a4a, emissiveIntensity: 0.4 }),
    hull: new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.6, metalness: 0.6 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.9, metalness: 0.3 }),
    glow: glow(0x40d8ff, 1.4)
  };
}
function mesa(mt, Y) {
  const mg = new Merger();
  const r = rand(10, 22), h = rand(14, 34);
  const geo = new THREE.CylinderGeometry(r * 0.85, r, h, irand(6, 9), 3);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + rand(-0.12, 0.12); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  geo.computeVertexNormals();
  mg.add(geo, mt.rock, [0, Y + h / 2, 0], [0, rand(0, 3), 0], [1, 1, rand(0.6, 1.2)]);
  mg.add(CYL6, mt.rockT, [0, Y + h + 0.2, 0], [0, 0, 0], [r * 0.8, 0.5, r * 0.8]);
  for (let i = 0; i < irand(2, 5); i++) mg.add(DODE, mt.rockT, [side(r, r + 8), Y + rand(1, 3), side(0, r)], [rand(0, 3), rand(0, 3), 0], rand(2, 4.5));
  return mg.build();
}
function canyonWall(mt, Y, s) {
  const mg = new Merger();
  for (let i = 0; i < 5; i++) {
    const h = rand(18, 34);
    const geo = new THREE.BoxGeometry(rand(16, 26), h, rand(26, 40), 2, 3, 2);
    const p = geo.attributes.position; for (let k = 0; k < p.count; k++) { p.setX(k, p.getX(k) + rand(-1.6, 1.6)); p.setZ(k, p.getZ(k) + rand(-1.6, 1.6)); }
    geo.computeVertexNormals();
    mg.add(geo, mt.rock, [s * rand(0, 10), Y + h / 2, -i * 30 + rand(-4, 4)], [0, rand(-0.2, 0.2), 0]);
  }
  return mg.build();
}
function cactusPatch(mt, Y) {
  const mg = new Merger();
  for (let i = 0; i < irand(3, 7); i++) {
    const x = rand(-12, 12), z = rand(-12, 12), h = rand(3, 7);
    mg.add(CYL, mt.cactus, [x, Y + h / 2, z], [0, 0, 0], [0.45, h, 0.45]);
    if (Math.random() < 0.7) { mg.add(CYL, mt.cactus, [x + 0.9, Y + h * 0.6, z], [0, 0, 0], [0.3, h * 0.4, 0.3]); mg.add(CYL, mt.cactus, [x + 0.5, Y + h * 0.45, z], [0, 0, Math.PI / 2], [0.28, 1, 0.28]); }
  }
  for (let i = 0; i < 4; i++) mg.add(DODE, mt.rockT, [rand(-14, 14), Y + 0.5, rand(-14, 14)], [rand(0, 3), 0, 0], rand(0.8, 2));
  return mg.build();
}
function oasis(mt, Y) {
  const mg = new Merger();
  mg.add(CYL, mt.water, [0, Y + 0.3, 0], [0, 0, 0], [12, 0.4, 8]);
  mg.add(CYL, mt.green, [0, Y + 0.15, 0], [0, 0, 0], [16, 0.3, 11]);
  for (let i = 0; i < 9; i++) {
    const a = rand(0, 6.28), r = rand(11, 15), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.75, h = rand(6, 10);
    mg.add(CYL, mt.trunk, [x, Y + h / 2, z], [rand(-0.2, 0.2), 0, rand(-0.2, 0.2)], [0.3, h, 0.3]);
    for (let k = 0; k < 5; k++) { const b = k / 5 * 6.28; mg.add(CONE, mt.green, [x + Math.cos(b) * 1.6, Y + h, z + Math.sin(b) * 1.6], [Math.sin(b) * 1.2, 0, -Math.cos(b) * 1.2], [0.7, 3.5, 0.25]); }
  }
  return mg.build();
}
function pyramid(mt, Y) {
  const mg = new Merger();
  mg.add(CONE4, mt.stone, [0, Y + 22, 0], [0, Math.PI / 4, 0], [46, 44, 46]);
  mg.add(CONE4, mt.gold, [0, Y + 42.5, 0], [0, Math.PI / 4, 0], [5.4, 4, 5.4]);
  for (const s of [-1, 1]) { mg.add(CONE4, mt.stone, [s * 58, Y + 11, 30], [0, Math.PI / 4, 0], [22, 22, 22]); }
  for (let i = 0; i < 10; i++) { mg.add(BOX, mt.stone, [-14 + (i % 2) * 28, Y + 4, 52 + Math.floor(i / 2) * 12], [0, 0, 0], [3, 8, 3]); }
  mg.add(BOX, mt.stone, [0, Y + 6, 48], [0, 0, 0], [8, 12, 20]);
  return mg.build();
}
function obelisks(mt, Y) {
  const g = new Merger();
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(BOX, mt.stone, [Math.cos(a) * 26, Y + 11, Math.sin(a) * 26], [0, a, 0], [3, 22, 3]); g.add(CONE4, mt.gold, [Math.cos(a) * 26, Y + 23, Math.sin(a) * 26], [0, a + Math.PI / 4, 0], [2.2, 2.6, 2.2]); }
  g.add(CYL, mt.glow, [0, Y + 0.6, 0], [0, 0, 0], [7, 0.3, 7]);
  g.add(OCT, mt.glow, [0, Y + 9, 0], [0, 0, 0], [3, 5, 3]);
  return g.build();
}
function sandShip(mt, Y) {
  const mg = new Merger();
  mg.add(CYL, mt.hull, [0, Y + 4, 0], [Math.PI / 2, 0, 0.25], [9, 90, 7]);
  mg.add(CONE, mt.hull, [0, Y + 4, -50], [-Math.PI / 2, 0, 0], [9, 14, 7]);
  for (let i = 0; i < 6; i++) mg.add(BOX, mt.rust, [rand(-6, 6), Y + 9, -36 + i * 14], [0, 0, rand(-0.3, 0.3)], [rand(4, 9), rand(2, 6), rand(4, 8)]);
  for (let i = 0; i < 10; i++) mg.add(DODE, mt.sand, [side(6, 14), Y + 1, rand(-45, 45)], [0, rand(0, 3), 0], [rand(4, 9), rand(1.5, 3), rand(4, 9)]);
  return mg.build();
}
function buildDesert(world, shadows, dense, info) {
  const Y = info.tdGround;
  const sunDir = new THREE.Vector3(0.5, 0.55, -1);
  world.makeSky(0x5a8ac8, 0xf0d0a0, 0xe0b880, sunDir, 0xffe0a0, 0);
  world.lights({ hemiSky: 0xfff0d0, hemiGround: 0x8a5a30, hemiInt: 0.7, amb: 0.36, sunColor: 0xffe2b0, sunInt: 2.5, sunDir, shadows });
  groundPlane(world, { map: sandTex(), y: Y, rough: 1, color: 0xffffff });
  const mt = desertMats();
  for (let i = 0; i < Math.round(10 * dense); i++) { const m = mesa(mt, Y); m.position.set(side(50, 190), 0, -rand(40, 1000)); put(world, m, { span: 1000, onRecycle: (o) => { o.position.x = side(50, 190); } }); }
  for (const s of [-1, 1]) for (let i = 0; i < Math.round(5 * dense) + 2; i++) { const w = canyonWall(mt, Y, s); w.position.set(s * rand(150, 185), 0, -i * 190 - rand(0, 60)); put(world, w, { span: 1000 }); }
  for (let i = 0; i < Math.round(12 * dense); i++) { const c = cactusPatch(mt, Y); c.position.set(rand(-160, 160), 0, -rand(40, 1000)); put(world, c, { span: 1000, onRecycle: (o) => { o.position.x = rand(-160, 160); } }); }
  for (let i = 0; i < Math.max(1, Math.round(2 * dense)); i++) { const o = oasis(mt, Y); o.position.set(side(40, 140), 0, -rand(200, 1000)); put(world, o, { span: 1100, onRecycle: (ob) => { ob.position.x = side(40, 140); } }); }
  const c0 = world.clouds.length;
  for (let i = 0; i < 14 * dense; i++) world.addCloud(rand(-200, 200), rand(-22, -12), -rand(40, 900), 0.9);
  tintClouds(world, c0, 0xe8c898, 0.32);   // 低空扬沙
  weather(world, { count: Math.round(1100 * dense), color: 0xe8c890, wind: [22, 26], size: 1.5, y0: -26, y1: 0, opacity: 0.45 });
  world.setPiece(() => pyramid(mt, Y), { at: 200, z: -420, x: -90, name: "沙海金字塔" });
  world.setPiece(() => obelisks(mt, Y), { at: 1100, z: -400, x: 60, name: "方尖碑阵" });
  world.setPiece(() => sandShip(mt, Y), { at: 1900, z: -420, x: 0, name: "沉睡巨舰" });
}

/* =====================================================================
 * Lv5 · 极地冰原：冰盖 / 冰裂水道 / 冰山 / 冰晶 / 极光 / 科考站 / 冰封沉船 / 冰门
 * ===================================================================== */
function iceTex() {
  return ctex(1024, 1024, (g, w, h) => {
    noiseFill(g, w, h, "#dfeef8", 14, 16000);
    for (let i = 0; i < 50; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(50, 160), pick(["rgba(190,220,240,.55)", "rgba(250,252,255,.6)", "rgba(170,205,230,.4)"]));
    // 冰裂水道（深蓝色海水，周期性蜿蜒，无缝）
    for (const [cx, amp, wd] of [[0.3, 70, 34], [0.78, 50, 20]]) for (const dx of [-w, 0, w]) {
      g.strokeStyle = "#0e3a5a"; g.lineWidth = wd; g.lineCap = "round"; g.beginPath();
      for (let y = 0; y <= h; y += 8) { const x = dx + w * cx + Math.sin(y / h * Math.PI * 2) * amp + Math.sin(y / h * Math.PI * 8) * 10; y ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke(); g.strokeStyle = "rgba(120,200,240,.45)"; g.lineWidth = 3; g.stroke();
    }
    // 裂纹
    g.strokeStyle = "rgba(80,130,170,.3)"; g.lineWidth = 1;
    for (let i = 0; i < 70; i++) { let x = rand(0, w), y = rand(0, h); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rand(-30, 30); y += rand(-30, 30); g.lineTo(x, y); } g.stroke(); }
    // 雪堆
    for (let i = 0; i < 80; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(8, 26), "rgba(255,255,255,.8)");
  }, { repeat: [3, 4] });
}
function iceMats() {
  return {
    ice: new THREE.MeshStandardMaterial({ color: 0xc8dcec, roughness: 0.3, metalness: 0.05, flatShading: true }),
    iceB: new THREE.MeshStandardMaterial({ color: 0x9ad0f0, roughness: 0.2, metalness: 0.1, flatShading: true, emissive: 0x1a5a80, emissiveIntensity: 0.25 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.1, metalness: 0.2, flatShading: true, emissive: 0x3ab8ff, emissiveIntensity: 0.45, transparent: true, opacity: 0.88 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }),
    hull: new THREE.MeshStandardMaterial({ color: 0xc83a2a, roughness: 0.5, metalness: 0.4 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.5, metalness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.5, metalness: 0.6 }),
    solar: new THREE.MeshStandardMaterial({ color: 0x1a3a7a, roughness: 0.2, metalness: 0.8, emissive: 0x0a1a40, emissiveIntensity: 0.5 }),
    lamp: glow(0xffc070, 1.4), red: glow(0xff4030, 1.4)
  };
}
function iceberg(mt, Y) {
  const mg = new Merger();
  const R = rand(3.5, 8);
  const geo = new THREE.IcosahedronGeometry(R, 1);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + rand(-0.22, 0.22); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9, p.getZ(i) * k); }
  geo.computeVertexNormals();
  mg.add(geo, mt.ice, [0, Y + R * 0.15, 0], [0, rand(0, 3), 0], [1, rand(0.45, 0.8), rand(0.8, 1.3)]);
  mg.add(CYL6, mt.iceB, [0, Y + 0.2, 0], [0, 0, 0], [R * 1.25, 0.4, R * 1.35]);
  for (let i = 0; i < irand(0, 3); i++) mg.add(CONE6, mt.crystal, [rand(-R / 2, R / 2), Y + R * 0.6, rand(-R / 2, R / 2)], [rand(-0.3, 0.3), 0, rand(-0.3, 0.3)], [rand(1, 2), rand(4, 9), rand(1, 2)]);
  return mg.build();
}
function crystalField(mt, Y) {
  const mg = new Merger();
  for (let i = 0; i < irand(5, 10); i++) mg.add(CONE6, mt.crystal, [rand(-10, 10), Y + 3, rand(-10, 10)], [rand(-0.5, 0.5), rand(0, 3), rand(-0.5, 0.5)], [rand(0.8, 2), rand(4, 12), rand(0.8, 2)]);
  for (let i = 0; i < 4; i++) mg.add(DODE, mt.snow, [rand(-12, 12), Y + 0.5, rand(-12, 12)], [0, 0, 0], [rand(2, 4), rand(0.6, 1.4), rand(2, 4)]);
  return mg.build();
}
function auroraTex() {
  return ctex(512, 128, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const k = 0.5 + 0.5 * Math.sin(x / w * Math.PI * 6) * Math.sin(x / w * Math.PI * 2.3);
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(160,80,255,0)"); gr.addColorStop(0.35, `rgba(120,90,255,${0.25 * k})`); gr.addColorStop(0.6, `rgba(60,255,170,${0.7 * k})`); gr.addColorStop(1, "rgba(60,255,170,0)");
      g.fillStyle = gr; g.fillRect(x, 0, 1, h);
    }
  }, { wrap: false });
}
function station(mt, Y) {
  const grp = new THREE.Group();
  const mg = new Merger();
  for (const [x, z, r] of [[0, 0, 7], [14, 6, 5], [-12, 8, 4.5]]) { mg.add(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mt.white, [x, Y, z], [0, 0, 0], r); mg.add(CYL, mt.red, [x, Y + 0.4, z], [0, 0, 0], [r * 1.02, 0.4, r * 1.02]); }
  mg.add(BOX, mt.white, [0, Y + 2, 18], [0, 0, 0], [24, 4, 6]);
  for (let i = 0; i < 6; i++) mg.add(BOX, mt.solar, [-22 + i * 3.6, Y + 1.6, -14], [-0.5, 0, 0], [3, 0.2, 6]);
  for (let i = 0; i < 8; i++) mg.add(SPHLO, mt.lamp, [-14 + i * 4, Y + 4.3, 18], [0, 0, 0], 0.4);
  mg.add(CYL, mt.dark, [18, Y + 9, -6], [0, 0, 0], [0.4, 18, 0.4]);
  mg.add(SPHLO, mt.red, [18, Y + 18.4, -6], [0, 0, 0], 0.6);
  grp.add(mg.build());
  const dish = new THREE.Group(); dish.name = "dish"; dish.position.set(-6, Y + 9, -8);
  dish.add(new THREE.Mesh(new THREE.SphereGeometry(5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), mt.white));
  dish.children[0].rotation.x = Math.PI * 0.75;
  dish.add(new THREE.Mesh(CYL, mt.dark)); dish.children[1].scale.set(0.5, 9, 0.5); dish.children[1].position.y = -4.5;
  grp.add(dish);
  return grp;
}
function frozenShip(mt, Y) {
  const mg = new Merger();
  mg.add(BOX, mt.hull, [0, Y + 3, 0], [0.12, 0.2, 0.16], [12, 8, 60]);
  mg.add(CONE4, mt.hull, [0, Y + 3, -34], [-Math.PI / 2, Math.PI / 4, 0.16], [8.5, 10, 5.5]);
  mg.add(BOX, mt.white, [0.5, Y + 10, 14], [0.12, 0.2, 0.16], [9, 7, 10]);
  mg.add(CYL, mt.dark, [0.5, Y + 15, 18], [0.1, 0, 0.15], [1.2, 6, 1.2]);
  for (let i = 0; i < 14; i++) mg.add(DODE, mt.snow, [side(5, 12), Y + 1, rand(-34, 30)], [0, rand(0, 3), 0], [rand(3, 7), rand(1, 3), rand(3, 7)]);
  for (let i = 0; i < 8; i++) mg.add(CONE6, mt.crystal, [rand(-8, 8), Y + 7, rand(-30, 25)], [rand(-0.4, 0.4), 0, rand(-0.4, 0.4)], [0.8, rand(3, 6), 0.8]);
  return mg.build();
}
function iceGate(mt, Y) {
  const mg = new Merger();
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) mg.add(CONE6, mt.crystal, [s * (34 + i * 6), Y + 14 - i * 2, rand(-4, 4)], [0, rand(0, 3), s * 0.12], [3 + i, 30 - i * 5, 3 + i]);
  mg.add(new THREE.TorusGeometry(34, 2.6, 6, 30, Math.PI), mt.iceB, [0, Y + 2, 0], [0, 0, 0], [1, 0.7, 1]);
  return mg.build();
}
function buildIce(world, shadows, dense, info) {
  const Y = info.tdGround;
  const sunDir = new THREE.Vector3(-0.4, 0.35, -1);
  world.makeSky(0x3a6aa8, 0xd8ecff, 0xc8e0f4, sunDir, 0xfff4e0, 0);
  world.lights({ hemiSky: 0xd0e4f8, hemiGround: 0x4a6a88, hemiInt: 0.6, amb: 0.26, sunColor: 0xfff0dc, sunInt: 1.5, sunDir, shadows });
  groundPlane(world, { map: iceTex(), y: Y, rough: 0.6, metal: 0.05, color: 0xc8d6e4 });
  const mt = iceMats();
  for (let i = 0; i < Math.round(18 * dense); i++) { const b = iceberg(mt, Y); b.position.set(rand(-180, 180), 0, -rand(40, 1000)); put(world, b, { span: 1000, onRecycle: (o) => { o.position.x = rand(-180, 180); } }); }
  for (let i = 0; i < Math.round(10 * dense); i++) { const c = crystalField(mt, Y); c.position.set(side(30, 170), 0, -rand(40, 1000)); put(world, c, { span: 1000, onRecycle: (o) => { o.position.x = side(30, 170); } }); }
  // 极光：平铺在冰原上空的淡彩光带，缓慢摆动
  const at = auroraTex();
  for (let i = 0; i < (world.quality === "low" ? 1 : 3); i++) {
    const m = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: at, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.scale.set(260, 50, 1); m.rotation.x = RX; m.rotation.z = rand(-0.4, 0.4);
    m.position.set(side(10, 80), Y + 12 + i * 3, -rand(60, 700));
    put(world, m, { span: 900 });
    const ph = rand(0, 6);
    anim(world, m, (o, dt, t) => { o.material.opacity = 0.32 + Math.sin(t * 0.4 + ph) * 0.14; o.rotation.z = Math.sin(t * 0.15 + ph) * 0.35; });
  }
  const c0 = world.clouds.length;
  for (let i = 0; i < 12 * dense; i++) world.addCloud(side(20, 200), rand(-16, -6), -rand(40, 900), 1.0);
  tintClouds(world, c0, 0xf4f8ff, 0.4);
  weather(world, { count: Math.round(1300 * dense), color: 0xffffff, wind: [8, 22], size: 2.2, y0: -20, y1: 2, opacity: 0.8 });
  world.setPiece(() => station(mt, Y), { at: 250, z: -400, x: 80, name: "极地科考站", tick: (o, dt, t) => { const d = o.getObjectByName("dish"); if (d) d.rotation.y = t * 0.4; } });
  world.setPiece(() => frozenShip(mt, Y), { at: 1150, z: -420, x: -70, name: "冰封沉船" });
  world.setPiece(() => iceGate(mt, Y), { at: 2000, z: -400, x: 0, name: "玄冰之门" });
}

/* =====================================================================
 * Lv7 · 丛林遗迹：雨林树冠 / 河流 / 阶梯神庙 / 石像 / 断柱 / 萤火 / 雾气 / 巨木
 * ===================================================================== */
function jungleTex() {
  return ctex(1024, 1024, (g, w, h) => {
    noiseFill(g, w, h, "#1e3a1a", 20, 12000);
    for (let i = 0; i < 1400; i++) { const r = rand(6, 22); blob(g, w, h, rand(0, w), rand(0, h), r, pick(["rgba(48,96,40,.8)", "rgba(70,120,50,.7)", "rgba(30,70,30,.85)", "rgba(96,140,60,.6)", "rgba(40,84,52,.75)"])); }
    for (let i = 0; i < 300; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(3, 7), "rgba(160,200,90,.5)");
    for (const dx of [-w, 0, w]) {
      g.lineCap = "round"; g.beginPath();
      for (let y = 0; y <= h; y += 8) { const x = dx + w * 0.4 + Math.sin(y / h * Math.PI * 2) * 140 + Math.sin(y / h * Math.PI * 6) * 26; y ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.strokeStyle = "#5a4a2a"; g.lineWidth = 52; g.stroke();
      g.strokeStyle = "#2a5a58"; g.lineWidth = 40; g.stroke();
      g.strokeStyle = "rgba(140,200,190,.35)"; g.lineWidth = 6; g.stroke();
    }
  }, { repeat: [3, 4] });
}
function jungleMats() {
  return {
    leaf: [0x2e6a2a, 0x3a7a30, 0x4a8a38, 0x2a5a30, 0x5a9a40].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true })),
    trunk: new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.9 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x8a8a74, roughness: 0.9, flatShading: true }),
    moss: new THREE.MeshStandardMaterial({ color: 0x5a7a3a, roughness: 0.95, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: 0x4a4a3a, roughness: 0.95, flatShading: true }),
    jade: glow(0x3affa0, 1.2), gold: new THREE.MeshStandardMaterial({ color: 0xd0a040, roughness: 0.35, metalness: 0.8 }),
    bronze: new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.45, metalness: 0.75 })
  };
}
function treeClump(mt, Y) {
  const mg = new Merger();
  for (let i = 0; i < irand(5, 9); i++) {
    const x = rand(-16, 16), z = rand(-16, 16), h = rand(8, 18), r = rand(3.5, 6.5);
    mg.add(CYL, mt.trunk, [x, Y + h / 2, z], [0, 0, 0], [0.5, h, 0.5]);
    for (let k = 0; k < 3; k++) mg.add(SPHLO, pick(mt.leaf), [x + rand(-2, 2), Y + h + rand(-1, 1.5), z + rand(-2, 2)], [0, rand(0, 3), 0], [r * rand(0.7, 1), r * 0.55, r * rand(0.7, 1)]);
  }
  return mg.build();
}
function temple(mt, Y, s = 1) {
  const mg = new Merger();
  const steps = 5;
  for (let i = 0; i < steps; i++) { const w = (30 - i * 5) * s; mg.add(BOX, i % 2 ? mt.stone : mt.dark, [0, Y + (i * 4 + 2) * s, 0], [0, 0, 0], [w, 4 * s, w]); mg.add(BOX, mt.moss, [w / 2 - 1.5 * s, Y + (i * 4 + 4.2) * s, rand(-w / 3, w / 3)], [0, 0, 0], [3 * s, 0.4 * s, rand(4, 9) * s]); }
  mg.add(BOX, mt.stone, [0, Y + 12 * s, 14 * s], [-0.75, 0, 0], [6 * s, 1.2 * s, 30 * s]);   // 中央台阶
  mg.add(BOX, mt.dark, [0, Y + 23 * s, 0], [0, 0, 0], [8 * s, 6 * s, 8 * s]);
  mg.add(BOX, mt.jade, [0, Y + 23 * s, 4.1 * s], [0, 0, 0], [2.4 * s, 3 * s, 0.2 * s]);
  mg.add(OCT, mt.jade, [0, Y + 28 * s, 0], [0, 0, 0], 1.6 * s);
  return mg.build();
}
function ruins(mt, Y) {
  const mg = new Merger();
  for (let i = 0; i < irand(4, 8); i++) { const h = rand(3, 10); const x = rand(-14, 14), z = rand(-14, 14); mg.add(CYL6, Math.random() < 0.5 ? mt.stone : mt.moss, [x, Y + h / 2, z], [rand(-0.15, 0.15), 0, rand(-0.15, 0.15)], [1.1, h, 1.1]); }
  for (let i = 0; i < 5; i++) mg.add(BOX, mt.stone, [rand(-14, 14), Y + 0.6, rand(-14, 14)], [0, rand(0, 3), rand(-0.3, 0.3)], [rand(2, 6), 1.2, rand(1.5, 3)]);
  if (Math.random() < 0.5) { mg.add(BOX, mt.dark, [0, Y + 4, 0], [0, rand(0, 3), 0], [5, 8, 5]); mg.add(BOX, mt.jade, [0, Y + 5, 2.55], [0, 0, 0], [3, 0.6, 0.1]); }
  return mg.build();
}
function stoneGate(mt, Y) {
  const mg = new Merger();
  for (const s of [-1, 1]) { mg.add(BOX, mt.stone, [s * 22, Y + 13, 0], [0, 0, 0], [8, 26, 8]); mg.add(BOX, mt.dark, [s * 22, Y + 27, 0], [0, 0, 0], [10, 3, 10]); for (let i = 0; i < 5; i++) mg.add(SPHLO, pick(mt.leaf), [s * 22 + rand(-5, 5), Y + rand(8, 26), rand(-5, 5)], [0, 0, 0], rand(2, 4)); }
  mg.add(BOX, mt.stone, [0, Y + 30, 0], [0, 0, 0], [56, 4, 9]);
  mg.add(BOX, mt.jade, [0, Y + 30, 4.6], [0, 0, 0], [20, 1.2, 0.2]);
  return mg.build();
}
function worldTree(mt, Y) {
  const grp = new THREE.Group();
  const mg = new Merger();
  mg.add(CYL, mt.bronze, [0, Y + 15, 0], [0, 0, 0], [4, 30, 4]);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, r = rand(14, 22); mg.add(CYL, mt.bronze, [Math.cos(a) * r / 2, Y + 24 + (i % 3) * 3, Math.sin(a) * r / 2], [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2], [0.8, r, 0.8]); mg.add(SPHLO, mt.gold, [Math.cos(a) * r, Y + 28 + (i % 3) * 3, Math.sin(a) * r], [0, 0, 0], 1.4); }
  for (let i = 0; i < 14; i++) mg.add(SPHLO, pick(mt.leaf), [rand(-24, 24), Y + rand(2, 10), rand(-24, 24)], [0, 0, 0], rand(3, 6));
  grp.add(mg.build());
  const orb = new THREE.Mesh(OCT, mt.jade); orb.name = "orb"; orb.scale.setScalar(3); orb.position.y = Y + 36; grp.add(orb);
  return grp;
}
function buildJungle(world, shadows, dense, info) {
  const Y = info.tdGround;
  const sunDir = new THREE.Vector3(0.35, 0.6, -1);
  world.makeSky(0x3a7aa8, 0xc8e0c0, 0x9ab890, sunDir, 0xfff0c0, 0);
  world.lights({ hemiSky: 0xe0f4d0, hemiGround: 0x2a3a18, hemiInt: 0.8, amb: 0.36, sunColor: 0xfff0c8, sunInt: 2.3, sunDir, shadows });
  groundPlane(world, { map: jungleTex(), y: Y, rough: 0.9, color: 0xffffff });
  const mt = jungleMats();
  for (let i = 0; i < Math.round(30 * dense); i++) { const t = treeClump(mt, Y); t.position.set(rand(-180, 180), 0, -rand(40, 1000)); put(world, t, { span: 1000, onRecycle: (o) => { o.position.x = rand(-180, 180); } }); }
  for (let i = 0; i < Math.round(8 * dense); i++) { const r = ruins(mt, Y); r.position.set(rand(-150, 150), 0, -rand(40, 1000)); put(world, r, { span: 1000, onRecycle: (o) => { o.position.x = rand(-150, 150); } }); }
  for (let i = 0; i < Math.max(1, Math.round(3 * dense)); i++) { const t = temple(mt, Y, rand(0.5, 0.8)); t.position.set(side(60, 170), 0, -rand(100, 1000)); put(world, t, { span: 1100, onRecycle: (o) => { o.position.x = side(60, 170); } }); }
  const c0 = world.clouds.length;
  for (let i = 0; i < 22 * dense; i++) world.addCloud(rand(-200, 200), rand(-18, -6), -rand(40, 900), 1.0);
  tintClouds(world, c0, 0xe8f4e0, 0.38);   // 林间雾气
  weather(world, { count: Math.round(500 * dense), color: 0xd8ff7a, wind: [3, 8], size: 2.2, y0: -18, y1: 0, opacity: 0.9, add: true });   // 萤火
  world.setPiece(() => temple(mt, Y, 1.2), { at: 250, z: -420, x: -80, name: "失落神殿" });
  world.setPiece(() => stoneGate(mt, Y), { at: 1150, z: -400, x: 0, name: "古石门" });
  world.setPiece(() => worldTree(mt, Y), { at: 2000, z: -420, x: 70, name: "青铜神树", tick: (o, dt, t) => { const b = o.getObjectByName("orb"); if (b) { b.rotation.y = t; b.position.y = Y + 36 + Math.sin(t * 1.3) * 1.2; } } });
}

/* =====================================================================
 * Lv8 · 平流层边缘：脚下是蔚蓝的地球与层层云海 / 高空气球 / 浮空平台 / 轨道环 / 冰晶闪光
 * ===================================================================== */
function earthTex() {
  return ctex(1024, 1024, (g, w, h) => {
    noiseFill(g, w, h, "#174a8a", 14, 9000);
    for (let i = 0; i < 18; i++) {
      const cx = rand(0, w), cy = rand(0, h), n = irand(8, 18);
      for (let k = 0; k < n; k++) blob(g, w, h, cx + rand(-90, 90), cy + rand(-70, 70), rand(30, 80), pick(["rgba(70,120,60,.75)", "rgba(140,130,80,.7)", "rgba(90,110,60,.7)", "rgba(180,160,110,.6)"]));
    }
    for (let i = 0; i < 90; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(20, 70), "rgba(255,255,255,.55)");
    // 气旋
    for (let s = 0; s < 3; s++) { const cx = rand(0, w), cy = rand(0, h); for (let a = 0; a < 18; a += 0.15) { const r = a * 6; blob(g, w, h, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 14, "rgba(255,255,255,.35)"); } }
  }, { repeat: [2, 3] });
}
function balloon(mt) {
  const mg = new Merger();
  mg.add(SPH, mt.film, [0, 0, 0], [0, 0, 0], [5, 6, 5]);
  mg.add(CYL, mt.line, [0, -8, 0], [0, 0, 0], [0.05, 8, 0.05]);
  mg.add(BOX, mt.metal, [0, -12.5, 0], [0, 0, 0], [1.6, 1.2, 1.6]);
  mg.add(SPHLO, mt.red, [0, -13.3, 0], [0, 0, 0], 0.3);
  return mg.build();
}
function aerostat(mt) {
  const mg = new Merger();
  mg.add(SPH, mt.film, [0, 0, 0], [0, 0, 0], [6, 6, 20]);
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) mg.add(BOX, mt.metal, [Math.cos(r) * 4.5, Math.sin(r) * 4.5, 16], [0, 0, r], [0.3, 6, 5]);
  mg.add(BOX, mt.metal, [0, -6.5, 0], [0, 0, 0], [2, 1.5, 6]);
  for (let i = 0; i < 6; i++) mg.add(SPHLO, mt.blue, [0, -7.3, -2.5 + i], [0, 0, 0], 0.25);
  return mg.build();
}
function skyPlatform(mt) {
  const grp = new THREE.Group();
  const mg = new Merger();
  mg.add(CYL6, mt.metal, [0, 0, 0], [0, 0, 0], [34, 3, 34]);
  mg.add(CYL6, mt.panel, [0, 1.7, 0], [0, 0, 0], [30, 0.4, 30]);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; mg.add(SPH, mt.film, [Math.cos(a) * 30, 6, Math.sin(a) * 30], [0, 0, 0], [6, 5, 6]); mg.add(BOX, mt.metal, [Math.cos(a) * 18, 3, Math.sin(a) * 18], [0, -a, 0], [3, 2, 8]); }
  for (let i = 0; i < 7; i++) mg.add(BOX, mt.white, [rand(-14, 14), 4, rand(-14, 14)], [0, rand(0, 3), 0], [rand(4, 8), rand(3, 7), rand(4, 8)]);
  mg.add(CYL, mt.blue, [0, 2, 0], [0, 0, 0], [8, 0.6, 8]);
  grp.add(mg.build());
  return grp;
}
function orbitalRing(mt) {
  const grp = new THREE.Group();
  const ring = new THREE.Group(); ring.name = "ring";
  const mg = new Merger();
  mg.add(new THREE.TorusGeometry(80, 3, 8, 64), mt.metal, [0, 0, 0], [Math.PI / 2, 0, 0]);
  mg.add(new THREE.TorusGeometry(80, 0.8, 6, 64), mt.blue, [0, 2.6, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; mg.add(BOX, mt.white, [Math.cos(a) * 80, 0, Math.sin(a) * 80], [0, -a, 0], [6, 5, 12]); mg.add(BOX, mt.panel, [Math.cos(a) * 92, 0, Math.sin(a) * 92], [0, -a, 0], [14, 0.3, 6]); }
  ring.add(mg.build());
  grp.add(ring);
  return grp;
}
function buildStrato(world, shadows, dense, info) {
  const sunDir = new THREE.Vector3(0.45, 0.4, -1);
  world.makeSky(0x02040e, 0x2a5aa8, 0x4a8ad8, sunDir, 0xffffff, 0);
  world.lights({ hemiSky: 0xd8e8ff, hemiGround: 0x2a4a8a, hemiInt: 0.75, amb: 0.36, sunColor: 0xffffff, sunInt: 2.6, sunDir, shadows });
  groundPlane(world, { map: earthTex(), y: -420, W: 3200, H: 3600, basic: true, color: 0xb8c8e8, ahead: 900 });
  world.addCloudSea(-150, 0xffffff, 0x8aa0c8, 0x4a7ac8, 0.5);
  world.addCloudSea(-70, 0xf8fbff, 0x9ab0d8, 0x2a4a8a, 0.32);
  const mt = {
    film: new THREE.MeshStandardMaterial({ color: 0xf2f2ec, roughness: 0.35, metalness: 0.1 }),
    line: new THREE.MeshBasicMaterial({ color: 0x8a8a8a }),
    metal: new THREE.MeshStandardMaterial({ color: 0xa8b0c0, roughness: 0.3, metalness: 0.85 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe8ecf4, roughness: 0.4, metalness: 0.4 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x1a3a7a, roughness: 0.2, metalness: 0.8, emissive: 0x0a1a40, emissiveIntensity: 0.6 }),
    red: glow(0xff4030, 1.6), blue: glow(0x6ac8ff, 1.4)
  };
  for (let i = 0; i < Math.round(12 * dense); i++) { const b = balloon(mt); b.position.set(rand(-180, 180), rand(-50, -20), -rand(40, 1000)); put(world, b, { span: 1000, onRecycle: (o) => { o.position.x = rand(-180, 180); } }); }
  for (let i = 0; i < Math.round(4 * dense); i++) { const a = aerostat(mt); a.position.set(side(40, 170), rand(-45, -25), -rand(40, 1000)); a.rotation.y = rand(-0.4, 0.4); put(world, a, { span: 1000 }); }
  const c0 = world.clouds.length;
  for (let i = 0; i < 26 * dense; i++) world.addCloud(rand(-220, 220), rand(-60, -25), -rand(40, 1000), 1.3);
  tintClouds(world, c0, 0xf4f8ff, 0.5);   // 卷云
  weather(world, { count: Math.round(600 * dense), color: 0xe8f4ff, wind: [0, 14], size: 1.6, y0: -30, y1: 2, opacity: 0.9, add: true });   // 冰晶闪光
  world.setPiece(() => skyPlatform(mt), { at: 300, z: -420, x: -90, y: -40, name: "浮空平台" });
  world.setPiece(() => orbitalRing(mt), { at: 1200, z: -460, x: 0, y: -60, name: "轨道环", tick: (o, dt) => { const r = o.getObjectByName("ring"); if (r) r.rotation.y += dt * 0.05; } });
  world.setPiece(() => skyPlatform(mt), { at: 2100, z: -420, x: 100, y: -45, name: "浮空平台 II" });
}

/* =====================================================================
 * Lv11 · 异次元裂隙：霓虹网格虚空 / 漂浮晶体 / 光环 / 破碎的世界残片 / 巨型传送门
 * ===================================================================== */
function voidTex() {
  const base = ctex(1024, 1024, (g, w, h) => {
    noiseFill(g, w, h, "#0c0616", 20, 9000);
    for (let i = 0; i < 40; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(60, 200), pick(["rgba(80,20,120,.35)", "rgba(20,40,110,.3)", "rgba(120,20,80,.3)"]));
  }, { repeat: [3, 4] });
  const emap = ctex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    // 六边形网格
    const R = 48, hw = Math.sqrt(3) * R;
    g.lineWidth = 2;
    for (let row = -1; row < h / (R * 1.5) + 1; row++) for (let col = -1; col < w / hw + 1; col++) {
      const cx = col * hw + (row % 2 ? hw / 2 : 0), cy = row * R * 1.5;
      g.strokeStyle = Math.random() < 0.12 ? "rgba(255,90,240,.9)" : "rgba(90,120,255,.35)";
      g.beginPath(); for (let k = 0; k <= 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    }
    // 裂隙
    for (let i = 0; i < 10; i++) { let x = rand(0, w), y = rand(0, h); g.strokeStyle = pick(["rgba(255,80,220,.9)", "rgba(120,255,255,.8)"]); g.lineWidth = rand(2, 4); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += rand(-40, 40); y += rand(-40, 40); g.lineTo(x, y); } g.stroke(); }
  }, { repeat: [3, 4] });
  return { base, emap };
}
function shard(mt) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(OCT, pick([mt.mag, mt.cyan, mt.crys]));
  m.scale.set(rand(1.5, 3), rand(4, 9), rand(1.5, 3));
  g.add(m);
  if (Math.random() < 0.5) { const r = new THREE.Mesh(new THREE.TorusGeometry(rand(5, 8), 0.25, 6, 32), mt.ringM); r.rotation.x = rand(0, 3); g.add(r); }
  g.userData.spin = { x: rand(-0.4, 0.4), y: rand(-0.8, 0.8) };
  return g;
}
function fragment(mt) {
  // 破碎的“其他世界”残片：带草地 / 城市 / 冰面的悬浮岩块
  const mg = new Merger();
  const R = rand(7, 12);
  const geo = new THREE.ConeGeometry(R, R * 1.4, 7, 2);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + rand(-0.2, 0.2); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  geo.computeVertexNormals();
  mg.add(geo, mt.rock, [0, -R * 0.7, 0], [Math.PI, 0, 0]);
  const kind = irand(0, 2);
  mg.add(CYL, kind === 0 ? mt.grass : kind === 1 ? mt.rock : mt.ice, [0, 0.2, 0], [0, 0, 0], [R * 0.98, 0.6, R * 0.98]);
  if (kind === 0) for (let i = 0; i < 4; i++) { mg.add(CYL, mt.trunk, [rand(-R / 2, R / 2), 2, rand(-R / 2, R / 2)], [0, 0, 0], [0.3, 4, 0.3]); }
  if (kind === 0) for (let i = 0; i < 4; i++) mg.add(SPHLO, mt.grass, [rand(-R / 2, R / 2), 4.5, rand(-R / 2, R / 2)], [0, 0, 0], 2);
  if (kind === 1) for (let i = 0; i < 5; i++) { const h = rand(3, 9); mg.add(BOX, mt.city, [rand(-R / 2, R / 2), h / 2, rand(-R / 2, R / 2)], [0, 0, 0], [rand(2, 4), h, rand(2, 4)]); }
  if (kind === 2) for (let i = 0; i < 5; i++) mg.add(CONE6, mt.crys, [rand(-R / 2, R / 2), 3, rand(-R / 2, R / 2)], [0, 0, 0], [1, rand(3, 7), 1]);
  return mg.build();
}
function portal(mt) {
  const grp = new THREE.Group();
  const mg = new Merger();
  mg.add(new THREE.TorusGeometry(40, 4, 10, 48), mt.rock, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; mg.add(OCT, i % 2 ? mt.mag : mt.cyan, [Math.cos(a) * 40, 4, Math.sin(a) * 40], [0, a, 0], [2, 5, 2]); }
  grp.add(mg.build());
  const disc = new THREE.Mesh(new THREE.CircleGeometry(37, 48), new THREE.MeshBasicMaterial({ map: mt.swirl, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  disc.rotation.x = RX; disc.name = "disc";
  grp.add(disc);
  return grp;
}
function buildRift(world, shadows, dense, info) {
  const Y = info.tdGround;
  const sunDir = new THREE.Vector3(-0.3, 0.6, -1);
  world.makeSky(0x05020c, 0x3a1060, 0x14081e, sunDir, 0xff60e0, 0);
  world.lights({ hemiSky: 0xc890ff, hemiGround: 0x101830, hemiInt: 0.85, amb: 0.4, sunColor: 0xffb0f0, sunInt: 1.5, sunDir, shadows });
  const { base, emap } = voidTex();
  groundPlane(world, { map: base, emap, y: Y, rough: 0.5, metal: 0.4, color: 0xffffff, ei: 1.1 });
  // 深处第二层星云（不同速度卷动 → 视差）
  const neb = ctex(512, 512, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) blob(g, w, h, rand(0, w), rand(0, h), rand(30, 110), pick(["rgba(180,40,220,.35)", "rgba(40,120,255,.3)", "rgba(255,60,140,.25)"])); }, { repeat: [2, 3] });
  groundPlane(world, { map: neb, y: Y + 6, basic: true, add: true, opacity: 0.55, drift: 0.01 });
  const swirl = ctex(256, 256, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); for (let a = 0; a < 40; a += 0.05) { const r = a * 3.2; g.fillStyle = `rgba(${a % 2 < 1 ? "255,90,240" : "120,230,255"},${0.5 - a / 90})`; g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 3 + a / 8, 0, 7); g.fill(); } }, { wrap: false });
  const mt = {
    mag: glow(0xff40e0, 1.4), cyan: glow(0x40f0ff, 1.3),
    crys: new THREE.MeshStandardMaterial({ color: 0xd8b0ff, emissive: 0x8a40ff, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.3, flatShading: true }),
    ringM: addMat(0xff80f0, 0.55),
    rock: new THREE.MeshStandardMaterial({ color: 0x4a3a5a, roughness: 0.85, flatShading: true }),
    grass: new THREE.MeshStandardMaterial({ color: 0x4a8a4a, roughness: 0.85, flatShading: true }),
    ice: new THREE.MeshStandardMaterial({ color: 0xd8f0ff, roughness: 0.3, flatShading: true }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.9 }),
    city: new THREE.MeshStandardMaterial({ color: 0x5a6a88, roughness: 0.5, metalness: 0.6, emissive: 0x203060, emissiveIntensity: 0.6 }),
    swirl
  };
  for (let i = 0; i < Math.round(20 * dense); i++) { const s = shard(mt); s.position.set(rand(-180, 180), rand(-26, -8), -rand(40, 1000)); put(world, s, { span: 1000, spin: true, onRecycle: (o) => { o.position.x = rand(-180, 180); } }); }
  for (let i = 0; i < Math.round(8 * dense); i++) { const f = fragment(mt); f.position.set(side(40, 170), rand(-22, -10), -rand(40, 1000)); f.rotation.y = rand(0, 6); put(world, f, { span: 1000, onRecycle: (o) => { o.position.x = side(40, 170); } }); }
  weather(world, { count: Math.round(900 * dense), color: 0xff9af0, wind: [-5, 16], size: 2, y0: -26, y1: 2, opacity: 0.8, add: true });
  world.setPiece(() => portal(mt), { at: 250, z: -420, x: 70, y: Y + 4, name: "次元之门", tick: (o, dt) => { const d = o.getObjectByName("disc"); if (d) d.rotation.z += dt * 0.6; } });
  world.setPiece(() => { const g = new THREE.Group(); for (let i = 0; i < 6; i++) { const f = fragment(mt); f.position.set(rand(-60, 60), rand(-10, 0), rand(-40, 40)); f.scale.setScalar(rand(1.2, 2)); g.add(f); } return g; }, { at: 1200, z: -420, x: -40, y: Y + 14, name: "破碎世界" });
  world.setPiece(() => portal(mt), { at: 2100, z: -440, x: -60, y: Y + 4, name: "混沌之门", tick: (o, dt) => { const d = o.getObjectByName("disc"); if (d) d.rotation.z -= dt * 0.8; } });
}

export const THEMES = { city: buildCity, desert: buildDesert, ice: buildIce, jungle: buildJungle, strato: buildStrato, rift: buildRift };
