import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { SFX } from "./audio.js";
import { Music, TRACKS } from "./music.js";
import { FX } from "./fx.js";
import { BillboardBatch, tracerTex } from "./batch.js";
import { World, LEVELS } from "./world.js";
import { makeCinematicShader } from "./post.js";
import {
  createJet, createWingman, createScout, createFighter, createGunship,
  createDrone, createSaucer, createTurret,
  createBossSkyCarrier, createBossLeviathan, createBossVolcano,
  createBossDreadnought, createBossCore,
  createPickup, createCoin, createBullet, createMissile,
  createLaserBeam, createShieldMesh, createBlade, createPlasma, createBlackHole,
  createMirrorGhost, createUltBeam, PICKUP_STYLE, createEnemyBullet,
  ebOrbTex,
} from "./models.js";
import { compactModel, setTextureQuality,
  AIRCRAFT, AIRCRAFT_BY_ID, buildAircraft, enrichBoss,
  enemyScout, enemyFighter, enemyInterceptor, enemyBomber, enemyHeli, enemyGunship, enemyDrone,
  enemyShip, enemyLavaTurret, enemyWyrm, enemySupply, enemyStarBat, enemySaucer, enemyHullTurret, enemyVoidRay
} from "./aircraft.js";

const STORAGE_BEST = "feiji-dazhan-best";
const STORAGE_Q = "feiji-dazhan-quality";
const STORAGE_MODE = "feiji-dazhan-mode";
const STORAGE_SET = "feiji-dazhan-settings";
const STORAGE_CRAFT = "feiji-dazhan-aircraft";
const STORAGE_UNLOCK = "feiji-dazhan-unlock-v7";
const STORAGE_CLEAR = "feiji-dazhan-clear-v7";

/* ======================= v7 难度系统 =======================
   hp 敌机血量 · bs 敌弹速度 · fire 射速 · count 每波数量 · spawn 波次密度 · bossHp 首领血量 · bossCd 首领开火间隔
   extra 弹幕额外子弹数 · lives 生命数 · score 分数倍率 · drop 道具掉率 · life 生命/护盾类道具权重 · elite 每几波一次精英波 · minis 关中小首领个数 */
const DIFFS = {
  easy:   { name: "简单", hp: 0.75, bs: 0.82, fire: 0.72, count: 0.8, spawn: 0.85, bossHp: 0.75, bossCd: 1.3, extra: -1, lives: 5, bombs: 4, cap: 60, score: 0.75, drop: 1.15, life: 1.3, elite: 7, minis: 1, supply: 20, color: "#7dffb0", desc: "敌人更少、更慢，5 条命 · 适合熟悉操作" },
  normal: { name: "普通", hp: 1.2, bs: 1.0, fire: 1.0, count: 1.0, spawn: 1.0, bossHp: 1.25, bossCd: 1.0, extra: 0, lives: 3, bombs: 3, cap: 72, score: 1, drop: 0.85, life: 0.75, elite: 5, minis: 1, supply: 26, color: "#f4d27a", desc: "有挑战但公平 · 3 条命 · 被击落会损失火力" },
  hard:   { name: "困难", hp: 1.55, bs: 1.16, fire: 1.35, count: 1.25, spawn: 1.2, bossHp: 1.5, bossCd: 0.82, extra: 1, lives: 3, bombs: 2, cap: 95, score: 1.6, drop: 0.72, life: 0.55, elite: 4, minis: 2, supply: 30, color: "#ffa060", desc: "弹幕更密更快、精英波更多 · 分数 ×1.6" },
  hell:   { name: "地狱", hp: 2.0, bs: 1.26, fire: 1.6, count: 1.5, spawn: 1.4, bossHp: 1.95, bossCd: 0.68, extra: 2, lives: 3, bombs: 2, cap: 115, score: 2.5, drop: 0.6, life: 0.4, elite: 3, minis: 2, supply: 36, color: "#ff6a6a", desc: "3 条命、2 枚炸弹 · 满屏弹幕但始终留有空隙 · 分数 ×2.5" }
};
const DIFF_IDS = Object.keys(DIFFS);
let D = DIFFS.normal;
/* 关内动态难度：随关卡序号与关内进度递增 */
let rampK = 1;
function allyN() { return Math.max(1, pilots.filter((p) => p.enabled).length); }
/** 友军数量补偿：双人 / AI 队友越多，敌人越多越硬，避免被碾压 */
function allyK(kind) {
  const n = allyN() - 1;
  return kind === "count" ? 1 + 0.32 * n : kind === "hp" ? 1 + 0.3 * n : kind === "boss" ? 1 + 0.6 * n : 1 + 0.12 * n;
}
function lvTier(lv = level) { return 1 + (lv - 1) * 0.45; }
function bulletMul() { return D.bs * (1 + (level - 1) * 0.02) * (0.97 + 0.08 * clamp(distance / Math.max(1, levelLen()), 0, 1)); }
function fireMul() { return D.fire * (1 + (level - 1) * 0.04) * rampK * allyK("fire"); }
function loadUnlock() { try { return clamp(parseInt(localStorage.getItem(STORAGE_UNLOCK) || "1", 10) || 1, 1, 11); } catch { return 1; } }
function saveUnlock(n) { try { localStorage.setItem(STORAGE_UNLOCK, String(n)); } catch { /* ignore */ } }
function loadClears() { try { return JSON.parse(localStorage.getItem(STORAGE_CLEAR) || "{}") || {}; } catch { return {}; } }
function saveClears(v) { try { localStorage.setItem(STORAGE_CLEAR, JSON.stringify(v)); } catch { /* ignore */ } }
const QUALITIES = ["ultra", "high", "medium", "low"];
/* v6：经典竖版俯视布局。所有战斗单位都在 y = PY 的水平“战斗平面”上，屏幕上方 = 飞行方向（-Z）。
   战斗坐标系静止（scrollZ 恒为 0，玩家行在 z = 0），只有背景在向下卷动（bgZ）。所有碰撞都是平面内的 2D 判定。 */
const PY = 4;
let XBOUND = 16.5;          // 玩家行的可见半宽（随屏幕比例自动计算，竖屏手机也适配）
const YMIN = PY - 3, YMAX = PY + 3;
const FIELD = { top: -46, bottom: 6, xb: 18, xt: 22, H: 55, camZ: 0, ndcY: -0.7, xs: 1 };
const CAM_PITCH_DEG = 72, CAM_FOV = 45;
let bgZ = 0;
const PICKUP_TYPES = Object.keys(PICKUP_STYLE);
const PICKUP_WEIGHT = {
  power: 10, spread: 6, laser: 5, missile: 5, shield: 6, wingman: 4, bomb: 5, life: 2.5, slow: 3, magnet: 4,
  chain: 5, plasma: 5, blades: 5, freeze: 4, flame: 4, blackhole: 3, mirror: 4, star: 2.5, double: 4,
  rapid: 5, reflect: 4, ult: 4, revive: 1.5
};
const AI_MAX_HP = 4;

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (a) => a[(Math.random() * a.length) | 0];
const lerp = THREE.MathUtils.lerp;
const hex = (c) => "#" + c.toString(16).padStart(6, "0");

function loadBest() { try { return parseInt(localStorage.getItem(STORAGE_BEST) || "0", 10) || 0; } catch { return 0; } }
function saveBest(v) { try { localStorage.setItem(STORAGE_BEST, String(v)); } catch { /* ignore */ } }
function autoQuality() {
  const coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const dpr = window.devicePixelRatio || 1;
  const px = (screen.width || innerWidth) * (screen.height || innerHeight) * dpr * dpr;
  if (coarse) return cores >= 8 && mem >= 6 ? "medium" : "low";
  if (cores >= 8 && mem >= 8 && px >= 3840 * 2160 * 0.85) return "ultra";
  if (cores >= 4) return "high";
  return "medium";
}
/* v5：画质偏好默认「自动」= 首次运行做一次快速基准测试选档（最高到「高」），之后运行中还会动态调整分辨率 */
const STORAGE_BENCH = "feiji-dazhan-bench-v5";
function loadQPref() {
  try { const q = localStorage.getItem(STORAGE_Q + "-v5"); if (q === "auto" || QUALITIES.includes(q)) return q; } catch { /* ignore */ }
  return "auto";
}
function loadBench() { try { const q = localStorage.getItem(STORAGE_BENCH); if (QUALITIES.includes(q)) return q; } catch { /* ignore */ } return null; }
function saveQ(q) { try { localStorage.setItem(STORAGE_Q + "-v5", q); } catch { /* ignore */ } }
function autoTier() {
  const b = loadBench();
  if (b) return b;
  const a = autoQuality();
  return a === "ultra" || a === "high" ? "medium" : a; // 基准测试前保守取「中」
}
function loadMode() {
  try { const m = JSON.parse(localStorage.getItem(STORAGE_MODE) || "{}"); return { players: m.players === 2 ? 2 : 1, ai: [0, 1, 2].includes(m.ai) ? m.ai : 1, diff: DIFF_IDS.includes(m.diff) ? m.diff : "normal" }; } catch { return { players: 1, ai: 1, diff: "normal" }; }
}
function saveMode() { try { localStorage.setItem(STORAGE_MODE, JSON.stringify(mode)); } catch { /* ignore */ } }
/* 护眼设置：屏幕震动 开/关，闪光效果 弱/关（默认柔和） */
function loadSettings() {
  const vol = (x, d) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);
  try { const v = JSON.parse(localStorage.getItem(STORAGE_SET) || "{}"); return { shake: v.shake === "off" ? "off" : "on", flash: v.flash === "off" ? "off" : "weak", dmg: v.dmg === "off" ? "off" : "on", fps: v.fps === "on" ? "on" : "off", music: vol(v.music, 0.6), sfx: vol(v.sfx, 0.8), mute: !!v.mute }; } catch { return { shake: "on", flash: "weak", dmg: "on", fps: "off", music: 0.6, sfx: 0.8, mute: false }; }
}
function saveSettings() { try { localStorage.setItem(STORAGE_SET, JSON.stringify(settings)); } catch { /* ignore */ } }
const settings = loadSettings();
/* 机库：玩家战机选择 */
const AI_CRAFT = { ai1: "mirage", ai2: "thunder" };
function loadCraft() {
  try { const v = JSON.parse(localStorage.getItem(STORAGE_CRAFT) || "{}"); return { p1: AIRCRAFT_BY_ID[v.p1] ? v.p1 : "falcon", p2: AIRCRAFT_BY_ID[v.p2] ? v.p2 : "dragon" }; } catch { return { p1: "falcon", p2: "dragon" }; }
}
function saveCraft() { try { localStorage.setItem(STORAGE_CRAFT, JSON.stringify(craft)); } catch { /* ignore */ } }
const craft = loadCraft();

/* ---------------- renderer ---------------- */
const wrap = $("canvas-wrap");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 0.5, 2600);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: false, stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x02040c, 1);
renderer.info.autoReset = false;
wrap.appendChild(renderer.domElement);

// PBR 环境反射（PMREM）
let envTex = null;
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
} catch (err) { console.warn("PMREM disabled", err); }

/** 只给金属战机 / 道具 / 首领挂 PBR 环境反射，地形保持原有光照 */
function applyEnv(obj, k = 0.6) {
  if (!envTex) return;
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.isMeshStandardMaterial && !m.transparent) { m.envMap = envTex; m.envMapIntensity = k * (m.isMeshPhysicalMaterial ? 1 : 0.7); }
    else if (m.isMeshPhysicalMaterial) { m.envMap = envTex; m.envMapIntensity = k * 1.4; }
  });
}

let composer = null, bloomPass = null, cinePass = null, fxaaPass = null, smaaPass = null;
let qPref = loadQPref();
let quality = qPref === "auto" ? autoTier() : qPref;
/* 动态分辨率：帧时间 > 18ms 时降低像素比，稳定后再升回 */
const AUTOMATION = !!navigator.webdriver;
const dyn = { on: !AUTOMATION, scale: 1, ema: 16.7, lowT: 0, highT: 0, cool: 0 };
let mode = loadMode();

function currentDpr() {
  const d = window.devicePixelRatio || 1;
  let r;
  if (quality === "ultra") r = Math.min(2, Math.max(d, 3840 / Math.max(1, window.innerWidth)));
  else if (quality === "high") r = Math.min(d, 1.5);
  else if (quality === "medium") r = Math.min(d, 1.25);
  else r = Math.min(d, 1);
  return Math.max(0.5, r * dyn.scale);
}
function updateDynRes(rawDt) {
  if (!dyn.on || state !== "play" || rawDt <= 0 || rawDt > 0.25) return;
  const ms = rawDt * 1000;
  dyn.ema += (ms - dyn.ema) * 0.08;
  dyn.cool -= rawDt;
  if (dyn.ema > 18) { dyn.lowT += rawDt; dyn.highT = 0; } else if (dyn.ema < 15) { dyn.highT += rawDt; dyn.lowT = 0; } else { dyn.lowT = 0; dyn.highT = 0; }
  if (dyn.cool > 0) return;
  if (dyn.lowT > 0.6) {
    if (dyn.scale > 0.62) { dyn.scale = Math.max(0.6, dyn.scale - 0.1); resize(); }
    else if (qPref === "auto" && quality !== "low") { applyQuality("auto", QUALITIES[QUALITIES.indexOf(quality) + 1]); dyn.scale = 0.85; resize(); }
    dyn.cool = 1.2; dyn.lowT = 0;
  } else if (dyn.highT > 3 && dyn.scale < 1) {
    dyn.scale = Math.min(1, dyn.scale + 0.1); resize(); dyn.cool = 2; dyn.highT = 0;
  }
}

function rebuildComposer() {
  if (composer) { composer.dispose(); composer = null; }
  bloomPass = cinePass = fxaaPass = smaaPass = null;
  if (quality === "low") return;
  try {
    const w = window.innerWidth, h = window.innerHeight, pr = currentDpr();
    let rt;
    if (quality === "ultra") {
      rt = new THREE.WebGLRenderTarget(Math.floor(w * pr), Math.floor(h * pr), { type: THREE.HalfFloatType, samples: 4 });
    }
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(pr);
    composer.addPass(new RenderPass(scene, camera));
    // 护眼：辉光阈值提高、强度降低，只让真正的高光发光。v5：辉光在半分辨率下计算（极致档除外）
    const str = quality === "ultra" ? 0.24 : quality === "high" ? 0.22 : 0.18;
    const half = quality !== "ultra";
    bloomPass = new UnrealBloomPass(new THREE.Vector2(half ? w / 2 : w, half ? h / 2 : h), str, 0.32, 1.0);
    if (half) { const set = bloomPass.setSize.bind(bloomPass); bloomPass.setSize = (a, b) => set(Math.max(1, Math.round(a / 2)), Math.max(1, Math.round(b / 2))); }
    composer.addPass(bloomPass);
    // 体积光 / 镜头光晕 / 色差 / SMAA 只在极致档开启
    if (quality === "ultra") {
      cinePass = new ShaderPass(makeCinematicShader(48));
      cinePass.uniforms.uRays.value = 0.38;
      cinePass.uniforms.uFlare.value = 0.16;
      cinePass.uniforms.uCA.value = 0.0006;
      cinePass.uniforms.uVignette.value = 0.3;
      composer.addPass(cinePass);
    }
    composer.addPass(new OutputPass());
    if (quality === "ultra") {
      smaaPass = new SMAAPass(w * pr, h * pr);
      composer.addPass(smaaPass);
    } else if (quality === "high") {
      fxaaPass = new ShaderPass(FXAAShader);
      composer.addPass(fxaaPass);
    }
    composer.setSize(w, h);
    if (fxaaPass) fxaaPass.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
  } catch (err) {
    console.warn("Post-processing disabled:", err);
    composer = null;
  }
}

function resize() {
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  layoutField();
  renderer.setPixelRatio(currentDpr());
  renderer.setSize(w, h, false);
  if (composer) {
    composer.setPixelRatio(currentDpr());
    composer.setSize(w, h);
    if (fxaaPass) fxaaPass.material.uniforms.resolution.value.set(1 / (w * currentDpr()), 1 / (h * currentDpr()));
  }
  if (cinePass) cinePass.uniforms.uAspect.value = w / h;
}
window.addEventListener("resize", resize);

/* v6 视场布局：相机固定俯视（约 72° 下俯），把屏幕 NDC 点投射到战斗平面，
   求出：屏幕顶边 z、底边 z、玩家行（屏幕底部 15%）的半宽，再反推相机高度，
   使「玩家行 → 屏幕顶边」始终约 46 个单位，横向宽度 = 当前屏幕宽度。 */
function fieldHit(nx, ny, a) {
  const tv = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2)), th = tv * a;
  const p = THREE.MathUtils.degToRad(-CAM_PITCH_DEG), c = Math.cos(p), sn = Math.sin(p);
  const dx = nx * th, dy = ny * tv, dz = -1;
  const y = dy * c - dz * sn, z = dy * sn + dz * c;
  const t = -1 / y;
  return [dx * t, z * t];
}
function layoutField() {
  const a = Math.max(0.3, camera.aspect || 1);
  const top = fieldHit(0, 1, a)[1], bot = fieldHit(0, -1, a)[1];
  const [xb, pz] = fieldHit(1, FIELD.ndcY, a);
  const xt = fieldHit(1, 1, a)[0];
  const H = Math.max(42 / (pz - top), 12.5 / xb);
  FIELD.H = H;
  FIELD.camZ = -pz * H;
  FIELD.top = top * H + FIELD.camZ;
  FIELD.bottom = bot * H + FIELD.camZ;
  FIELD.xb = xb * H;
  FIELD.xt = xt * H;
  XBOUND = Math.max(10, FIELD.xb - 2.4);
  FIELD.xs = clamp(XBOUND / 16.5, 0.75, 2.6);
}

function applyQuality(q, forced = null) {
  if (q === "auto") { qPref = "auto"; q = forced || autoTier(); }
  else { if (!QUALITIES.includes(q)) q = "medium"; qPref = q; }
  const changed = q !== quality;
  const wasUltra = quality === "ultra";
  quality = q;
  if (changed && booted && (wasUltra || q === "ultra")) { for (const p of pilots) p.craftId = null; configurePilots(); }
  fx.setLights(q === "ultra" || q === "high" ? 2 : 0);
  setTextureQuality(q);
  saveQ(qPref);
  renderer.shadowMap.enabled = q === "high" || q === "ultra";
  renderer.shadowMap.type = q === "ultra" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  fx.setBudget(q === "ultra" ? 1.4 : q === "high" ? 1 : q === "medium" ? 0.75 : 0.5);
  resize();
  rebuildComposer();
  world.setQuality(q);
  if (state === "menu") world.build(level, q);
  // 极致：开启清漆 + 薄膜干涉；中/低：关闭清漆以保证帧率
  tuneMaterials(scene, q);
  document.querySelectorAll("#qualitySeg button").forEach((b) => b.classList.toggle("on", b.dataset.q === qPref));
  const lbl = (qPref === "auto" ? "自动 → " : "") + { ultra: "极致 · 4K · 体积光 · 实时阴影 · SMAA", high: "高 · 半分辨率辉光 · FXAA · 玩家区域阴影", medium: "中 · 均衡（推荐）", low: "低 · 流畅优先" }[q] + " · 动态分辨率";
  if (changed && booted) prewarm();
  if ($("qualityHint")) $("qualityHint").textContent = lbl;
}

const fx = new FX(scene);
let booted = false;
const worldRoot = new THREE.Group();
worldRoot.name = "worldRoot";
scene.add(worldRoot);
const worldCam = new THREE.Object3D(); // 世界坐标系（随 bgZ 卷动）中的相机代理
const world = new World(worldRoot, scene);
function syncWorldRoot() {
  worldRoot.position.z = -bgZ;
  worldCam.position.copy(camera.position);
  worldCam.position.z += bgZ;
  worldCam.quaternion.copy(camera.quaternion);
  worldCam.updateMatrixWorld();
}

/* ---------------- pilots ---------------- */
const PILOT_DEFS = {
  p1: { name: "P1 · 苍穹", short: "P1", scheme: "p1", color: 0x5ce1ff, bullet: 0x66ffff, human: true, lights: true },
  p2: { name: "P2 · 赤霄", short: "P2", scheme: "p2", color: 0xff9a3a, bullet: 0xffb066, human: true, lights: true },
  ai1: { name: "AI · 青鸾", short: "青鸾", scheme: "ai1", color: 0x5dffb2, bullet: 0x7dffc8, human: false, lights: false },
  ai2: { name: "AI · 紫电", short: "紫电", scheme: "ai2", color: 0xa08cff, bullet: 0x9fc8ff, human: false, lights: false }
};

function craftIdOf(id) {
  if (id === "p1" || id === "p2") return craft[id];
  const used = new Set([craft.p1, mode.players === 2 ? craft.p2 : null]);
  if (id === "ai2") used.add(craftIdOf("ai1"));
  if (!used.has(AI_CRAFT[id])) return AI_CRAFT[id];
  return AIRCRAFT.find((a) => !used.has(a.id)).id;
}
function tuneMaterials(obj, q = quality) {
  obj.traverse((o) => {
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
      if (m.isMeshPhysicalMaterial) {
        if (m.userData.cc == null) { m.userData.cc = m.clearcoat; m.userData.ir = m.iridescence; }
        m.clearcoat = q === "low" || q === "medium" ? 0 : m.userData.cc;
        m.iridescence = q === "ultra" ? m.userData.ir : 0;
      }
      m.needsUpdate = true;
    });
  });
}
/** 为飞行员装配机体（容器 p.mesh 不变，替换内部模型） */
function setPilotCraft(p) {
  const id = craftIdOf(p.id);
  if (p.model && p.craftId === id) return;
  if (p.model) p.mesh.remove(p.model);
  const model = compactModel(buildAircraft(id, p.id, { lights: p.def.lights && quality === "ultra" })); // v5：发动机点光源只在极致档
  applyEnv(model, 0.55);
  tuneMaterials(model);
  p.mesh.add(model);
  p.model = model;
  p.craftId = id;
  p.parts = null;
  p.craft = AIRCRAFT_BY_ID[id];
  p.ghostMats = [];
  model.traverse((o) => { if (o.isMesh && o.material && !o.material.transparent) p.ghostMats.push(o.material); });
  p.ghost = false;
}
function setGhost(p, on, a = 1) {
  if (p.ghost !== on) {
    for (const m of p.ghostMats) { m.transparent = on; m.depthWrite = true; if (!on) m.opacity = 1; m.needsUpdate = true; }
    p.ghost = on;
  }
  if (on) for (const m of p.ghostMats) m.opacity = a;
}

function makePilot(id) {
  const def = PILOT_DEFS[id];
  const mesh = new THREE.Group();
  if (!def.human) mesh.scale.setScalar(0.78);
  scene.add(mesh);
  if (id === "p1") {
    const fill = new THREE.PointLight(0xfff2dc, 2.6, 28, 2);
    fill.position.set(0, 2.2, 3.5);
    mesh.add(fill);
  }
  const laserBeam = createLaserBeam();
  mesh.add(laserBeam);
  const shieldMesh = createShieldMesh();
  mesh.add(shieldMesh);
  const ultBeam = createUltBeam(def.color);
  mesh.add(ultBeam);
  const blades = [0, 1, 2, 3].map(() => { const b = createBlade(def.color); b.visible = false; scene.add(b); return b; });
  const mirrors = [0, 1].map(() => { const m = createMirrorGhost(def.color); m.visible = false; scene.add(m); return m; });
  const wingmen = [0, 1].map(() => { const w = createWingman(); applyEnv(w, 0.5); w.visible = false; scene.add(w); return w; });
  const p = {
    id, def, human: def.human, mesh, laserBeam, shieldMesh, ultBeam, blades, mirrors, wingmen,
    enabled: false, state: "alive", respawnT: 0,
    lives: 3, hp: AI_MAX_HP, maxHp: AI_MAX_HP, bombs: 3, score: 0, kills: 0,
    invuln: 0, shield: 0, power: 1, spread: 0, laser: 0, missile: 0, wingCount: 0,
    timers: {}, ult: 0, ultT: 0,
    fireCd: 0, missileCd: 0, chainCd: 0, plasmaCd: 0, shotN: 0,
    vx: 0, vy: 0, bank: 0, pitch: 0, zOff: 0,
    focus: false,
    ai: { target: null, retarget: 0, goal: null, ax: 0, ay: 0, bombCd: 0, wob: Math.random() * 10 }
  };
  mesh.visible = false;
  setPilotCraft(p);
  return p;
}

const pilots = ["p1", "p2", "ai1", "ai2"].map(makePilot);
const P = Object.fromEntries(pilots.map((p) => [p.id, p]));
const activePilots = () => pilots.filter((p) => p.enabled && p.state === "alive");
const humans = () => pilots.filter((p) => p.enabled && p.human);
const aliveHumans = () => humans().filter((p) => p.state === "alive");

function resetPilot(p) {
  p.state = "alive"; p.respawnT = 0;
  p.lives = (DIFFS[mode.diff] || DIFFS.normal).lives; p.hp = p.maxHp = AI_MAX_HP; p.bombs = p.human ? ((DIFFS[mode.diff] || DIFFS.normal).bombs ?? 3) : 1; p.score = 0; p.kills = 0;
  p.invuln = 2; p.shield = p.craft ? p.craft.armor : 0; p.power = 1; p.spread = 0; p.laser = 0; p.missile = 0; p.wingCount = 0;
  p.timers = {}; p.ult = 0; p.ultT = 0; p.fireCd = 0; p.missileCd = 0; p.chainCd = 0; p.plasmaCd = 0;
  p.vx = p.vy = 0;
  p.ai.target = null; p.ai.goal = null;
}

