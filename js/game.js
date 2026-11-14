import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SFX } from "./audio.js";
import { FX } from "./fx.js";
import { World, LEVELS } from "./world.js";
import {
  createPlayerJet, createWingman, createScout, createFighter, createGunship,
  createDrone, createSaucer, createTurret,
  createBossSkyCarrier, createBossLeviathan, createBossVolcano,
  createBossDreadnought, createBossCore,
  createPickup, createCoin, createBullet, createMissile,
  createLaserBeam, createShieldMesh, PICKUP_STYLE
} from "./models.js";

const STORAGE_BEST = "feiji-dazhan-best";
const STORAGE_Q = "feiji-dazhan-quality";
const XBOUND = 16;
const YMIN = -3.5, YMAX = 13;
const PICKUP_TYPES = ["spread", "laser", "missile", "shield", "wingman", "bomb", "life", "slow", "magnet"];

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (a) => a[(Math.random() * a.length) | 0];

function loadBest() {
  try { return parseInt(localStorage.getItem(STORAGE_BEST) || "0", 10) || 0; } catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem(STORAGE_BEST, String(v)); } catch { /* ignore */ }
}
function loadQ() {
  try { return localStorage.getItem(STORAGE_Q) || "high"; } catch { return "high"; }
}
function saveQ(q) {
  try { localStorage.setItem(STORAGE_Q, q); } catch { /* ignore */ }
}

const wrap = $("canvas-wrap");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 2000);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
  alpha: false,
  stencil: false
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x02040c, 1);
wrap.appendChild(renderer.domElement);

let composer = null;
let bloomPass = null;
let quality = loadQ();
if (!["high", "medium", "low"].includes(quality)) quality = "high";

function currentDpr() {
  const d = window.devicePixelRatio || 1;
  if (quality === "high") return Math.min(d, 2.5);
  if (quality === "medium") return Math.min(d, 1.5);
  return 1;
}

function rebuildComposer() {
  if (composer) {
    composer.dispose();
    composer = null;
    bloomPass = null;
  }
  if (quality === "low") return;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const w = window.innerWidth, h = window.innerHeight;
    const str = quality === "high" ? 0.46 : 0.3;
    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), str, 0.38, 0.86);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch (err) {
    console.warn("Bloom disabled:", err);
    composer = null;
  }
}

function resize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(currentDpr());
  renderer.setSize(w, h, false);
  if (composer) {
    if (composer.setPixelRatio) composer.setPixelRatio(currentDpr());
    composer.setSize(w, h);
  }
}
window.addEventListener("resize", resize);

function applyQuality(q) {
  quality = q;
  saveQ(q);
  renderer.shadowMap.enabled = q === "high";
  renderer.antialias = q !== "low";
  resize();
  rebuildComposer();
  world?.setQuality(q);
  document.querySelectorAll("#qualitySeg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.q === q);
  });
}

const fx = new FX(scene);
const world = new World(scene);

const playerMesh = createPlayerJet();
scene.add(playerMesh);
const playerFill = new THREE.PointLight(0xfff2dc, 2.6, 28, 2);
playerFill.position.set(0, 2.2, 3.5);
playerMesh.add(playerFill);
const playerRim = new THREE.PointLight(0x88ddff, 1.4, 18, 2);
playerRim.position.set(0, 0.4, -3);
playerMesh.add(playerRim);
const laserBeam = createLaserBeam();
playerMesh.add(laserBeam);
const shieldMesh = createShieldMesh();
playerMesh.add(shieldMesh);

const wingmenMeshes = [createWingman(), createWingman()];
wingmenMeshes.forEach((w) => { w.visible = false; scene.add(w); });

const camPos = new THREE.Vector3(0, 8, 18);
const camLook = new THREE.Vector3(0, 2, -30);

let state = "menu";
let level = 1;
let distance = 0;
let best = loadBest();
let time = 0;
let introT = 0;
let boss = null;
let forward = 78;
let pointerActive = false;
const pointer = new THREE.Vector2();
const keys = new Set();
const raycaster = new THREE.Raycaster();
const playPlane = new THREE.Plane();
const hitPoint = new THREE.Vector3();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const want = new THREE.Vector3();

const bullets = [];
const ebullets = [];
const enemies = [];
const pickups = [];
const coins = [];
const missiles = [];

const player = {
  lives: 3,
  bombs: 3,
  score: 0,
  coins: 0,
  invuln: 0,
  shield: 0,
  spread: 0,
  laser: 0,
  missile: 0,
  wingmen: 0,
  magnet: 0,
  slow: 0,
  fireLv: 0,
  fireCd: 0,
  missileCd: 0,
  vx: 0, vy: 0,
  bank: 0, pitch: 0
};

const SHOP = [
  { id: "fire", name: "火力升级", desc: "射速与伤害提升", price: 100, max: 3, get: () => player.fireLv, apply: () => { player.fireLv = Math.min(3, player.fireLv + 1); } },
  { id: "spread", name: "散射", desc: "前方展开多向弹幕", price: 120, max: 2, get: () => player.spread, apply: () => { player.spread = Math.min(2, player.spread + 1); } },
  { id: "laser", name: "激光", desc: "高能穿透光束", price: 150, max: 2, get: () => player.laser, apply: () => { player.laser = Math.min(2, player.laser + 1); } },
  { id: "missile", name: "追踪导弹", desc: "自动锁定敌机", price: 150, max: 2, get: () => player.missile, apply: () => { player.missile = Math.min(2, player.missile + 1); } },
  { id: "wingman", name: "僚机", desc: "召唤护航战机", price: 200, max: 2, get: () => player.wingmen, apply: () => { player.wingmen = Math.min(2, player.wingmen + 1); } },
  { id: "bomb", name: "炸弹 +1", desc: "补充一枚全屏炸弹", price: 60, apply: () => { player.bombs += 1; } },
  { id: "shield", name: "护盾", desc: "能量护盾（3次）", price: 100, apply: () => { player.shield = 3; } },
  { id: "life", name: "加血", desc: "恢复一条生命", price: 180, apply: () => { player.lives = Math.min(5, player.lives + 1); } },
  { id: "magnet", name: "磁吸装置", desc: "开局携带磁吸 20 秒", price: 80, apply: () => { player.magnet += 20; } }
];

function resetRun() {
  player.lives = 3;
  player.bombs = 3;
  player.score = 0;
  player.coins = 0;
  player.invuln = 2;
  player.shield = 0;
  player.spread = 0;
  player.laser = 0;
  player.missile = 0;
  player.wingmen = 0;
  player.magnet = 0;
  player.slow = 0;
  player.fireLv = 0;
  player.fireCd = 0;
  player.missileCd = 0;
  player.vx = player.vy = 0;
  level = 1;
  distance = 0;
  clearEntities();
  boss = null;
}

