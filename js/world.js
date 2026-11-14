import * as THREE from "three";

function rand(a, b) { return a + Math.random() * (b - a); }
function irand(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

function canvasTex(w, h, draw, { repeatX = 1, repeatY = 1, wrap = true } = {}) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (wrap) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  t.needsUpdate = true;
  return t;
}

function noise(ctx, w, h, alpha = 0.15) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() * 255 - 128) * alpha;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function planetTex(c1, c2, c3, bands = 14) {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = c1;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < bands; i++) {
      const y = (i / bands) * h + rand(-10, 10);
      const hh = h / bands * rand(0.4, 1.4);
      const grd = g.createLinearGradient(0, y, 0, y + hh);
      grd.addColorStop(0, "transparent");
      grd.addColorStop(0.4, i % 2 ? c2 : c3);
      grd.addColorStop(1, "transparent");
      g.fillStyle = grd;
      g.globalAlpha = rand(0.35, 0.7);
      g.fillRect(0, y, w, hh);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 40; i++) {
      g.fillStyle = Math.random() > 0.5 ? c2 : c3;
      g.globalAlpha = rand(0.15, 0.45);
      g.beginPath();
      g.ellipse(rand(0, w), rand(0, h), rand(20, 90), rand(8, 28), rand(0, 3), 0, 6.28);
      g.fill();
    }
    g.globalAlpha = 1;
    noise(g, w, h, 0.18);
  }, { wrap: true });
}

function cloudSpriteTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const grd = g.createRadialGradient(128, 128, 10, 128, 128, 120);
    grd.addColorStop(0, "rgba(255,255,255,0.95)");
    grd.addColorStop(0.35, "rgba(255,245,230,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const x = 128 + rand(-50, 50), y = 128 + rand(-40, 40), r = rand(30, 70);
      const cg = g.createRadialGradient(x, y, 5, x, y, r);
      cg.addColorStop(0, "rgba(255,255,255,0.5)");
      cg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = cg;
      g.fillRect(0, 0, w, h);
    }
  }, { wrap: false });
}

function panelTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#1a2230";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#2e3d55";
    g.lineWidth = 3;
    const step = 64;
    for (let x = 0; x < w; x += step) {
      for (let y = 0; y < h; y += step) {
        g.strokeRect(x + 4, y + 4, step - 8, step - 8);
        if (Math.random() > 0.7) {
          g.fillStyle = Math.random() > 0.5 ? "#1c3a44" : "#14202c";
          g.fillRect(x + 10, y + 10, step - 20, step - 20);
        }
      }
    }
    // emissive-looking windows painted darker, actual glow is meshes
    noise(g, w, h, 0.1);
  }, { repeatX: 4, repeatY: 2 });
}

function lavaTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#1a0804";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      g.strokeStyle = `rgba(${irand(180, 255)},${irand(40, 110)},20,${rand(0.4, 0.9)})`;
      g.lineWidth = rand(2, 10);
      g.beginPath();
      let x = rand(0, w), y = rand(0, h);
      g.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += rand(-40, 40); y += rand(10, 50);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    noise(g, w, h, 0.2);
  }, { repeatX: 6, repeatY: 6 });
}

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
  gl_Position.z = gl_Position.w;
}
`;

const SKY_FRAG = `
varying vec3 vDir;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uBottom;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uMode;
void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.7, y));
  col = mix(uBottom, col, smoothstep(-0.4, 0.05, y));
  float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 220.0);
  float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 14.0);
  float sunHaze = pow(max(dot(dir, normalize(uSunDir)), 0.0), 2.5);
  col += uSunColor * (sun * 1.4 + glow * 0.28 + sunHaze * 0.10);
  float haze = 1.0 - smoothstep(0.0, 0.25, abs(y));
  col += uHorizon * haze * 0.18;
  if (uMode > 0.5) {
    float n = sin(dir.x * 6.0 + dir.z * 4.0 + uTime * 0.07) * sin(dir.y * 8.0 + dir.x * 3.0);
    float n2 = sin(dir.z * 9.0 + uTime * 0.05 + n);
    col += vec3(0.35, 0.12, 0.55) * n * 0.22;
    col += vec3(0.1, 0.25, 0.6) * n2 * 0.18;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const WATER_VERT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main() {
  vUv = uv;
  vec3 p = position;
  float w1 = sin(p.x * 0.06 + uTime * 1.1) * 0.55;
  float w2 = cos(p.z * 0.08 + uTime * 0.85) * 0.45;
  float w3 = sin((p.x + p.z) * 0.12 + uTime * 1.6) * 0.2;
  p.y += w1 + w2 + w3;
  vec3 t = vec3(1.0, 0.06 * cos(p.x * 0.06 + uTime * 1.1), 0.0);
  vec3 b = vec3(0.0, 0.08 * -sin(p.z * 0.08 + uTime * 0.85), 1.0);
  vN = normalize(cross(b, t));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSunDir;
uniform float uTime;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 n = normalize(vN);
  float fres = pow(1.0 - max(dot(n, vec3(0.0, 1.0, 0.0)), 0.0), 2.0);
  vec3 col = mix(uDeep, uShallow, fres);
  float spec = pow(max(dot(n, normalize(uSunDir)), 0.0), 40.0);
  col += vec3(0.85, 0.95, 1.0) * spec * 0.65;
  float foam = smoothstep(0.45, 0.7, n.y) * 0.0;
  gl_FragColor = vec4(col, 0.92);
}
`;

const LAVA_FRAG_VERT = `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.y += sin(p.x * 0.3 + uTime * 1.5) * 0.15;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;
const LAVA_FRAG = `
uniform float uTime;
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  vec2 uv = vUv + vec2(uTime * 0.03, uTime * 0.045);
  vec4 t = texture2D(uTex, uv);
  float pulse = 0.7 + 0.3 * sin(uTime * 2.5 + vUv.x * 8.0);
  vec3 col = t.rgb * pulse;
  col += vec3(1.0, 0.35, 0.05) * pow(t.r, 2.0) * 0.5;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const LEVELS = [
  { id: 1, name: "云海上空", subtitle: "破晓远征", length: 2600, bossName: "云巅空母「曦光」", fog: 0xffd4b8, fogNear: 220, fogFar: 980 },
  { id: 2, name: "海洋与岛屿", subtitle: "碧波航线", length: 2800, bossName: "深海铁卫「利维坦」", fog: 0xb3dff0, fogNear: 240, fogFar: 1100 },
  { id: 3, name: "火山熔岩", subtitle: "焦土炼狱", length: 2800, bossName: "熔核魔神「祝融」", fog: 0x3a100c, fogNear: 120, fogFar: 720 },
  { id: 4, name: "太空星云", subtitle: "星环远征", length: 3000, bossName: "星云主宰「赫利俄斯」", fog: 0x090614, fogNear: 260, fogFar: 1400 },
  { id: 5, name: "母舰核心", subtitle: "终焉决战", length: 2400, bossName: "外星母核「阿特拉斯」", fog: 0x071016, fogNear: 40, fogFar: 260 }
];

export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.level = 1;
    this.sky = null;
    this.skyMat = null;
    this.sun = null;
    this.hemi = null;
    this.amb = null;
    this.anim = [];
    this.recycle = [];
    this.cloudTex = cloudSpriteTex();
    this.quality = "high";
    this.extraLights = [];
    this.waterMat = null;
    this.lavaMat = null;
    this.stars = null;
  }

  setQuality(q) { this.quality = q; }

  clear() {
    for (const l of this.extraLights) {
      this.scene.remove(l);
      if (l.dispose) l.dispose();
    }
    this.extraLights = [];
    this.anim = [];
    this.recycle = [];
    if (this.stars) { this.scene.remove(this.stars); this.stars.geometry.dispose(); this.stars.material.dispose(); this.stars = null; }
    while (this.group.children.length) {
      const o = this.group.children[0];
      this.group.remove(o);
      o.traverse?.((c) => {
        if (c.geometry && !c.geometry.userData?.shared) { /* keep shared */ }
      });
    }
    if (this.sky) { this.scene.remove(this.sky); this.sky = null; }
    if (this.sun) { this.scene.remove(this.sun); this.scene.remove(this.sun.target); this.sun = null; }
    if (this.hemi) { this.scene.remove(this.hemi); this.hemi = null; }
    if (this.amb) { this.scene.remove(this.amb); this.amb = null; }
    this.scene.fog = null;
    this.waterMat = null;
    this.lavaMat = null;
  }

  makeSky(top, horizon, bottom, sunDir, sunColor, mode = 0) {
    const dir = new THREE.Vector3().copy(sunDir).normalize();
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(top) },
        uHorizon: { value: new THREE.Color(horizon) },
        uBottom: { value: new THREE.Color(bottom) },
        uSunDir: { value: dir },
        uSunColor: { value: new THREE.Color(sunColor) },
        uTime: { value: 0 },
        uMode: { value: mode }
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  lights({ hemiSky, hemiGround, hemiInt, amb, sunColor, sunInt, sunDir, shadows }) {
    this.hemi = new THREE.HemisphereLight(hemiSky, hemiGround, hemiInt);
    this.scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0xffffff, amb);
    this.scene.add(this.amb);
    this.sun = new THREE.DirectionalLight(sunColor, sunInt);
    this.sun.position.copy(sunDir);
    this.sun.castShadow = !!shadows;
    if (shadows) {
      this.sun.shadow.mapSize.set(shadows === "high" ? 2048 : 1024, shadows === "high" ? 2048 : 1024);
      const s = 50;
      this.sun.shadow.camera.left = -s;
      this.sun.shadow.camera.right = s;
      this.sun.shadow.camera.top = s;
      this.sun.shadow.camera.bottom = -s;
      this.sun.shadow.camera.near = 1;
      this.sun.shadow.camera.far = 260;
      this.sun.shadow.bias = -0.0008;
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  build(level, quality = "high") {
    this.clear();
    this.level = level;
    this.quality = quality;
    const shadows = quality === "high" ? "high" : quality === "medium" ? "med" : false;
    const dense = quality === "low" ? 0.45 : quality === "medium" ? 0.75 : 1;
    const info = LEVELS[level - 1];
    this.scene.fog = new THREE.Fog(info.fog, info.fogNear, info.fogFar);

    if (level === 1) this.buildSkySea(shadows, dense);
    else if (level === 2) this.buildOcean(shadows, dense);
    else if (level === 3) this.buildVolcano(shadows, dense);
    else if (level === 4) this.buildSpace(shadows, dense);
    else this.buildMothership(shadows, dense);
  }

  /* ---------- Level 1: 云海上空 ---------- */
  buildSkySea(shadows, dense) {
    const sunDir = new THREE.Vector3(0.42, 0.22, -1);
    this.makeSky(0x3a5fb4, 0xffb077, 0xff7a4a, sunDir, 0xffe0a0, 0);
    this.lights({
      hemiSky: 0xffd2a8, hemiGround: 0x8a4a3a, hemiInt: 0.75,
      amb: 0.42, sunColor: 0xffd2a0, sunInt: 2.35, sunDir, shadows
    });
    // low sea of clouds
    const nLow = Math.floor(55 * dense);
    for (let i = 0; i < nLow; i++) this.addCloud(rand(-220, 220), rand(-18, -6), rand(-40, -1000), 1.6);
    // mid / flying-height wisps on the sides
    const nMid = Math.floor(28 * dense);
    for (let i = 0; i < nMid; i++) {
      const side = Math.random() > 0.5 ? rand(18, 160) : rand(-160, -18);
      this.addCloud(side, rand(-2, 14), rand(-40, -900), 1.0);
    }
    // distant mountain silhouettes BELOW the cloud sea, out of the flight corridor
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a3040, roughness: 1, metalness: 0, flatShading: true, fog: true });
    for (let i = 0; i < 14 * dense; i++) {
      const h = rand(40, 90);
      const m = new THREE.Mesh(new THREE.ConeGeometry(rand(22, 50), h, 5), mat);
      const x = Math.random() > 0.5 ? rand(90, 300) : rand(-300, -90);
      m.position.set(x, -22 - h * 0.5, rand(-400, -1200));
      m.receiveShadow = true;
      this.group.add(m);
      this.recycle.push({ obj: m, span: 1200, y: m.position.y, x: m.position.x });
    }
    // floating isles along the sides
    for (let i = 0; i < 10 * dense; i++) {
      const x = Math.random() > 0.5 ? rand(22, 80) : rand(-80, -22);
      this.addIsle(x, rand(-6, 2), rand(-80, -800), 0xc2b29a, 0x6a8a58);
    }
  }

  addCloud(x, y, z, scale = 1) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      map: this.cloudTex, transparent: true, opacity: rand(0.5, 0.9),
      depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color().setHSL(0.07, 0.28, rand(0.82, 0.98))
    });
    const puffs = 3 + irand(0, 4);
    for (let i = 0; i < puffs; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      const s = rand(14, 32) * scale;
      p.scale.set(s, s * rand(0.4, 0.65), 1);
      p.position.set(rand(-10, 10) * scale, rand(-2, 2), rand(-8, 8) * scale);
      p.renderOrder = -1;
      g.add(p);
    }
    g.position.set(x, y, z);
    this.group.add(g);
    this.recycle.push({ obj: g, span: 1100, y, x, billboard: true });
  }

  addIsle(x, y, z, rockCol, greenCol) {
    const g = new THREE.Group();
    const rock = new THREE.MeshStandardMaterial({ color: rockCol, roughness: 0.85, metalness: 0.1, flatShading: true });
    const green = new THREE.MeshStandardMaterial({ color: greenCol, roughness: 0.8, metalness: 0.05, flatShading: true });
    const base = new THREE.Mesh(new THREE.ConeGeometry(rand(5, 10), rand(5, 9), 6), rock);
    base.rotation.x = Math.PI;
    g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(rand(3, 6), rand(4, 8), 1.4, 6), green);
    top.position.y = 1.2;
    g.add(top);
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.2, 5), green);
      t.position.set(rand(-2, 2), 2.4, rand(-2, 2));
      g.add(t);
    }
    g.position.set(x, y, z);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
    this.recycle.push({ obj: g, span: 900, y, x });
  }

  /* ---------- Level 2: 海洋与岛屿 ---------- */
  buildOcean(shadows, dense) {
    const sunDir = new THREE.Vector3(0.25, 0.45, -1);
    this.makeSky(0x4aa4e8, 0xc8e8ff, 0x87c6e8, sunDir, 0xfff4d0, 0);
    this.lights({
      hemiSky: 0xcfefff, hemiGround: 0x1a4a58, hemiInt: 0.75,
      amb: 0.4, sunColor: 0xfff0d0, sunInt: 2.3, sunDir, shadows
    });
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x0c4a70) },
        uShallow: { value: new THREE.Color(0x5ad0d8) },
        uSunDir: { value: sunDir.clone().normalize() }
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 1400, 80, 100), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -16, -400);
    water.receiveShadow = true;
    water.frustumCulled = false;
    this.group.add(water);
    this.anim.push(water);
    this.recycle.push({ obj: water, span: 1200, y: -16, x: 0, followX: true });

    const n = Math.floor(16 * dense);
    for (let i = 0; i < n; i++) {
      const side = Math.random() > 0.5 ? rand(22, 90) : rand(-90, -22);
      this.addTropicalIsle(side, -16, rand(-60, -900));
    }
    // rock arches
    const rock = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.8, metalness: 0.1 });
    for (let i = 0; i < 5 * dense; i++) {
      const a = new THREE.Mesh(new THREE.TorusGeometry(rand(8, 14), rand(1.2, 2), 8, 18, Math.PI), rock);
      a.rotation.set(0, 0, 0);
      a.position.set(rand(-40, 40), -6, rand(-100, -800));
      a.castShadow = true;
      this.group.add(a);
      this.recycle.push({ obj: a, span: 1000, y: a.position.y, x: a.position.x });
    }
    // a few clouds high
    for (let i = 0; i < 18 * dense; i++) this.addCloud(rand(-150, 150), rand(18, 40), rand(-40, -800));
  }

  addTropicalIsle(x, y, z) {
    const g = new THREE.Group();
    const sand = new THREE.MeshStandardMaterial({ color: 0xe8d5a3, roughness: 0.9, metalness: 0.05 });
    const rock = new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 0.85, metalness: 0.1, flatShading: true });
    const green = new THREE.MeshStandardMaterial({ color: 0x2f8a4a, roughness: 0.75, metalness: 0.05 });
    const trunk = new THREE.MeshStandardMaterial({ color: 0x6a3a18, roughness: 0.9, metalness: 0 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(rand(8, 16), rand(10, 20), 5, 8), sand);
    base.position.y = 2.2;
    base.scale.y = 1.1;
    g.add(base);
    const hill = new THREE.Mesh(new THREE.ConeGeometry(rand(5, 9), rand(4, 8), 6), rock);
    hill.position.y = 5.5;
    g.add(hill);
    for (let i = 0; i < 5; i++) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 4, 5), trunk);
      t.position.set(rand(-4, 4), 5.5, rand(-4, 4));
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.2, 5), green);
      leaf.position.y = 2.2;
      t.add(leaf);
      g.add(t);
    }
    g.position.set(x, y, z);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
    this.recycle.push({ obj: g, span: 1000, y, x });
  }

  /* ---------- Level 3: 火山熔岩 ---------- */
  buildVolcano(shadows, dense) {
    const sunDir = new THREE.Vector3(-0.2, 0.28, -1);
    this.makeSky(0x1a0a08, 0x8a2a12, 0x2a0a08, sunDir, 0xff6622, 0);
    this.lights({
      hemiSky: 0xff6622, hemiGround: 0x2a0a08, hemiInt: 0.55,
      amb: 0.28, sunColor: 0xff8844, sunInt: 1.55, sunDir, shadows
    });
    const lavaLight = new THREE.PointLight(0xff5510, 4, 180, 1.4);
    lavaLight.position.set(0, 8, -40);
    this.scene.add(lavaLight);
    this.extraLights.push(lavaLight);
    this.anim.push(lavaLight);

    const tex = lavaTex();
    this.lavaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTex: { value: tex } },
      vertexShader: LAVA_FRAG_VERT,
      fragmentShader: LAVA_FRAG
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 1400, 40, 60), this.lavaMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -18, -400);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.recycle.push({ obj: ground, span: 1200, y: -18, x: 0, followX: true });

    const rock = new THREE.MeshStandardMaterial({ color: 0x2a1c18, roughness: 0.9, metalness: 0.15, flatShading: true });
    const n = Math.floor(16 * dense);
    const lavaGlow = new THREE.MeshStandardMaterial({
      color: 0xff3300, emissive: 0xff2a00, emissiveIntensity: 2.4, roughness: 0.5
    });
    for (let i = 0; i < n; i++) {
      const side = Math.random() > 0.5 ? rand(24, 90) : rand(-90, -24);
      const vol = new THREE.Group();
      const hh = rand(20, 44);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rand(9, 18), hh, 6), rock);
      vol.add(cone);
      const crater = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), lavaGlow);
      crater.position.y = hh * 0.42;
      crater.scale.y = 0.45;
      vol.add(crater);
      const pl = new THREE.PointLight(0xff5510, 2.2, 40, 1.8);
      pl.position.y = hh * 0.42;
      vol.add(pl);
      vol.position.set(side, -12, rand(-60, -900));
      vol.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(vol);
      this.recycle.push({ obj: vol, span: 1000, y: vol.position.y, x: side, emit: crater });
    }
    // rocks only on corridor edges
    for (let i = 0; i < 18 * dense; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(2, 6), 0), rock);
      const x = Math.random() > 0.5 ? rand(18, 70) : rand(-70, -18);
      r.position.set(x, -14, rand(-40, -800));
      r.rotation.set(rand(0, 2), rand(0, 2), rand(0, 2));
      r.castShadow = true;
      this.group.add(r);
      this.recycle.push({ obj: r, span: 900, y: r.position.y, x: r.position.x });
    }
  }

  /* ---------- Level 4: 太空星云 ---------- */
  buildSpace(shadows, dense) {
    const sunDir = new THREE.Vector3(0.55, 0.2, -1);
    this.makeSky(0x04010c, 0x1a0a30, 0x020108, sunDir, 0xffccaa, 1);
    this.lights({
      hemiSky: 0x8866ff, hemiGround: 0x110818, hemiInt: 0.4,
      amb: 0.18, sunColor: 0xffe0c0, sunInt: 1.8, sunDir, shadows
    });
    const rim = new THREE.DirectionalLight(0x4466ff, 0.7);
    rim.position.set(-40, 10, 20);
    this.scene.add(rim);
    this.extraLights.push(rim);

    // starfield
    const count = Math.floor(1400 * dense);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(-400, 400);
      pos[i * 3 + 1] = rand(-250, 250);
      pos[i * 3 + 2] = rand(50, -900);
      const c = new THREE.Color().setHSL(rand(0.5, 0.75), 0.4, rand(0.6, 1));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.2, vertexColors: true, sizeAttenuation: true }));
    this.scene.add(this.stars);

    // planets
    this.addPlanet(-80, 10, -220, 28, planetTex("#c45a32", "#e8b07a", "#6a2a18", 16), true, 0xc48a60);
    this.addPlanet(110, -8, -480, 46, planetTex("#2a6aaa", "#7ec8e8", "#1a3a66", 18), true, 0xaaccff);
    this.addPlanet(-40, 30, -720, 16, planetTex("#aa88cc", "#f0d0ff", "#553377", 10), false, 0);

    // asteroids
    const rock = new THREE.MeshStandardMaterial({ color: 0x6a6058, roughness: 0.85, metalness: 0.2, flatShading: true });
    for (let i = 0; i < 30 * dense; i++) {
      const a = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(1.2, 4), 0), rock);
      a.position.set(rand(-70, 70), rand(-20, 24), rand(-40, -900));
      a.rotation.set(rand(0, 3), rand(0, 3), 0);
      a.userData.spin = new THREE.Vector3(rand(-0.4, 0.4), rand(-0.6, 0.6), rand(-0.3, 0.3));
      a.castShadow = true;
      this.group.add(a);
      this.recycle.push({ obj: a, span: 1000, y: a.position.y, x: a.position.x, spin: true });
    }
  }

  addPlanet(x, y, z, r, tex, rings, ringCol) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.15, emissive: 0x111111, emissiveIntensity: 0.15 });
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), mat);
    g.add(p);
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.06, 32, 20),
      new THREE.MeshBasicMaterial({ color: ringCol || 0x88bbff, transparent: true, opacity: 0.15, side: THREE.BackSide })
    );
    g.add(atmo);
    if (rings) {
      const rt = canvasTex(512, 64, (ctx, w, h) => {
        const grd = ctx.createLinearGradient(0, 0, w, 0);
        grd.addColorStop(0, "rgba(0,0,0,0)");
        grd.addColorStop(0.2, "rgba(220,200,160,0.1)");
        grd.addColorStop(0.4, "rgba(230,210,180,0.85)");
        grd.addColorStop(0.55, "rgba(0,0,0,0.1)");
        grd.addColorStop(0.7, "rgba(200,180,140,0.7)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w, h);
      }, { wrap: false });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.3, r * 2.1, 64),
        new THREE.MeshBasicMaterial({ map: rt, transparent: true, side: THREE.DoubleSide, opacity: 0.85 })
      );
      ring.rotation.x = Math.PI / 2.3;
      g.add(ring);
    }
    g.position.set(x, y, z);
    g.userData.spinY = 0.05;
    this.group.add(g);
    this.anim.push(g);
    this.recycle.push({ obj: g, span: 1400, y, x });
  }

  /* ---------- Level 5: 母舰内部 ---------- */
  buildMothership(shadows, dense) {
    const sunDir = new THREE.Vector3(0, 40, 10);
    this.makeSky(0x05060c, 0x0c1020, 0x03040a, sunDir, 0x66ffee, 0);
    this.lights({
      hemiSky: 0x66c8d0, hemiGround: 0x1a1020, hemiInt: 0.55,
      amb: 0.32, sunColor: 0xc8e8ff, sunInt: 0.9, sunDir, shadows
    });
    const tex = panelTex();
    const wallMat = new THREE.MeshStandardMaterial({
      map: tex, color: 0x8a9aae, metalness: 0.72, roughness: 0.38,
      emissive: 0x0a1c28, emissiveIntensity: 0.22
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x1a4a4a, emissive: 0x2ad0c8, emissiveIntensity: 0.85, metalness: 0.3, roughness: 0.4
    });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x151c28, metalness: 0.82, roughness: 0.3, map: tex });

    const segs = Math.floor(10 * Math.max(0.7, dense));
    for (let i = 0; i < segs; i++) {
      const seg = this.makeCorridorSeg(wallMat, floorMat, glowMat, i);
      seg.position.z = -i * 80;
      this.group.add(seg);
      this.recycle.push({ obj: seg, span: segs * 80, y: 0, x: 0, corridor: true, step: 80 });
    }
    // accent lights along tunnel
    for (let i = 0; i < 8; i++) {
      const col = i % 2 ? 0x44ffee : 0xff4488;
      const l = new THREE.PointLight(col, 1.15, 55, 1.8);
      l.position.set(i % 2 ? 16 : -16, 6, -i * 70);
      this.scene.add(l);
      this.extraLights.push(l);
      this.recycle.push({ obj: l, span: 560, y: 6, x: l.position.x, light: true });
    }
  }

  makeCorridorSeg(wallMat, floorMat, glowMat, i) {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(36, 1, 80), floorMat);
    floor.position.y = -12;
    floor.receiveShadow = true;
    g.add(floor);
    const ceil = floor.clone();
    ceil.position.y = 16;
    g.add(ceil);
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 28, 80), wallMat);
    wallL.position.set(-18, 2, 0);
    wallL.castShadow = true;
    const wallR = wallL.clone();
    wallR.position.x = 18;
    g.add(wallL, wallR);
    // structural ribs
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x8aa0b4, metalness: 0.85, roughness: 0.28 });
    for (const z of [-30, -10, 10, 30]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 0.7), ribMat);
      rib.position.set(0, 15.2, z);
      g.add(rib);
      const rib2 = rib.clone(); rib2.position.y = -11.2; g.add(rib2);
      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 28, 0.5), ribMat);
      sideBar.position.set(-17.4, 2, z);
      g.add(sideBar);
      const sideBar2 = sideBar.clone(); sideBar2.position.x = 17.4; g.add(sideBar2);
    }
    // windows / energy panels (contained glow)
    for (const s of [-1, 1]) {
      for (const z of [-20, 0, 20]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.5, 5.5), glowMat);
        p.position.set(s * 17.35, 3, z);
        g.add(p);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 6.2), ribMat);
        frame.position.set(s * 17.5, 3, z);
        g.add(frame);
      }
    }
    // floor runner lights, modest
    const run = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 70), glowMat);
    run.position.set(0, -11.4, 0);
    g.add(run);
    // hanging pipes
    if (i % 2 === 0) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 20, 8), wallMat);
      pipe.position.set(rand(-10, 10), 8, 0);
      g.add(pipe);
    }
    return g;
  }

  update(dt, playerZ, playerX, cam) {
    if (this.sky) {
      this.sky.position.copy(cam.position);
      if (this.skyMat) this.skyMat.uniforms.uTime.value += dt;
    }
    if (this.waterMat) this.waterMat.uniforms.uTime.value += dt;
    if (this.lavaMat) this.lavaMat.uniforms.uTime.value += dt;
    if (this.stars) this.stars.position.z = playerZ - 200;

    for (const o of this.anim) {
      if (o.userData?.spinY) o.rotation.y += o.userData.spinY * dt;
      if (o.isPointLight) {
        o.intensity = 3.5 + Math.sin(performance.now() * 0.004) * 1.2;
        o.position.z = playerZ - 50;
      }
    }

    const ahead = 850;
    const behind = 80;
    for (const r of this.recycle) {
      const obj = r.obj;
      if (r.spin && obj.userData.spin) {
        obj.rotation.x += obj.userData.spin.x * dt;
        obj.rotation.y += obj.userData.spin.y * dt;
      }
      if (r.billboard) {
        for (const c of obj.children) c.quaternion.copy(cam.quaternion);
      }
      if (obj.position.z > playerZ + behind) {
        const step = r.step || 0;
        if (step) obj.position.z -= r.span;
        else obj.position.z = playerZ - ahead - rand(0, 200);
        if (!r.followX && !r.corridor && !r.light) {
          // keep x roughly, slight jitter for variety except structured
        }
      }
      if (r.followX) {
        obj.position.x = playerX * 0.05;
        obj.position.z = playerZ - 400;
      }
    }

    if (this.sun && this.skyMat) {
      const d = this.skyMat.uniforms.uSunDir.value;
      this.sun.position.set(playerX + d.x * 90, 20 + d.y * 80, playerZ + d.z * 90);
      this.sun.target.position.set(playerX, 2, playerZ - 40);
      this.sun.target.updateMatrixWorld();
    }
  }
}