function configurePilots() {
  for (const p of pilots) setPilotCraft(p);
  P.p1.enabled = true;
  P.p2.enabled = mode.players === 2;
  P.ai1.enabled = mode.ai >= 1;
  P.ai2.enabled = mode.ai >= 2;
  for (const p of pilots) {
    p.mesh.visible = p.enabled;
    if (!p.enabled) hideExtras(p);
  }
  buildHud();
}

function hideExtras(p) {
  p.blades.forEach((b) => { b.visible = false; });
  p.mirrors.forEach((m) => { m.visible = false; });
  p.wingmen.forEach((w) => { w.visible = false; });
  p.laserBeam.visible = false;
  p.ultBeam.visible = false;
  p.shieldMesh.visible = false;
}

const camPos = new THREE.Vector3(0, 8, 18);
const camBase = new THREE.Vector3(0, 8, 18);
const camLookS = new THREE.Vector3(0, 2, -30);
const camLook = new THREE.Vector3(0, 2, -30);
const anchor = new THREE.Vector3(0, 4, 0);

let state = "menu";
let level = 1;
let distance = 0;
let best = loadBest();
let time = 0;
let introT = 0;
let boss = null;
let miniBoss = null;
/* v7：游戏时间计时器（暂停/慢动作时同步暂停；换关清空，避免跨关触发） */
let later = [];
function after(sec, fn) { later.push({ t: sec, fn }); }
function updateLater(dt) {
  for (let i = later.length - 1; i >= 0; i--) { const L = later[i]; L.t -= dt; if (L.t <= 0) { later.splice(i, 1); try { L.fn(); } catch (err) { console.error(err); } } }
}
let forward = 78;
let scrollZ = 0;
let slowT = 0;
let pointerActive = false;
const team = { score: 0, coins: 0 };
const pointer = new THREE.Vector2();
const keys = new Set();
const raycaster = new THREE.Raycaster();
const playPlane = new THREE.Plane();
const hitPoint = new THREE.Vector3();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const want = new THREE.Vector3();

const bullets = [];
const ebullets = [];
const enemies = [];
const stats = { pickSpawned: 0, pickTaken: 0, pickLost: 0, supply: 0 };
const pickups = [];
const coins = [];
const missiles = [];
const holes = [];

const SHOP = [
  { id: "fire", name: "火力等级 +1", desc: "主炮升级（最高 5 级）", price: 100, max: 5, get: () => P.p1.power, apply: (p) => { p.power = Math.min(5, p.power + 1); } },
  { id: "spread", name: "散射", desc: "前方展开多向弹幕", price: 120, max: 3, get: () => P.p1.spread, apply: (p) => { p.spread = Math.min(3, p.spread + 1); } },
  { id: "laser", name: "激光", desc: "高能穿透光束", price: 150, max: 2, get: () => P.p1.laser, apply: (p) => { p.laser = Math.min(2, p.laser + 1); } },
  { id: "missile", name: "追踪导弹", desc: "自动锁定敌机", price: 150, max: 2, get: () => P.p1.missile, apply: (p) => { p.missile = Math.min(2, p.missile + 1); } },
  { id: "wingman", name: "僚机", desc: "召唤护航小僚机", price: 200, max: 2, get: () => P.p1.wingCount, apply: (p) => { p.wingCount = Math.min(2, p.wingCount + 1); } },
  { id: "bomb", name: "炸弹 +1", desc: "补充一枚全屏炸弹", price: 60, apply: (p) => { p.bombs += 1; } },
  { id: "shield", name: "护盾", desc: "能量护盾（3 次）", price: 100, apply: (p) => { p.shield = 3; } },
  { id: "life", name: "加血", desc: "恢复一条生命", price: 180, apply: (p) => { p.lives = Math.min(6, p.lives + 1); } },
  { id: "magnet", name: "磁吸装置", desc: "开局携带磁吸 20 秒", price: 80, apply: (p) => { addTimer(p, "magnet", 20); } },
  { id: "plasma", name: "等离子炮芯", desc: "开局携带等离子穿透炮 20 秒", price: 140, apply: (p) => { addTimer(p, "plasma", 20); } },
  { id: "ult", name: "大招满能", desc: "大招能量直接充满", price: 120, apply: (p) => { p.ult = 100; } },
  { id: "blades", name: "环绕飞刃", desc: "开局携带飞刃 25 秒", price: 130, apply: (p) => { addTimer(p, "blades", 25); } },
  { id: "aiArmor", name: "AI 装甲强化", desc: "AI 队友装甲上限 +2", price: 150, max: 2, ai: true, get: () => Math.round((P.ai1.maxHp - AI_MAX_HP) / 2), apply: () => { for (const a of [P.ai1, P.ai2]) { a.maxHp += 2; a.hp = a.maxHp; } } },
  { id: "teamShield", name: "全队护盾", desc: "所有战机（含 AI）获得 3 层护盾", price: 160, apply: null, team: true }
];

function addTimer(p, key, sec) {
  const cur = p.timers[key] || 0;
  p.timers[key] = Math.min(Math.max(cur, 0) + sec, sec * 1.6);
}

function resetRun() {
  stats.bossDur = null; stats.miniDur = []; stats.hits = 0; stats.minis = 0; stats.minisKilled = 0; stats.hitBullet = 0; stats.hitRam = 0; stats.bossKills = 0;
  team.score = 0;
  team.coins = 0;
  for (const p of pilots) resetPilot(p);
  level = 1;
  distance = 0;
  slowT = 0;
  scrollZ = 0;
  clearEntities();
  boss = null;
}

function clearEntities() {
  later = [];
  for (const arr of [bullets, ebullets, enemies, pickups, coins, missiles, holes]) {
    for (const e of arr) scene.remove(e.mesh);
    arr.length = 0;
  }
  if (boss) { scene.remove(boss.mesh); boss = null; }
}

const FORMATION = {
  p1: () => (mode.players === 2 ? -3.2 : 0),
  p2: () => 3.2,
  ai1: () => -8 * Math.min(FIELD.xs, 1.5),
  ai2: () => 8 * Math.min(FIELD.xs, 1.5)
};

function placePilots(z = 0) {
  scrollZ = z;
  for (const p of pilots) {
    p.zOff = p.human ? 0 : -3.2; // AI 僚机在玩家行略上方
    p.mesh.position.set(FORMATION[p.id](), PY, z + p.zOff);
    p.vx = p.vy = 0;
    p.bank = p.pitch = 0;
    p.wingmen.forEach((w, i) => w.position.set(p.mesh.position.x + (i ? 3 : -3), PY, z + 3));
  }
  anchor.set(0, PY, z);
}

/* v6：背景卷动速度（俯视下画面可见纵深只有 ~55 单位，速度相应降低）；
   关卡进度/波次距离按同一比例缩放，保持各关时长与 v5 接近（略长 ~1.7 倍，节奏更从容） */
const TIME_K = 1.7;
function levelSpeed(lv = level) { return 22 + lv * 2; }
function distK(lv = level) { return TIME_K * levelSpeed(lv) / (74 + lv * 7); }
function levelLen(lv = level) { return LEVELS[lv - 1].length * distK(lv); }

/* ---------------- waves ----------------
   v7：每关一个波次脚本 [阵型, 机型, 数量]，按难度自动加密（插入额外波次）、按人数加量，
   每 N 波一次精英波，关卡中段出现小首领（困难/地狱两次）。 */
const PALS = {
  1: { scout: 0x7a8290, fighter: 0x5a6270, gun: 0x5a6a5a, heli: 0x4a5a48, bomber: 0x5a6a48, inter: 0x3a3e46 },
  2: { scout: 0x6a7a88, fighter: 0x4a5a6a, gun: 0x4a6a6a, heli: 0x3a5a6a, bomber: 0x4a5a6a, inter: 0x2a3a4a },
  3: { scout: 0x4a5266, fighter: 0x2e3444, gun: 0x3a4250, heli: 0x2a3040, bomber: 0x343a48, inter: 0x22262e },
  4: { scout: 0xb09060, fighter: 0x9a7a4a, gun: 0x8a7048, heli: 0x8a6a40, bomber: 0x7a6038, inter: 0x6a5030 },
  5: { scout: 0xd0dce8, fighter: 0xa8b8c8, gun: 0x8aa0b4, heli: 0x98aabb, bomber: 0x8090a0, inter: 0x6a7a8a, bat: 0x7a90b0 },
  6: { scout: 0x6a5e56, fighter: 0x5a4a40, gun: 0x6d5a4a, heli: 0x5a4a3a, bomber: 0x4a3a2a, inter: 0x3a2e28 },
  7: { scout: 0x5a6a3a, fighter: 0x4a5a30, gun: 0x4a5a3a, heli: 0x3a4a2a, bomber: 0x4a5030, inter: 0x2a3420, bat: 0x3a4a2a },
  8: { scout: 0xc8ccd8, fighter: 0x9aa4b8, gun: 0x8a96aa, heli: 0x8a96aa, bomber: 0x7a8698, inter: 0x5a6478, bat: 0x6a7890, ray: 0x4a5468 },
  9: { scout: 0x6a7088, fighter: 0x4a5070, gun: 0x50607a, bat: 0x3a4060, inter: 0x2a2e48 },
  10: { scout: 0x707480, fighter: 0x40465a, gun: 0x3a5a5a, bat: 0x4a4658, ray: 0x2a3040, inter: 0x2a2a34 },
  11: { scout: 0x4a3060, fighter: 0x3a2450, gun: 0x4a2a5a, heli: 0x3a2450, bomber: 0x3a2450, bat: 0x3a2050, ray: 0x2a1440, inter: 0x241430 }
};
const WAVES = {
  1: [["v", "scout", 5], ["line", "scout", 7], ["pair", "fighter", 2], ["heli", "heli", 2], ["sine", "scout", 8], ["dive", "interceptor", 4], ["gun", "gunship", 1], ["v", "scout", 7], ["bomber", "bomber", 1], ["mix", "mix", 6], ["line", "fighter", 4], ["gun", "gunship", 2], ["heli", "heli", 3], ["swarm", "scout", 12]],
  2: [["line", "drone", 8], ["ships", "ship", 2], ["v", "scout", 6], ["sine", "drone", 10], ["pair", "fighter", 3], ["ships", "ship", 3], ["gun", "gunship", 1], ["heli", "heli", 3], ["surround", "drone", 8], ["bomber", "bomber", 2], ["ships", "ship", 2], ["line", "fighter", 4], ["dive", "interceptor", 5], ["mix", "mix", 8], ["swarm", "drone", 14], ["v", "fighter", 5]],
  3: [["line", "drone", 8], ["turret", "turret", 4], ["pair", "fighter", 3], ["dive", "interceptor", 5], ["heli", "heli", 3], ["sine", "scout", 9], ["turret", "turret", 5], ["gun", "gunship", 2], ["surround", "drone", 10], ["bomber", "bomber", 2], ["v", "fighter", 5], ["swarm", "drone", 14], ["dive", "interceptor", 7], ["heli", "heli", 3], ["mix", "mix", 9]],
  4: [["v", "scout", 7], ["glide", "wyrm", 5], ["turret", "turret", 4], ["heli", "heli", 3], ["dive", "interceptor", 6], ["gun", "gunship", 2], ["glide", "wyrm", 7], ["sine", "scout", 10], ["turret", "turret", 6], ["bomber", "bomber", 2], ["pair", "fighter", 4], ["swarm", "drone", 14], ["glide", "wyrm", 9], ["mix", "mix", 9], ["gun", "gunship", 3]],
  5: [["line", "fighter", 4], ["weave", "starbat", 6], ["ships", "ship", 2], ["dive", "interceptor", 6], ["v", "scout", 8], ["heli", "heli", 3], ["weave", "starbat", 8], ["ships", "ship", 3], ["gun", "gunship", 2], ["surround", "saucer", 6], ["swarm", "drone", 14], ["bomber", "bomber", 2], ["weave", "starbat", 10], ["pair", "fighter", 4], ["mix", "mix", 10]],
  6: [["dive", "scout", 6], ["lavat", "lavaturret", 4], ["glide", "wyrm", 5], ["swarm", "drone", 10], ["gun", "gunship", 2], ["lavat", "lavaturret", 5], ["v", "scout", 9], ["glide", "wyrm", 7], ["dive", "interceptor", 6], ["bomber", "bomber", 2], ["lavat", "lavaturret", 6], ["mix", "mix", 8], ["glide", "wyrm", 9], ["heli", "heli", 3], ["line", "fighter", 5]],
  7: [["heli", "heli", 3], ["glide", "wyrm", 6], ["turret", "turret", 5], ["swarm", "drone", 12], ["weave", "starbat", 7], ["pair", "fighter", 4], ["glide", "wyrm", 8], ["bomber", "bomber", 2], ["turret", "turret", 6], ["heli", "heli", 4], ["gun", "gunship", 2], ["weave", "starbat", 10], ["dive", "interceptor", 7], ["mix", "mix", 10], ["glide", "wyrm", 10]],
  8: [["dive", "interceptor", 6], ["line", "fighter", 5], ["v", "saucer", 5], ["sine", "scout", 10], ["glide", "voidray", 4], ["bomber", "bomber", 2], ["weave", "starbat", 8], ["gun", "gunship", 2], ["dive", "interceptor", 8], ["surround", "saucer", 6], ["glide", "voidray", 6], ["pair", "fighter", 4], ["swarm", "drone", 16], ["gun", "gunship", 3], ["mix", "mix", 10]],
  9: [["line", "saucer", 5], ["weave", "starbat", 6], ["sine", "drone", 10], ["v", "scout", 7], ["weave", "starbat", 8], ["gun", "gunship", 2], ["surround", "saucer", 6], ["dive", "interceptor", 6], ["weave", "starbat", 10], ["swarm", "drone", 12], ["gun", "gunship", 2], ["mix", "mix", 9], ["v", "saucer", 6], ["weave", "starbat", 10], ["swarm", "saucer", 8]],
  10: [["turret", "turret", 4], ["glide", "voidray", 4], ["line", "drone", 8], ["weave", "starbat", 6], ["turret", "turret", 6], ["v", "saucer", 5], ["glide", "voidray", 6], ["gun", "gunship", 2], ["dive", "interceptor", 6], ["swarm", "drone", 12], ["turret", "turret", 6], ["surround", "saucer", 6], ["glide", "voidray", 8], ["mix", "mix", 10]],
  11: [["glide", "voidray", 6], ["weave", "starbat", 8], ["surround", "saucer", 6], ["turret", "turret", 6], ["glide", "wyrm", 8], ["dive", "interceptor", 8], ["gun", "gunship", 3], ["swarm", "drone", 16], ["glide", "voidray", 8], ["heli", "heli", 4], ["weave", "starbat", 12], ["bomber", "bomber", 3], ["surround", "saucer", 8], ["mix", "mix", 12], ["glide", "voidray", 10], ["gun", "gunship", 3]]
};
/* 每关小首领：放大的重型机 + 环形/扇形/瞄准组合弹幕 */
const MINI = {
  1: ["bomber", "重型轰炸机「雷鸟」"], 2: ["gunship", "炮艇「海鹰」"], 3: ["heli", "武装直升机「夜枭」"], 4: ["wyrm", "沙虫「噬沙」"],
  5: ["bomber", "冰原轰炸机「白熊」"], 6: ["gunship", "熔岩炮艇「炎蛟」"], 7: ["wyrm", "林蛇「青鳞」"], 8: ["saucer", "高空碟「穹顶」"],
  9: ["voidray", "星鳐「幽光」"], 10: ["saucer", "母舰卫士「守望」"], 11: ["voidray", "虚空鳐「裂魂」"]
};
function wavesOf(lv) {
  const pal = PALS[lv] || PALS[1];
  const base = (WAVES[lv] || WAVES[1]).map(([form, type, n]) => ({ form, type, n }));
  // 难度越高插入越多额外波次（从本关波次中随机复制，避开开场两波）
  const list = base.slice();
  const extra = Math.max(0, Math.round(base.length * (D.spawn - 1)));
  for (let k = 0; k < extra; k++) { const src = base[irand(2, base.length - 1)]; list.splice(irand(3, list.length), 0, { ...src }); }
  if (D.spawn < 1) for (let k = Math.round(base.length * (1 - D.spawn)); k > 0; k--) list.splice(irand(3, list.length - 2), 1);
  const len = levelLen(lv), start = 110 * distK(lv), end = len * 0.93;
  const gap = (end - start) / Math.max(1, list.length - 1);
  const w = list.map((x, i) => ({ ...x, at: start + i * gap, pal, n: Math.max(1, Math.round(x.n * D.count * allyK("count") * (1 + (lv - 1) * 0.02))) }));
  // 精英波：从第 3 波起每 D.elite 波一次
  for (let i = 3; i < w.length; i += D.elite) if (!["mix", "turret", "lavat", "ships"].includes(w[i].form)) w[i].elite = true;
  // 关中小首领
  const marks = D.minis >= 2 ? [0.4, 0.76] : [0.52];
  for (const m of marks) w.push({ at: len * m, form: "mini", type: MINI[lv]?.[0] || "gunship", name: MINI[lv]?.[1] || "小首领", n: 1, pal });
  w.sort((a, b) => a.at - b.at);
  return w;
}

let waveList = [];
let waveIndex = 0;

function beginLevel(lv, { z = 0 } = {}) {
  level = lv;
  D = DIFFS[mode.diff] || DIFFS.normal;
  distance = 0;
  waveList = wavesOf(lv);
  waveIndex = 0;
  clearEntities();
  world.distScale = distK(lv);
  world.build(lv, quality);
  placePilots(z);
  if (booted) prewarm(lv);
  forward = levelSpeed();
  slowT = 0;
  supplyT = lv === 1 ? 12 : 16;
  D = DIFFS[mode.diff] || DIFFS.normal;
  lastPickupT = time;
  for (const p of pilots) {
    if (!p.enabled) continue;
    if (p.human && p.state === "down") { p.state = "alive"; p.lives = 2; showToast(`${p.def.name} 重返战场`, p.def.color); }
    if (!p.human && p.state !== "alive") { p.state = "alive"; p.hp = p.maxHp; }
    p.invuln = 1.6;
    p.mesh.visible = true;
  }
  renderer.toneMappingExposure = LEVELS[lv - 1].expo || 0.92;
  $("levelTitle").innerHTML = `第${lv}关 · ${LEVELS[lv - 1].name} <small style="color:${D.color}">· ${D.name}</small>`;
  rampK = 1; miniBoss = null;
  stats.levelStart = time;
  $("bossWrap").classList.remove("show");
  updateHud();
}

/* ---------------- spawn helpers ---------------- */
/* 14 种敌方单位：模型 / 血量 / 分值 / 火力 / 掉落 / 射击方式 */
const ENEMY_DEFS = {
  scout: { make: (p) => enemyScout(p.scout), hp: () => 2 + lvTier(), score: 60, fire: 0, drop: 0.08 },
  fighter: { make: (p) => enemyFighter(p.fighter), hp: () => 8 + lvTier() * 2, score: 140, fire: 1.6, drop: 0.16 },
  interceptor: { make: (p) => enemyInterceptor(p.inter), hp: () => 5 + lvTier(), score: 120, fire: 2.0, drop: 0.12 },
  bomber: { make: (p) => enemyBomber(p.bomber), hp: () => 34 + lvTier() * 7, score: 420, fire: 2.0, drop: 0.5, shot: "bomb" },
  heli: { make: (p) => enemyHeli(p.heli), hp: () => 16 + lvTier() * 3, score: 260, fire: 1.25, drop: 0.3, shot: "burst" },
  gunship: { make: (p) => enemyGunship(p.gun), hp: () => 28 + lvTier() * 6, score: 360, fire: 1.1, drop: 0.45, shot: "fan" },
  drone: { make: () => enemyDrone(), hp: () => 2 + (level > 2 ? 1 : 0), score: 40, fire: () => (level > 2 ? 2.2 : 0), drop: 0.06 },
  ship: { make: () => enemyShip(), hp: () => 40 + lvTier() * 6, score: 480, fire: 1.0, drop: 0.55, shot: "fan", ground: true },
  lavaturret: { make: () => enemyLavaTurret(), hp: () => 18 + lvTier() * 3, score: 240, fire: 1.3, drop: 0.2, ground: true },
  wyrm: { make: () => enemyWyrm(), hp: () => 10 + lvTier() * 2, score: 200, fire: 1.8, drop: 0.15, shot: "twin" },
  starbat: { make: (p) => enemyStarBat(p.bat), hp: () => 9 + lvTier() * 2, score: 170, fire: 1.4, drop: 0.14 },
  saucer: { make: () => enemySaucer(), hp: () => 10 + lvTier() * 2, score: 180, fire: 1.4, drop: 0.2, shot: "fan" },
  turret: { make: () => enemyHullTurret(), hp: () => 14 + lvTier() * 3, score: 200, fire: 1.2, drop: 0.15, ground: true },
  voidray: { make: (p) => enemyVoidRay(p.ray), hp: () => 14 + lvTier() * 2, score: 230, fire: 1.6, drop: 0.18, shot: "ring" },
  supply: { make: () => enemySupply(), hp: () => 8 + lvTier() * 3, score: 300, fire: 0, drop: 1, supply: true }
};
const ENEMY_KINDS = 14; // 不含补给运输机
const ELITE = new Set(["bomber", "heli", "gunship", "ship", "lavaturret", "saucer", "voidray", "turret"]);
const ENEMY_TYPES = Object.keys(ENEMY_DEFS).filter((t) => t !== "supply");

/* v5：敌机模型模板缓存。首次（加载时预热）构建 + 合并，之后每次生成只克隆（共享几何体与材质），
   消除刷怪时的建模/合并卡顿。userData 中引用的子物体会映射到克隆体上对应的节点。 */
const ENEMY_TPL = new Map();
function cloneModel(src) {
  const stash = [];
  src.traverse((o) => { stash.push(o.userData); o.userData = {}; });
  const dst = src.clone(true);
  let i = 0;
  src.traverse((o) => { o.userData = stash[i++]; });
  const map = new Map();
  const a = [], b = [];
  src.traverse((o) => a.push(o)); dst.traverse((o) => b.push(o));
  for (let k = 0; k < a.length; k++) map.set(a[k], b[k]);
  const remap = (v, depth = 0) => {
    if (v == null || typeof v !== "object") return v;
    if (v.isObject3D) return map.get(v) || v;
    if (depth > 4) return v;
    if (Array.isArray(v)) return v.map((x) => remap(x, depth + 1));
    if (v.isVector3 || v.isColor || v.isVector2 || v.isEuler || v.isQuaternion) return v.clone();
    if (v.isMaterial || v.isTexture || v.isBufferGeometry || typeof v.tick === "function") return v;
    if (Object.getPrototypeOf(v) !== Object.prototype) return v;
    const o = {};
    for (const key in v) o[key] = remap(v[key], depth + 1);
    return o;
  };
  for (let k = 0; k < a.length; k++) b[k].userData = remap(a[k].userData);
  return dst;
}
function enemyTemplate(type, pal) {
  const d = ENEMY_DEFS[type] || ENEMY_DEFS.scout;
  const key = type + "|" + JSON.stringify(pal || {});
  let t = ENEMY_TPL.get(key);
  if (!t) {
    t = compactModel(d.make(pal || {}));
    applyEnv(t, 0.35);
    ENEMY_TPL.set(key, t);
  }
  return t;
}
function makeEnemy(type, pal) {
  const d = ENEMY_DEFS[type] || ENEMY_DEFS.scout;
  const mesh = cloneModel(enemyTemplate(type, pal));
  mesh.add(enemyMarker(mesh.userData.radius || 1));
  const hp = Math.max(1, Math.round(d.hp() * (type === "supply" ? 1 : D.hp * allyK("hp") * (1 + (level - 1) * 0.12))));
  const fire0 = typeof d.fire === "function" ? d.fire() : d.fire;
  const fire = fire0 ? fire0 / fireMul() : 0;
  return {
    mesh, hp, maxHp: hp, score: d.score, radius: mesh.userData.radius || 1, fire, fireCd: rand(0.4, 1.4), drop: d.drop,
    type: ENEMY_DEFS[type] ? type : "scout", shot: d.shot || "aim", ground: !!d.ground, t: 0, dead: false
  };
}

function spawnEnemy(type, x, y, z, opt = {}) {
  if (enemies.length > (opt.force ? 60 : 44)) return null;
  const e = makeEnemy(type, opt.pal);
  e.mesh.position.set(x, y, z);
  e.ai = opt.ai || "straight";
  e.amp = opt.amp || 6;
  e.phase = opt.phase || rand(0, Math.PI * 2);
  e.vel = new THREE.Vector3(opt.vx || 0, 0, opt.vz != null ? opt.vz : 10);
  e.hold = opt.hold || 0;
  e.holdZ = opt.holdZ != null ? opt.holdZ : FIELD.top + 14;
  if (e.ground) { e.ai = "ground"; groundify(e); }
  e.mesh.position.y = PY;
  if (curWave) { e.wave = curWave; curWave.members++; }
  scene.add(e.mesh);
  enemies.push(e);
  return e;
}
/* 地面/海面单位：碰撞点留在战斗平面上，模型沿相机视线推到地面高度并等比放大，
   因此从俯视镜头看它就“贴在地面上”，而判定仍与屏幕位置一致。 */