function clearEntities() {
  for (const arr of [bullets, ebullets, enemies, pickups, coins, missiles]) {
    for (const e of arr) scene.remove(e.mesh);
    arr.length = 0;
  }
  if (boss) {
    scene.remove(boss.mesh);
    boss = null;
  }
}

function placePlayer(z = 0) {
  playerMesh.position.set(0, 4, z);
  player.vx = player.vy = 0;
  player.bank = player.pitch = 0;
  wingmenMeshes.forEach((w, i) => {
    w.position.set(i ? 3 : -3, 4, z + 3);
  });
}

function levelSpeed() {
  return 74 + level * 7;
}

/* ---------------- waves ---------------- */
function wavesOf(lv) {
  const w = [];
  const pal = [
    null,
    { scout: 0xc62828, fighter: 0x6c2bd9, gun: 0x1f8a70 },
    { scout: 0x1e88a8, fighter: 0x1565c0, gun: 0x0d7377 },
    { scout: 0xff3d00, fighter: 0xb71c1c, gun: 0x6d4c41 },
    { scout: 0xb388ff, fighter: 0x7c4dff, gun: 0x536dfe },
    { scout: 0xff4081, fighter: 0x651fff, gun: 0x00bfa5 }
  ][lv];
  const push = (at, form, type, n) => w.push({ at, form, type, n, pal });
  if (lv === 1) {
    push(140, "v", "scout", 5);
    push(320, "line", "scout", 7);
    push(500, "pair", "fighter", 2);
    push(680, "sine", "scout", 8);
    push(900, "line", "fighter", 3);
    push(1100, "gun", "gunship", 1);
    push(1280, "v", "scout", 7);
    push(1480, "mix", "mix", 6);
    push(1700, "line", "fighter", 4);
    push(1900, "gun", "gunship", 2);
    push(2150, "swarm", "scout", 12);
  } else if (lv === 2) {
    push(120, "line", "drone", 8);
    push(300, "v", "scout", 6);
    push(500, "sine", "drone", 10);
    push(700, "pair", "fighter", 3);
    push(920, "gun", "gunship", 1);
    push(1100, "line", "scout", 8);
    push(1320, "surround", "drone", 8);
    push(1500, "line", "fighter", 4);
    push(1720, "gun", "gunship", 2);
    push(1950, "mix", "mix", 8);
    push(2200, "swarm", "drone", 14);
    push(2450, "v", "fighter", 5);
  } else if (lv === 3) {
    push(100, "dive", "scout", 6);
    push(280, "line", "fighter", 3);
    push(500, "swarm", "drone", 10);
    push(720, "gun", "gunship", 2);
    push(960, "v", "scout", 9);
    push(1180, "sine", "fighter", 4);
    push(1400, "dive", "drone", 8);
    push(1600, "gun", "gunship", 2);
    push(1850, "mix", "mix", 8);
    push(2100, "swarm", "scout", 14);
    push(2350, "line", "fighter", 5);
  } else if (lv === 4) {
    push(120, "line", "saucer", 5);
    push(320, "sine", "drone", 10);
    push(540, "v", "scout", 7);
    push(760, "pair", "fighter", 3);
    push(980, "gun", "gunship", 2);
    push(1200, "surround", "saucer", 6);
    push(1450, "line", "fighter", 4);
    push(1680, "swarm", "drone", 12);
    push(1900, "gun", "gunship", 2);
    push(2150, "mix", "mix", 9);
    push(2400, "v", "saucer", 6);
    push(2650, "swarm", "saucer", 8);
  } else {
    push(80, "turret", "turret", 4);
    push(260, "line", "drone", 8);
    push(460, "pair", "fighter", 3);
    push(680, "v", "saucer", 5);
    push(900, "turret", "turret", 6);
    push(1100, "gun", "gunship", 2);
    push(1320, "swarm", "drone", 12);
    push(1540, "line", "fighter", 4);
    push(1760, "surround", "saucer", 6);
    push(1980, "mix", "mix", 10);
    push(2150, "turret", "turret", 6);
  }
  return w;
}

let waveList = [];
let waveIndex = 0;

function beginLevel(lv, { keepStats = true, z = 0 } = {}) {
  level = lv;
  distance = 0;
  waveList = wavesOf(lv);
  waveIndex = 0;
  clearEntities();
  world.build(lv, quality);
  placePlayer(z);
  forward = levelSpeed();
  player.invuln = 1.6;
  player.slow = 0;
  const expo = [1.05, 1.05, 1.08, 0.95, 0.88, 0.82][lv];
  renderer.toneMappingExposure = expo;
  $("levelTitle").textContent = `第${lv}关 · ${LEVELS[lv - 1].name}`;
  $("bossWrap").classList.remove("show");
  updateHud();
}

/* ---------------- spawn helpers ---------------- */
function makeEnemy(type, pal) {
  let mesh, hp, score, radius, fire = 0, drop = 0.08;
  const p = pal || {};
  if (type === "scout") {
    mesh = createScout(p.scout || 0xc62828); hp = 2 + level; score = 60; radius = 0.9; fire = 0;
  } else if (type === "fighter") {
    mesh = createFighter(p.fighter || 0x6c2bd9); hp = 8 + level * 2; score = 140; radius = 1.4; fire = 1.6; drop = 0.16;
  } else if (type === "gunship") {
    mesh = createGunship(p.gun || 0x1f8a70); hp = 28 + level * 6; score = 360; radius = 2.2; fire = 1.1; drop = 0.45;
  } else if (type === "drone") {
    mesh = createDrone(); hp = 2 + (level > 2 ? 1 : 0); score = 40; radius = 0.55; fire = level > 2 ? 2.2 : 0; drop = 0.06;
  } else if (type === "saucer") {
    mesh = createSaucer(); hp = 10 + level * 2; score = 180; radius = 1.3; fire = 1.4; drop = 0.2;
  } else {
    mesh = createTurret(); hp = 14 + level * 3; score = 200; radius = 0.95; fire = 1.2; drop = 0.15;
  }
  return { mesh, hp, maxHp: hp, score, radius, fire, fireCd: rand(0.3, 1.2), drop, type, t: 0, dead: false };
}

function spawnEnemy(type, x, y, z, opt = {}) {
  if (enemies.length > 36) return null;
  const e = makeEnemy(type, opt.pal);
  e.mesh.position.set(x, y, z);
  e.ai = opt.ai || "straight";
  e.amp = opt.amp || 6;
  e.phase = opt.phase || rand(0, Math.PI * 2);
  e.vel = new THREE.Vector3(opt.vx || 0, opt.vy || 0, opt.vz != null ? opt.vz : 28);
  e.hold = opt.hold || 0;
  scene.add(e.mesh);
  enemies.push(e);
  return e;
}