const groundY = () => LEVELS[level - 1]?.groundY ?? -14;
function groundify(e) {
  const model = e.mesh;
  const wrapG = new THREE.Group();
  wrapG.position.copy(model.position);
  wrapG.userData = model.userData;
  const mk = model.getObjectByName("marker");
  if (mk) { model.remove(mk); wrapG.add(mk); }
  model.position.set(0, 0, 0);
  wrapG.add(model);
  e.model = model;
  e.modelScale = model.scale.x || 1;
  e.mesh = wrapG;
}
function groundScale() {
  const camY = PY + FIELD.H, gy = groundY();
  return (camY - gy) / (camY - PY);
}
function placeGroundModel(e, s) {
  const pos = e.mesh.position, m = e.model;
  if (!m) return;
  m.position.set((pos.x - 0) * (s - 1), (pos.y - (PY + FIELD.H)) * (s - 1), (pos.z - FIELD.camZ) * (s - 1));
  m.scale.setScalar(s * (e.modelScale || 1));
}
let curWave = null;
function launchWave(w) {
  if (w.form === "mini") { spawnMini(w); return; }
  curWave = { members: 0, killed: 0, elite: !!w.elite };
  const n0 = enemies.length;
  try { launchWaveInner(w); } finally { curWave = null; }
  if (w.elite) {
    for (let i = n0; i < enemies.length; i++) makeElite(enemies[i]);
    if (state === "play") showToast("精英编队来袭 · 全歼必掉道具", 0xff7a3a, "精");
  }
}
/* 精英：血量 ×1.8、射速 ×1.35、机体放大并带金红色光环 */
const eliteRingMat = new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const eliteRingGeo = new THREE.RingGeometry(0.92, 1.05, 32);
function makeElite(e) {
  if (!e || e.elite || e.type === "supply") return;
  e.elite = true;
  e.hp = e.maxHp = Math.round(e.maxHp * 1.8);
  if (e.fire) e.fire *= 0.74; else if (!e.ground) e.fire = 2.4 / fireMul();
  e.score = Math.round(e.score * 1.8);
  e.drop = Math.max(e.drop, 0.35);
  const s = 1.15;
  (e.model || e.mesh).scale.multiplyScalar(s);
  if (e.modelScale) e.modelScale *= s;
  e.radius *= s;
  const ring = new THREE.Mesh(eliteRingGeo, eliteRingMat);
  ring.rotation.x = -Math.PI / 2;
  ring.scale.setScalar(e.radius * 1.25 + 0.6);
  ring.name = "eliteRing";
  e.mesh.add(ring);
}
/* 关中小首领：放大的重型机，盘旋于屏幕上部 ~20 秒，组合弹幕均有预警线 */
function spawnMini(w) {
  if (state !== "play" && state !== "intro") return;
  const e = spawnEnemy(w.type, rand(-0.3, 0.3) * XBOUND, PY, FIELD.top - 8, { pal: w.pal, ai: "hover", hold: 22 + D.minis * 2, vz: 9, holdZ: FIELD.top + 15, force: true });
  if (!e) return;
  const s = 1.9;
  (e.model || e.mesh).scale.multiplyScalar(s);
  if (e.modelScale) e.modelScale *= s;
  e.radius *= s;
  e.mini = true; e.name = w.name; e.bornT = time;
  e.hp = e.maxHp = Math.round((700 + (level - 1) * 350) * D.hp * allyK("boss"));
  e.fire = 1.5 * D.bossCd; e.fireCd = 1.6; e.shot = "mini"; e.score = 1500 + level * 300; e.drop = 1;
  miniBoss = e;
  stats.minis = (stats.minis || 0) + 1;
  SFX.warn();
  showToast("小首领出现 · " + w.name, 0xff5d5d, "危");
  $("bossName").textContent = w.name;
  $("bossWrap").classList.add("show", "mini");
}
function launchWaveInner(w) {
  // v6：全部从屏幕顶端外侧进场，向下/横向移动；悬停型停在屏幕上部
  const z = FIELD.top - 6;
  const pal = w.pal;
  const n = w.n || 1;
  const type = w.type;
  const form = w.form;
  const XS = Math.min(FIELD.xs, 1.7), XT = Math.min(FIELD.xt, XBOUND * 1.15);
  const hz = (k = 0) => FIELD.top + 14 + k;
  if (form === "v") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 3.8 * XS, PY, z - Math.abs(k) * 3.4, { pal, ai: "straight", vz: 11 });
    }
  } else if (form === "line") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 4.8 * XS, PY, z, { pal, ai: "sine", amp: 2.5, phase: i * 0.6, vz: 8 });
    }
  } else if (form === "pair" || form === "gun") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 10 * XS, PY, z - i * 5, { pal, ai: "hold", hold: 4.5, vz: 12, holdZ: hz(i % 2 ? 6 : 0) });
    }
  } else if (form === "sine") {
    const x0 = rand(-0.35, 0.35) * XBOUND;
    for (let i = 0; i < n; i++) spawnEnemy(type, x0, PY, z - i * 4.5, { pal, ai: "sine", amp: 7 * XS, phase: 0, vz: 10 });
  } else if (form === "swarm") {
    for (let i = 0; i < n; i++) {
      spawnEnemy(type, rand(-0.85, 0.85) * XT, PY, z - rand(0, 34), { pal, ai: Math.random() > 0.5 ? "sine" : "straight", amp: rand(2, 5), vz: rand(8, 13) });
    }
  } else if (form === "dive") {
    for (let i = 0; i < n; i++) spawnEnemy(type, rand(-0.8, 0.8) * XT, PY, z - i * 6, { pal, ai: "dive", vz: 9 });
  } else if (form === "surround") {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      spawnEnemy(type, side * (XT + 3), PY, hz(rand(-4, 10)) - i * 2, { pal, ai: "aim", vx: -side * 9, vz: 3 });
    }
  } else if (form === "turret") {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      // Lv5：炮台位于堑壕底部，横向范围限制在堑壕内（投影到战斗平面）
      const tx = LEVELS[level - 1].theme === "mothership" ? Math.min(XBOUND * 0.85, 26 / groundScale()) : XBOUND * 0.85;
      spawnEnemy("turret", side * rand(0.35, 1) * tx, PY, z - i * 12, { pal });
    }
  } else if (form === "mix") {
    launchWave({ form: "v", type: "scout", n: 5, pal });
    launchWave({ form: "pair", type: "fighter", n: 2, pal });
  } else if (form === "heli") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 10 * XS, PY, z - i * 6, { pal, ai: "hover", hold: 6.5, vz: 12, phase: i * 1.7, holdZ: hz(i * 4) });
    }
  } else if (form === "bomber") {
    for (let i = 0; i < n; i++) spawnEnemy(type, (i - (n - 1) / 2) * 16 * XS, PY, z - i * 8, { pal, ai: "hold", hold: 7.5, vz: 7, holdZ: hz(2 + i * 4) });
  } else if (form === "ships") {
    for (let i = 0; i < n; i++) spawnEnemy("ship", (i % 2 ? 1 : -1) * rand(0.2, 0.75) * XBOUND, PY, z - i * 20, { pal });
  } else if (form === "lavat") {
    for (let i = 0; i < n; i++) spawnEnemy("lavaturret", (i % 2 ? 1 : -1) * rand(0.25, 0.85) * XBOUND, PY, z - i * 14, { pal });
  } else if (form === "weave") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 4.2 * XS, PY, z - Math.abs(k) * 4, { pal, ai: "weave", amp: 6, phase: i * 0.9, vz: 9 });
    }
  } else if (form === "glide") {
    for (let i = 0; i < n; i++) spawnEnemy(type, rand(-0.75, 0.75) * XT, PY, z - i * 6, { pal, ai: "glide", amp: rand(3, 6), vz: rand(7, 10), phase: i });
  }
}

/* ---------------- targeting helpers ---------------- */
function nearestPilot(pos) {
  let bp = null, bd = 1e9;
  for (const p of activePilots()) {
    const d = p.mesh.position.distanceToSquared(pos);
    if (d < bd) { bd = d; bp = p; }
  }
  return bp;
}
function aimTarget(from) {
  const list = activePilots();
  if (!list.length) return anchor;
  // 主要瞄准最近的，偶尔换目标，避免集火单一 AI
  if (list.length > 1 && Math.random() < 0.3) return pick(list).mesh.position;
  return nearestPilot(from).mesh.position;
}

/* ---------------- projectiles ---------------- */
/* v5：子弹记录 + 位置载体全部来自环形对象池（零分配）；普通子弹由 BillboardBatch 一次性绘制 */
const BULLET_RING = { player: [], enemy: [] }, BULLET_CUR = { player: 0, enemy: 0 };
for (const [team, n] of [["player", 640], ["enemy", 520]]) for (let i = 0; i < n; i++) {
  BULLET_RING[team].push({ mesh: new THREE.Object3D(), vel: new THREE.Vector3(), color: new THREE.Color(), pooled: true });
}
function spawnBullet(x, y, z, vx, vy, vz, dmg, color, team, radius = 0.3, extra = null) {
  const arr = team === "player" ? bullets : ebullets;
  if (arr.length > (team === "player" ? 260 : 320)) {
    const old = arr.shift();
    if (!old.pooled) scene.remove(old.mesh);
  }
  const ring = BULLET_RING[team === "player" ? "player" : "enemy"];
  const key = team === "player" ? "player" : "enemy";
  let b;
  if (extra?.plasma) {
    const mesh = createPlasma(color);
    scene.add(mesh);
    b = { mesh, vel: new THREE.Vector3(), color: new THREE.Color(), pooled: false };
  } else {
    b = ring[BULLET_CUR[key]++ % ring.length];
    b.mesh.userData = {};
  }
  b.mesh.position.set(x, PY, z);
  b.vel.set(vx, 0, vz);
  b.color.set(color);
  b.dmg = dmg; b.life = team === "player" ? 1.8 : 8; b.radius = radius; b.team = team;
  b.owner = null; b.freeze = false; b.pierce = false; b.hit = null; b.plasma = false; b.kind = "orb"; b.scale = 1; b.big = radius >= 0.38;
  if (extra) Object.assign(b, extra);
  arr.push(b);
  return b;
}
/* 子弹批量渲染：我方 = 拉长的青/金曳光（白芯、置顶），敌方 = 洋红光球（屏幕固定尺寸、最上层） */
const tracerBatch = new BillboardBatch(scene, { max: 700, map: tracerTex(), mode: "stretch", depthTest: false, blending: THREE.NormalBlending, renderOrder: 55, name: "playerTracers" });
const ebBatch = new BillboardBatch(scene, { max: 560, map: ebOrbTex(), tint: false, screen: true, depthTest: false, blending: THREE.NormalBlending, renderOrder: 60, name: "enemyBullets" });
const _bc = new THREE.Color();
function drawBullets(alpha = 1) {
  const back = (1 - alpha) * STEP;
  tracerBatch.begin();
  for (const b of bullets) {
    if (!b.pooled) continue;
    const k = b.scale || 1;
    const v = b.vel, l = Math.hypot(v.x, v.y, v.z) || 1;
    tracerBatch.push(b.mesh.position.x - v.x * back, b.mesh.position.y - v.y * back, b.mesh.position.z - v.z * back, 0.72 * k, 3.8 * k, b.color, 0.9, v.x / l, v.y / l, v.z / l);
  }
  tracerBatch.end();
  ebBatch.begin();
  _bc.setRGB(1, 1, 1);
  for (const b of ebullets) {
    if (!b.pooled) continue;
    const sz = b.big ? 0.05 : 0.036;
    const v = b.vel;
    ebBatch.push(b.mesh.position.x - v.x * back, b.mesh.position.y - v.y * back, b.mesh.position.z - v.z * back, sz, sz, _bc, 1);
  }
  ebBatch.end();
  drawHpBars();
}

const MAIN_PATTERNS = [
  null,
  [[-0.55, 0], [0.55, 0]],
  [[-0.6, 0], [0, 0], [0.6, 0]],
  [[-0.45, 0], [0.45, 0], [-1.25, 0.05], [1.25, -0.05]],
  [[-0.45, 0], [0.45, 0], [0, 0], [-1.3, 0.1], [1.3, -0.1]],
  [[-0.35, 0], [0.35, 0], [-0.95, 0.04], [0.95, -0.04], [-1.6, 0.14], [1.6, -0.14], [0, 0]]
];

function fireMain(p) {
  const o = p.mesh.position;
  const lv = clamp(p.power, 1, 5);
  const dmg = (1 + (lv - 1) * 0.4 + (p.human ? 0 : -0.15)) * (p.focus ? 1.15 : 1) * (p.craft?.power || 1);
  const freeze = (p.timers.freeze || 0) > 0;
  const col = freeze ? 0x9ff4ff : p.def.bullet;
  const sp = -125; // v6：俯视画面纵深较短，子弹速度相应降低（仍约 0.4 秒飞出屏幕）
  p.shotN++;
  for (const [dx, ang0] of MAIN_PATTERNS[lv]) {
    const ang = p.focus ? ang0 * 0.25 : ang0;
    spawnBullet(o.x + dx, o.y - 0.05, o.z - 2, sp * Math.sin(-ang), 0, sp * Math.cos(ang), dmg, col, "player", 0.3, { owner: p, freeze, scale: 0.75 + lv * 0.13 });
  }
  if (p.spread > 0 && p.shotN % 2 === 0) {
    const ways = [0, 3, 5, 7][p.spread];
    for (let i = 0; i < ways; i++) {
      const k = i - (ways - 1) / 2;
      const a = k * (p.focus ? 0.08 : 0.17);
      spawnBullet(o.x, o.y, o.z - 2, -120 * Math.sin(a), 0, -120 * Math.cos(a), dmg * 0.8, freeze ? 0x9ff4ff : 0xffcc66, "player", 0.3, { owner: p, freeze, scale: 1.1 + p.spread * 0.1 });
    }
  }
  p.wingmen.forEach((w, i) => {
    if (i < p.wingCount && w.visible) spawnBullet(w.position.x, w.position.y, w.position.z - 1, 0, 0, -115, dmg * 0.7, 0x88ddff, "player", 0.3, { owner: p });
  });
  if ((p.timers.mirror || 0) > 0) {
    p.mirrors.forEach((m) => {
      if (!m.visible) return;
      for (const dx of [-0.4, 0.4]) spawnBullet(m.position.x + dx, m.position.y, m.position.z - 1.5, 0, 0, -120, dmg * 0.65, p.def.color, "player", 0.3, { owner: p, freeze });
    });
  }
  if (p.human) SFX.shoot();
}

function firePlasma(p) {
  const o = p.mesh.position;
  spawnBullet(o.x, o.y, o.z - 3, 0, 0, -80, 3.2 + p.power * 0.6, 0x7a5cff, "player", 1.3, { owner: p, plasma: true, pierce: true, hit: new Set() });
  if (p.timers.mirror > 0) p.mirrors.forEach((m) => { if (m.visible) spawnBullet(m.position.x, m.position.y, m.position.z - 2, 0, 0, -80, 2.4, 0x7a5cff, "player", 1.1, { owner: p, plasma: true, pierce: true, hit: new Set() }); });
  SFX.plasma();
}

function launchMissile(p) {
  if (p.state !== "alive") return;
  const target = nearestEnemy(p.mesh.position);
  const mesh = createMissile();
  mesh.position.copy(p.mesh.position);
  mesh.position.z -= 1.5;
  mesh.position.y -= 0.2;
  scene.add(mesh);
  missiles.push({ mesh, vel: new THREE.Vector3(rand(-12, 12), 0, -40), life: 3.5, dmg: 5 + p.missile * 2, target, radius: 0.4, owner: p });
  if (p.human) SFX.missile();
}

function nearestEnemy(p, maxD = 1e9) {
  let bestE = null, bestD = maxD;
  for (const e of enemies) {
    if (e.dead) continue;
    const d = e.mesh.position.distanceTo(p);
    if (e.mesh.position.z < p.z && d < bestD) { bestD = d; bestE = e; }
  }
  if (boss && !boss.dead) {
    const d = boss.mesh.position.distanceTo(p);
    if (d < bestD) bestE = boss;
  }
  return bestE;
}

function chainLightning(p) {
  const origin = p.mesh.position;
  let cur = nearestEnemy(origin, 75);
  if (!cur) return;
  const hit = new Set();
  let from = tmp3.copy(origin);
  let dmg = 7 + p.power;
  for (let jump = 0; jump < 5 && cur; jump++) {
    hit.add(cur);
    const to = cur.mesh.position.clone();
    fx.bolt(from.clone(), to, 0x8fd8ff, 0.16);
    fx.spark(to, 0xcfefff);
    damageEnemy(cur, dmg, p);
    dmg *= 0.82;
    from = to;
    let nx = null, nd = 22;
    for (const e of enemies) {
      if (e.dead || hit.has(e)) continue;
      const d = e.mesh.position.distanceTo(to);
      if (d < nd) { nd = d; nx = e; }
    }
    if (!nx && boss && !boss.dead && !hit.has(boss) && boss.mesh.position.distanceTo(to) < 40) nx = boss;
    cur = nx;
  }
  SFX.zap();
}

function spawnBlackHole(p) {
  const mesh = createBlackHole();
  mesh.position.set(p.mesh.position.x * 0.6, PY, FIELD.top * 0.55);
  scene.add(mesh);
  holes.push({ mesh, life: 3.6, max: 3.6, owner: p });
  SFX.blackhole();
}

function useBomb(p) {
  if (state !== "play" || !p || p.state !== "alive") return;
  if (p.bombs <= 0) { if (p.human) showToast(`${p.def.short} 炸弹不足`, 0xff8866); return; }
  p.bombs--;
  SFX.bomb();
  const o = p.mesh.position;
  fx.explode(tmp.copy(o).add(new THREE.Vector3(0, 0, -20)), { color: 0xffe088, count: 80, speed: 40, life: 0.9, size: 0.6, big: true, cam: camera });
  for (let i = 0; i < 5; i++) {
    fx.explode(new THREE.Vector3(rand(-0.7, 0.7) * XBOUND, PY, -8 + (FIELD.top + 8) * (i + 0.5) / 5), { color: 0xffaa55, count: 36, speed: 28, life: 0.7, size: 0.4, big: true, cam: camera, debris: i % 2 === 0 });
  }
  flashHit(0.4, "255,200,120");
  for (const b of ebullets) scene.remove(b.mesh);
  ebullets.length = 0;
  for (const e of enemies) {
    if (e.mesh.position.z < FIELD.bottom && e.mesh.position.z > FIELD.top - 5) damageEnemy(e, 48, p);
  }
  if (boss && !boss.dead) damageEnemy(boss, 55, p);
  updateHud();
}

function useUlt(p) {
  if (state !== "play" || !p || p.state !== "alive") return;
  if (p.ult < 100) { if (p.human) showToast(`${p.def.short} 大招能量 ${Math.floor(p.ult)}%`, 0xffb347); return; }
  p.ult = 0;
  p.ultT = 3.2;
  SFX.ult();
  fx.addShake(0.5);
  flashHit(0.4, "255,190,110");
  showToast(`${p.def.name} · 苍穹裂空炮！`, p.def.color);
}

/* ---------------- pickups ---------------- */
const WEAPON_PICKUPS = new Set(["power", "spread", "laser", "missile", "chain", "plasma", "blades", "freeze", "flame", "rapid", "blackhole", "mirror", "wingman", "shield"]);
const PITY_SECS = 9;
const SURVIVE_PICKUPS = new Set(["life", "shield", "revive", "star", "reflect"]);
let lastPickupT = 0, supplyT = 18;
function weightedPickup(weaponBias = false) {
  const downed = humans().some((h) => h.state === "down");
  let total = 0;
  const w = {};
  for (const t of PICKUP_TYPES) { w[t] = PICKUP_WEIGHT[t] * (t === "revive" && downed ? 6 : 1) * (weaponBias && WEAPON_PICKUPS.has(t) ? 2.5 : 1) * (SURVIVE_PICKUPS.has(t) || t === "bomb" ? D.life : 1); total += w[t]; }
  let r = Math.random() * total;
  for (const t of PICKUP_TYPES) { r -= w[t]; if (r <= 0) return t; }
  return "power";
}

function dropLoot(pos, chance, extra = false) {
  const n = irand(1, extra ? 5 : 3);
  for (let i = 0; i < n; i++) spawnCoin(pos.clone().add(new THREE.Vector3(rand(-1.5, 1.5), rand(-0.6, 1), rand(-1, 1))));
  if (Math.random() < chance * (1 + 0.12 * (activePilots().length - 1))) spawnPickup(weightedPickup(), pos.clone());
}

function spawnCoin(pos) {
  const mesh = createCoin();
  mesh.position.copy(pos);
  scene.add(mesh);
  mesh.position.y = PY;
  coins.push({ mesh, life: 12, vel: new THREE.Vector3(rand(-4, 4), 0, rand(-7, -2)), radius: 0.7 });
}

const PICK_TPL = new Map();
function pickupTemplate(type) {
  let t = PICK_TPL.get(type);
  if (!t) { t = createPickup(type, { light: false }); applyEnv(t, 0.5); PICK_TPL.set(type, t); }
  return t;
}
function spawnPickup(type, pos) {
  // v5：模板克隆（共享几何/材质），不再挂点光源（光源数量变化会触发全场着色器重编译）
  const mesh = cloneModel(pickupTemplate(type));
  const halo = mesh.getObjectByName("halo");
  if (halo) halo.material = halo.material.clone();
  mesh.position.copy(pos);
  mesh.position.x = clamp(mesh.position.x, -XBOUND, XBOUND);
  mesh.position.y = PY;
  scene.add(mesh);
  // 道具与玩家同步前进，只以缓慢速度靠近（旧版以 ~66 单位/秒迎面冲过，几乎不可能吃到）
  const u = { mesh, type, life: 18, radius: 1.6, t: Math.random() * 6, aiWant: Math.random() < 0.3, dz: clamp(pos.z - scrollZ, FIELD.top + 3, -10) };
  pickups.push(u);
  lastPickupT = time;
  stats.pickSpawned++;
  return u;
}

function grantPickup(p, type) {
  const st = PICKUP_STYLE[type];
  let msg = st ? st.name : type;
  switch (type) {
    case "power":
      if (p.power >= 5) { addScore(p, 500); msg = "火力已满 · +500 分"; }
      else { p.power++; msg = `火力等级 Lv.${p.power}`; }
      break;
    case "spread": p.spread = Math.min(3, p.spread + 1); msg = `散射 Lv.${p.spread}`; break;
    case "laser": p.laser = Math.min(2, p.laser + 1); msg = `激光 Lv.${p.laser}`; break;
    case "missile": p.missile = Math.min(2, p.missile + 1); msg = `追踪导弹 Lv.${p.missile}`; break;
    case "shield": p.shield = 3; SFX.shield(); break;
    case "wingman": p.wingCount = Math.min(2, p.wingCount + 1); break;
    case "bomb": p.bombs += 1; break;
    case "life": if (p.human) p.lives = Math.min(6, p.lives + 1); else p.hp = p.maxHp; break;
    case "slow": slowT = Math.max(slowT, st.dur); SFX.slowmo(); break;
    case "blackhole": spawnBlackHole(p); break;
    case "ult": p.ult = Math.min(100, p.ult + 60); if (p.ult >= 100) msg = "能量充能 · 大招就绪！"; break;
    case "revive": {
      const down = humans().find((h) => h.state === "down" && h !== p);
      if (down) { reviveHuman(down, p); msg = `复活之心 · ${down.def.short} 复活！`; }
      else if (p.human) { p.lives = Math.min(6, p.lives + 1); msg = "复活之心 · 生命 +1"; }
      else { p.hp = p.maxHp; }
      break;
    }
    default:
      if (st && st.dur) addTimer(p, type, st.dur);
      if (type === "star") SFX.star();
  }
  const who = p.def.short;
  if (p.human && st) showBanner(st, msg, who);
  else showToast(`${who} 获得 ${msg}`, st ? st.color : 0xffffff, st?.icon);
  SFX.pickup();
  updateHud();
}

function reviveHuman(h, by) {
  h.state = "alive";
  h.lives = 2;
  h.invuln = 3;
  h.mesh.visible = true;
  const src = by ? by.mesh.position : anchor;
  h.mesh.position.set(clamp(src.x + (h.id === "p1" ? -3 : 3), -XBOUND, XBOUND), PY, scrollZ + h.zOff);
  fx.explode(h.mesh.position, { color: 0xff5d8a, count: 40, speed: 14, size: 0.25 });
  SFX.revive();
}