function launchWave(w) {
  const z = playerMesh.position.z - 190;
  const pal = w.pal;
  const n = w.n || 1;
  const type = w.type;
  const form = w.form;
  if (form === "v") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 3.3, 5 + Math.abs(k) * 1.1, z - Math.abs(k) * 5, { pal, ai: "straight" });
    }
  } else if (form === "line") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 4.0, 5, z, { pal, ai: "sine", phase: i * 0.6 });
    }
  } else if (form === "pair" || form === "gun") {
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      spawnEnemy(type, k * 7, 5 + (i % 2) * 2, z - i * 10, { pal, ai: "hold", hold: 4, vz: 8 });
    }
  } else if (form === "sine") {
    for (let i = 0; i < n; i++) {
      spawnEnemy(type, (i - (n - 1) / 2) * 2.5, 4, z - i * 6, { pal, ai: "sine", amp: 8 });
    }
  } else if (form === "swarm") {
    for (let i = 0; i < n; i++) {
      spawnEnemy(type, rand(-12, 12), rand(1, 10), z - rand(0, 40), { pal, ai: Math.random() > 0.5 ? "sine" : "straight", vz: rand(22, 40) });
    }
  } else if (form === "dive") {
    for (let i = 0; i < n; i++) {
      spawnEnemy(type, rand(-14, 14), rand(6, 12), z - i * 8, { pal, ai: "dive", vz: 10 });
    }
  } else if (form === "surround") {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      spawnEnemy(type, side * 18, rand(2, 10), z - i * 4, { pal, ai: "aim", vx: -side * 8, vz: 18 });
    }
  } else if (form === "turret") {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 15 : -15;
      spawnEnemy("turret", side, rand(-1, 8), z - i * 18, { pal, ai: "turret", vz: 0 });
    }
  } else if (form === "mix") {
    launchWave({ form: "v", type: "scout", n: 5, pal });
    launchWave({ form: "pair", type: "fighter", n: 2, pal });
  }
}

/* ---------------- projectiles ---------------- */
function firePlayer() {
  const origin = playerMesh.position;
  const ways = player.spread <= 0 ? 2 : player.spread === 1 ? 3 : 5;
  const spread = player.spread <= 0 ? 0.35 : player.spread === 1 ? 0.22 : 0.2;
  const dmg = 1 + player.fireLv * 0.6;
  if (player.spread <= 0) {
    spawnBullet(origin.x - 0.55, origin.y - 0.05, origin.z - 2, 0, 0, -210, dmg, 0x66ffff, "player");
    spawnBullet(origin.x + 0.55, origin.y - 0.05, origin.z - 2, 0, 0, -210, dmg, 0x66ffff, "player");
  } else {
    for (let i = 0; i < ways; i++) {
      const k = i - (ways - 1) / 2;
      const ang = k * spread;
      const vz = -210 * Math.cos(ang);
      const vx = -210 * Math.sin(ang);
      spawnBullet(origin.x, origin.y, origin.z - 2, vx, 0, vz, dmg, 0xffcc66, "player");
    }
  }
  if (player.wingmen > 0) {
    wingmenMeshes.forEach((w, i) => {
      if (i < player.wingmen && w.visible) {
        spawnBullet(w.position.x, w.position.y, w.position.z - 1, 0, 0, -200, dmg * 0.7, 0x88ddff, "player");
      }
    });
  }
  SFX.shoot();
}

function spawnBullet(x, y, z, vx, vy, vz, dmg, color, team, radius = 0.3) {
  const arr = team === "player" ? bullets : ebullets;
  if (arr.length > 180) {
    const old = arr.shift();
    scene.remove(old.mesh);
  }
  const mesh = createBullet(color, team === "player" ? 1 : 0.85);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  arr.push({ mesh, vel: new THREE.Vector3(vx, vy, vz), dmg, life: 2.4, radius, team });
}

function launchMissile() {
  const target = nearestEnemy();
  const mesh = createMissile();
  mesh.position.copy(playerMesh.position);
  mesh.position.z -= 1.5;
  mesh.position.y -= 0.2;
  scene.add(mesh);
  missiles.push({
    mesh, vel: new THREE.Vector3(rand(-8, 8), 4, -90),
    life: 3.5, dmg: 5 + player.missile * 2, target, radius: 0.4
  });
  SFX.missile();
}