/* ---------------- boss ---------------- */
/* v7：新关卡复用 5 种首领骨架，但换涂装（与原色相乘）和发光线条颜色，形成各自独特的外观 */
function tintBoss(root, tint, line) {
  const tc = new THREE.Color(tint), lc = line != null ? new THREE.Color(line) : null;
  const done = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => {
      if (!m || !m.color) return m;
      if (done.has(m)) return done.get(m);
      const c = m.clone();
      const emissive = c.emissive && c.emissiveIntensity > 0.3 && c.emissive.getHex() !== 0;
      if (emissive && lc) { c.emissive.copy(lc); c.color.lerp(lc, 0.6); }
      else if (c.blending === THREE.AdditiveBlending && lc) c.color.copy(lc);
      else c.color.multiply(tc).multiplyScalar(1.25);
      done.set(m, c);
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}
function spawnBoss() {
  // 保底：长时间没有道具时，直接空投一个
  if (time - lastPickupT > 14 && activePilots().length) {
    const a = anchor;
    spawnPickup(weightedPickup(true), new THREE.Vector3(clamp(a.x + rand(-6, 6), -XBOUND, XBOUND), PY, FIELD.top + 8));
  }
  if (boss) return;
  const makers = [null, createBossSkyCarrier, createBossLeviathan, createBossVolcano, createBossDreadnought, createBossCore];
  const info = LEVELS[level - 1];
  const base = info.base || 1;
  const raw = enrichBoss(base, makers[base]());
  if (info.tint) tintBoss(raw, info.tint, info.line);
  if (info.scale) raw.scale.multiplyScalar(info.scale);
  const mesh = compactModel(raw);
  applyEnv(mesh, 0.45);
  const hp = Math.round((2200 + (level - 1) * 800) * D.bossHp * allyK("boss"));   // v7：首领战约 30~60 秒
  mesh.position.set(0, PY, FIELD.top - 30);
  scene.add(mesh);
  boss = {
    mesh, hp, maxHp: hp, radius: mesh.userData.radius || 10,
    score: 2500 + level * 1200, type: "boss", dead: false, t: 0,
    phase: 1, fireCd: 1, invuln: 1.2, name: LEVELS[level - 1].bossName,
    vel: new THREE.Vector3()
  };
  stats.bossT0 = time;
  $("bossName").textContent = boss.name;
  $("bossWrap").classList.remove("mini");
  $("bossWrap").classList.add("show");
  $("bossHp").style.transform = "scaleX(1)";
  SFX.boss();
  showToast("首领来袭 · " + boss.name);
}

function updateBoss(dt) {
  if (!boss || boss.dead) return;
  boss.t += dt;
  if (boss.invuln > 0) boss.invuln -= dt;
  const p = boss.mesh.position;
  // v6：首领停在屏幕上部，左右游弋
  const targetZ = FIELD.top + Math.min(15, 5 + boss.radius * 0.9) + Math.sin(boss.t * 0.5) * 1.5;
  p.z = THREE.MathUtils.lerp(p.z, targetZ, 1 - Math.exp(-1.6 * dt));
  const ph = boss.phase;
  const sx = Math.sin(boss.t * (0.45 + ph * 0.18)) * (7 + ph * 2) * Math.min(FIELD.xs, 1.8);
  p.x = THREE.MathUtils.lerp(p.x, sx, 1 - Math.exp(-1.2 * dt));
  p.y = PY;

  const core = boss.mesh.getObjectByName("core");
  if (core) core.rotation.y += dt * 1.2;
  const ring = boss.mesh.getObjectByName("ring");
  if (ring) ring.rotation.z += dt * 0.7;
  const ring2 = boss.mesh.getObjectByName("ring2");
  if (ring2) { ring2.rotation.x += dt * 0.5; ring2.rotation.y += dt * 0.3; }

  const ratio = boss.hp / boss.maxHp;
  if (ph === 1 && ratio < 0.66) { boss.phase = 2; SFX.warn(); showToast("第二阶段"); fx.explode(p, { color: 0xffaa44, count: 50, big: true, cam: camera }); for (const q of activePilots()) q.ult = Math.min(100, q.ult + 15); }
  if (ph === 2 && ratio < 0.33) { boss.phase = 3; SFX.warn(); showToast("最终阶段"); fx.explode(p, { color: 0xff9944, count: 70, big: true, speed: 32, cam: camera }); for (const q of activePilots()) q.ult = Math.min(100, q.ult + 15); }

  const cd0 = boss.fireCd;
  boss.fireCd -= dt;
  if (cd0 > 0.5 && boss.fireCd <= 0.5 && boss.invuln <= 0) telegraph(boss.mesh.position, aimTarget(boss.mesh.position), 0.5, 0.22);
  // v7：屏幕弹量上限（按难度），满屏时首领暂缓出招，保证始终有路可躲
  const bulletCap = (D.cap || 90) * (1 + (allyN() - 1) * 0.15);
  if (boss.fireCd <= 0 && ebullets.length > bulletCap) boss.fireCd = 0.3;
  if (boss.fireCd <= 0 && boss.invuln <= 0) {
    const phase = boss.phase;
    const base = LEVELS[level - 1].base || 1;
    const X = D.extra;
    if (base === 1) {
      if (phase === 1) { fanShot(p, 7 + X, 0.18, 48); boss.fireCd = 1.15; }
      else if (phase === 2) { fanShot(p, 11 + X, 0.16, 55); aimedShot(p, 60, 3 + X); boss.fireCd = 0.9; }
      else { circleShot(p, 16 + 2 * X, 42); aimedShot(p, 70, 5 + X); boss.fireCd = 0.7; }
    } else if (base === 2) {
      if (phase === 1) { aimedShot(p, 50, 5 + X); boss.fireCd = 1.0; }
      else if (phase === 2) { fanShot(p, 9 + X, 0.2, 50); spiralShot(p, boss.t, 50); boss.fireCd = 0.75; }
      else { circleShot(p, 20 + 2 * X, 46); aimedShot(p, 64, 6 + X); boss.fireCd = 0.65; }
    } else if (base === 3) {
      if (phase === 1) { fanShot(p, 8 + X, 0.15, 56); boss.fireCd = 1.05; }
      else if (phase === 2) { diveBombs(p, 5 + X); fanShot(p, 6 + X, 0.2, 50); boss.fireCd = 0.85; }
      else { circleShot(p, 18 + 2 * X, 50); diveBombs(p, 7 + X); boss.fireCd = 0.62; }
    } else if (base === 4) {
      if (phase === 1) { circleShot(p, 12 + 2 * X, 44); boss.fireCd = 1.1; }
      else if (phase === 2) { spiralShot(p, boss.t, 55); aimedShot(p, 70, 4 + X); boss.fireCd = 0.7; }
      else { circleShot(p, 24 + 2 * X, 50); fanShot(p, 9 + X, 0.14, 60); boss.fireCd = 0.58; }
    } else {
      if (phase === 1) { fanShot(p, 9 + X, 0.16, 58); aimedShot(p, 62, 3 + X); boss.fireCd = 1.0; }
      else if (phase === 2) { circleShot(p, 16 + 2 * X, 50); spiralShot(p, boss.t, 58); boss.fireCd = 0.82; }
      else { if (boss.special % 2) circleShot(p, 20 + 2 * X, 54); else fanShot(p, 11 + X, 0.15, 64); aimedShot(p, 76, 4 + X); boss.fireCd = 0.6; }   // v7：最终阶段环形/扇形交替，避免叠满屏
    }
    // v7：各关特色招式（均有预警，并保证左右留有安全通道）
    boss.special = (boss.special || 0) + 1;
    const every = phase === 3 ? 3 : 4;
    if (phase >= 2 && boss.special % every === 0) {
      const th = LEVELS[level - 1].theme;
      if (th === "city" || th === "strato" || th === "rift") laneStrikes(phase + (X > 0 ? 1 : 0));
      else if (th === "desert" || th === "ice" || th === "jungle" || level >= 9) wallShot(p, phase === 3 ? 2 : 1);
    }
    boss.fireCd *= D.bossCd / (1 + (level - 1) * 0.025 * (D.extra > 0 ? 0.5 : 1));
  }
  $("bossHp").style.transform = `scaleX(${clamp(ratio, 0, 1)})`;
}

/* v6：所有敌弹都在战斗平面内（2D），速度按 EB_K 缩放 → 约 14~29 单位/秒，靠左右移动即可躲避 */
const EB_K = 0.36;
function bulletToward(from, dir, speed, color = 0xff8844) {
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  dir.normalize();
  const k = speed * EB_K * bulletMul();
  spawnBullet(from.x, PY, from.z, dir.x * k, 0, dir.z * k, 1, color, "enemy", 0.32);
}
/* 弹墙：整排慢速子弹横扫下来，留 1~2 个宽缺口（缺口宽度 ≥ 3 个机身） */
function wallShot(from, gaps = 1) {
  const W = XBOUND + 2, step = 2.1, n = Math.floor((W * 2) / step) + 1;
  const holes = [];
  for (let g = 0; g < gaps; g++) holes.push(rand(-W + 4, W - 4));
  const z0 = Math.min(from.z + 4, FIELD.top + 12);
  // 预警：在弹墙出现的位置画出整排警示线，缺口处断开
  const cuts = holes.map((h) => [h - 3.6, h + 3.6]).sort((a, b) => a[0] - b[0]);
  let x0 = -W;
  for (const [a, b] of cuts) { if (a > x0) teleSeg(x0, a, z0, 0.6); x0 = Math.max(x0, b); }
  if (x0 < W) teleSeg(x0, W, z0, 0.6);
  after(0.6, () => {
    if (state !== "play" || !boss) return;
    for (let i = 0; i < n; i++) {
      const x = -W + i * step;
      if (holes.some((h) => Math.abs(x - h) < 3.6)) continue;
      spawnBullet(x, PY, z0, 0, 0, 11 * bulletMul(), 1, 0xff4aa0, "enemy", 0.34);
    }
  });
}
/* 落雷：先在若干竖直通道上出现预警线，0.8 秒后整列高速子弹砸下（通道之间留出躲避空间） */
function laneStrikes(n) {
  const W = XBOUND - 1;
  const lanes = [];
  const tx = aimTarget(boss.mesh.position).x;
  lanes.push(clamp(tx + rand(-1, 1), -W, W));
  let guard = 0;
  while (lanes.length < Math.min(n, 4) && guard++ < 40) { const x = rand(-W, W); if (lanes.every((l) => Math.abs(l - x) > 7)) lanes.push(x); }
  for (const x of lanes) telegraph(new THREE.Vector3(x, PY, FIELD.top + 2), new THREE.Vector3(x, PY, FIELD.bottom), 0.8, 0);
  after(0.8, () => {
    if (state !== "play" || !boss) return;
    for (const x of lanes) for (let k = 0; k < 6; k++) spawnBullet(x, PY, FIELD.top + 2 - k * 2.2, 0, 0, 30 * bulletMul(), 1, 0x9ad8ff, "enemy", 0.36);
    SFX.zap();
  });
}

function fanShot(from, n, step, speed) {
  const base = tmp2.subVectors(aimTarget(from), from);
  base.y = 0;
  const yaw = Math.atan2(base.x, base.z);
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const a = yaw + k * step;
    bulletToward(from, tmp.set(Math.sin(a), 0, Math.cos(a)), speed);
  }
}

function aimedShot(from, speed, n = 1) {
  for (let i = 0; i < n; i++) {
    const jitter = tmp2.copy(aimTarget(from)).add(new THREE.Vector3(rand(-2.5, 2.5), 0, 0));
    bulletToward(from, tmp.subVectors(jitter, from), speed * (0.82 + i * 0.05), 0xffaa66);
  }
}

// 环形弹：最多 16 发，并且总会留出一个缺口
function circleShot(from, n, speed) {
  n = Math.min(n, 16 + Math.max(0, D.extra) * 2);
  const gap = Math.floor(Math.random() * n);
  for (let i = 0; i < n; i++) {
    if ((i - gap + n) % n < 2) continue;
    const a = (i / n) * Math.PI * 2 + time * 0.7;
    bulletToward(from, tmp.set(Math.cos(a), 0, Math.sin(a)), speed * 0.9, 0xff66aa);
  }
}

function spiralShot(from, t, speed) {
  for (let i = 0; i < 4; i++) {
    const a = t * 2.2 + i * (Math.PI / 2);
    bulletToward(from, tmp.set(Math.cos(a), 0, Math.sin(a) * 0.5 + 0.75), speed * 0.85, 0xddaaff);
  }
}

function diveBombs(from, n) {
  for (let i = 0; i < n; i++) {
    spawnBullet(from.x + rand(-8, 8) * Math.min(FIELD.xs, 1.6), PY, from.z + 2, rand(-2.5, 2.5), 0, rand(9, 12), 1, 0xff5522, "enemy", 0.4);
  }
}

/* ---------------- combat / damage ---------------- */
const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0x3ab8ff, emissiveIntensity: 0.5, depthWrite: false });
const iceGeo = new THREE.IcosahedronGeometry(1, 1);

function freezeEnemy(e, t = 1.8) {
  if (e.type === "boss") { e.chill = 0.6; return; }
  e.frozen = Math.max(e.frozen || 0, t);
  if (!e.ice || !e.ice.visible) for (let k = 0; k < 10; k++) {
    const sh = fx.spawn(e.mesh.position, pick([0xbff6ff, 0xffffff, 0x8fe0ff]), rand(6, 12), rand(0.35, 0.6), rand(0.08, 0.16));
    sh.userData.grav = 6;
  }
  if (!e.ice) {
    e.ice = new THREE.Mesh(iceGeo, iceMat);
    e.ice.scale.setScalar(e.radius * 1.15);
    e.mesh.add(e.ice);
  }
  e.ice.visible = true;
}

/* ---------- v5 命中反馈：受击白闪 + 命中火花 + 伤害数字 + 血条 + 清脆命中音（节流） ---------- */
let hitSndT = 0;
function hitFeedback(e, dmg, owner) {
  e.lastHit = time;
  const isBoss = e.type === "boss";
  if (time - (e.flashT || -1) > (isBoss ? 0.2 : 0.06)) {
    e.flashT = time;
    const r = Math.min(e.radius || 1, isBoss ? 4 : 7);
    fx.sprite(e.mesh.position, { color: 0xffffff, size: r * 2.3, life: 0.085, grow: 1.08, opacity: isBoss ? 0.12 : 0.5 });
  }
  if (owner && owner.human) {
    e.dmgAcc = (e.dmgAcc || 0) + dmg;
    if (time - (e.dmgT || -1) > 0.14) { dmgNumber(e.mesh.position, e.dmgAcc, e.radius || 1); e.dmgAcc = 0; e.dmgT = time; }
    if (time - hitSndT > 0.055) { hitSndT = time; SFX.tick(); }
  }
}
/* 伤害数字：DOM 对象池（24 个），每帧投影到屏幕 */
const DMG = { pool: [], cur: 0, layer: null };
function dmgNumber(pos, v, r) {
  if (settings.dmg !== "on") return;
  if (!DMG.layer) {
    DMG.layer = $("dmgLayer");
    for (let i = 0; i < 24; i++) { const el = document.createElement("span"); el.style.opacity = "0"; DMG.layer.appendChild(el); DMG.pool.push({ el, p: new THREE.Vector3(), t: 1, on: false }); }
  }
  const d = DMG.pool[DMG.cur++ % DMG.pool.length];
  const n = Math.max(1, Math.round(v * 10));
  d.el.textContent = n;
  d.el.className = n >= 40 ? "crit" : "";
  d.p.copy(pos); d.p.y = PY + 1; d.p.z -= Math.min(r, 6) * 0.9; d.p.x += rand(-0.6, 0.6);
  d.t = 0; d.on = true;
}
const _dn = new THREE.Vector3();
function updateDmgNumbers(dt) {
  if (!DMG.layer) return;
  const w = window.innerWidth, h = window.innerHeight;
  if (state === "pause") return;
  for (const d of DMG.pool) {
    if (!d.on) continue;
    d.t += dt / 0.7;
    if (d.t >= 1 || state !== "play") { d.on = false; d.el.style.opacity = "0"; continue; }
    _dn.copy(d.p).project(camera);
    const x = (_dn.x * 0.5 + 0.5) * w, y = (-_dn.y * 0.5 + 0.5) * h - d.t * 34;
    d.el.style.transform = `translate(${x | 0}px, ${y | 0}px) translate(-50%, -50%) scale(${(1.25 - d.t * 0.35).toFixed(2)})`;
    d.el.style.opacity = (d.t < 0.7 ? 1 : (1 - d.t) / 0.3).toFixed(2);
  }
}
/* 受伤敌机头顶血条（批量绘制，置顶，不受光照） */
let hpBatchBg = null, hpBatchFg = null;
const _hc = new THREE.Color(), _hc2 = new THREE.Color(0x140608);
function drawHpBars() {
  if (!hpBatchBg) {
    const c = document.createElement("canvas"); c.width = c.height = 4;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 4, 4);
    const t = new THREE.CanvasTexture(c);
    hpBatchBg = new BillboardBatch(scene, { max: 48, map: t, tint: false, depthTest: false, blending: THREE.NormalBlending, renderOrder: 57, name: "hpBg" });
    hpBatchFg = new BillboardBatch(scene, { max: 48, map: t, tint: false, depthTest: false, blending: THREE.NormalBlending, renderOrder: 58, name: "hpFg" });
  }
  hpBatchBg.begin(); hpBatchFg.begin();
  for (const e of enemies) {
    if (e.dead || e.mesh.userData.hpBar || e.hp >= e.maxHp || time - (e.lastHit || -9) > 3) continue;
    const r = clamp(e.hp / e.maxHp, 0, 1);
    const p = e.mesh.position;
    const dist = camera.position.distanceTo(p);
    const W = clamp(e.radius * 1.5, 1.6, 3.6) * clamp(dist / 30, 1, 1.5), H = clamp(dist * 0.009, 0.18, 0.55);
    const fade = clamp((3 - (time - e.lastHit)) / 0.5, 0, 1);
    const y = PY + 1, bz = p.z - (Math.max(1.4, e.radius * 1.1) + H * 2);
    hpBatchBg.push(p.x, y, bz, W + H * 0.6, H * 1.6, _hc2, 0.8 * fade);
    _hc.setRGB(r < 0.5 ? 1 : 2 - r * 2, r < 0.5 ? r * 2 : 1, 0.25).convertSRGBToLinear();
    hpBatchFg.push(p.x - (1 - r) * W / 2, y, bz, W * r, H, _hc, 0.95 * fade);
  }
  hpBatchBg.end(); hpBatchFg.end();
}
function damageEnemy(e, dmg, owner = null) {
  if (e.dead || (e.invuln && e.invuln > 0)) return;
  if (owner && !owner.human) dmg *= (e.type === "boss" || e.mini) ? 0.55 : 0.75;   // v7：AI 队友打辅助，不替玩家通关
  e.hp -= dmg;
  hitFeedback(e, dmg, owner);
  if (owner) owner.ult = Math.min(100, owner.ult + dmg * (e.type === "boss" ? 0.05 : 0.12));
  const bar = e.hpBar || e.mesh.userData.hpBar;
  if (bar) {
    const r = clamp(e.hp / e.maxHp, 0, 1);
    bar.scale.x = Math.max(0.02, r);
    bar.position.x = -((1 - r) * (e.mesh.userData.hpW || 2.14)) / 2;
  }
  if (e.type === "boss") $("bossHp").style.transform = `scaleX(${clamp(e.hp / e.maxHp, 0, 1)})`;
  if (e.hp <= 0) killEnemy(e, owner);
}

function killEnemy(e, owner) {
  if (e.dead) return;
  e.dead = true;
  const pos = e.mesh.position.clone();
  const big = e.type === "boss" || e.mini || e.type === "gunship" || e.type === "bomber" || e.type === "ship";
  fx.explode(pos, { color: e.type === "boss" ? 0xffeeaa : 0xff8844, count: big ? 70 : 22, speed: big ? 30 : 16, life: big ? 0.9 : 0.45, size: big ? 0.5 : 0.22, big, cam: camera });
  if (e.type === "boss") {
    for (let i = 0; i < 6; i++) setTimeout(() => fx.explode(pos.clone().add(new THREE.Vector3(rand(-9, 9), rand(-3, 4), rand(-6, 6))), { color: pick([0xffeeaa, 0xff8844, 0xffcc66]), count: 50, speed: 26, big: true, cam: camera }), 120 * i);
  }
  SFX.explode(big);
  const who = owner || P.p1;
  addScore(who, e.score || 50);
  who.kills++;
  who.ult = Math.min(100, who.ult + (e.type === "boss" ? 40 : big ? 6 : 2));
  // 掉落规则：普通 ≥15%，精英/补给机必掉，整队全歼必掉，保底计时器
  let chance = Math.max(0.15, e.drop || 0.15);
  let guaranteed = e.type === "boss" || e.elite || e.type === "supply" || time - lastPickupT > PITY_SECS / D.drop || (ELITE.has(e.type) && Math.random() < D.drop * 0.8);
  chance *= D.drop;
  if (e.wave) { e.wave.killed++; if (e.wave.members >= 3 && e.wave.killed === e.wave.members) { guaranteed = true; showToast("整队全歼 · 掉落奖励道具", 0xffd23a, "奖"); } }
  dropLoot(pos, guaranteed ? 1 : chance, e.type === "boss");
  if (e.mini) {
    for (let i = 0; i < 3; i++) spawnPickup(weightedPickup(i === 0), pos.clone().add(new THREE.Vector3(rand(-4, 4), 0, rand(-2, 2))));
    fx.explode(pos, { color: 0xffcc66, count: 60, speed: 26, big: true, cam: camera });
    if (miniBoss === e) { miniBoss = null; if (!boss) $("bossWrap").classList.remove("show", "mini"); }
    showToast("小首领已击破！", 0xffd23a, "奖");
    stats.minisKilled = (stats.minisKilled || 0) + 1;
    (stats.miniDur = stats.miniDur || []).push(+(time - (e.bornT || time)).toFixed(1));
  }
  if (e.type === "supply") {
    spawnPickup(weightedPickup(true), pos.clone().add(new THREE.Vector3(2.2, 0.6, 0)));
    fx.explode(pos, { color: 0xffc23a, count: 30, speed: 12, size: 0.25, debris: false });
  }
  if (e.type === "boss") {
    for (let i = 0; i < 8; i++) spawnPickup(weightedPickup(), pos.clone().add(new THREE.Vector3(rand(-6, 6), rand(-2, 3), rand(-3, 3))));
    $("bossWrap").classList.remove("show");
    stats.bossKills = (stats.bossKills || 0) + 1;
    stats.bossDur = +(time - (stats.bossT0 || time)).toFixed(1);
    SFX.win();
    after(1.6, () => { if (state === "play") onBossCleared(); });
  }
  scene.remove(e.mesh);
}

function addScore(p, n) {
  const mult = (p && (p.timers.double || 0) > 0 ? 2 : 1) * D.score;
  const v = Math.round(n * mult);
  team.score += v;
  if (p) p.score += v;
  if (team.score > best) { best = team.score; saveBest(best); }
}

function isShielded(p) { return p.invuln > 0 || (p.timers.star || 0) > 0 || p.ultT > 0; }

function hurtPilot(p) {
  if (p.state !== "alive" || isShielded(p)) return false;
  if (p.shield > 0) {
    p.shield--;
    SFX.shield();
    fx.spark(p.mesh.position, 0x66ffff);
    p.invuln = 0.8;
    if (p.shield <= 0 && p.human) showToast(`${p.def.short} 护盾已碎`, 0x66ffff);
    updateHud();
    return true;
  }
  if (p.human) {
    p.lives--;
    p.invuln = 2.6;
    stats.hits = (stats.hits || 0) + 1;
    SFX.hurt();
    flashHit(0.45, "255,70,60");
    fx.explode(p.mesh.position, { color: 0x66ddff, count: 30, speed: 16, size: 0.2 });
    fx.addShake(0.45);
    // v7：被击落 = 损失一条命 + 火力与副武器各降一级、限时道具清空，在原位重生（2.6 秒无敌）
    const lost = [];
    if (p.power > 1) { p.power--; lost.push("火力"); }
    if (p.spread > 0) { p.spread--; lost.push("散射"); }
    if (p.laser > 0) { p.laser--; lost.push("激光"); }
    if (p.missile > 0) { p.missile--; lost.push("导弹"); }
    if (p.wingCount > 0) { p.wingCount--; lost.push("僚机"); }
    let timed = 0;
    for (const k of Object.keys(p.timers)) if (p.timers[k] > 0) { p.timers[k] = 0; timed++; }
    if (timed) lost.push("限时道具");
    if (p.lives > 0) showToast(`${p.def.short} 被击落 · 剩余 ${p.lives} 命` + (lost.length ? ` · 损失：${lost.join("、")}` : ""), 0xff6a6a, "命");
    if (p.lives <= 0) {
      fx.explode(p.mesh.position, { color: 0xffaa66, count: 80, speed: 28, big: true, cam: camera });
      p.state = "down";
      p.mesh.visible = false;
      hideExtras(p);
      if (aliveHumans().length === 0) after(1.1, () => { if (state === "play" && aliveHumans().length === 0) endGame(false); });
      else showToast(`${p.def.name} 被击落 · 拾取「复活之心」或进入下一关即可复活`, 0xff5d8a, "生");
    }
  } else {
    p.hp--;
    p.invuln = 1.2;
    SFX.hit();
    fx.explode(p.mesh.position, { color: p.def.color, count: 18, speed: 12, size: 0.18 });
    if (p.hp <= 0) {
      fx.explode(p.mesh.position, { color: 0xffaa66, count: 60, speed: 24, big: true, cam: camera });
      p.state = "ko";
      p.respawnT = 10;
      p.mesh.visible = false;
      hideExtras(p);
      for (const k of Object.keys(p.timers)) p.timers[k] = 0;
      p.power = Math.max(1, p.power - 1);
      showToast(`${p.def.name} 被击落 · 10 秒后归队`, p.def.color);
    }
  }
  updateHud();
  return true;
}

function respawnAI(p) {
  p.state = "alive";
  p.hp = p.maxHp;
  p.invuln = 2.5;
  p.mesh.visible = true;
  const lead = aliveHumans()[0];
  const x = lead ? lead.mesh.position.x + (p.id === "ai1" ? -6 : 6) : 0;
  p.mesh.position.set(clamp(x, -XBOUND, XBOUND), PY, scrollZ + p.zOff);
  p.vx = 0; p.vy = 0;
  showToast(`${p.def.name} 归队！`, p.def.color);
  SFX.revive();
}