function nearestEnemy() {
  let bestE = null, bestD = 1e9;
  const p = playerMesh.position;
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

function useBomb() {
  if (state !== "play") return;
  if (player.bombs <= 0) { showToast("炸弹不足"); return; }
  player.bombs--;
  SFX.bomb();
  fx.explode(tmp.copy(playerMesh.position).add(new THREE.Vector3(0, 0, -20)), { color: 0xffe088, count: 80, speed: 40, life: 0.9, size: 0.6, big: true });
  for (let i = 0; i < 5; i++) {
    fx.explode(new THREE.Vector3(rand(-12, 12), rand(0, 10), playerMesh.position.z - 30 - i * 25), {
      color: 0xffaa55, count: 36, speed: 28, life: 0.7, size: 0.4, big: true
    });
  }
  flashHit(0.35);
  for (const b of ebullets) { scene.remove(b.mesh); b.life = 0; }
  ebullets.length = 0;
  for (const e of enemies) {
    if (e.mesh.position.z < playerMesh.position.z && e.mesh.position.z > playerMesh.position.z - 240) {
      damageEnemy(e, 48);
    }
  }
  if (boss && !boss.dead) damageEnemy(boss, 55);
  updateHud();
}

/* ---------------- pickups ---------------- */
function dropLoot(pos, chance, extra = false) {
  const n = irand(1, extra ? 5 : 3);
  for (let i = 0; i < n; i++) spawnCoin(pos.clone().add(new THREE.Vector3(rand(-1.5, 1.5), rand(-0.6, 1), rand(-1, 1))));
  if (Math.random() < chance) {
    const t = pick(PICKUP_TYPES);
    spawnPickup(t, pos.clone());
  }
}

function spawnCoin(pos) {
  const mesh = createCoin();
  mesh.position.copy(pos);
  scene.add(mesh);
  coins.push({ mesh, life: 12, vel: new THREE.Vector3(rand(-3, 3), rand(2, 6), rand(-2, 2)), radius: 0.7 });
}

function spawnPickup(type, pos) {
  const mesh = createPickup(type);
  mesh.position.copy(pos);
  scene.add(mesh);
  pickups.push({ mesh, type, life: 14, radius: 1.1, t: 0 });
}

function grantPickup(type) {
  const names = PICKUP_STYLE;
  if (type === "spread") player.spread = Math.min(2, player.spread + 1);
  else if (type === "laser") player.laser = Math.min(2, player.laser + 1);
  else if (type === "missile") player.missile = Math.min(2, player.missile + 1);
  else if (type === "shield") { player.shield = 3; SFX.shield(); }
  else if (type === "wingman") player.wingmen = Math.min(2, player.wingmen + 1);
  else if (type === "bomb") player.bombs += 1;
  else if (type === "life") player.lives = Math.min(5, player.lives + 1);
  else if (type === "slow") { player.slow = Math.max(player.slow, 5); SFX.slowmo(); }
  else if (type === "magnet") player.magnet = Math.max(player.magnet, 12);
  showToast("获得" + (names[type]?.name || type));
  SFX.pickup();
  updateHud();
}

/* ---------------- boss ---------------- */
function spawnBoss() {
  if (boss) return;
  const makers = [null, createBossSkyCarrier, createBossLeviathan, createBossVolcano, createBossDreadnought, createBossCore];
  const mesh = makers[level]();
  const hp = [0, 240, 320, 400, 520, 720][level];
  mesh.position.set(0, 5, playerMesh.position.z - 85);
  scene.add(mesh);
  boss = {
    mesh, hp, maxHp: hp, radius: mesh.userData.radius || 10,
    score: 2500 + level * 1200, type: "boss", dead: false, t: 0,
    phase: 1, fireCd: 1, invuln: 1.2, name: LEVELS[level - 1].bossName,
    vel: new THREE.Vector3()
  };
  $("bossName").textContent = boss.name;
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
  const targetZ = playerMesh.position.z - 70;
  p.z = THREE.MathUtils.lerp(p.z, targetZ, 1 - Math.exp(-3 * dt));
  const ph = boss.phase;
  const sx = Math.sin(boss.t * (0.6 + ph * 0.25)) * (8 + ph * 2);
  const sy = 4 + Math.sin(boss.t * 0.8) * 2.5;
  p.x = THREE.MathUtils.lerp(p.x, sx, 1 - Math.exp(-1.4 * dt));
  p.y = THREE.MathUtils.lerp(p.y, sy, 1 - Math.exp(-1.4 * dt));

  const core = boss.mesh.getObjectByName("core");
  if (core) core.rotation.y += dt * 1.2;
  const ring = boss.mesh.getObjectByName("ring");
  if (ring) ring.rotation.z += dt * 0.7;
  const ring2 = boss.mesh.getObjectByName("ring2");
  if (ring2) { ring2.rotation.x += dt * 0.5; ring2.rotation.y += dt * 0.3; }

  const ratio = boss.hp / boss.maxHp;
  if (ph === 1 && ratio < 0.66) { boss.phase = 2; SFX.warn(); showToast("第二阶段"); fx.explode(p, { color: 0xffaa44, count: 50, big: true }); }
  if (ph === 2 && ratio < 0.33) { boss.phase = 3; SFX.warn(); showToast("最终阶段"); fx.explode(p, { color: 0xff4466, count: 70, big: true, speed: 32 }); }

  boss.fireCd -= dt;
  if (boss.fireCd <= 0 && boss.invuln <= 0) {
    const phase = boss.phase;
    if (level === 1) {
      if (phase === 1) { fanShot(p, 7, 0.18, 48); boss.fireCd = 1.15; }
      else if (phase === 2) { fanShot(p, 11, 0.16, 55); aimedShot(p, 60, 3); boss.fireCd = 0.9; }
      else { circleShot(p, 16, 42); aimedShot(p, 70, 5); boss.fireCd = 0.7; }
    } else if (level === 2) {
      if (phase === 1) { aimedShot(p, 50, 5); boss.fireCd = 1.0; }
      else if (phase === 2) { fanShot(p, 9, 0.2, 50); spiralShot(p, boss.t, 50); boss.fireCd = 0.75; }
      else { circleShot(p, 20, 46); aimedShot(p, 64, 6); boss.fireCd = 0.65; }
    } else if (level === 3) {
      if (phase === 1) { fanShot(p, 8, 0.15, 56); boss.fireCd = 1.05; }
      else if (phase === 2) { diveBombs(p, 5); fanShot(p, 6, 0.2, 50); boss.fireCd = 0.85; }
      else { circleShot(p, 18, 50); diveBombs(p, 7); boss.fireCd = 0.62; }
    } else if (level === 4) {
      if (phase === 1) { circleShot(p, 12, 44); boss.fireCd = 1.1; }
      else if (phase === 2) { spiralShot(p, boss.t, 55); aimedShot(p, 70, 4); boss.fireCd = 0.7; }
      else { circleShot(p, 24, 50); fanShot(p, 9, 0.14, 60); boss.fireCd = 0.58; }
    } else {
      if (phase === 1) { fanShot(p, 9, 0.16, 58); aimedShot(p, 62, 3); boss.fireCd = 0.95; }
      else if (phase === 2) { circleShot(p, 18, 50); spiralShot(p, boss.t, 58); boss.fireCd = 0.7; }
      else { circleShot(p, 24, 56); fanShot(p, 13, 0.14, 66); aimedShot(p, 80, 7); boss.fireCd = 0.52; }
    }
  }
  $("bossHp").style.transform = `scaleX(${clamp(ratio, 0, 1)})`;
}

function bulletToward(from, dir, speed, color = 0xff8844) {
  dir.normalize();
  spawnBullet(from.x, from.y, from.z, dir.x * speed, dir.y * speed, dir.z * speed, 1, color, "enemy", 0.32);
}

function fanShot(from, n, step, speed) {
  const base = tmp2.subVectors(playerMesh.position, from).normalize();
  const yaw = Math.atan2(base.x, -base.z);
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const a = yaw + k * step;
    bulletToward(from, tmp.set(Math.sin(a), base.y * 0.4, -Math.cos(a)), speed);
  }
}

function aimedShot(from, speed, n = 1) {
  for (let i = 0; i < n; i++) {
    const jitter = tmp2.copy(playerMesh.position).add(new THREE.Vector3(rand(-2, 2), rand(-1, 1), 0));
    bulletToward(from, tmp.subVectors(jitter, from), speed, 0xffaa66);
  }
}

function circleShot(from, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + time;
    bulletToward(from, tmp.set(Math.cos(a), Math.sin(a) * 0.4, Math.sin(a * 0.3) * 0.2 + 0.7), speed, 0xff66aa);
  }
}

function spiralShot(from, t, speed) {
  for (let i = 0; i < 4; i++) {
    const a = t * 3 + i * (Math.PI / 2);
    bulletToward(from, tmp.set(Math.cos(a), Math.sin(t) * 0.3, 0.8), speed, 0xddaaff);
  }
}

function diveBombs(from, n) {
  for (let i = 0; i < n; i++) {
    spawnBullet(from.x + rand(-8, 8), from.y + 2, from.z, rand(-6, 6), -18, 28, 1, 0xff5522, "enemy", 0.4);
  }
}