let flashTimer = 0;
/** 护眼闪屏：只在屏幕边缘出现柔和的彩色暗角，短促淡出；「关」则完全不闪 */
function flashHit(t = 0.3, color = "255,70,50") {
  if (settings.flash === "off") return;
  const el = $("hitFlash");
  el.style.background = `radial-gradient(ellipse at center, rgba(${color},0) 48%, rgba(${color},0.28) 100%)`;
  el.style.transition = "opacity .12s ease-out";
  el.classList.add("on");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.style.transition = `opacity ${Math.max(0.25, t)}s ease-in`; el.classList.remove("on"); }, 90);
}
function applySettings() {
  fx.shakeOn = settings.shake === "on";
  if (!fx.shakeOn) fx.shake = 0;
  fx.flashScale = settings.flash === "off" ? 0.35 : 1;
  document.querySelectorAll("#shakeSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.shake));
  document.querySelectorAll("#flashSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.flash));
  document.querySelectorAll("#dmgSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.dmg));
  document.querySelectorAll("#fpsSeg button").forEach((b) => b.classList.toggle("on", b.dataset.v === settings.fps));
  $("fpsBox").classList.toggle("hidden", settings.fps !== "on");
  Music.setVolume(settings.music);
  Music.setMuted(settings.mute);
  SFX.setVolume(settings.mute ? 0 : settings.sfx);
  for (const id of ["musicVol", "musicVol2"]) if ($(id)) $(id).value = Math.round(settings.music * 100);
  if ($("sfxVol")) { $("sfxVol").value = Math.round(settings.sfx * 100); $("sfxVolV").textContent = Math.round(settings.sfx * 100) + "%"; }
  for (const id of ["btnMute", "btnMute2"]) if ($(id)) { $(id).classList.toggle("on", settings.mute); $(id).textContent = settings.mute ? "已静音" : "静音"; }
}
/* ---------- v7 配乐：首次用户操作后启动（浏览器自动播放策略），按游戏状态自动切换曲目 ---------- */
SFX.onInit = (ctx) => { Music.attach(ctx, ctx.destination); applySettings(); syncMusic(); };
function musicWanted() {
  if (hangar.open) return "hangar";
  if (state === "menu") return "menu";
  if (state === "shop") return "hangar";
  if (state === "gameover") return lastWin ? "victory" : "gameover";
  if (boss && !boss.dead) return "boss";
  return "l" + clamp(level, 1, 11);
}
let lastWin = false;
function syncMusic() {
  if (!Music.ctx) return;
  Music.play(musicWanted());
  Music.setDuck(state === "pause");
}
const firstGesture = () => { SFX.ensure(); syncMusic(); };
for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, firstGesture, { passive: true });

function onBossCleared() {
  const un = loadUnlock();
  if (level + 1 > un && level < LEVELS.length) saveUnlock(level + 1);
  const cl = loadClears(); cl[level] = Math.max(cl[level] || 0, DIFF_IDS.indexOf(mode.diff) + 1); saveClears(cl);
  if (level >= LEVELS.length) { endGame(true); return; }
  openShop();
}

/* ---------------- shop / screens ---------------- */
function openShop() {
  state = "shop";
  $("shop").classList.remove("hidden");
  $("shopCoins").textContent = team.coins;
  $("shopNext").textContent = `备战 第${level + 1}关 · ${LEVELS[level].name}` + (mode.players === 2 ? " · 强化对两名玩家同时生效" : "");
  renderShop();
  SFX.shop();
}

function renderShop() {
  const grid = $("shopGrid");
  grid.innerHTML = "";
  for (const item of SHOP) {
    if (item.ai && mode.ai === 0) continue;
    const atMax = item.max && item.get && item.get() >= item.max;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "shop-item" + (atMax ? " sold" : "");
    btn.innerHTML = `<b>${item.name}</b>${item.desc}<div class="price">${atMax ? "已满级" : item.price + " 金币"}</div>`;
    btn.onclick = () => {
      if (atMax) return;
      if (team.coins < item.price) { showToast("金币不足", 0xff8866); return; }
      if (item.team) {
        team.coins -= item.price;
        pilots.filter((q) => q.enabled).forEach((q) => { q.shield = 3; });
      } else {
        team.coins -= item.price;
        if (item.ai) item.apply();
        else for (const h of humans()) item.apply(h);
      }
      $("shopCoins").textContent = team.coins;
      SFX.pickup();
      updateHud();
      renderShop();
    };
    grid.appendChild(btn);
  }
}

function proceedNextLevel() {
  $("shop").classList.add("hidden");
  level += 1;
  showIntroThenPlay();
}

function showIntroThenPlay() {
  beginLevel(level);
  $("hud").classList.add("show");
  $("levelIntro").classList.remove("hidden");
  $("introK").textContent = `第 ${level} 关`;
  $("introName").textContent = LEVELS[level - 1].name;
  $("introSub").textContent = LEVELS[level - 1].subtitle;
  state = "intro";
  introT = 2.2;
}

function startGame(startLv = 1) {
  if (typeof startLv !== "number") startLv = 1;
  SFX.ensure();
  SFX.ui();
  for (const id of ["menu", "gameover", "pause", "shop", "levelSel"]) $(id).classList.add("hidden");
  D = DIFFS[mode.diff] || DIFFS.normal;
  configurePilots();
  resetRun();
  level = clamp(startLv | 0, 1, LEVELS.length);
  if (level > 1) {
    // 从中途关卡开始：发放与进度相当的基础装备
    team.coins = 120 * (level - 1);
    for (const p of pilots) {
      if (!p.enabled) continue;
      p.power = Math.min(4, 1 + Math.floor(level / 3));
      p.spread = level > 2 ? 1 : 0; p.laser = level > 6 ? 1 : 0; p.missile = level > 8 ? 1 : 0;
      p.wingCount = level > 4 && p.human ? 1 : 0;
    }
  }
  document.body.classList.toggle("coop", mode.players === 2);
  showIntroThenPlay();
  syncMusic();
}

function endGame(win) {
  if (state === "gameover") return;
  state = "gameover";
  lastWin = !!win;
  syncMusic();
  if (team.score > best) { best = team.score; saveBest(best); }
  $("goTitle").textContent = win ? "征途完成" : "游戏结束";
  const end = $("goEnding");
  if (win) {
    const txt = {
      easy: "【简单结局 · 归航】异次元之门在身后缓缓闭合。你带着中队返航，天空重归平静——但裂隙深处仍有低语。挑战更高难度，揭开全部真相。",
      normal: "【普通结局 · 曙光】混沌之主坠入虚空，十一片天域重见光明。指挥部授予你「苍穹之翼」勋章。据说在困难难度下，裂隙尽头还藏着什么……",
      hard: "【困难结局 · 星火】你在崩塌的裂隙中找到了失踪舰队的信标。重返家园的航线被点亮，人类第一次看清了入侵者的来处。地狱难度等你来证明。",
      hell: "【地狱结局 · 苍穹征途 · 真结局】在一次次绝境中幸存，你亲手封印了次元之门。群星为你让路——你就是传说中的「苍穹之王」。感谢游玩！"
    }[mode.diff] || "";
    end.textContent = txt;
    end.classList.remove("hidden");
  } else end.classList.add("hidden");
  $("goScore").textContent = team.score.toLocaleString();
  const parts = humans().concat(pilots.filter((p) => p.enabled && !p.human)).map((p) => `${p.def.short} ${p.score.toLocaleString()} 分 / ${p.kills} 击坠`);
  $("goBest").innerHTML = `${D.name}难度 · 到达第 ${level} 关 · ` + (win ? `你已穿越全部 ${LEVELS.length} 个天域 · ` : "") + "最高分 " + best.toLocaleString() + (parts.length > 1 ? `<br><small>${parts.join(" · ")}</small>` : "");
  $("gameover").classList.remove("hidden");
  $("bossWrap").classList.remove("show");
}

function backToMenu() {
  for (const id of ["pause", "gameover", "shop", "levelIntro", "levelSel"]) $(id).classList.add("hidden");
  $("bossWrap").classList.remove("show", "mini");
  miniBoss = null;
  $("hud").classList.remove("show");
  $("menu").classList.remove("hidden");
  clearEntities();
  level = 1;
  world.build(1, quality);
  configurePilots();
  for (const p of pilots) resetPilot(p);
  placePilots(0);
  state = "menu";
  renderer.toneMappingExposure = 0.9;
}

function togglePause() {
  if (state === "play") { state = "pause"; $("pause").classList.remove("hidden"); SFX.ui(); }
  else if (state === "pause") { state = "play"; $("pause").classList.add("hidden"); }
}

let bannerTimer = 0;
function showBanner(st, msg, who) {
  const el = $("pickBanner");
  el.style.setProperty("--c", hex(st.color));
  el.innerHTML = `<div class="pbi">${st.icon}</div><div><b>${msg}</b><small><i>${who}</i>${st.desc}${st.dur ? ` · ${st.dur} 秒` : ""}</small></div>`;
  el.classList.add("show");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove("show"), 1700);
}
function showToast(msg, color = 0xf4d27a, icon = null) {
  const box = $("toasts");
  const el = document.createElement("div");
  el.className = "toast";
  el.style.setProperty("--c", hex(color));
  el.innerHTML = (icon ? `<span class="ti">${icon}</span>` : "") + `<span>${msg}</span>`;
  box.appendChild(el);
  while (box.children.length > 4) box.removeChild(box.firstChild);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 400); }, 1900);
}

/* ---------------- HUD ---------------- */
function buildHud() {
  const make = (p, side) => {
    const el = $(side === "left" ? "panelL" : "panelR");
    if (!p || !p.enabled) { el.innerHTML = ""; el.style.display = "none"; return; }
    el.style.display = "";
    el.style.setProperty("--c", hex(p.def.color));
    el.innerHTML = `
      <div class="pp-head"><b>${p.def.name}</b><span class="pp-score" data-k="score">0</span></div>
      <div class="pp-row"><span data-k="lives"></span><span data-k="bombs"></span></div>
      <div class="pp-row"><span class="pp-pow" data-k="power"></span></div>
      <div class="pp-ult"><i data-k="ultbar"></i><span data-k="ulttxt">大招 0%</span></div>
      <div class="pp-icons" data-k="icons"></div>
      <div class="pp-down" data-k="down">已阵亡 · 等待复活</div>`;
  };
  make(P.p1, "left");
  make(mode.players === 2 ? P.p2 : null, "right");
  const ai = $("aiDock");
  ai.innerHTML = pilots.filter((p) => !p.human && p.enabled).map((p) => `
    <div class="ai-chip" id="chip-${p.id}" style="--c:${hex(p.def.color)}"><b>${p.def.name}</b><i><em></em></i><span>战斗中</span></div>`).join("");
}

const TIMED_KEYS = ["magnet", "chain", "plasma", "blades", "freeze", "flame", "mirror", "star", "double", "rapid", "reflect"];
const KEY_HINT = { p1: { bomb: "Q", ult: "E" }, p2: { bomb: "右Shift", ult: "/" } };

function panelHtml(p) {
  const items = [];
  const stack = (t, n) => items.push(`<div class="pu" style="--c:${hex(PICKUP_STYLE[t].color)}" title="${PICKUP_STYLE[t].name}"><span>${PICKUP_STYLE[t].icon}</span><sup>${n}</sup></div>`);
  if (p.spread) stack("spread", p.spread);
  if (p.laser) stack("laser", p.laser);
  if (p.missile) stack("missile", p.missile);
  if (p.wingCount) stack("wingman", p.wingCount);
  if (p.shield) stack("shield", p.shield);
  for (const k of TIMED_KEYS) {
    const v = p.timers[k] || 0;
    if (v > 0) {
      const r = clamp(v / PICKUP_STYLE[k].dur, 0, 1);
      items.push(`<div class="pu timed" style="--c:${hex(PICKUP_STYLE[k].color)}" title="${PICKUP_STYLE[k].name}"><span>${PICKUP_STYLE[k].icon}</span><em style="transform:scaleX(${r.toFixed(3)})"></em><sub>${Math.ceil(v)}</sub></div>`);
    }
  }
  if (slowT > 0) items.push(`<div class="pu timed" style="--c:${hex(PICKUP_STYLE.slow.color)}"><span>缓</span><em style="transform:scaleX(${(slowT / 6).toFixed(3)})"></em><sub>${Math.ceil(slowT)}</sub></div>`);
  return items.join("");
}

function updatePanel(p, side) {
  const el = $(side === "left" ? "panelL" : "panelR");
  if (!el || !p.enabled || el.style.display === "none") return;
  const q = (k) => el.querySelector(`[data-k="${k}"]`);
  q("score").textContent = p.score.toLocaleString();
  const heart = (on) => `<span class="heart" style="color:${on ? "#ff5d6a" : "#3a2030"}">♥</span>`;
  q("lives").innerHTML = Array.from({ length: Math.max(3, p.lives) }, (_, i) => heart(i < p.lives)).join("");
  q("bombs").innerHTML = Array.from({ length: Math.min(p.bombs, 8) }, () => `<span class="bomb-ic"></span>`).join("") + `<small>${KEY_HINT[p.id]?.bomb || ""}</small>`;
  q("power").innerHTML = "火力 " + Array.from({ length: 5 }, (_, i) => `<i class="pip${i < p.power ? " on" : ""}"></i>`).join("") + ` <small>Lv.${p.power}</small>`;
  q("ultbar").style.transform = `scaleX(${(p.ult / 100).toFixed(3)})`;
  q("ulttxt").textContent = p.ult >= 100 ? `大招就绪 [${KEY_HINT[p.id]?.ult || ""}]` : `大招 ${Math.floor(p.ult)}%`;
  el.classList.toggle("ready", p.ult >= 100);
  q("icons").innerHTML = panelHtml(p);
  q("down").style.display = p.state === "down" ? "block" : "none";
  el.classList.toggle("dead", p.state === "down");
}

function updateHud() {
  const prog = boss ? 1 : clamp(distance / Math.max(1, levelLen()), 0, 1);
  $("lvProgFill").style.width = (prog * 100).toFixed(1) + "%";
  $("lvProgShip").style.left = (prog * 100).toFixed(1) + "%";
  $("lvProgTxt").textContent = boss ? `第 ${level}/${LEVELS.length} 关 · 首领战` : `第 ${level}/${LEVELS.length} 关 · ${Math.floor(prog * 100)}%` + (miniBoss ? " · 小首领" : "");
  $("scoreVal").textContent = Math.floor(team.score).toLocaleString();
  $("bestVal").textContent = best.toLocaleString();
  $("coinVal").textContent = "金币 " + team.coins;
  $("bombCount").textContent = P.p1.bombs;
  updatePanel(P.p1, "left");
  if (mode.players === 2) updatePanel(P.p2, "right");
  for (const p of pilots) {
    if (p.human || !p.enabled) continue;
    const chip = $("chip-" + p.id);
    if (!chip) continue;
    chip.querySelector("em").style.width = (p.state === "alive" ? (p.hp / p.maxHp) * 100 : 0) + "%";
    chip.querySelector("span").textContent = p.state === "alive" ? (p.ai.target?.type === "boss" ? "集火首领" : p.ai.goal ? "拾取道具" : p.ai.danger > 0.4 ? "规避弹幕" : "战斗中") : `返航中 ${Math.ceil(p.respawnT)}s`;
    chip.classList.toggle("ko", p.state !== "alive");
  }
}

/* ---------------- input ---------------- */
function isUi(el) { return el && el.closest && el.closest("button, .shop-item, .seg, .panel, .chip, input"); }

const P1_BOMB = ["KeyQ", "KeyB"], P1_ULT = ["KeyE"];
const P2_BOMB = ["ShiftRight", "Numpad1"], P2_ULT = ["Slash", "Numpad2", "ControlRight"];
const P2_FIRE = ["Enter", "NumpadEnter", "Numpad0"];

window.addEventListener("keydown", (e) => {
  const c = e.code;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Slash", "Enter", "NumpadEnter"].includes(c) && state !== "menu") e.preventDefault();
  if (c === "Space" || c.startsWith("Arrow")) e.preventDefault();
  keys.add(c);
  if (e.repeat) return;
  if (hangar.open) { if (c === "Enter" || c === "NumpadEnter" || c === "Escape") closeHangar(); return; }
  if (c === "KeyP" || c === "Escape") togglePause();
  if (state === "menu" && $("levelSel").classList.contains("hidden") && (c === "Enter" || c === "NumpadEnter")) { startGame(1); return; }
  if (c === "KeyM") { settings.mute = !settings.mute; saveSettings(); applySettings(); }
  if (P1_BOMB.includes(c)) useBomb(P.p1);
  if (P1_ULT.includes(c)) useUlt(P.p1);
  if (mode.players === 2) {
    if (P2_BOMB.includes(c)) useBomb(P.p2);
    if (P2_ULT.includes(c)) useUlt(P.p2);
  }
});
window.addEventListener("keyup", (e) => { keys.delete(e.code); });
window.addEventListener("blur", () => keys.clear());

function setPointerFromEvent(ev, down) {
  pointer.set((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
  if (down != null) pointerActive = down;
}
window.addEventListener("mousedown", (e) => { if (isUi(e.target)) return; SFX.ensure(); setPointerFromEvent(e, true); });
window.addEventListener("mousemove", (e) => { if (pointerActive) setPointerFromEvent(e); });
window.addEventListener("mouseup", () => { pointerActive = false; });
window.addEventListener("touchstart", (e) => {
  if (isUi(e.target)) return;
  SFX.ensure();
  setPointerFromEvent(e.changedTouches[0], true);
  e.preventDefault();
}, { passive: false });
window.addEventListener("touchmove", (e) => { setPointerFromEvent(e.changedTouches[0], true); e.preventDefault(); }, { passive: false });
window.addEventListener("touchend", (e) => { if (!e.touches.length) pointerActive = false; }, { passive: true });
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") togglePause(); });

// 手柄（Gamepad API）：最多 2 个手柄
const padState = { p1: null, p2: null };
const padPrev = {};
function pollPads() {
  const list = (navigator.getGamepads ? Array.from(navigator.getGamepads()) : []).filter(Boolean);
  padState.p1 = padState.p2 = null;
  if (mode.players === 2) {
    if (list.length >= 2) { padState.p1 = list[0]; padState.p2 = list[1]; }
    else if (list.length === 1) padState.p2 = list[0];
  } else if (list.length) padState.p1 = list[0];
  for (const id of ["p1", "p2"]) {
    const gp = padState[id];
    if (!gp) continue;
    const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const prev = padPrev[gp.index] || {};
    const edge = (i) => btn(i) && !prev[i];
    if (edge(1) || edge(2)) useBomb(P[id]);
    if (edge(3)) useUlt(P[id]);
    if (edge(9)) { if (state === "menu") startGame(); else togglePause(); }
    if (edge(0) && state === "menu") startGame();
    const cur = {};
    for (let i = 0; i < gp.buttons.length; i++) cur[i] = btn(i);
    padPrev[gp.index] = cur;
  }
}
function padAxes(id) {
  const gp = padState[id];
  if (!gp) return [0, 0, false];
  const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
  let x = dz(gp.axes[0] || 0);
  const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
  if (b(14)) x = -1; if (b(15)) x = 1;
  return [x, 0, b(0)]; // v6：只取左摇杆 X / 十字键左右
}

/* ---------------- pilot motion ---------------- */
/* v6：只有左右控制。单人：A/D 或 ←/→；双人：P1 = A/D + 空格/J，P2 = ←/→ + Enter/小键盘0。
   W/S/↑/↓ 不再起作用，战机始终固定在屏幕底部约 15% 的一行上。 */
function humanInput(p) {
  let ax = 0, fire = false;
  const k = (c) => keys.has(c);
  const coop = mode.players === 2;
  if (p.id === "p1") {
    if (k("KeyA") || (!coop && k("ArrowLeft"))) ax -= 1;
    if (k("KeyD") || (!coop && k("ArrowRight"))) ax += 1;
    fire = k("Space") || k("KeyJ") || (!coop && P2_FIRE.some(k));
  } else {
    if (k("ArrowLeft")) ax -= 1;
    if (k("ArrowRight")) ax += 1;
    fire = P2_FIRE.some(k);
  }
  const [gx, , gf] = padAxes(p.id);
  ax = clamp(ax + gx, -1, 1);
  if (botFn && p.id === "p1") { const b = botFn(p); if (typeof b === "number") ax = clamp(b, -1, 1); }
  return [ax, 0, fire || gf];
}

let botFn = null;   // 测试用：自动驾驶机器人（返回 -1~1 的横向输入）
const _pv2 = new THREE.Vector2();
function steerHuman(p, dt) {
  const [ax, , fire] = humanInput(p);
  p.focus = fire; // 按住开火键 = 集中火力（自动射击始终开启）
  const k = Math.min(FIELD.xs, 2.2);
  const acc = 82 * k * (p.craft?.speed || 1);
  p.vx += ax * acc * dt;
  p.vx *= Math.pow(0.08, dt);
  if (!ax) p.vx *= Math.exp(-16 * dt);                                  // 松手后迅速停稳（不打滑）
  else if (Math.sign(ax) !== Math.sign(p.vx)) p.vx *= Math.exp(-12 * dt); // 反向时额外制动，转向利落
  p.vy = 0;
  const pos = p.mesh.position;
  const usePointer = p.id === "p1" && pointerActive && (state === "play" || state === "intro");
  let tx = p.vx;
  if (usePointer) {
    // 鼠标/触摸：只取横向位置，手指 x 直接映射为战机 x
    playPlane.set(tmp.set(0, 1, 0), -PY);
    raycaster.setFromCamera(_pv2.set(pointer.x, FIELD.ndcY), camera);
    if (raycaster.ray.intersectPlane(playPlane, hitPoint)) {
      const nx = lerp(pos.x, clamp(hitPoint.x, -XBOUND, XBOUND), 1 - Math.exp(-14 * dt));
      tx = (nx - pos.x) / Math.max(dt, 1e-3);
      pos.x = nx;
      p.vx = lerp(p.vx, tx, 0.5);
    }
  } else {
    pos.x += p.vx * dt;
  }
  if (pos.x < -XBOUND || pos.x > XBOUND) { pos.x = clamp(pos.x, -XBOUND, XBOUND); p.vx = 0; }
  pos.y = PY;
  pos.z = scrollZ + p.zOff;
  orient(p, tx / k, 0, dt);
}

function orient(p, tx, ty, dt) {
  // 侧移时压坡度（横滚）展示 3D 机体
  p.bank = lerp(p.bank, -clamp(tx * 0.045, -0.75, 0.75), 1 - Math.exp(-8 * dt));
  p.pitch = 0;
  p.mesh.rotation.z = p.bank;
  p.mesh.rotation.x = 0;
}

/** AI 队友：威胁预测规避 + 目标评分 + 平滑转向（加速度限制，无抖动） */
function steerAI(p, dt) {
  const ai = p.ai;
  const pos = p.mesh.position;
  const slot = p.id === "ai1" ? -1 : 1;
  ai.retarget -= dt;
  ai.bombCd -= dt;
  if (ai.retarget <= 0 || (ai.target && ai.target.dead)) {
    ai.retarget = 0.35 + Math.random() * 0.1;
    let bestE = null, bs = -1e9;
    const cand = boss && !boss.dead ? enemies.concat([boss]) : enemies;
    for (const e of cand) {
      if (e.dead) continue;
      const q = e.mesh.position;
      const dz = scrollZ - q.z;
      if (dz < 6 || dz > 175) continue;
      let s = -(Math.abs(q.x - pos.x) * 1.0 + dz * 0.22);
      if (e.fire) s += 10;
      if (e.type === "gunship") s += 16;
      if (e.type === "boss") s += 45;
      if (e.ai === "dive" || e.ai === "aim") s += 12;
      if (e === ai.target) s += 9;
      // 两名 AI 尽量分工
      for (const o of pilots) if (o !== p && !o.human && o.ai.target === e && e.type !== "boss") s -= 8;
      if (s > bs) { bs = s; bestE = e; }
    }
    ai.target = bestE;
    ai.goal = null;
    let gd = 34;
    for (const u of pickups) {
      if (!u.aiWant) continue;
      const d = u.mesh.position.distanceTo(pos);
      if (d > gd) continue;
      const humanCloser = aliveHumans().some((h) => h.mesh.position.distanceTo(u.mesh.position) < d * 0.8);
      if (humanCloser) continue;
      gd = d; ai.goal = u;
    }
  }
  // 1) 期望横向位置：编队 → 目标 → 道具（v6：AI 也只做左右移动）
  const leaders = aliveHumans();
  const lead = leaders.length ? leaders[0].mesh.position : anchor;
  const XK = Math.min(FIELD.xs, 2);
  let gx = lead.x + slot * 7 * Math.min(FIELD.xs, 1.5);
  if (ai.target) {
    const q = ai.target.mesh.position;
    if (ai.target.type === "boss") gx = q.x + slot * 5 + Math.sin(time * 0.5 + ai.wob) * 3;
    else gx = lerp(gx, q.x, 0.8);
  }
  if (ai.goal && pickups.includes(ai.goal)) gx = ai.goal.mesh.position.x;
  else ai.goal = null;
  // 与队友保持间距
  for (const o of activePilots()) {
    if (o === p) continue;
    const dx = pos.x - o.mesh.position.x;
    if (Math.abs(dx) < 3.6 && Math.abs(pos.z - o.mesh.position.z) < 4.5) gx += Math.sign(dx || slot) * (3.6 - Math.abs(dx)) * 1.5;
  }
  gx = clamp(gx, -XBOUND + 0.5, XBOUND - 0.5);

  // 2) 威胁预测（平面内）：只能左右闪避
  let ax = 0, danger = 0;
  const consider = (q, vel, rad) => {
    const rx = q.x - pos.x, rz = q.z - pos.z;
    if (rz > 3 || rz < -60) return;
    const vx = vel.x - p.vx, vz = vel.z;
    const vv = vx * vx + vz * vz + 1e-6;
    const t = -(rx * vx + rz * vz) / vv;
    if (t < 0 || t > 1.6) return;
    const cx = rx + vx * t, cz = rz + vz * t;
    const d = Math.hypot(cx, cz);
    const R = rad + 2.4;
    if (d > R) return;
    const w = ((R - d) / R) * (1 - t / 1.6) * 1.6;
    let nx = -cx;
    if (Math.abs(nx) < 0.05) nx = pos.x > 0 ? -1 : 1;
    ax += Math.sign(nx) * w; danger += w;
  };
  for (const b of ebullets) consider(b.mesh.position, b.vel, b.radius);
  for (const e of enemies) if (!e.dead && !e.ground) consider(e.mesh.position, e.vel || tmp2.set(0, 0, 0), e.radius);
  if (pos.x > XBOUND - 1.5 && ax > 0) ax = -Math.abs(ax) - 0.3;
  if (pos.x < -XBOUND + 1.5 && ax < 0) ax = Math.abs(ax) + 0.3;
  const f = 1 - Math.exp(-10 * dt);
  ai.ax = lerp(ai.ax, ax, f);
  ai.ay = 0;
  ai.danger = lerp(ai.danger || 0, danger, f);
  const vmax = 24 * XK;
  let dvx = clamp((gx - pos.x) * 2.6, -vmax, vmax);
  if (ai.danger > 0.02) {
    const k = clamp(ai.danger * 1.6, 0, 1);
    dvx = lerp(dvx, Math.sign(ai.ax || 1) * vmax * 1.1, k);
  }
  // 3) 加速度受限的平滑转向
  const maxA = 110 * XK * dt;
  p.vx += clamp(dvx - p.vx, -maxA, maxA);
  p.vy = 0;
  pos.x = clamp(pos.x + p.vx * dt, -XBOUND, XBOUND);
  pos.y = PY;
  pos.z = scrollZ + p.zOff + Math.sin(time * 0.9 + ai.wob) * 0.5;
  orient(p, p.vx / XK, 0, dt);
  p.focus = !!(ai.target && ai.target.type === "boss");
  // 4) 战术：危急时投弹，大招择机释放
  if (state === "play") {
    if (ai.danger > 2.6 && p.bombs > 0 && ai.bombCd <= 0) { useBomb(p); ai.bombCd = 12; }
    if (p.ult >= 100 && ((boss && !boss.dead) || enemies.length > 8)) useUlt(p);
  }
}

/* ---------- 翼尖涡流（转弯时出现的淡白色气流带） ---------- */
const VN = 22;
function makeVortex() {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(VN * 2 * 3), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(VN * 2 * 3), 3));
  const idx = [];
  for (let i = 0; i < VN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; m.renderOrder = 8;
  scene.add(m);
  return { mesh: m, pts: [], k: 0 };
}
const _wv = new THREE.Vector3();
function updateVortices(p, dt) {
  const navs = p.parts?.nav || [];
  if (quality === "low" || navs.length < 2 || !p.mesh.visible || state === "menu") { if (p.vort) for (const v of p.vort) v.mesh.visible = false; return; }
  if (!p.vort) p.vort = [makeVortex(), makeVortex()];
  const want = clamp(Math.abs(p.bank) * 1.1 + Math.abs(p.pitch) * 0.7 - 0.12, 0, 0.55);
  for (let s = 0; s < 2; s++) {
    const v = p.vort[s];
    v.k = lerp(v.k, want, 1 - Math.exp(-4 * dt));
    v.mesh.visible = v.k > 0.01;
    navs[s].getWorldPosition(_wv);
    v.pts.unshift(_wv.clone());
    if (v.pts.length > VN) v.pts.length = VN;
    const pos = v.mesh.geometry.attributes.position.array, col = v.mesh.geometry.attributes.color.array;
    for (let i = 0; i < VN; i++) {
      const q = v.pts[Math.min(i, v.pts.length - 1)];
      const w = 0.03 + i * 0.012, zt = q.z + i * 0.55;
      const c = v.k * Math.pow(1 - i / VN, 1.4) * 0.8;
      pos.set([q.x + w, q.y, zt, q.x - w, q.y, zt], i * 6);
      col.set([c, c, c * 1.05, c, c, c * 1.05], i * 6);
    }
    v.mesh.geometry.attributes.position.needsUpdate = true;
    v.mesh.geometry.attributes.color.needsUpdate = true;
  }
}
/* 操纵面：副翼随滚转反向偏转，升降舵随俯仰，方向舵随转弯 */
function animateControls(model, bank, pitch) {
  const c = model?.userData?.ctrl;
  if (!c) return;
  for (const a of c.ail) a.o.rotation.x = clamp((a.pitchOnly ? 0 : -a.s * bank * 0.7) - pitch * 0.6, -0.5, 0.5);
  for (const r of c.rud) r.o.rotation.y = clamp(bank * 0.5, -0.35, 0.35);
}

function animatePilot(p, dt) {
  const m = p.mesh;
  animateControls(p.model, p.bank || 0, p.pitch || 0);
  updateVortices(p, dt);
  // 判定核心小白点：移动时显示，静止后淡出
  if (p.human) {
    if (!p.hitDot) { p.hitDot = makeHitDot(); p._hx = m.position.x; p._hy = m.position.y; p._hv = 0; }
    const mv = Math.hypot(m.position.x - p._hx, m.position.y - p._hy) / Math.max(dt, 1e-3);
    p._hx = m.position.x; p._hy = m.position.y;
    p._hv = lerp(p._hv, mv > 2 ? 1 : 0, 1 - Math.exp(-(mv > 2 ? 10 : 2.5) * dt));
    p.hitDot.position.copy(m.position);
    p.hitDot.material.opacity = (state === "play" || state === "intro") && p.state === "alive" && m.visible ? 0.06 + 0.9 * p._hv : 0;
  }
  // 尾焰：平滑的低频起伏（不再逐帧随机闪烁）
  const wob = Math.sin(time * 7 + p.ai.wob) * 0.5 + Math.sin(time * 11.3 + p.ai.wob * 2) * 0.5;
  const s = 0.94 + wob * 0.05;
  const boost = (p.ultT > 0 ? 1.45 : 1) * (1 + clamp(-p.vy * 0.004, -0.1, 0.1));
  if (!p.parts) p.parts = { fl: ["flameL", "flameR"].map((n) => m.getObjectByName(n)).filter(Boolean), el: ["engLightL", "engLightR"].map((n) => m.getObjectByName(n)).filter(Boolean), nav: ["navL", "navR"].map((n) => m.getObjectByName(n)).filter(Boolean) };
  for (const fl of p.parts.fl) fl.scale.set(s, (1.15 + wob * 0.08) * boost, s);
  const lq = quality === "low" ? 0 : 1;
  for (const l of p.parts.el) l.intensity = 1.8 * lq * (0.95 + wob * 0.05);
  // 航行灯：柔和呼吸，不硬闪
  const glow = 0.5 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(time * 2.2 + p.ai.wob), 2);
  for (const l of p.parts.nav) l.material.emissiveIntensity = glow;
  if (p.state !== "alive" || state === "gameover") m.visible = false;
  else m.visible = true;
  // 无敌：柔和半透明脉动（约 1.3 Hz），替代硬闪烁
  if (m.visible && p.invuln > 0 && state !== "menu") setGhost(p, true, 0.5 + 0.22 * Math.sin(time * 8));
  else setGhost(p, false);

  const star = (p.timers.star || 0) > 0;
  const refl = (p.timers.reflect || 0) > 0;
  const sh = p.shieldMesh;
  sh.visible = m.visible && (p.shield > 0 || star || refl || p.ultT > 0);
  if (sh.visible) {
    sh.rotation.y += dt * 1.5;
    if (star) sh.material.color.setHSL(0.13 + Math.sin(time * 1.5) * 0.04, 0.85, 0.62);
    else if (refl) sh.material.color.set(0x5effa0);
    else sh.material.color.set(0x66eeff);
    // (护盾为 MeshBasicMaterial，不使用 emissive)
    sh.material.opacity = (star ? 0.4 : 0.3) + Math.sin(time * 2.0) * 0.05;
    if (sh.userData.inner) sh.userData.inner.color.copy(sh.material.color);
    if (sh.material.alphaMap) sh.material.alphaMap.offset.y = (time * 0.05) % 1;
  }
  // 引擎尾迹（热浪粒子）
  if (m.visible && quality !== "low" && state !== "menu") {
    for (const ex of (p.model?.userData.exhaust || [])) {
      tmp.set(ex[0], ex[1], ex[2] + 0.2);
      p.model.localToWorld(tmp);
      if (Math.random() < (quality === "ultra" ? 0.9 : 0.5)) fx.spawn(tmp, p.def.color, 0.5, 0.2, 0.13, tmp2.set(rand(-0.4, 0.4), 0, 26));
    }
  }
  // 僚机
  p.wingmen.forEach((w, i) => {
    const on = p.wingCount > i && state !== "menu" && p.state === "alive";
    w.visible = on && m.visible;
    if (!on) return;
    tmp.set(m.position.x + (i === 0 ? -3.2 : 3.2), m.position.y - 0.2, m.position.z + 2.4);
    w.position.lerp(tmp, 1 - Math.exp(-6 * dt));
    w.rotation.z = p.bank * 0.7;
    w.rotation.x = p.pitch * 0.7;
  });
  // 分身镜像
  const mir = (p.timers.mirror || 0) > 0 && p.state === "alive";
  p.mirrors.forEach((g, i) => {
    g.visible = mir && m.visible;
    if (!g.visible) return;
    const side = i ? 1 : -1;
    tmp.set(m.position.x + side * (4.6 + Math.sin(time * 2) * 0.6), m.position.y, m.position.z + 1);
    g.position.lerp(tmp, 1 - Math.exp(-8 * dt));
    g.rotation.z = p.bank;
    g.children.forEach((c) => { if (c.material) c.material.opacity = 0.3 + Math.sin(time * 3 + i) * 0.06; });
  });
  // 环绕飞刃
  const bl = (p.timers.blades || 0) > 0 && p.state === "alive";
  p.blades.forEach((b, i) => {
    b.visible = bl;
    if (!bl) return;
    const a = time * 4.2 + (i / 4) * Math.PI * 2;
    b.position.set(m.position.x + Math.cos(a) * 3.6, m.position.y, m.position.z + Math.sin(a) * 3.6);
    b.rotation.y += dt * 22;
  });
}