/* ---------------- combat / damage ---------------- */
function damageEnemy(e, dmg) {
  if (e.dead || (e.invuln && e.invuln > 0)) return;
  e.hp -= dmg;
  if (e.hpBar || e.mesh.userData.hpBar) {
    const bar = e.hpBar || e.mesh.userData.hpBar;
    const r = clamp(e.hp / e.maxHp, 0, 1);
    bar.scale.x = Math.max(0.02, r);
    bar.position.x = -((1 - r) * 2.14) / 2;
  }
  if (e.type === "boss") $("bossHp").style.transform = `scaleX(${clamp(e.hp / e.maxHp, 0, 1)})`;
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  const pos = e.mesh.position.clone();
  const big = e.type === "boss" || e.type === "gunship";
  fx.explode(pos, { color: e.type === "boss" ? 0xffeeaa : 0xff8844, count: big ? 70 : 22, speed: big ? 30 : 16, life: big ? 0.9 : 0.45, size: big ? 0.5 : 0.22, big });
  SFX.explode(big);
  addScore(e.score || 50);
  dropLoot(pos, e.type === "boss" ? 1 : (e.drop || 0.1), e.type === "boss");
  if (e.type === "boss") {
    for (let i = 0; i < 8; i++) spawnPickup(pick(PICKUP_TYPES), pos.clone().add(new THREE.Vector3(rand(-6, 6), rand(-2, 3), rand(-3, 3))));
    $("bossWrap").classList.remove("show");
    SFX.win();
    setTimeout(() => { if (state === "play") onBossCleared(); }, 1600);
  }
  scene.remove(e.mesh);
}

function addScore(n) {
  player.score += Math.round(n);
  if (player.score > best) { best = player.score; saveBest(best); }
  updateHud();
}

function hurtPlayer() {
  if (player.invuln > 0) return;
  if (player.shield > 0) {
    player.shield--;
    SFX.shield();
    fx.spark(playerMesh.position, 0x66ffff);
    player.invuln = 0.8;
    if (player.shield <= 0) showToast("护盾已碎");
    updateHud();
    return;
  }
  player.lives--;
  player.invuln = 2.1;
  SFX.hurt();
  flashHit(0.55);
  fx.explode(playerMesh.position, { color: 0x66ddff, count: 30, speed: 16, size: 0.2 });
  updateHud();
  if (player.lives <= 0) {
    fx.explode(playerMesh.position, { color: 0xffaa66, count: 80, speed: 28, big: true });
    playerMesh.visible = false;
    setTimeout(() => endGame(false), 900);
  }
}

function flashHit(t = 0.3) {
  const el = $("hitFlash");
  el.classList.add("on");
  setTimeout(() => el.classList.remove("on"), t * 1000);
}

function onBossCleared() {
  if (level >= 5) { endGame(true); return; }
  openShop();
}

/* ---------------- shop / screens ---------------- */
function openShop() {
  state = "shop";
  $("shop").classList.remove("hidden");
  $("shopCoins").textContent = player.coins;
  $("shopNext").textContent = `备战 第${level + 1}关 · ${LEVELS[level].name}`;
  renderShop();
  SFX.shop();
}

function renderShop() {
  const grid = $("shopGrid");
  grid.innerHTML = "";
  for (const item of SHOP) {
    const atMax = item.max && item.get && item.get() >= item.max;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "shop-item" + (atMax ? " sold" : "");
    btn.innerHTML = `<b>${item.name}</b>${item.desc}<div class="price">${atMax ? "已满级" : item.price + " 金币"}</div>`;
    btn.onclick = () => {
      if (atMax) return;
      if (player.coins < item.price) { showToast("金币不足"); return; }
      player.coins -= item.price;
      item.apply();
      $("shopCoins").textContent = player.coins;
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
  beginLevel(level, { keepStats: true });
  playerMesh.visible = true;
  $("hud").classList.add("show");
  $("levelIntro").classList.remove("hidden");
  $("introK").textContent = `第 ${level} 关`;
  $("introName").textContent = LEVELS[level - 1].name;
  $("introSub").textContent = LEVELS[level - 1].subtitle;
  state = "intro";
  introT = 2.2;
}

function startGame() {
  SFX.ensure();
  SFX.ui();
  $("menu").classList.add("hidden");
  $("gameover").classList.add("hidden");
  $("pause").classList.add("hidden");
  $("shop").classList.add("hidden");
  resetRun();
  playerMesh.visible = true;
  showIntroThenPlay();
}

function endGame(win) {
  state = "gameover";
  if (player.score > best) { best = player.score; saveBest(best); }
  $("goTitle").textContent = win ? "征途完成" : "游戏结束";
  $("goScore").textContent = player.score.toLocaleString();
  $("goBest").textContent = (win ? "你已穿越五域 · " : "") + "最高分 " + best.toLocaleString();
  $("gameover").classList.remove("hidden");
  $("bossWrap").classList.remove("show");
}

function backToMenu() {
  $("pause").classList.add("hidden");
  $("gameover").classList.add("hidden");
  $("shop").classList.add("hidden");
  $("levelIntro").classList.add("hidden");
  $("hud").classList.remove("show");
  $("menu").classList.remove("hidden");
  clearEntities();
  level = 1;
  world.build(1, quality);
  placePlayer(0);
  playerMesh.visible = true;
  state = "menu";
  renderer.toneMappingExposure = 1.05;
}

function togglePause() {
  if (state === "play") {
    state = "pause";
    $("pause").classList.remove("hidden");
    SFX.ui();
  } else if (state === "pause") {
    state = "play";
    $("pause").classList.add("hidden");
  }
}

let toastTimer = 0;
function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1400);
}

function updateHud() {
  $("scoreVal").textContent = Math.floor(player.score).toLocaleString();
  $("bestVal").textContent = best.toLocaleString();
  $("coinVal").textContent = "金币 " + player.coins;
  $("bombCount").textContent = player.bombs;
  const heart = (on) => `<span class="heart" style="color:${on ? "#ff5d6a" : "#3a2030"};font-size:18px">♥</span>`;
  $("livesRow").innerHTML = [0, 1, 2, 3, 4].slice(0, Math.max(3, player.lives)).map((_, i) => heart(i < player.lives)).join("");
  $("bombsRow").innerHTML = Array.from({ length: Math.min(player.bombs, 8) }, () =>
    `<span class="bomb-ic" style="width:14px;height:14px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffe27a,#c97a12);display:inline-block"></span>`
  ).join("");
  const items = [];
  if (player.spread) items.push(["散射 ×" + player.spread, true]);
  if (player.laser) items.push(["激光 ×" + player.laser, true]);
  if (player.missile) items.push(["导弹 ×" + player.missile, true]);
  if (player.wingmen) items.push(["僚机 ×" + player.wingmen, true]);
  if (player.shield) items.push(["护盾 ×" + player.shield, true]);
  if (player.magnet > 0) items.push(["磁吸 " + player.magnet.toFixed(0) + "s", true]);
  if (player.slow > 0) items.push(["减速 " + player.slow.toFixed(0) + "s", true]);
  if (player.fireLv) items.push(["火力 +" + player.fireLv, true]);
  $("weaponDock").innerHTML = items.map(([t]) => `<div class="wep">${t}</div>`).join("");
  shieldMesh.visible = player.shield > 0;
}

/* ---------------- input ---------------- */
function isUi(el) {
  return el && el.closest && el.closest("button, .shop-item, .seg, .panel, .chip, input");
}

window.addEventListener("keydown", (e) => {
  const k = e.key;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(k)) e.preventDefault();
  keys.add(k.length === 1 ? k.toLowerCase() : k);
  if (k === "p" || k === "P" || k === "Escape") togglePause();
  if (k === "b" || k === "B") useBomb();
  if (k === "Enter" && state === "menu") startGame();
});
window.addEventListener("keyup", (e) => {
  const k = e.key;
  keys.delete(k.length === 1 ? k.toLowerCase() : k);
  keys.delete(k);
});

function setPointerFromEvent(ev, down) {
  const x = ev.clientX, y = ev.clientY;
  pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  if (down != null) pointerActive = down;
}

window.addEventListener("mousedown", (e) => {
  if (isUi(e.target)) return;
  SFX.ensure();
  setPointerFromEvent(e, true);
});
window.addEventListener("mousemove", (e) => { if (pointerActive) setPointerFromEvent(e); });
window.addEventListener("mouseup", () => { pointerActive = false; });
window.addEventListener("touchstart", (e) => {
  if (isUi(e.target)) return;
  SFX.ensure();
  const t = e.changedTouches[0];
  setPointerFromEvent(t, true);
  e.preventDefault();
}, { passive: false });
window.addEventListener("touchmove", (e) => {
  const t = e.changedTouches[0];
  setPointerFromEvent(t, true);
  e.preventDefault();
}, { passive: false });
window.addEventListener("touchend", (e) => {
  if (!e.touches.length) pointerActive = false;
}, { passive: true });

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "play") togglePause();
});

/* ---------------- update ---------------- */
function steer(dt) {
  let ax = 0, ay = 0;
  if (keys.has("arrowleft") || keys.has("a")) ax -= 1;
  if (keys.has("arrowright") || keys.has("d")) ax += 1;
  if (keys.has("arrowdown") || keys.has("s")) ay -= 1;
  if (keys.has("arrowup") || keys.has("w")) ay += 1;
  const acc = 70;
  player.vx += ax * acc * dt;
  player.vy += ay * acc * dt;
  player.vx *= Math.pow(0.08, dt);
  player.vy *= Math.pow(0.08, dt);
  if (!ax) player.vx *= Math.pow(0.02, dt);
  if (!ay) player.vy *= Math.pow(0.02, dt);

  if (pointerActive && (state === "play" || state === "intro")) {
    playPlane.setFromNormalAndCoplanarPoint(tmp.set(0, 0, 1), playerMesh.position);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(playPlane, hitPoint)) {
      want.set(hitPoint.x, hitPoint.y + 1.6, playerMesh.position.z);
      playerMesh.position.x = THREE.MathUtils.lerp(playerMesh.position.x, want.x, 1 - Math.exp(-10 * dt));
      playerMesh.position.y = THREE.MathUtils.lerp(playerMesh.position.y, want.y, 1 - Math.exp(-10 * dt));
    }
  } else {
    playerMesh.position.x += player.vx * dt;
    playerMesh.position.y += player.vy * dt;
  }
  playerMesh.position.x = clamp(playerMesh.position.x, -XBOUND, XBOUND);
  playerMesh.position.y = clamp(playerMesh.position.y, YMIN, YMAX);

  const tx = pointerActive ? (want.x - playerMesh.position.x) : player.vx;
  const ty = pointerActive ? (want.y - playerMesh.position.y) : player.vy;
  player.bank = THREE.MathUtils.lerp(player.bank, -clamp(tx * 0.08, -0.6, 0.6), 1 - Math.exp(-8 * dt));
  player.pitch = THREE.MathUtils.lerp(player.pitch, clamp(ty * 0.05, -0.4, 0.4), 1 - Math.exp(-8 * dt));
  playerMesh.rotation.z = player.bank;
  playerMesh.rotation.x = player.pitch;

  const flameL = playerMesh.getObjectByName("flameL");
  const flameR = playerMesh.getObjectByName("flameR");
  const s = 0.85 + Math.sin(time * 30) * 0.15;
  if (flameL) flameL.scale.set(s, 1.1 + Math.random() * 0.3, s);
  if (flameR) flameR.scale.set(s, 1.1 + Math.random() * 0.3, s);
  const lq = quality === "low" ? 0 : 1;
  const ll = playerMesh.getObjectByName("engLightL");
  const lr = playerMesh.getObjectByName("engLightR");
  if (ll) ll.intensity = 2.2 * lq * (0.8 + Math.random() * 0.4);
  if (lr) lr.intensity = 2.2 * lq * (0.8 + Math.random() * 0.4);

  if (player.lives <= 0 || state === "gameover") {
    playerMesh.visible = false;
  } else if (state === "menu") {
    playerMesh.visible = true;
  } else if (player.invuln > 0) {
    playerMesh.visible = Math.sin(time * 16) > -0.55;
  } else {
    playerMesh.visible = true;
  }

  shieldMesh.visible = player.shield > 0;
  if (shieldMesh.visible) {
    shieldMesh.rotation.y += dt * 1.5;
    shieldMesh.material.opacity = 0.14 + Math.sin(time * 6) * 0.05;
  }

  wingmenMeshes.forEach((w, i) => {
    const on = player.wingmen > i && state !== "menu";
    w.visible = on && playerMesh.visible;
    if (!on) return;
    const off = i === 0 ? -3.2 : 3.2;
    tmp.set(playerMesh.position.x + off, playerMesh.position.y - 0.2, playerMesh.position.z + 2.4);
    w.position.lerp(tmp, 1 - Math.exp(-6 * dt));
    w.rotation.z = player.bank * 0.7;
    w.rotation.x = player.pitch * 0.7;
  });
}

function updateWeapons(dt, wdt) {
  if (state !== "play") {
    laserBeam.visible = false;
    return;
  }
  const rate = 0.13 - player.fireLv * 0.02;
  player.fireCd -= dt;
  if (player.fireCd <= 0) {
    firePlayer();
    player.fireCd = rate;
  }
  if (player.missile > 0) {
    player.missileCd -= dt;
    if (player.missileCd <= 0) {
      for (let i = 0; i < player.missile; i++) setTimeout(() => { if (state === "play") launchMissile(); }, i * 120);
      player.missileCd = 1.25;
    }
  }
  if (player.laser > 0) {
    const len = 70 + player.laser * 10;
    laserBeam.visible = true;
    const outer = laserBeam.getObjectByName("outer");
    const inner = laserBeam.getObjectByName("inner");
    if (outer) { outer.scale.set(1, len, 1); outer.position.z = -len / 2 - 1; }
    if (inner) { inner.scale.set(1, len, 1); inner.position.z = -len / 2 - 1; }
    laserBeam.children.forEach((c) => { if (c.material) c.material.opacity = 0.45 + Math.random() * 0.45; });
    if (Math.random() < 0.2) SFX.laser();
    const dps = 14 * player.laser * wdt;
    const origin = playerMesh.position;
    const hitLaser = (e) => {
      const q = e.mesh.position;
      const dz = origin.z - q.z;
      if (dz < 0 || dz > len) return;
      const dx = q.x - origin.x, dy = q.y - origin.y;
      if (dx * dx + dy * dy < (e.radius + 0.6) * (e.radius + 0.6)) damageEnemy(e, dps);
    };
    for (const e of enemies) hitLaser(e);
    if (boss && !boss.dead) hitLaser(boss);
  } else laserBeam.visible = false;
}