/* ---------------- weapons ---------------- */
function inBeam(origin, q, len, rad) {
  const dz = origin.z - q.z;
  if (dz < 0 || dz > len) return false;
  const dx = q.x - origin.x, dy = q.y - origin.y;
  return dx * dx + dy * dy < rad * rad;
}

function updateWeapons(p, dt, wdt) {
  if (state !== "play" || p.state !== "alive") { p.laserBeam.visible = false; p.ultBeam.visible = false; return; }
  const origin = p.mesh.position;
  const rapid = (p.timers.rapid || 0) > 0;
  const rate = (0.13 - (p.power - 1) * 0.012) * (rapid ? 0.5 : 1) * (p.focus ? 0.85 : 1) * (p.human ? 1 : 1.25) / (p.craft?.rate || 1);
  p.fireCd -= dt;
  if (p.fireCd <= 0) { fireMain(p); p.fireCd = rate; }
  if ((p.timers.plasma || 0) > 0) {
    p.plasmaCd -= dt;
    if (p.plasmaCd <= 0) { firePlasma(p); p.plasmaCd = 0.5; }
  }
  if ((p.timers.chain || 0) > 0) {
    p.chainCd -= dt;
    if (p.chainCd <= 0) { chainLightning(p); p.chainCd = 0.42; }
  }
  if (p.missile > 0) {
    p.missileCd -= dt;
    if (p.missileCd <= 0) {
      for (let i = 0; i < p.missile; i++) after(i * 0.12, () => { if (state === "play") launchMissile(p); });
      p.missileCd = p.human ? 1.25 : 1.6;
    }
  }
  // laser
  if (p.laser > 0) {
    const len = 70 + p.laser * 10;
    p.laserBeam.visible = true;
    const outer = p.laserBeam.getObjectByName("outer");
    const inner = p.laserBeam.getObjectByName("inner");
    if (outer) { outer.scale.set(1, len, 1); outer.position.z = -len / 2 - 1; }
    if (inner) { inner.scale.set(1, len, 1); inner.position.z = -len / 2 - 1; }
    const lw = 0.8 + p.laser * 0.35 + p.power * 0.06;
    if (outer) { outer.scale.x = outer.scale.z = lw; }
    if (inner) { inner.scale.x = inner.scale.z = lw * 0.8; }
    p.laserBeam.children.forEach((c, k) => { if (c.material) c.material.opacity = (k ? 0.55 : 0.4) + Math.sin(time * 6 + k) * 0.06; });
    p.laserSparkT = (p.laserSparkT || 0) - dt;
    if (p.laserSparkT <= 0) {
      p.laserSparkT = quality === "low" ? 0.16 : 0.07;
      for (const e of enemies) if (!e.dead && inBeam(origin, e.mesh.position, len, e.radius + 0.6)) {
        tmp.set(origin.x, origin.y, e.mesh.position.z + e.radius * 0.6);
        for (let k = 0; k < 4; k++) fx.spawn(tmp, pick([0xffd080, 0xffffff, 0xffb040]), 14, rand(0.15, 0.3), 0.09);
        fx.sprite(tmp, { color: 0xffc060, size: 2.2, life: 0.12, grow: 1.4, opacity: 0.55 });
      }
    }
    if (p.human && Math.random() < 0.2) SFX.laser();
    const dps = 14 * p.laser * wdt;
    for (const e of enemies) if (!e.dead && inBeam(origin, e.mesh.position, len, e.radius + 0.6)) damageEnemy(e, dps, p);
    if (boss && !boss.dead && inBeam(origin, boss.mesh.position, len, boss.radius + 0.6)) damageEnemy(boss, dps, p);
  } else p.laserBeam.visible = false;
  // flame thrower
  if ((p.timers.flame || 0) > 0) {
    const n = quality === "low" ? 2 : 5;
    for (let i = 0; i < n; i++) {
      tmp.set(origin.x + rand(-0.3, 0.3), origin.y + rand(-0.2, 0.2), origin.z - 2.4);
      const m = fx.spawn(tmp, pick([0xff6a1a, 0xffb347, 0xffe08a, 0xff3a10]), 0, rand(0.22, 0.34), rand(0.35, 0.7), tmp2.set(rand(-7, 7), rand(-5, 5), -rand(40, 55)));
      m.userData.grav = -6;
    }
    if (quality !== "low") for (let i = 0; i < 2; i++) {
      tmp.set(origin.x + rand(-1.5, 1.5), origin.y + rand(-1, 1), origin.z - rand(4, 14));
      const em = fx.spawn(tmp, pick([0xffd080, 0xffa040]), 0, rand(0.6, 1.1), rand(0.05, 0.09), tmp2.set(rand(-3, 3), rand(1, 4), -rand(10, 22)));
      em.userData.grav = -3;
    }
    for (const e of enemies) {
      if (e.dead) continue;
      const q = e.mesh.position;
      const dz = origin.z - q.z;
      if (dz < 0 || dz > 22) continue;
      const r = 1.2 + dz * 0.2 + e.radius;
      if ((q.x - origin.x) ** 2 + (q.y - origin.y) ** 2 < r * r) damageEnemy(e, 34 * wdt, p);
    }
    if (boss && !boss.dead && origin.distanceTo(boss.mesh.position) < boss.radius + 20) damageEnemy(boss, 18 * wdt, p);
    if (p.human && Math.random() < 0.15) SFX.flame();
  }
  // blades
  if ((p.timers.blades || 0) > 0) {
    for (const b of p.blades) {
      for (const e of enemies) if (!e.dead && b.position.distanceTo(e.mesh.position) < e.radius + 1) damageEnemy(e, 32 * wdt, p);
      if (boss && !boss.dead && b.position.distanceTo(boss.mesh.position) < boss.radius + 1) damageEnemy(boss, 16 * wdt, p);
    }
  }
  // star ramming
  if ((p.timers.star || 0) > 0) {
    for (const e of enemies) if (!e.dead && e.mesh.position.distanceTo(origin) < e.radius + 1.8) damageEnemy(e, 60, p);
    if (Math.random() < 0.6) fx.spawn(origin, new THREE.Color().setHSL(Math.random(), 1, 0.6).getHex(), 6, 0.35, 0.2);
  }
  // ultimate beam
  if (p.ultT > 0) {
    p.ultT -= dt;
    const len = 150;
    p.ultBeam.visible = true;
    for (const n of ["outer", "inner"]) {
      const c = p.ultBeam.getObjectByName(n);
      const w = (0.95 + Math.sin(time * 9) * 0.05) * Math.min(1, p.ultT * 2);
      c.scale.set(w, len, w);
      c.position.z = -len / 2 - 1;
    }
    fx.addShake(0.2);
    const dps = 140 * wdt;
    for (const e of enemies) if (!e.dead && inBeam(origin, e.mesh.position, len, e.radius + 3.6)) damageEnemy(e, dps, p);
    if (boss && !boss.dead && inBeam(origin, boss.mesh.position, len, boss.radius + 3.6)) damageEnemy(boss, 55 * wdt, p);
    for (let i = ebullets.length - 1; i >= 0; i--) {
      const b = ebullets[i];
      if (inBeam(origin, b.mesh.position, len, 4.2)) { scene.remove(b.mesh); ebullets.splice(i, 1); }
    }
    if (Math.random() < 0.7) fx.spawn(tmp.set(origin.x + rand(-2, 2), origin.y + rand(-2, 2), origin.z - rand(5, 100)), p.def.color, 8, 0.3, 0.5);
    if (p.ultT <= 0) p.ultBeam.visible = false;
  } else p.ultBeam.visible = false;
}

/* ---------------- bullets ---------------- */
// 线段 (a→b) 到点 p 的最近距离（防止高速子弹“穿透”目标）
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3();
function segDist(a, b, p) {
  _sb.subVectors(b, a);
  const L2 = _sb.lengthSq();
  let t = L2 > 1e-9 ? _sa.subVectors(p, a).dot(_sb) / L2 : 0;
  t = clamp(t, 0, 1);
  return _sa.copy(a).addScaledVector(_sb, t).distanceTo(p);
}
const ZERO3 = new THREE.Vector3();
const _prev = new THREE.Vector3(), _ndc0 = new THREE.Vector3(), _ndc1 = new THREE.Vector3();
let sparkBudget = 0;
let decalTex = null;
let decalMat = null;
function hitFx(e, at, color) {
  if (sparkBudget > 0) {
    sparkBudget--;
    fx.hit(at, color, quality === "low" ? 3 : 6);
  }
  // 弹痕：受击点留下少量焦痕
  if (quality !== "low" && !e.dead && (e.decals || 0) < 5 && Math.random() < 0.35) {
    if (!decalTex) {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const g = c.getContext("2d");
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(10,6,4,0.95)"); r.addColorStop(0.35, "rgba(30,18,10,0.7)"); r.addColorStop(0.6, "rgba(255,140,40,0.25)"); r.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      decalTex = new THREE.CanvasTexture(c);
    }
    if (!decalMat) decalMat = new THREE.SpriteMaterial({ map: decalTex, transparent: true, depthWrite: false });
    const d = new THREE.Sprite(decalMat);
    const local = e.mesh.worldToLocal(at.clone());
    local.setLength(Math.min(local.length(), e.radius * 0.7));
    d.position.copy(local);
    d.scale.setScalar(rand(0.4, 0.7) / (e.mesh.scale.x || 1));
    e.mesh.add(d);
    e.decals = (e.decals || 0) + 1;
  }
}

function updateBullets(dt) {
  sparkBudget = quality === "low" ? 4 : 12;
  const pz = scrollZ;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    _prev.copy(b.mesh.position);
    b.mesh.position.addScaledVector(b.vel, dt);
    if (!b.pooled) { b.mesh.lookAt(b.mesh.position.x + b.vel.x, b.mesh.position.y + b.vel.y, b.mesh.position.z + b.vel.z); b.mesh.rotation.z += dt * 8; }
    if (b.life <= 0 || b.mesh.position.z < FIELD.top - 14 || Math.abs(b.mesh.position.x) > FIELD.xt + 20) { if (!b.pooled) scene.remove(b.mesh); bullets.splice(i, 1); continue; }
    let hit = false;
    for (const e of enemies) {
      if (e.dead) continue;
      if (segDist(_prev, b.mesh.position, e.mesh.position) < e.radius + b.radius) {
        if (b.pierce) {
          if (b.hit.has(e)) continue;
          b.hit.add(e);
          damageEnemy(e, b.dmg, b.owner);
          fx.spark(e.mesh.position, 0xb8a8ff);
        } else {
          damageEnemy(e, b.dmg, b.owner);
          if (b.freeze) freezeEnemy(e);
          hitFx(e, b.mesh.position, b.freeze ? 0xbff6ff : 0xffe0a0);
          hit = true;
          break;
        }
      }
    }
    if (!hit && boss && !boss.dead && segDist(_prev, b.mesh.position, boss.mesh.position) < boss.radius + b.radius) {
      if (b.pierce) damageEnemy(boss, b.dmg * dt * 6, b.owner);
      else { damageEnemy(boss, b.dmg, b.owner); if (b.freeze) freezeEnemy(boss); hit = true; }
    }
    if (hit) { scene.remove(b.mesh); bullets.splice(i, 1); }
  }
  const act = state === "play" ? activePilots() : [];
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const b = ebullets[i];
    b.life -= dt;
    _prev.copy(b.mesh.position);
    b.mesh.position.addScaledVector(b.vel, dt);
    const bp = b.mesh.position;
    if (b.life <= 0 || bp.z > FIELD.bottom + 4 || bp.z < FIELD.top - 30 || Math.abs(bp.x) > FIELD.xt + 12) { scene.remove(b.mesh); ebullets.splice(i, 1); continue; }
    const nd = b.mesh.userData.needle;
    if (nd) {
      _ndc0.copy(b.mesh.position).project(camera);
      _ndc1.copy(b.mesh.position).addScaledVector(b.vel, 0.05).project(camera);
      nd.material.rotation = Math.atan2(_ndc1.y - _ndc0.y, (_ndc1.x - _ndc0.x) * camera.aspect) - Math.PI / 2;
    }
    let gone = false;
    // 飞刃抵消
    for (const p of act) {
      if (!((p.timers.blades || 0) > 0)) continue;
      for (const bl of p.blades) if (bl.position.distanceTo(b.mesh.position) < 1.2 + b.radius) { gone = true; fx.spark(b.mesh.position, 0xc0f0ff); break; }
      if (gone) break;
    }
    // 黑洞吞噬
    if (!gone) for (const h of holes) {
      const d = h.mesh.position.distanceTo(b.mesh.position);
      if (d < 7) { gone = true; break; }
      if (d < 30) b.vel.lerp(tmp.subVectors(h.mesh.position, b.mesh.position).normalize().multiplyScalar(22), 1 - Math.exp(-3 * dt));
    }
    if (!gone) for (const p of act) {
      // 判定核心小于机体外形（屏幕上显示的白色小点）
      const R = (p.human ? 0.62 : 0.8) + b.radius;
      // 相对运动扫掠（v6：战斗坐标系静止，平面内 2D 判定）
      const relPrev = tmp3.copy(_prev).sub(p.mesh.position); relPrev.y = 0;
      const relNow = tmp2.copy(b.mesh.position).sub(p.mesh.position); relNow.y = 0;
      if (segDist(relPrev, relNow, ZERO3) < R) {
        if ((p.timers.reflect || 0) > 0) {
          spawnBullet(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z - 1, -b.vel.x * 0.5, -b.vel.y * 0.5, -Math.max(70, Math.abs(b.vel.z) * 3), 3 + p.power * 0.5, 0x5effa0, "player", 0.35, { owner: p });
          fx.spark(b.mesh.position, 0x5effa0);
          SFX.reflect();
        } else if (hurtPilot(p) && p.human && p.invuln > 2) {
          stats.hitBullet = (stats.hitBullet || 0) + 1;
          if (botFn) (stats.hitLog = stats.hitLog || []).push({ t: +time.toFixed(1), px: +p.mesh.position.x.toFixed(1), vx: +p.vx.toFixed(1), bx: +b.mesh.position.x.toFixed(1), bz: +b.mesh.position.z.toFixed(1), bvx: +b.vel.x.toFixed(1), bvz: +b.vel.z.toFixed(1), n: ebullets.length, boss: !!(boss && !boss.dead), bossT: boss ? +(time - (stats.bossT0 || time)).toFixed(1) : 0, xb: +XBOUND.toFixed(1) });
        }
        gone = true;
        break;
      }
    }
    if (gone) { scene.remove(b.mesh); ebullets.splice(i, 1); }
  }
  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i];
    m.life -= dt;
    if (!m.target || m.target.dead) m.target = nearestEnemy(m.mesh.position);
    if (m.target && !m.target.dead) {
      tmp.subVectors(m.target.mesh.position, m.mesh.position).normalize().multiplyScalar(70);
      m.vel.lerp(tmp, 1 - Math.exp(-5 * dt));
    }
    m.mesh.position.addScaledVector(m.vel, dt);
    m.mesh.lookAt(m.mesh.position.x + m.vel.x, m.mesh.position.y + m.vel.y, m.mesh.position.z + m.vel.z);
    if (quality !== "low") {
      fx.trail(m.mesh.position, 0xffcc88, 0.12);
      m.smokeT = (m.smokeT || 0) - dt;
      if (m.smokeT <= 0) { m.smokeT = 0.035; fx.sprite(m.mesh.position, { color: 0xb8b8c0, size: 0.9, life: 0.7, grow: 2.6, smoke: true, opacity: 0.45, vel: tmp2.set(0, 0.6, 4) }); }
    } else if (Math.random() < 0.5) fx.trail(m.mesh.position, 0xffaa66, 0.14);
    let hit = false;
    const check = (e) => {
      if (e && !e.dead && m.mesh.position.distanceTo(e.mesh.position) < e.radius + m.radius) { damageEnemy(e, m.dmg, m.owner); return true; }
      return false;
    };
    if (m.target) hit = check(m.target);
    if (!hit) { for (const e of enemies) { if (check(e)) { hit = true; break; } } if (!hit) hit = check(boss); }
    if (hit || m.life <= 0) {
      if (hit) fx.explode(m.mesh.position, { color: 0xff8844, count: 14, speed: 12, size: 0.16, debris: false });
      scene.remove(m.mesh); missiles.splice(i, 1);
    }
  }
}