function updateBullets(dt) {
  const pz = playerMesh.position.z;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    b.mesh.lookAt(b.mesh.position.x + b.vel.x, b.mesh.position.y + b.vel.y, b.mesh.position.z + b.vel.z);
    if (b.life <= 0 || b.mesh.position.z < pz - 220) {
      scene.remove(b.mesh); bullets.splice(i, 1); continue;
    }
    let hit = false;
    for (const e of enemies) {
      if (e.dead) continue;
      if (b.mesh.position.distanceTo(e.mesh.position) < e.radius + b.radius) {
        damageEnemy(e, b.dmg); hit = true; break;
      }
    }
    if (!hit && boss && !boss.dead && b.mesh.position.distanceTo(boss.mesh.position) < boss.radius + b.radius) {
      damageEnemy(boss, b.dmg); hit = true;
    }
    if (hit) { scene.remove(b.mesh); bullets.splice(i, 1); }
  }
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const b = ebullets[i];
    b.life -= dt;
    b.mesh.position.addScaledVector(b.vel, dt);
    if (b.life <= 0 || b.mesh.position.z > pz + 20) {
      scene.remove(b.mesh); ebullets.splice(i, 1); continue;
    }
    if (state === "play" && player.lives > 0 && b.mesh.position.distanceTo(playerMesh.position) < 1.15 + b.radius) {
      scene.remove(b.mesh); ebullets.splice(i, 1); hurtPlayer();
    }
  }
  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i];
    m.life -= dt;
    if (!m.target || m.target.dead) m.target = nearestEnemy();
    if (m.target && !m.target.dead) {
      tmp.subVectors(m.target.mesh.position, m.mesh.position).normalize().multiplyScalar(130);
      m.vel.lerp(tmp, 1 - Math.exp(-5 * dt));
    }
    m.mesh.position.addScaledVector(m.vel, dt);
    m.mesh.lookAt(m.mesh.position.x + m.vel.x, m.mesh.position.y + m.vel.y, m.mesh.position.z + m.vel.z);
    let hit = false;
    const check = (e) => {
      if (e && !e.dead && m.mesh.position.distanceTo(e.mesh.position) < e.radius + m.radius) {
        damageEnemy(e, m.dmg); return true;
      }
      return false;
    };
    if (m.target) hit = check(m.target);
    if (!hit) {
      for (const e of enemies) { if (check(e)) { hit = true; break; } }
      if (!hit) check(boss);
    }
    if (hit || m.life <= 0) {
      if (hit) fx.explode(m.mesh.position, { color: 0xff8844, count: 14, speed: 12, size: 0.16 });
      scene.remove(m.mesh); missiles.splice(i, 1);
    }
  }
}

function updateEnemies(dt) {
  const p = playerMesh.position;
  const S = forward;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dead) { enemies.splice(i, 1); continue; }
    e.t += dt;
    if (e.ai === "sine") {
      e.mesh.position.x += Math.cos(e.t * 2 + e.phase) * e.amp * dt;
      e.mesh.position.z += e.vel.z * dt;
    } else if (e.ai === "hold") {
      e.mesh.position.z += (-S + 6) * dt;
      e.mesh.position.x += Math.sin(e.t * 1.2 + e.phase) * 3 * dt;
      e.hold -= dt;
      if (e.hold < 0) e.ai = "straight";
    } else if (e.ai === "dive") {
      tmp.subVectors(p, e.mesh.position).normalize().multiplyScalar(46);
      e.vel.lerp(tmp, 1 - Math.exp(-1.5 * dt));
      e.mesh.position.addScaledVector(e.vel, dt);
    } else if (e.ai === "aim") {
      tmp.subVectors(p, e.mesh.position).normalize();
      e.vel.x = THREE.MathUtils.lerp(e.vel.x, tmp.x * 22, dt);
      e.vel.y = THREE.MathUtils.lerp(e.vel.y, tmp.y * 16, dt);
      e.mesh.position.addScaledVector(e.vel, dt);
    } else if (e.ai === "turret") {
      e.mesh.position.z += 0;
      e.mesh.lookAt(p);
    } else {
      e.mesh.position.addScaledVector(e.vel, dt);
    }
    if (e.type !== "turret") {
      e.mesh.lookAt(e.mesh.position.x + e.vel.x, e.mesh.position.y + e.vel.y, e.mesh.position.z + Math.max(4, e.vel.z));
    }
    e.mesh.position.x = clamp(e.mesh.position.x, -20, 20);
    e.mesh.position.y = clamp(e.mesh.position.y, YMIN - 1, YMAX + 2);

    if (e.fire && state === "play") {
      e.fireCd -= dt;
      if (e.fireCd <= 0 && e.mesh.position.distanceTo(p) < 160 && e.mesh.position.z < p.z - 8) {
        tmp.subVectors(p, e.mesh.position);
        bulletToward(e.mesh.position, tmp, 38 + level * 3, 0xff6644);
        if (e.type === "gunship" || e.type === "saucer") fanShot(e.mesh.position, 3, 0.18, 36);
        e.fireCd = e.fire * (0.85 + Math.random() * 0.3);
      }
    }
    if (state === "play" && player.lives > 0 && e.mesh.position.distanceTo(p) < e.radius + 1.1) {
      damageEnemy(e, 4);
      hurtPlayer();
    }
    if (e.mesh.position.z > p.z + 25 || e.mesh.position.distanceTo(p) > 500) {
      scene.remove(e.mesh); enemies.splice(i, 1);
    }
  }
}

function updateLoot(dt) {
  const p = playerMesh.position;
  const mag = player.magnet > 0;
  const magR = mag ? 28 : 2.2;
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    c.life -= dt;
    c.mesh.rotation.y += dt * 4;
    c.vel.y -= 4 * dt;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.vel.multiplyScalar(0.96);
    const d = c.mesh.position.distanceTo(p);
    if (d < magR) {
      tmp.subVectors(p, c.mesh.position).normalize().multiplyScalar(mag ? 50 : 18);
      c.mesh.position.addScaledVector(tmp, dt);
    }
    if (d < 1.6) {
      player.coins += 1;
      addScore(10);
      SFX.coin();
      scene.remove(c.mesh); coins.splice(i, 1);
    } else if (c.life <= 0) { scene.remove(c.mesh); coins.splice(i, 1); }
  }
  for (let i = pickups.length - 1; i >= 0; i--) {
    const u = pickups[i];
    u.life -= dt; u.t += dt;
    u.mesh.rotation.y += dt * 2;
    u.mesh.position.y += Math.sin(u.t * 3) * 0.4 * dt;
    u.mesh.position.z += (-forward * 0.15) * dt;
    if (u.mesh.position.distanceTo(p) < 2.2) {
      grantPickup(u.type);
      scene.remove(u.mesh); pickups.splice(i, 1);
    } else if (u.life <= 0) { scene.remove(u.mesh); pickups.splice(i, 1); }
  }
}

function updateProgress(dt) {
  if (state !== "play") return;
  if (boss) return;
  distance += forward * dt;
  while (waveIndex < waveList.length && distance >= waveList[waveIndex].at) {
    launchWave(waveList[waveIndex]);
    waveIndex++;
  }
  const len = LEVELS[level - 1].length;
  if (distance >= len && !boss) spawnBoss();
}

function updateMenu(dt) {
  playerMesh.position.z -= 28 * dt;
  playerMesh.position.x = Math.sin(time * 0.25) * 8;
  playerMesh.position.y = 2.2 + Math.sin(time * 0.4) * 1.2;
  playerMesh.rotation.z = -playerMesh.position.x * 0.04;
  playerMesh.rotation.x = 0.08;
}

function updateCamera(dt) {
  const p = playerMesh.position;
  const back = state === "menu" ? 22 : 18;
  const up = state === "menu" ? 11 : 7.5;
  camPos.set(p.x * 0.42, p.y * 0.35 + up, p.z + back);
  camLook.set(p.x * 0.22, p.y * 0.25 + 2.2, p.z - 36);
  camera.position.lerp(camPos, 1 - Math.exp(-5 * dt));
  if (state === "menu") {
    camera.position.copy(camPos);
  }
  tmp.copy(camLook);
  camera.lookAt(tmp);
  fx.cameraOffset(camera);
}

function tick(dt) {
  time += dt;
  const playing = state === "play" || state === "intro";
  const wdt = (state === "play" && player.slow > 0) ? dt * 0.34 : dt;

  if (player.invuln > 0) player.invuln -= dt;
  if (player.magnet > 0) player.magnet = Math.max(0, player.magnet - dt);
  if (player.slow > 0) player.slow = Math.max(0, player.slow - dt);

  if (state === "menu") updateMenu(dt);
  else if (state === "intro") {
    introT -= dt;
    playerMesh.position.z -= forward * dt;
    steer(dt);
    if (introT <= 0) {
      $("levelIntro").classList.add("hidden");
      state = "play";
    }
  } else if (state === "play") {
    playerMesh.position.z -= forward * wdt;
    steer(dt);
    updateWeapons(dt, wdt);
    updateProgress(wdt);
  } else if (state === "pause" || state === "shop" || state === "gameover") {
    // frozen world; still allow camera if needed
  }

  if (state === "play" || state === "intro" || state === "menu") {
    updateBullets(state === "play" ? wdt : dt);
    if (state === "play") {
      updateEnemies(wdt);
      updateBoss(wdt);
      updateLoot(dt);
    }
    world.update(wdt, playerMesh.position.z, playerMesh.position.x, camera);
    fx.update(dt);
  }
  if (state === "play" && time % 0.25 < dt) updateHud();
  updateCamera(dt);
}

let last = performance.now();
let raf = 0;
function loop(now) {
  raf = requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;
  if (dt < 0) dt = 0;
  try {
    tick(dt);
    if (composer && quality !== "low") composer.render();
    else renderer.render(scene, camera);
  } catch (err) {
    console.error(err);
  }
}

/* ---------------- ui bindings ---------------- */
$("btnStart").addEventListener("click", startGame);
$("btnResume").addEventListener("click", () => { SFX.ui(); togglePause(); });
$("btnToMenu").addEventListener("click", () => { SFX.ui(); backToMenu(); });
$("btnAgain").addEventListener("click", startGame);
$("btnOverMenu").addEventListener("click", () => { SFX.ui(); backToMenu(); });
$("btnNextLevel").addEventListener("click", () => { SFX.ui(); proceedNextLevel(); });
$("btnPause").addEventListener("click", () => togglePause());
$("btnBomb").addEventListener("click", (e) => { e.stopPropagation(); useBomb(); });
$("qualitySeg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  SFX.ui();
  applyQuality(b.dataset.q);
});

/* ---------------- boot ---------------- */
function showcase(lv) {
  $("menu").classList.add("hidden");
  $("gameover").classList.add("hidden");
  $("pause").classList.add("hidden");
  $("shop").classList.add("hidden");
  if (state === "menu" || state === "gameover") {
    player.lives = 3; player.bombs = 3; player.score = 800 * lv; player.coins = 40;
    player.spread = 1; player.laser = lv > 2 ? 1 : 0; player.missile = lv > 3 ? 1 : 0;
    player.wingmen = lv > 1 ? 1 : 0; player.shield = 2;
  }
  playerMesh.visible = true;
  beginLevel(lv, { z: 0 });
  $("hud").classList.add("show");
  $("levelIntro").classList.add("hidden");
  state = "play";
  player.invuln = 0;
  playerMesh.visible = true;
  distance = LEVELS[lv - 1].length * 0.55;
  // spawn a flavour pack so screenshots look alive
  const pal = wavesOf(lv)[0]?.pal;
  const z = playerMesh.position.z;
  if (lv === 1) {
    launchWave({ form: "v", type: "scout", n: 5, pal });
    launchWave({ form: "pair", type: "fighter", n: 2, pal });
    spawnEnemy("gunship", 6, 6, z - 70, { pal, ai: "hold", hold: 8, vz: 6 });
  } else if (lv === 2) {
    launchWave({ form: "sine", type: "drone", n: 8, pal });
    launchWave({ form: "line", type: "fighter", n: 3, pal });
  } else if (lv === 3) {
    launchWave({ form: "dive", type: "scout", n: 6, pal });
    spawnEnemy("gunship", -5, 5, z - 60, { pal, ai: "hold", hold: 8, vz: 4 });
  } else if (lv === 4) {
    launchWave({ form: "line", type: "saucer", n: 5, pal });
    launchWave({ form: "swarm", type: "drone", n: 8, pal });
  } else {
    launchWave({ form: "turret", type: "turret", n: 4, pal });
    launchWave({ form: "v", type: "saucer", n: 5, pal });
    spawnBoss();
  }
  if (lv === 1 || lv === 3) {
    /* mid-level flavour already spawned */
  }
  updateHud();
}

function boot() {
  applyQuality(quality);
  resize();
  rebuildComposer();
  world.build(1, quality);
  placePlayer(0);
  $("bestVal").textContent = best.toLocaleString();
  updateHud();
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

boot();

window.__FEIJI = {
  start: startGame,
  setLevel: (n) => showcase(clamp(n | 0, 1, 5)),
  showcase,
  setQuality: applyQuality,
  get state() { return state; },
  get level() { return level; },
  get score() { return player.score; },
  get player() { return player; },
  spawnBoss,
  useBomb,
  ready: true
};