function updateHoles(dt) {
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i];
    h.life -= dt;
    h.mesh.position.z = FIELD.top * 0.55;
    const k = 1 - h.life / h.max;
    h.mesh.scale.setScalar(Math.min(1, k * 5) * (1 + Math.sin(time * 20) * 0.03));
    const d1 = h.mesh.getObjectByName("disk"), d2 = h.mesh.getObjectByName("disk2");
    if (d1) d1.rotation.z += dt * 3;
    if (d2) d2.rotation.z -= dt * 5;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = e.mesh.position.distanceTo(h.mesh.position);
      if (d < 40) e.mesh.position.lerp(h.mesh.position, 1 - Math.exp(-(1.4 + (40 - d) * 0.05) * dt));
      if (d < 8) damageEnemy(e, 30 * dt, h.owner);
    }
    for (const c of coins) if (c.mesh.position.distanceTo(h.mesh.position) < 30) c.mesh.position.lerp(h.mesh.position, 1 - Math.exp(-2 * dt));
    if (Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2;
      tmp.set(Math.cos(a) * 12, 0, Math.sin(a) * 12).add(h.mesh.position);
      fx.spawn(tmp, pick([0x6a4cff, 0xffd0a0, 0x6a2aff]), 0, 0.4, 0.3, tmp2.subVectors(h.mesh.position, tmp).multiplyScalar(2.5));
    }
    if (h.life <= 0) {
      fx.explode(h.mesh.position, { color: 0x6a4cff, count: 90, speed: 40, big: true, cam: camera });
      for (const e of enemies) if (!e.dead && e.mesh.position.distanceTo(h.mesh.position) < 22) damageEnemy(e, 60, h.owner);
      if (boss && !boss.dead && boss.mesh.position.distanceTo(h.mesh.position) < boss.radius + 22) damageEnemy(boss, 40, h.owner);
      scene.remove(h.mesh);
      holes.splice(i, 1);
    }
  }
}

/* ---------------- enemies ---------------- */
/* ---------- 预警线（大型攻击前短暂提示，琥珀色，渐显不闪烁） ---------- */
const teles = [];
const teleMat = new THREE.LineBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0, depthTest: false });
function teleSeg(xa, xb, z, dur) {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(xa, PY, z), new THREE.Vector3(xb, PY, z)]);
  const line = new THREE.Line(g, teleMat.clone());
  line.renderOrder = 55; line.frustumCulled = false;
  scene.add(line);
  teles.push({ line, t: 0, dur, z0: scrollZ });
}
function telegraph(from, to, dur = 0.55, spread = 0) {
  const n = spread ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const d = new THREE.Vector3().subVectors(to, from);
    const len = Math.min(90, d.length() + 10);
    d.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), k * spread);
    const end = from.clone().addScaledVector(d, len);
    const g = new THREE.BufferGeometry().setFromPoints([from.clone(), end]);
    const line = new THREE.Line(g, teleMat.clone());
    line.renderOrder = 55; line.frustumCulled = false;
    scene.add(line);
    teles.push({ line, t: 0, dur, z0: scrollZ });
  }
}
function updateTeles(dt) {
  for (let i = teles.length - 1; i >= 0; i--) {
    const tl = teles[i];
    tl.t += dt;
    tl.line.position.z = scrollZ - tl.z0; // 跟随画面卷动，保持指向玩家
    const k = tl.t / tl.dur;
    tl.line.material.opacity = k < 0.7 ? 0.25 + 0.5 * (k / 0.7) : 0.75 * (1 - (k - 0.7) / 0.3);
    if (k >= 1) { scene.remove(tl.line); tl.line.geometry.dispose(); tl.line.material.dispose(); teles.splice(i, 1); }
  }
}

/* ---------- 敌机红色目标框（与敌弹形状/颜色完全不同） ---------- */
let markerTex = null;
let markerMat = null;
function enemyMarker(radius) {
  if (!markerTex) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    g.strokeStyle = "rgba(255,70,40,1)"; g.lineWidth = 7; g.lineCap = "square";
    const a = 14, b = 114, L = 30;
    for (const [x, y, dx, dy] of [[a, a, 1, 1], [b, a, -1, 1], [a, b, 1, -1], [b, b, -1, -1]]) {
      g.beginPath(); g.moveTo(x, y + dy * L); g.lineTo(x, y); g.lineTo(x + dx * L, y); g.stroke();
    }
    markerTex = new THREE.CanvasTexture(c); markerTex.colorSpace = THREE.SRGBColorSpace;
  }
  if (!markerMat) markerMat = new THREE.SpriteMaterial({ map: markerTex, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false });
  const sp = new THREE.Sprite(markerMat);
  sp.scale.setScalar(Math.max(2.2, radius * 2.6));
  sp.renderOrder = 40; sp.name = "marker";
  return sp;
}

/* ---------- 玩家判定核心（移动时显示的小白点） ---------- */
let hitDotTex = null;
function makeHitDot() {
  if (!hitDotTex) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "rgba(10,20,30,0.9)"; g.beginPath(); g.arc(32, 32, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(32, 32, 11, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(92,225,255,0.9)"; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 22, 0, Math.PI * 2); g.stroke();
    hitDotTex = new THREE.CanvasTexture(c); hitDotTex.colorSpace = THREE.SRGBColorSpace;
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hitDotTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, sizeAttenuation: false }));
  sp.scale.setScalar(0.024); sp.renderOrder = 70;
  scene.add(sp);
  return sp;
}

function enemyFire(e, tp) {
  const pos = e.mesh.position;
  const muzzle = pos;
  const aim = aimTarget(muzzle);
  const sp = 38 + Math.min(level, 10) * 1.6;
  tmp.subVectors(aim, muzzle);
  if (e.shot === "mini") {
    e.burst = (e.burst || 0) + 1;
    const k = e.burst % 3, X = D.extra;
    if (k === 0) fanShot(muzzle, 7 + X, 0.17, sp * 1.1);
    else if (k === 1) circleShot(muzzle, 12 + 2 * X, sp * 0.95);
    else aimedShot(muzzle, sp * 1.2, 3 + X);
    return;
  }
  if (e.shot === "bomb") {
    for (let i = 0; i < 3; i++) spawnBullet(pos.x + (i - 1) * 2.6, PY, pos.z + 1, (i - 1) * 1.2, 0, 10, 1, 0xff8a3a, "enemy", 0.38);
    bulletToward(muzzle, tmp, sp * 0.9, 0xffaa55);
  } else if (e.shot === "burst") {
    bulletToward(muzzle, tmp, sp, 0xffb055);
    after(0.14, () => { if (!e.dead && state === "play") bulletToward(e.mesh.position, tmp2.subVectors(aimTarget(e.mesh.position), e.mesh.position), sp, 0xffb055); });
    after(0.28, () => { if (!e.dead && state === "play") bulletToward(e.mesh.position, tmp2.subVectors(aimTarget(e.mesh.position), e.mesh.position), sp, 0xffb055); });
  } else if (e.shot === "twin") {
    for (const dx of [-0.6, 0.6]) bulletToward(tmp3.copy(muzzle).add(tmp2.set(dx, 0, 0)), tmp.subVectors(aim, muzzle), sp * 0.95, 0xff7a3a);
  } else if (e.shot === "ring") {
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + e.t; bulletToward(muzzle, tmp.set(Math.cos(a), 0, Math.sin(a)), sp * 0.8, 0xd08aff); }
  } else {
    bulletToward(muzzle, tmp, sp, 0xff6644);
    if (e.shot === "fan") fanShot(muzzle, 3, 0.18, 36);
  }
}

function updateEnemies(dt) {
  const act = state === "play" ? activePilots() : [];
  const gs = groundScale();
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dead) { enemies.splice(i, 1); continue; }
    let edt = dt;
    if (e.frozen > 0) {
      e.frozen -= dt;
      edt = dt * 0.12;
      if (e.frozen <= 0 && e.ice) e.ice.visible = false;
    }
    const tp = nearestPilot(e.mesh.position)?.mesh.position || anchor;
    e.t += edt;
    const pos = e.mesh.position;
    const ud = e.mesh.userData;
    e.vel.y = 0;
    // v6：战斗坐标系静止，敌机自上而下/横向移动（速度约 7~20 单位/秒）
    if (e.ai === "sine") {
      pos.x += Math.cos(e.t * 2 + e.phase) * e.amp * edt;
      pos.z += e.vel.z * edt;
    } else if (e.ai === "hold") {
      if (pos.z < e.holdZ) pos.z += Math.max(5, e.vel.z) * edt * clamp((e.holdZ - pos.z) / 6 + 0.25, 0.25, 1);
      else pos.z += 0.4 * edt;
      pos.x += Math.sin(e.t * 1.2 + e.phase) * 3 * edt;
      if (pos.z > e.holdZ - 3) e.hold -= edt;
      if (e.hold < 0) { e.ai = "straight"; e.vel.set(0, 0, 9); }
    } else if (e.ai === "hover") {
      // 武装直升机：进入屏幕上部悬停、追踪玩家横向位置扫射，随后侧向离场
      const want = e.holdZ;
      if (pos.z < want - 2) pos.z += e.vel.z * edt;
      else pos.z = lerp(pos.z, want, 1 - Math.exp(-1.5 * edt));
      pos.x = lerp(pos.x, clamp(tp.x + Math.sin(e.t * 0.9 + e.phase) * 9, -XBOUND, XBOUND), 1 - Math.exp(-0.7 * edt));
      e.hold -= edt;
      if (e.hold < 0) { e.ai = "straight"; e.vel.set(Math.sign(pos.x || 1) * 12, 0, -3); }
    } else if (e.ai === "dive") {
      // 俯冲：锁定玩家横向位置冲下来，越过一定高度后不再转向（可被横移躲开）
      if (!e.locked && pos.z < tp.z - 16) {
        tmp.subVectors(tp, pos); tmp.y = 0; tmp.normalize().multiplyScalar(19);
        e.vel.lerp(tmp, 1 - Math.exp(-1.1 * edt));
      } else e.locked = true;
      if (e.vel.z < 6) e.vel.z = lerp(e.vel.z, 9, edt);
      pos.addScaledVector(e.vel, edt);
    } else if (e.ai === "aim") {
      const dxp = tp.x - pos.x;
      e.vel.x = lerp(e.vel.x, Math.sign(dxp) * Math.min(12, Math.abs(dxp) * 1.4), edt);
      e.vel.z = lerp(e.vel.z, 5, edt * 0.5);
      pos.addScaledVector(e.vel, edt);
    } else if (e.ai === "weave") {
      pos.x += Math.cos(e.t * 2.4 + e.phase) * e.amp * edt;
      pos.z += e.vel.z * edt;
    } else if (e.ai === "glide") {
      pos.x += Math.cos(e.t * 0.9 + e.phase) * e.amp * edt;
      pos.z += e.vel.z * edt;
    } else if (e.ai === "ground") {
      // 随地表一起卷动（地面卷动速度投影到战斗平面）
      pos.z += (forward * (1 - world.k) / gs) * dt;
    } else if (e.ai === "turret") {
      if (!(e.frozen > 0)) e.mesh.lookAt(tp);
    } else {
      pos.addScaledVector(e.vel, edt);
    }
    if (e.ground) {
      placeGroundModel(e, gs);
      if (ud.gun && !(e.frozen > 0)) ud.gun.lookAt(tp);
    } else if (e.ai !== "turret" && !(e.frozen > 0)) {
      const vx = e.ai === "weave" || e.ai === "glide" || e.ai === "sine" ? Math.cos(e.t * 2 + (e.phase || 0)) * (e.amp || 4) : e.vel.x;
      e.mesh.lookAt(pos.x + vx * 0.6, pos.y, pos.z + Math.max(8, e.vel.z));
      if (e.ai === "weave") e.mesh.rotateZ(Math.sin(e.t * 2.4 + e.phase) * 0.6);
    }
    // 旋翼 / 灯环 / 扇翼动画
    if (ud.spin) for (const sp of ud.spin) sp.o.rotation[sp.ax] += sp.v * edt;
    if (ud.flap) for (const f of ud.flap) f.o.rotation.z = f.s * Math.sin(e.t * (f.f || 4.5) + (e.phase || 0)) * (f.amp || 0.45);
    // 受损冒烟 / 起火（血量越低越明显）
    const hr = e.hp / e.maxHp;
    if (hr < 0.7 && quality !== "low") {
      e.smokeT = (e.smokeT || 0) - dt;
      if (e.smokeT <= 0) {
        e.smokeT = hr < 0.35 ? 0.06 : 0.12;
        const r = e.radius;
        tmp.set(pos.x + rand(-0.4, 0.4) * r, pos.y + rand(0, 0.4) * r, pos.z);
        fx.sprite(tmp, { color: hr < 0.35 ? 0x3a3430 : 0x6a6660, size: 0.8 + r * 0.5, life: 0.9, grow: 2.2, smoke: true, opacity: 0.5, vel: tmp2.set(rand(-0.5, 0.5), 1.4, 7) });
        if (hr < 0.4) fx.sprite(tmp, { color: pick([0xff8a2a, 0xffb040]), size: 0.5 + r * 0.35, life: 0.25, grow: 1.5, opacity: 0.7, vel: tmp2.set(0, 0.6, 6) });
      }
    }
    if (!e.ground) pos.x = clamp(pos.x, -FIELD.xt - 30, FIELD.xt + 30);
    pos.y = PY;

    if (e.fire && state === "play" && !(e.frozen > 0)) {
      e.fireCd -= dt;
      if (e.tele > 0) {
        e.tele -= dt;
        if (e.tele <= 0) { enemyFire(e, tp); e.fireCd = e.fire * (0.85 + Math.random() * 0.3); }
      } else if (e.fireCd <= 0 && pos.z > FIELD.top + 3 && pos.z < tp.z - 10 && Math.abs(pos.x) < FIELD.xt) {
        if (e.mini || (ELITE.has(e.type) && e.shot !== "aim")) {
          e.tele = 0.5;
          telegraph(pos, aimTarget(pos), e.mini ? 0.6 : 0.5, e.shot === "fan" || e.mini ? 0.2 : 0);
          if (e.mini) e.tele = 0.6;
        } else {
          enemyFire(e, tp);
          e.fireCd = e.fire * (0.85 + Math.random() * 0.3);
        }
      }
    }
    for (const p of act) {
      if (e.dead || e.ground) break; // 地面/海面单位在下方，不会与战机相撞
      if (pos.distanceTo(p.mesh.position) < e.radius + 1.1) {
        if ((p.timers.star || 0) > 0) { damageEnemy(e, 80, p); continue; }
        damageEnemy(e, 4, p);
        if (hurtPilot(p) && p.human && p.invuln > 2) stats.hitRam = (stats.hitRam || 0) + 1;
      }
    }
    if (pos.z > FIELD.bottom + 8 || pos.z < FIELD.top - 140 || Math.abs(pos.x) > FIELD.xt + 28) {
      scene.remove(e.mesh); enemies.splice(i, 1);
    }
  }
}

function updateLoot(dt) {
  const act = activePilots();
  if (!act.length) return;
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    c.life -= dt;
    c.mesh.rotation.y += dt * 4;
    c.vel.z += 9 * dt; // 金币向屏幕下方（玩家行）飘落
    c.vel.x *= 0.96;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.position.y = PY;
    let near = null, nd = 1e9;
    for (const p of act) {
      const d = c.mesh.position.distanceTo(p.mesh.position);
      const mag = (p.timers.magnet || 0) > 0;
      const eff = mag ? d * 0.3 : d;
      if (eff < nd) { nd = eff; near = { p, d, mag }; }
    }
    if (near && near.d < (near.mag ? 30 : 5)) {
      tmp.subVectors(near.p.mesh.position, c.mesh.position).normalize().multiplyScalar(near.mag ? 55 : 18);
      c.mesh.position.addScaledVector(tmp, dt);
    }
    if (near && near.d < 2.0) {
      team.coins += 1;
      addScore(near.p, 10);
      SFX.coin();
      scene.remove(c.mesh); coins.splice(i, 1);
    } else if (c.life <= 0 || c.mesh.position.z > FIELD.bottom + 2) { scene.remove(c.mesh); coins.splice(i, 1); }
  }
  const lead = aliveHumans()[0] || act[0];
  for (let i = pickups.length - 1; i >= 0; i--) {
    const u = pickups[i];
    u.life -= dt; u.t += dt;
    const core = u.mesh.getObjectByName("core");
    if (core) { core.rotation.y += dt * 1.6; core.rotation.x = Math.sin(u.t * 1.1) * 0.35; }
    const ring = u.mesh.getObjectByName("ring");
    if (ring) ring.rotation.x = Math.PI / 2 + Math.sin(u.t * 1.6) * 0.5;
    const halo = u.mesh.getObjectByName("halo");
    if (halo) halo.material.opacity = (0.42 + Math.sin(u.t * 2.0) * 0.12) * Math.min(1, u.life / 2.5);
    // v6：道具向玩家行缓慢下落（约 6.5 单位/秒），横向轻微向玩家靠拢，接近后磁吸
    u.dz += 6.5 * dt;
    u.mesh.position.z = scrollZ + u.dz;
    if (lead) u.mesh.position.x = lerp(u.mesh.position.x, clamp(lead.mesh.position.x * 0.4 + u.mesh.position.x * 0.6, -XBOUND, XBOUND), 1 - Math.exp(-0.3 * dt));
    u.mesh.position.y = PY + 0.3 + Math.sin(u.t * 2.2) * 0.25;
    if (u.life < 2.5) { const k = Math.max(0, u.life / 2.5); u.mesh.scale.setScalar(1.6 * (0.6 + 0.4 * k)); }
    let taker = null;
    for (const p of act) {
      if (!p.human && !u.aiWant && aliveHumans().length) continue;
      const pp = p.mesh.position;
      const dx = u.mesh.position.x - pp.x, dzz = u.mesh.position.z - pp.z;
      const dxy = Math.abs(dx);
      const magR = (p.timers.magnet || 0) > 0 ? 28 : 9;
      if (Math.hypot(dxy, dzz) < magR) {
        // 近距离磁吸
        const k = 1 - Math.exp(-((p.timers.magnet || 0) > 0 ? 4 : 3) * dt);
        u.mesh.position.x += (pp.x - u.mesh.position.x) * k;
        u.dz += (pp.z - u.mesh.position.z) * k;
      }
      if (dxy < 3.0 && Math.abs(dzz) < 3.2) { taker = p; break; }
    }
    if (taker) {
      grantPickup(taker, u.type);
      stats.pickTaken++;
      fx.explode(u.mesh.position, { color: PICKUP_STYLE[u.type]?.color || 0xffffff, count: 20, speed: 9, size: 0.16, debris: false });
      fx.ring?.(u.mesh.position, PICKUP_STYLE[u.type]?.color || 0xffffff);
      scene.remove(u.mesh); pickups.splice(i, 1);
    } else if (u.life <= 0 || u.dz > FIELD.bottom + 2) { scene.remove(u.mesh); pickups.splice(i, 1); stats.pickLost++; }
  }
}

function updateProgress(dt) {
  if (state !== "play") return;
  supplyT -= dt;
  const prog = clamp(distance / Math.max(1, levelLen()), 0, 1);
  rampK = 1 + 0.15 * prog + (boss ? 0.1 : 0);
  if (miniBoss) {
    if (miniBoss.dead || !enemies.includes(miniBoss)) { miniBoss = null; if (!boss) $("bossWrap").classList.remove("show", "mini"); }
    else if (!boss) $("bossHp").style.transform = `scaleX(${clamp(miniBoss.hp / miniBoss.maxHp, 0, 1)})`;
  }
  if (supplyT <= 0) {
    supplyT = D.supply * rand(0.85, 1.1);
    const side = Math.random() < 0.5 ? -1 : 1;
    const e = spawnEnemy("supply", side * XBOUND * 0.5, PY, FIELD.top - 6, { ai: "glide", vz: 6.5, amp: 3.2 });
    if (e) stats.supply++;
    if (e) showToast("补给运输机出现 · 击落可获得补给箱！", 0xffc23a, "补");
  }
  if (boss) return;
  distance += forward * dt;
  while (waveIndex < waveList.length && distance >= waveList[waveIndex].at) {
    launchWave(waveList[waveIndex]);
    waveIndex++;
  }
  if (distance >= levelLen() && !boss) spawnBoss();
}

function updateMenu(dt) {
  bgZ -= 20 * dt;
  const list = pilots.filter((p) => p.enabled);
  for (const p of list) {
    const off = FORMATION[p.id]() * 0.9;
    p.mesh.position.set(Math.sin(time * 0.25) * 7 + off, PY, scrollZ + (p.zOff || 0));
    p.mesh.rotation.z = -Math.cos(time * 0.25) * 0.25;
    p.mesh.rotation.x = 0;
    p.mesh.visible = true;
  }
}

function updateAnchor() {
  const hs = aliveHumans();
  const list = hs.length ? hs : activePilots();
  if (!list.length) { anchor.z = scrollZ; return; }
  let x = 0, y = 0;
  for (const p of list) { x += p.mesh.position.x; y += p.mesh.position.y; }
  anchor.set(x / list.length, y / list.length, scrollZ);
}

function updateCamera(dt) {
  // v6：固定俯视镜头（约 72° 下俯，无跟随、无滚转），屏幕上方 = 飞行方向
  camera.position.set(0, PY + FIELD.H, FIELD.camZ);
  camera.rotation.set(-THREE.MathUtils.degToRad(CAM_PITCH_DEG), 0, 0);
  fx.cameraOffset(camera);
}

/* ---------------- 电影级后期参数（太阳屏幕坐标 / 热浪） ---------------- */
const _sun = new THREE.Vector3();
const _fwd = new THREE.Vector3();
function updatePost(dt) {
  if (!cinePass) return;
  const u = cinePass.uniforms;
  u.uTime.value += dt;
  let vis = 0;
  if (world.hasSun && world.skyMat) {
    const dir = world.skyMat.uniforms.uSunDir.value;
    camera.getWorldDirection(_fwd);
    if (_fwd.dot(dir) > 0.05) {
      _sun.copy(camera.position).addScaledVector(dir, 800).project(camera);
      const sx = _sun.x * 0.5 + 0.5, sy = _sun.y * 0.5 + 0.5;
      const edge = Math.min(sx + 0.25, 1.25 - sx, sy + 0.25, 1.25 - sy);
      vis = clamp(edge * 3, 0, 1) * (LEVELS[level - 1].sunVis || 0);
      u.uSun.value.set(sx, sy, vis);
      u.uSunColor.value.copy(world.skyMat.uniforms.uSunColor.value);
    }
  }
  u.uSun.value.z = vis;
  let n = 0;
  if (state !== "menu" || true) {
    for (const p of pilots) {
      if (!p.enabled || !p.mesh.visible || n >= 8) continue;
      for (const ex of (p.model?.userData.exhaust || [])) {
        if (n >= 8) break;
        tmp.set(ex[0], ex[1], ex[2] + 1.2);
        p.model.localToWorld(tmp);
        tmp.project(camera);
        const d = camera.position.distanceTo(p.mesh.position);
        u.uHaze.value[n].set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, clamp(0.36 / d, 0.008, 0.025), quality === "ultra" ? 0.5 : 0.35);
        n++;
      }
    }
  }
  u.uHazeCount.value = n;
}

/* v6：把所有战斗单位压到同一个水平面上 → 碰撞全部是平面 2D 判定 */
function flattenPlane() {
  for (const e of enemies) { e.mesh.position.y = PY; if (e.vel) e.vel.y = 0; }
  for (const b of bullets) { b.mesh.position.y = PY; b.vel.y = 0; }
  for (const b of ebullets) { b.mesh.position.y = PY; b.vel.y = 0; }
  for (const m of missiles) { m.mesh.position.y = PY; m.vel.y = 0; }
  for (const c of coins) { c.mesh.position.y = PY; c.vel.y = 0; }
  for (const h of holes) h.mesh.position.y = PY;
  if (boss) boss.mesh.position.y = PY;
  for (const p of pilots) if (p.enabled && p.state === "alive" && state !== "menu") p.mesh.position.y = PY;
}

/* ---------------- main tick ---------------- */
let hudT = 0;
function tick(dt) {
  time += dt;
  pollPads();
  const wdt = (state === "play" && slowT > 0) ? dt * 0.34 : dt;
  if (state === "play") {
    if (slowT > 0) slowT = Math.max(0, slowT - dt);
    for (const p of pilots) {
      if (!p.enabled) continue;
      if (p.invuln > 0) p.invuln -= dt;
      for (const k in p.timers) if (p.timers[k] > 0) p.timers[k] = Math.max(0, p.timers[k] - dt);
      if (p.state === "ko") { p.respawnT -= dt; if (p.respawnT <= 0) respawnAI(p); }
    }
  }

  if (state === "menu") {
    updateMenu(dt);
    anchor.set(P.p1.mesh.position.x, P.p1.mesh.position.y, scrollZ);
  } else if (state === "intro" || state === "play") {
    bgZ -= forward * (state === "play" ? wdt : dt); // 只卷动背景
    if (state === "intro") {
      introT -= dt;
      if (introT <= 0) { $("levelIntro").classList.add("hidden"); state = "play"; }
    }
    for (const p of pilots) {
      if (!p.enabled || p.state !== "alive") continue;
      if (p.human) steerHuman(p, dt); else steerAI(p, dt);
    }
    updateAnchor();
    if (state === "play") {
      for (const p of pilots) if (p.enabled) updateWeapons(p, dt, wdt);
      updateProgress(wdt);
    }
  }
  for (const p of pilots) if (p.enabled) animatePilot(p, dt);

  if (state === "play" || state === "intro" || state === "menu") {
    updateBullets(state === "play" ? wdt : dt);
    updateTeles(dt);
    if (state === "play") {
      updateLater(wdt);
      updateEnemies(wdt);
      updateBoss(wdt);
      updateLoot(dt);
      updateHoles(wdt);
    }
    flattenPlane();
    syncWorldRoot();
    world.update(wdt, bgZ, 0, worldCam);
    fx.update(dt);
  }
  hudT -= dt;
  if (state === "play" && hudT <= 0) { updateHud(); hudT = 0.12; }
  { const nowMs = performance.now(); if (nowMs - musicT >= 250) { musicT = nowMs; syncMusic(); } }   // 按真实时间同步音乐（低帧率时也及时切换）
  updateCamera(dt);
  updatePost(dt);
}

let musicT = 0;
let last = performance.now();
let frames = 0, fpsT = 0, fps = 60, dtS = 1 / 60;
const PERF = { n: 0, tick: 0, render: 0, frame: 0, calls: 0, tris: 0, lastNow: 0, max: 0, tickMax: 0 };
function perfReport(reset = true) {
  const n = Math.max(1, PERF.n);
  const r = { frames: PERF.n, tickMs: +(PERF.tick / n).toFixed(2), renderMs: +(PERF.render / n).toFixed(2), frameMs: +(PERF.frame / n).toFixed(2),
    calls: Math.round(PERF.calls / n), tris: Math.round(PERF.tris / n), programs: renderer.info.programs?.length || 0, maxFrameMs: Math.round(PERF.max || 0), maxCpuMs: +(PERF.tickMax || 0).toFixed(1),
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, sceneObjects: 0 };
  scene.traverse(() => r.sceneObjects++);
  if (reset) Object.assign(PERF, { n: 0, tick: 0, render: 0, frame: 0, calls: 0, tris: 0, max: 0, tickMax: 0 });
  return r;
}
/* v5：固定步长模拟（60Hz）+ 渲染插值。rAF 间隔先钳制再累积；每帧最多补 4 步，避免卡顿后“死亡螺旋”。 */
const STEP = 1 / 60;
let acc = 0, fpsBoxT = 0;
const INTERP = new WeakMap();
const _iq = new THREE.Quaternion();
let interpList = [];
function snapPrev() {
  interpList = scene.children.slice();
  interpList.push(camera);
  for (const o of interpList) {
    let r = INTERP.get(o);
    if (!r) { r = { p: new THREE.Vector3(), q: new THREE.Quaternion(), c: new THREE.Vector3(), cq: new THREE.Quaternion(), ok: false }; INTERP.set(o, r); }
    r.p.copy(o.position); r.q.copy(o.quaternion); r.ok = true;
  }
}
function applyInterp(alpha) {
  for (const o of interpList) {
    const r = INTERP.get(o);
    if (!r || !r.ok || o.parent !== scene && o !== camera) continue;
    r.c.copy(o.position); r.cq.copy(o.quaternion);
    // 瞬移（重生 / 回收）不插值
    if (r.p.distanceToSquared(r.c) > 400) { r.ok = false; continue; }
    o.position.lerpVectors(r.p, r.c, alpha);
    o.quaternion.slerpQuaternions(r.q, r.cq, alpha);
  }
}
function restoreInterp() {
  for (const o of interpList) {
    const r = INTERP.get(o);
    if (!r || !r.ok) continue;
    o.position.copy(r.c); o.quaternion.copy(r.cq);
  }
}
function loop(now) {
  requestAnimationFrame(loop);
  let raw = (now - last) / 1000;
  last = now;
  if (raw < 0) raw = 0;
  updateDynRes(raw);
  const dt = Math.min(raw, 0.1);
  frames++; fpsT += raw;
  if (fpsT > 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  try {
    renderer.info.reset();
    const t0 = performance.now();
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 4) { snapPrev(); tick(STEP); acc -= STEP; steps++; }
    if (steps === 4) acc = Math.min(acc, STEP);
    const alpha = steps ? clamp(acc / STEP, 0, 1) : 1;
    if (steps) applyInterp(alpha);
    drawBullets(steps ? alpha : 1);
    updateDmgNumbers(dt);
    const t1 = performance.now();
    if (composer && quality !== "low") composer.render();
    else renderer.render(scene, camera);
    const t2 = performance.now();
    if (steps) restoreInterp();
    updateHangar(dt);
    PERF.n++; PERF.tick += t1 - t0; PERF.render += t2 - t1; const fi = now - (PERF.lastNow || now); PERF.frame += fi; if (fi > PERF.max) PERF.max = fi; PERF.lastNow = now; PERF.tickMax = Math.max(PERF.tickMax || 0, t1 - t0);
    PERF.calls += renderer.info.render.calls; PERF.tris += renderer.info.render.triangles;
    if (settings.fps === "on" && (fpsBoxT -= raw) <= 0) {
      fpsBoxT = 0.5;
      $("fpsBox").textContent = `${fps.toFixed(0)} FPS · ${(1000 / Math.max(1, fps)).toFixed(1)} ms · ${quality} ×${currentDpr().toFixed(2)} · ${renderer.info.render.calls} calls`;
    }
  } catch (err) {
    console.error(err);
  }
}

/* ---------------- ui bindings ---------------- */
function syncModeUi() {
  document.querySelectorAll("#modeSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.m === mode.players));
  document.querySelectorAll("#aiSeg button").forEach((b) => b.classList.toggle("on", +b.dataset.ai === mode.ai));
  const names = [];
  names.push(mode.players === 2 ? "双人合作" : "单人作战");
  if (mode.ai) names.push(`AI 队友 ×${mode.ai}（${["", "青鸾", "青鸾 · 紫电"][mode.ai]}）`);
  $("modeHint").textContent = names.join(" · ");
  const cn = (id) => AIRCRAFT_BY_ID[craftIdOf(id)].name;
  const parts = [`P1 ${cn("p1")}`];
  if (mode.players === 2) parts.push(`P2 ${cn("p2")}`);
  if (mode.ai >= 1) parts.push(`青鸾 ${cn("ai1")}`);
  if (mode.ai >= 2) parts.push(`紫电 ${cn("ai2")}`);
  if ($("craftHint")) $("craftHint").textContent = "出战机体：" + parts.join(" · ");
  $("help1").style.display = mode.players === 2 ? "none" : "";
  $("help2").style.display = mode.players === 2 ? "" : "none";
}
$("btnStart").addEventListener("click", () => startGame(1));
$("btnResume").addEventListener("click", () => { SFX.ui(); togglePause(); });
$("btnToMenu").addEventListener("click", () => { SFX.ui(); backToMenu(); });
$("btnAgain").addEventListener("click", () => startGame(1));
$("btnOverMenu").addEventListener("click", () => { SFX.ui(); backToMenu(); });
$("btnNextLevel").addEventListener("click", () => { SFX.ui(); proceedNextLevel(); });
$("btnPause").addEventListener("click", () => togglePause());
$("btnBomb").addEventListener("click", (e) => { e.stopPropagation(); useBomb(P.p1); });
$("btnUlt").addEventListener("click", (e) => { e.stopPropagation(); useUlt(P.p1); });
$("qualitySeg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  SFX.ui();
  applyQuality(b.dataset.q);
});
function syncDiffUi() {
  D = DIFFS[mode.diff] || DIFFS.normal;
  document.querySelectorAll("#diffSeg button").forEach((b) => b.classList.toggle("on", b.dataset.d === mode.diff));
  $("diffHint").innerHTML = `<span style="color:${D.color}">${D.name}</span> · ${D.desc}`;
}
$("diffSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  SFX.ui(); mode.diff = b.dataset.d; saveMode(); syncDiffUi(); for (const p of pilots) resetPilot(p);
});
function renderLevelSel() {
  const un = loadUnlock(), cl = loadClears();
  const grid = $("levelGrid");
  grid.innerHTML = "";
  LEVELS.forEach((L, i) => {
    const n = i + 1, locked = n > un;
    const b = document.createElement("button");
    b.type = "button";
    b.className = (locked ? "locked" : "") + (cl[n] ? " done" : "");
    b.innerHTML = `<b>第 ${n} 关 · ${L.name}</b><small>${locked ? "🔒 通关上一关后解锁" : L.subtitle + " · 首领：" + L.bossName}</small>` + (cl[n] ? `<br><small>最高通关难度：${DIFFS[DIFF_IDS[cl[n] - 1]].name}</small>` : "");
    b.onclick = () => { if (locked) { showToast("尚未解锁", 0xff8866); return; } startGame(n); };
    grid.appendChild(b);
  });
  $("levelSelHint").textContent = `已解锁 ${un}/${LEVELS.length} 关 · 当前难度：${D.name} · 中途开始会发放相应的基础装备`;
}
$("btnLevels").addEventListener("click", () => { SFX.ui(); renderLevelSel(); $("levelSel").classList.remove("hidden"); });
$("btnLevelsBack").addEventListener("click", () => { SFX.ui(); $("levelSel").classList.add("hidden"); });
for (const id of ["musicVol", "musicVol2"]) $(id).addEventListener("input", (e) => { settings.music = +e.target.value / 100; if (settings.mute && settings.music > 0) settings.mute = false; saveSettings(); applySettings(); });
$("sfxVol").addEventListener("input", (e) => { settings.sfx = +e.target.value / 100; saveSettings(); applySettings(); });
$("sfxVol").addEventListener("change", () => SFX.ui());
for (const id of ["btnMute", "btnMute2"]) $(id).addEventListener("click", () => { settings.mute = !settings.mute; saveSettings(); applySettings(); });
$("modeSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  SFX.ui(); mode.players = +b.dataset.m; saveMode(); syncModeUi(); configurePilots(); placePilots(scrollZ);
});
$("aiSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  SFX.ui(); mode.ai = +b.dataset.ai; saveMode(); syncModeUi(); configurePilots(); placePilots(scrollZ);
});

/* ---------------- 机库（战机选择 + 3D 旋转预览） ---------------- */
const hangar = { open: false, who: "p1", sel: "falcon", r: null, scene: null, cam: null, model: null, env: null, thumbs: {}, rot: 0 };
function hangarInit() {
  if (hangar.r) return true;
  try {
    const canvas = $("hangarCanvas");
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.18;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const sc = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    hangar.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    sc.add(new THREE.HemisphereLight(0xcfe8ff, 0x1a1420, 0.9));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4); key.position.set(4, 6, 5); sc.add(key);
    const rim = new THREE.DirectionalLight(0x5ce1ff, 1.4); rim.position.set(-5, 2, -6); sc.add(rim);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.45, 0.12, 64), new THREE.MeshStandardMaterial({ color: 0x0c1626, metalness: 0.8, roughness: 0.35, envMap: hangar.env }));
    pad.position.y = -1.3; sc.add(pad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.36, 0.03, 6, 96), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, transparent: true, opacity: 0.6 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -1.22; sc.add(ring);
    const cam = new THREE.PerspectiveCamera(32, 1.6, 0.1, 100);
    cam.position.set(0, 3.2, 8.6); cam.lookAt(0, -0.35, 0);
    Object.assign(hangar, { r, scene: sc, cam });
    return true;
  } catch (err) { console.warn("hangar preview disabled", err); return false; }
}
function hangarModel(id, who) {
  const m = compactModel(buildAircraft(id, who, { lights: false }));
  m.traverse((o) => { if (o.isMesh && o.material && (o.material.isMeshStandardMaterial)) { o.material.envMap = hangar.env; o.material.envMapIntensity = 0.8; } });
  m.scale.multiplyScalar(1.15);
  return m;
}
function hangarSize() {
  const c = $("hangarCanvas"); const w = c.clientWidth || 520, h = c.clientHeight || 300;
  hangar.r.setSize(w, h, false); hangar.cam.aspect = w / h; hangar.cam.updateProjectionMatrix();
}
function makeThumbs() {
  if (hangar.thumbs[hangar.who + ":done"]) return;
  hangar.r.setSize(240, 180, false); hangar.cam.aspect = 240 / 180; hangar.cam.updateProjectionMatrix();
  for (const a of AIRCRAFT) {
    const m = hangarModel(a.id, hangar.who);
    m.rotation.y = 2.4;
    hangar.scene.add(m);
    hangar.r.render(hangar.scene, hangar.cam);
    hangar.thumbs[hangar.who + a.id] = hangar.r.domElement.toDataURL("image/jpeg", 0.85);
    hangar.scene.remove(m);
  }
  hangar.thumbs[hangar.who + ":done"] = true;
}
const statPct = { speed: (v) => (v - 0.75) / 0.5, power: (v) => (v - 0.8) / 0.5, armor: (v) => (v + 0.6) / 2.6, rate: (v) => (v - 0.85) / 0.35 };
function renderHangarUi() {
  const a = AIRCRAFT_BY_ID[hangar.sel];
  $("hvName").innerHTML = `${a.name}<small>${a.en}</small>`;
  $("hiRole").textContent = `${hangar.who.toUpperCase()} · ${a.role}`;
  $("hiDesc").textContent = a.desc;
  const rows = [["机动", "speed", a.speed.toFixed(2)], ["火力", "power", a.power.toFixed(2)], ["装甲", "armor", `${a.armor} 层`], ["射速", "rate", a.rate.toFixed(2)]];
  $("hiStats").innerHTML = rows.map(([n, k, v]) => `<div class="stat-row"><span>${n}</span><div class="bar"><i style="width:${Math.round(clamp(statPct[k](a[k]), 0.08, 1) * 100)}%"></i></div><b>${v}</b></div>`).join("");
  const other = hangar.who === "p1" ? craft.p2 : craft.p1;
  $("craftGrid").innerHTML = AIRCRAFT.map((c) => `<button type="button" class="craft-card${c.id === hangar.sel ? " on" : ""}" data-id="${c.id}"><img alt="${c.name}" src="${hangar.thumbs[hangar.who + c.id] || ""}"/><b>${c.name}</b><span>${c.role}</span><div class="tag">${mode.players === 2 && c.id === other ? (hangar.who === "p1" ? "P2 已选" : "P1 已选") : ""}</div></button>`).join("");
  document.querySelectorAll("#hangarWho button").forEach((b) => { b.classList.toggle("on", b.dataset.who === hangar.who); b.style.display = b.dataset.who === "p2" && mode.players !== 2 ? "none" : ""; });
  if (hangar.model) hangar.scene.remove(hangar.model);
  hangar.model = hangarModel(hangar.sel, hangar.who);
  hangar.model.rotation.y = hangar.rot;
  hangar.scene.add(hangar.model);
  hangarSize();
}
function openHangar(who = "p1") {
  $("hangar").classList.remove("hidden");
  $("menu").classList.add("hidden");
  hangar.open = true;
  hangar.who = who === "p2" && mode.players === 2 ? "p2" : "p1";
  hangar.sel = craft[hangar.who];
  if (!hangarInit()) { $("hvName").textContent = AIRCRAFT_BY_ID[hangar.sel].name; }
  else { makeThumbs(); renderHangarUi(); }
}
function closeHangar() {
  hangar.open = false;
  $("hangar").classList.add("hidden");
  $("menu").classList.remove("hidden");
  configurePilots();
  placePilots(scrollZ);
  syncModeUi();
}
function updateHangar(dt) {
  if (!hangar.open || !hangar.r || !hangar.model) return;
  hangar.rot += dt * 0.5;
  hangar.model.rotation.y = hangar.rot;
  hangar.model.position.y = Math.sin(time * 1.2) * 0.12;
  hangar.model.rotation.z = Math.sin(time * 0.8) * 0.06;
  animateControls(hangar.model, Math.sin(time * 1.1) * 0.5, Math.sin(time * 0.7) * 0.25);
  hangar.r.render(hangar.scene, hangar.cam);
}
$("btnHangar").addEventListener("click", () => { SFX.ui(); openHangar("p1"); });
$("btnHangarOk").addEventListener("click", () => { SFX.ui(); closeHangar(); });
$("hangarWho").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  SFX.ui(); hangar.who = b.dataset.who; hangar.sel = craft[hangar.who]; makeThumbs(); renderHangarUi();
});
$("craftGrid").addEventListener("click", (e) => {
  const b = e.target.closest(".craft-card"); if (!b) return;
  SFX.ui(); hangar.sel = b.dataset.id; craft[hangar.who] = hangar.sel; saveCraft(); renderHangarUi();
});
$("shakeSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; SFX.ui(); settings.shake = b.dataset.v; saveSettings(); applySettings(); });
$("flashSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; SFX.ui(); settings.flash = b.dataset.v; saveSettings(); applySettings(); });
$("dmgSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; SFX.ui(); settings.dmg = b.dataset.v; saveSettings(); applySettings(); });
$("fpsSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; SFX.ui(); settings.fps = b.dataset.v; saveSettings(); applySettings(); });

/* ---------------- showcase (截图 / 演示) ---------------- */
function showcase(lv, opt = {}) {
  for (const id of ["menu", "gameover", "pause", "shop", "levelIntro"]) $(id).classList.add("hidden");
  if (opt.players) mode.players = opt.players;
  if (opt.ai != null) mode.ai = opt.ai;
  if (opt.craft) { Object.assign(craft, opt.craft); }
  configurePilots();
  document.body.classList.toggle("coop", mode.players === 2);
  if (state === "menu" || state === "gameover" || opt.reset) {
    resetRun();
    team.score = 1800 * lv; team.coins = 60;
    for (const p of pilots) {
      p.spread = 1; p.laser = lv > 2 ? 1 : 0; p.missile = lv > 3 ? 1 : 0; p.wingCount = lv > 1 && p.human ? 1 : 0;
      p.shield = 0; p.power = Math.min(5, 1 + lv); p.ult = 70; p.score = 500 * lv;
    }
  }
  beginLevel(lv, { z: 0 });
  $("hud").classList.add("show");
  state = "play";
  for (const p of pilots) { p.invuln = 0; }
  distance = levelLen(lv) * 0.55;
  // v7：通用展示——放出本关前几波（不含小首领），可选直接召唤首领 / 小首领
  const ws = wavesOf(lv).filter((w) => w.form !== "mini");
  for (const w of ws.slice(0, opt.waves ?? 3)) launchWave(w);
  if (opt.mini) { const m = wavesOf(lv).find((w) => w.form === "mini"); if (m) spawnMini(m); }
  if (opt.boss) spawnBoss();
  if (opt.powers) {
    for (const [id, list] of Object.entries(opt.powers)) for (const t of list) if (P[id]?.enabled) grantPickup(P[id], t);
  }
  if (opt.pickups) {
    opt.pickups.forEach((t, i) => {
      const n = opt.pickups.length;
      const u = spawnPickup(t, new THREE.Vector3((i - (n - 1) / 2) * 3.3, PY, scrollZ - 18 - (i % 3) * 3)); u.aiWant = false;
    });
  }
  updateHud();
}

/* ---------- v5 预热：加载时编译所有着色器、上传所有纹理/几何，消除“第一次出现”时的卡顿 ---------- */
function levelEnemyTypes(lv) {
  const set = new Map();
  for (const w of wavesOf(lv)) if (w.type) set.set(w.type + "|" + JSON.stringify(w.pal || {}), [w.type, w.pal]);
  set.set("supply|{}", ["supply", null]);
  return [...set.values()];
}
function prewarm(lv = level) {
  const t0 = performance.now();
  const holder = new THREE.Group();
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  holder.position.copy(camera.position).addScaledVector(fwd, 40);
  let i = 0;
  const put = (o) => { o.position.set(((i % 8) - 3.5) * 4, Math.floor(i / 8) * 3 - 3, 0); holder.add(o); i++; };
  for (const [type, pal] of levelEnemyTypes(lv)) { try { put(cloneModel(enemyTemplate(type, pal))); } catch (err) { console.warn("prewarm enemy", type, err); } }
  for (const t of PICKUP_TYPES) put(cloneModel(pickupTemplate(t)));
  put(createMissile()); put(createPlasma(0x8a7dff));
  const hole = createBlackHole(); hole.scale.setScalar(0.2); put(hole);
  for (const pc of world.prebuiltPieces()) { pc.visible = true; holder.add(pc); }
  scene.add(holder);
  // 让各类特效批次都有实例，确保其着色器/缓冲在此刻上传
  fx.explode(holder.position, { count: 8, big: true, cam: camera });
  fx.bolt(holder.position, holder.position.clone().add(new THREE.Vector3(5, 2, 0)));
  fx.hit(holder.position, 0xffffff, 4);
  fx.update(1 / 120); // 填充批次缓冲
  try {
    renderer.compile(scene, camera);
    drawBullets(1);
    renderer.render(scene, camera);
    if (composer && quality !== "low") composer.render();
  } catch (err) { console.warn("prewarm", err); }
  scene.remove(holder);
  for (const pc of world.prebuiltPieces()) holder.remove(pc);
  fx.clear(); // 预热用的爆炸不能留到正式画面里
  const ms = performance.now() - t0;
  PERF.prewarmMs = Math.round(ms);
  return ms;
}
/* 首次运行的快速基准测试（约 1 秒，只在“自动”画质且未测过时执行） */
function benchmark() {
  return new Promise((resolve) => {
    if (qPref !== "auto" || loadBench() || AUTOMATION) { resolve(null); return; }
    const prev = quality;
    quality = "high"; resize(); rebuildComposer();
    const ts = [];
    let lastT = 0, n = 0;
    const step = (t) => {
      if (lastT) ts.push(t - lastT);
      lastT = t;
      tick(STEP);
      if (composer) composer.render(); else renderer.render(scene, camera);
      if (++n < 50) requestAnimationFrame(step);
      else {
        ts.sort((a, b) => a - b);
        const med = ts[ts.length >> 1] || 16.7;
        const tier = med <= 18.5 ? "high" : med <= 26 ? "medium" : "low";
        try { localStorage.setItem(STORAGE_BENCH, tier); } catch { /* ignore */ }
        quality = prev;
        PERF.benchMs = +med.toFixed(1);
        resolve(tier);
      }
    };
    requestAnimationFrame(step);
  });
}
async function boot() {
  const ld = (k, msg) => { $("ldFill").style.width = Math.round(k * 100) + "%"; if (msg) $("ldMsg").textContent = msg; return new Promise((r) => requestAnimationFrame(() => r())); };
  await ld(0.1, "正在生成场景…");
  applySettings();
  configurePilots();
  applyQuality(qPref);
  placePilots(0);
  syncModeUi();
  syncDiffUi();
  $("bestVal").textContent = best.toLocaleString();
  updateHud();
  await ld(0.45, "正在测试性能，自动选择画质…");
  const tier = await benchmark();
  if (tier) { applyQuality("auto"); placePilots(0); }
  await ld(0.75, "正在预热着色器与特效…");
  prewarm(1);
  await ld(1, "完成");
  booted = true;
  $("loading").classList.add("done");
  setTimeout(() => $("loading").remove(), 600);
  last = performance.now();
  requestAnimationFrame(loop);
}

boot();

window.__FEIJI = {
  start: startGame,
  setLevel: (n) => showcase(clamp(n | 0, 1, LEVELS.length)),
  startAt: (n) => startGame(n),
  setDiff: (d) => { if (DIFFS[d]) { mode.diff = d; saveMode(); syncDiffUi(); for (const p of pilots) resetPilot(p); } },
  get diff() { return mode.diff; },
  diffs: DIFFS,
  levels: LEVELS,
  get distance() { return distance; },
  get levelLen() { return levelLen(); },
  get boss() { return boss; },
  get miniBoss() { return miniBoss; },
  get ebullets() { return ebullets; },
  music: () => Music.status(),
  musicTracks: Object.keys(TRACKS),
  renderMusic: (id, sec) => Music.renderOffline(id, sec),
  setBot: (fn) => { botFn = fn; },
  unlock: { get: loadUnlock, set: saveUnlock, clears: loadClears },
  waves: (lv) => wavesOf(lv),
  skipToBoss: () => { distance = levelLen(); },
  /** 测试用：不渲染、直接推进游戏逻辑 sec 秒（用于难度机器人测试） */
  sim: (sec) => { const n = Math.round(sec / STEP); for (let i = 0; i < n; i++) { tick(STEP); if (state !== "play" && state !== "intro") break; } return { state, time, level }; },
  showcase,
  setQuality: applyQuality,
  setMode: (players, ai) => { mode.players = players; mode.ai = ai; saveMode(); syncModeUi(); configurePilots(); },
  get state() { return state; },
  get level() { return level; },
  get introT() { return introT; },
  stats,
  get time() { return time; },
  get score() { return team.score; },
  get fps() { return fps; },
  get quality() { return quality; },
  get pilots() { return pilots; },
  get enemies() { return enemies; },
  get pickups() { return pickups; },
  grant: (id, t) => grantPickup(P[id], t),
  spawnPickup: (t, x = 0, y = 4, dz = -20) => spawnPickup(t, new THREE.Vector3(x, y, scrollZ + dz)),
  useUlt: (id = "p1") => useUlt(P[id]),
  useBomb: (id = "p1") => useBomb(P[id]),
  pause: () => { if (state === "play") togglePause(); },
  spawnBoss,
  pickupTypes: PICKUP_TYPES,
  enemyTypes: ENEMY_TYPES,
  aircraft: AIRCRAFT.map((a) => a.id),
  spawnEnemy: (t, x = 0, y = PY, dz = -30, ai = "hold") => spawnEnemy(t, x, y, scrollZ + dz, { ai, hold: 30, vz: 8, holdZ: Math.max(scrollZ + dz, FIELD.top + 8) }),
  field: FIELD, PY, get xbound() { return XBOUND; }, get bgZ() { return bgZ; },
  setCraft: (who, id) => { craft[who] = id; saveCraft(); configurePilots(); syncModeUi(); },
  openHangar, closeHangar,
  settings, setSetting: (k, v) => { settings[k] = v; saveSettings(); applySettings(); },
  get hangarOpen() { return hangar.open; },
  scene, camera, world, fx,
  perf: perfReport, renderer, prewarm, get perfInfo() { return { prewarmMs: PERF.prewarmMs, benchMs: PERF.benchMs, dpr: currentDpr(), quality, qPref }; }, setDynRes: (on) => { dyn.on = on; if (!on) { dyn.scale = 1; resize(); } },
  get ready() { return booted; }
};
