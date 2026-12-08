import * as THREE from "three";
import { decorateSky, decorateOcean, decorateVolcano, decorateSpace, buildTrench } from "./scenery.js";
import { BillboardBatch } from "./batch.js";
import { compactModel } from "./aircraft.js";
import { THEMES } from "./themes.js";

/* v5：布景合批。把 userData / 动画里引用到的子物体标记为保留，其余静态网格按材质合并。 */
function markRefs(root, extra = []) {
  const mark = (v, d = 0) => {
    if (!v || typeof v !== "object" || d > 3) return;
    if (v.isObject3D) { v.userData.keep = true; return; }
    if (Array.isArray(v)) { for (const x of v) mark(x, d + 1); return; }
    if (Object.getPrototypeOf(v) === Object.prototype) for (const k in v) mark(v[k], d + 1);
  };
  root.traverse((o) => { if (o !== root) { for (const k in o.userData) if (k !== "keep") mark(o.userData[k]); if (o.userData.tick || o.userData.spinY || o.userData.spin) o.userData.keep = true; } else for (const k in o.userData) mark(o.userData[k]); });
  for (const e of extra) if (e && e.isObject3D) e.userData.keep = true;
}
export function compactScenery(obj, extra = []) {
  if (!obj || !obj.isObject3D) return obj;
  markRefs(obj, extra);
  obj.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  try { compactModel(obj, 3); } catch (err) { console.warn("compact failed", err); }
  return obj;
}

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

/** 远景山脉剪影（多层，带大气透视与边缘光） */
function mountainTex(colors, n = 3, lava = false, hs = 1, fog = 0xffd4b8) {
  const out = [];
  for (let L = 0; L < n; L++) {
    const W = 2048, H = 512;
    const amp = (0.35 + L * 0.12) * Math.min(1.6, hs);
    const t = canvasTex(W, H, (g) => {
      const pts = [];
      const f1 = rand(2, 4), f2 = rand(6, 11), f3 = rand(17, 29), p1 = rand(0, 6), p2 = rand(0, 6);
      for (let x = 0; x <= W; x += 4) {
        const u = x / W * Math.PI * 2;
        let y = Math.sin(u * f1 + p1) * 0.45 + Math.sin(u * f2 + p2) * 0.22 + Math.sin(u * f3) * 0.07 + (Math.random() - 0.5) * 0.03;
        y = Math.abs(y) * 0.8 + 0.1;
        pts.push([x, H - (0.18 + y * amp) * H]);
      }
      const col = colors[L] || colors[colors.length - 1];
      const grd = g.createLinearGradient(0, H * 0.2, 0, H);
      grd.addColorStop(0, col);
      grd.addColorStop(1, "rgba(0,0,0,0.0)");
      g.beginPath(); g.moveTo(0, H);
      for (const [x, y] of pts) g.lineTo(x, y);
      g.lineTo(W, H); g.closePath();
      g.fillStyle = col; g.fill();
      // rim light / snow
      g.save(); g.clip();
      g.strokeStyle = lava ? "rgba(255,120,40,0.55)" : "rgba(255,240,230,0.35)";
      g.lineWidth = lava ? 3 : 5;
      g.beginPath();
      for (const [x, y] of pts) g.lineTo(x, y + 2);
      g.stroke();
      if (lava) {
        for (let i = 0; i < 26; i++) {
          const [x0, y0] = pts[(Math.random() * pts.length) | 0];
          g.strokeStyle = `rgba(255,${irand(60, 140)},20,${rand(0.4, 0.85)})`;
          g.lineWidth = rand(1.5, 4);
          g.beginPath(); g.moveTo(x0, y0);
          let x = x0, y = y0;
          for (let k = 0; k < 8; k++) { x += rand(-14, 14); y += rand(10, 26); g.lineTo(x, y); }
          g.stroke();
        }
      }
      g.restore();
      // 底部渐隐到雾色：与云海 / 海面无缝衔接
      const fc = new THREE.Color(fog);
      const rgb = `${Math.round(fc.r * 255)},${Math.round(fc.g * 255)},${Math.round(fc.b * 255)}`;
      const fade = g.createLinearGradient(0, H * 0.45, 0, H);
      fade.addColorStop(0, `rgba(${rgb},0)`);
      fade.addColorStop(0.75, `rgba(${rgb},${0.75 - L * 0.12})`);
      fade.addColorStop(1, `rgba(${rgb},${0.95 - L * 0.1})`);
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = fade; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over";
    }, { repeatX: 1.6, repeatY: 1 });
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.userData.h = 330 * hs * (1 - L * 0.12);
    t.userData.y = -95 + t.userData.h / 2 - L * 6;
    out.push(t);
  }
  return out;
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

const NOISE_GLSL = `
#ifndef FBM_OCT
#define FBM_OCT 4
#endif
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i + vec3(0,0,0)), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < FBM_OCT; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
`;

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
uniform float uDetail;
${NOISE_GLSL}
void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.7, y));
  col = mix(uBottom, col, smoothstep(-0.4, 0.05, y));
  vec3 sd = normalize(uSunDir);
  float mu = max(dot(dir, sd), 0.0);
  col += uSunColor * (pow(mu, 900.0) * 2.4 + pow(mu, 220.0) * 0.55 + pow(mu, 14.0) * 0.2 + pow(mu, 2.5) * 0.08);
  float haze = 1.0 - smoothstep(0.0, 0.25, abs(y));
  col += uHorizon * haze * 0.18;
  if (uMode > 0.5) {
    // 星云：多层 FBM 体积感
    vec3 p = dir * 2.6 + vec3(0.0, 0.0, uTime * 0.004);
    float n = fbm(p);
    float n2 = fbm(p * 2.2 + vec3(4.0, 1.0, 7.0));
    float dust = smoothstep(0.45, 0.9, fbm(p * 4.0 + 11.0));
    vec3 neb = mix(vec3(0.55, 0.12, 0.75), vec3(0.08, 0.45, 0.95), n2);
    neb = mix(neb, vec3(1.0, 0.45, 0.35), smoothstep(0.62, 0.8, n) * 0.6);
    col += neb * pow(n, 2.2) * 1.25 * (0.6 + 0.4 * uDetail);
    col *= 1.0 - dust * 0.45 * (0.6 + 0.4 * uDetail);
    // 银河带
    float band = exp(-pow(dot(dir, normalize(vec3(0.3, 1.0, 0.25))) * 3.2, 2.0));
    col += vec3(0.7, 0.62, 0.9) * band * (0.25 + 0.5 * fbm(dir * 9.0)) * 0.6;
    // 程序化星点
    vec3 sp = dir * 380.0;
    vec3 ip = floor(sp);
    float st = h31(ip);
    float tw = 0.8 + 0.2 * sin(uTime * 0.8 + st * 40.0);
    col += vec3(0.9, 0.95, 1.0) * step(0.9965, st) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5)) * 2.2 * tw;
  } else if (y > 0.0 && uDetail > 0.5) {
    // 高空卷云
    vec2 cp = dir.xz / (y + 0.12) * 1.2 + vec2(uTime * 0.01, 0.0);
    float c = smoothstep(0.52, 0.85, fbm(vec3(cp, 1.0)));
    col = mix(col, mix(uHorizon, vec3(1.0, 0.97, 0.92), 0.6) + uSunColor * pow(mu, 6.0) * 0.6, c * 0.45 * smoothstep(0.0, 0.25, y));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const WATER_VERT = `
uniform float uTime;
varying vec3 vW;
varying vec3 vN;
varying float vH;
vec3 wave(vec2 p, vec2 d, float k, float a, float s, inout vec3 n) {
  float f = dot(d, p) * k + uTime * s;
  n.x -= d.x * k * a * cos(f);
  n.z -= d.y * k * a * cos(f);
  return vec3(0.0, a * sin(f), 0.0);
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 n = vec3(0.0, 1.0, 0.0);
  vec3 off = vec3(0.0);
  off += wave(wp.xz, normalize(vec2(1.0, 0.3)), 0.055, 0.75, 1.1, n);
  off += wave(wp.xz, normalize(vec2(-0.4, 1.0)), 0.09, 0.42, 1.5, n);
  off += wave(wp.xz, normalize(vec2(0.7, -0.6)), 0.16, 0.2, 2.1, n);
  off += wave(wp.xz, normalize(vec2(-0.9, -0.2)), 0.27, 0.1, 2.9, n);
  wp.xyz += off;
  vH = off.y;
  vN = normalize(n);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSunDir;
uniform vec3 uFog;
uniform float uTime;
uniform float uDetail;
varying vec3 vW;
varying vec3 vN;
varying float vH;
${NOISE_GLSL}
void main() {
  vec3 n = vN;
  if (uDetail > 0.5) {
    // 细节法线：两层滚动噪声
    vec3 q = vec3(vW.xz * 0.3, uTime * 0.35);
    float e = 0.15;
    float a = fbm(q), bx = fbm(q + vec3(e, 0.0, 0.0)), bz = fbm(q + vec3(0.0, e, 0.0));
    n = normalize(n + vec3(a - bx, 0.0, a - bz) * 0.9);
  }
  vec3 V = normalize(cameraPosition - vW);
  vec3 R = reflect(-V, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  vec3 sky = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.6, R.y));
  vec3 L = normalize(uSunDir);
  float spec = pow(max(dot(R, L), 0.0), 500.0) * 2.0 + pow(max(dot(R, L), 0.0), 40.0) * 0.22;
  vec3 water = mix(uDeep, uShallow, clamp(vH * 0.6 + 0.45, 0.0, 1.0) * 0.6);
  float sss = pow(max(dot(V, -L), 0.0), 3.0) * clamp(vH, 0.0, 1.0) * 0.6;
  vec3 col = mix(water + uShallow * sss, sky, fres);
  col += vec3(1.0, 0.95, 0.85) * spec;
  float foam = smoothstep(0.75, 1.15, vH + fbm(vec3(vW.xz * 0.2, uTime)) * 0.5);
  col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.55);
  float d = length(cameraPosition - vW);
  col = mix(col, uFog, smoothstep(250.0, 1100.0, d));
  gl_FragColor = vec4(col, 1.0);
}
`;

const LAVA_FRAG_VERT = `
uniform float uTime;
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += sin(p.x * 0.3 + uTime * 1.5) * 0.15;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const LAVA_FRAG = `
uniform float uTime;
uniform sampler2D uTex;
uniform float uDetail;
uniform vec3 uFog;
varying vec2 vUv;
varying vec3 vW;
${NOISE_GLSL}
void main() {
  vec2 uv = vUv + vec2(uTime * 0.03, uTime * 0.045);
  vec4 t = texture2D(uTex, uv);
  float pulse = 0.92 + 0.08 * sin(uTime * 0.8 + vUv.x * 3.0);
  vec3 col = t.rgb * pulse;
  col += vec3(1.0, 0.35, 0.05) * pow(t.r, 2.0) * 0.5;
  if (uDetail > 0.5) {
    vec3 q = vec3(vW.xz * 0.025, uTime * 0.05);
    float n = fbm(q + fbm(q * 2.0 + uTime * 0.03));
    float cracks = smoothstep(0.5, 0.62, n);
    vec3 crust = vec3(0.06, 0.025, 0.02);
    vec3 hot = mix(vec3(1.1, 0.26, 0.04), vec3(1.8, 0.85, 0.24), smoothstep(0.62, 0.78, n));
    col = mix(crust + t.rgb * 0.25, hot * pulse, cracks);
  }
  float d = length(cameraPosition - vW);
  col = mix(col, uFog, smoothstep(160.0, 720.0, d) * 0.85);
  gl_FragColor = vec4(col, 1.0);
}
`;

const CLOUDSEA_VERT = `
varying vec3 vW;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
`;
const CLOUDSEA_FRAG = `
uniform float uTime;
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uSunDir;
uniform vec3 uFog;
uniform float uDensity;
varying vec3 vW;
${NOISE_GLSL}
void main() {
  vec3 q = vec3(vW.xz * 0.012 + vec2(uTime * 0.01, 0.0), uTime * 0.02);
  float n = fbm(q);
#if FBM_OCT > 4
  float n2 = fbm(q + vec3(normalize(uSunDir).xz * 0.06, 0.0));
#else
  float n2 = n - (vnoise(q * 8.0) - 0.5) * 0.04 - 0.01;
#endif
  float dens = smoothstep(0.38, 0.72, n) * uDensity;
  float light = clamp(0.35 + (n - n2) * 9.0 + (n - 0.5) * 1.2, 0.0, 1.15);
  vec3 col = mix(uShade, uLit, light);
  float d = length(cameraPosition - vW);
  col = mix(col, uFog, smoothstep(300.0, 1200.0, d));
  float a = dens * (1.0 - smoothstep(700.0, 1300.0, d));
  gl_FragColor = vec4(col, a);
}
`;

const EMBER_VERT = `
uniform float uTime;
uniform float uScale;
uniform vec3 uCenter;
attribute float aSeed;
varying float vA;
void main() {
  vec3 p = position;
  float h = 70.0;
  p.y = mod(p.y + uTime * (6.0 + aSeed * 10.0), h) - 18.0;
  p.x += sin(uTime * 0.8 + aSeed * 30.0) * 2.0;
  p.z = uCenter.z + mod(p.z - uCenter.z, 500.0) - 420.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = (0.4 + 0.6 * fract(aSeed * 7.3)) * smoothstep(52.0, 20.0, p.y);
  gl_PointSize = uScale * (1.5 + aSeed * 2.5) * (300.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;
const EMBER_FRAG = `
uniform vec3 uColor;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.0, length(c)) * vA;
  gl_FragColor = vec4(uColor * 1.25, a * 0.8);
}
`;

/* v7：11 个关卡。theme = 场景构建器，base = 首领/弹幕家族（1~5），ground = 地面单位高度，
   tdFog = 俯视雾距，sunVis = 镜头光晕强度，expo = 曝光，music = 配乐曲目 */
export const LEVELS = [
  { id: 1, theme: "sky", base: 1, name: "云海上空", subtitle: "破晓远征", length: 2600, bossName: "云巅空母「曦光」", fog: 0xffd4b8, fogNear: 220, fogFar: 980, tdFog: [120, 560], tdGround: null, groundY: -12, sunVis: 1, expo: 0.9 },
  { id: 2, theme: "ocean", base: 2, name: "海洋与岛屿", subtitle: "碧波航线", length: 2800, bossName: "深海铁卫「利维坦」", fog: 0xb3dff0, fogNear: 240, fogFar: 1100, tdFog: [130, 640], tdGround: -16, groundY: -16, sunVis: 0.85, expo: 0.86 },
  { id: 3, theme: "city", base: 1, name: "雷暴都市", subtitle: "霓虹夜袭", length: 2800, bossName: "雷霆要塞「霹雳」", fog: 0x141a2c, fogNear: 160, fogFar: 900, tdFog: [110, 520], tdGround: -40, groundY: -40, sunVis: 0, expo: 0.95, tint: 0x5a6a8a, line: 0x66aaff },
  { id: 4, theme: "desert", base: 3, name: "沙漠峡谷", subtitle: "流沙之路", length: 2800, bossName: "沙暴巨像「流沙」", fog: 0xe8c48a, fogNear: 200, fogFar: 1000, tdFog: [120, 600], tdGround: -30, groundY: -30, sunVis: 0.8, expo: 0.86, tint: 0xc8a070, line: 0xffb040 },
  { id: 5, theme: "ice", base: 2, name: "极地冰原", subtitle: "冰封航线", length: 2900, bossName: "极地破冰舰「玄冰」", fog: 0xcfe4f4, fogNear: 200, fogFar: 1000, tdFog: [120, 600], tdGround: -24, groundY: -24, sunVis: 0.6, expo: 0.82, tint: 0xd8ecff, line: 0x7ae0ff },
  { id: 6, theme: "volcano", base: 3, name: "火山熔岩", subtitle: "焦土炼狱", length: 2900, bossName: "熔核魔神「祝融」", fog: 0x3a100c, fogNear: 120, fogFar: 720, tdFog: [95, 420], tdGround: -18, groundY: -18, sunVis: 0.55, expo: 0.92 },
  { id: 7, theme: "jungle", base: 5, name: "丛林遗迹", subtitle: "失落神殿", length: 3000, bossName: "青铜神树「建木」", fog: 0x9ab890, fogNear: 180, fogFar: 900, tdFog: [110, 560], tdGround: -28, groundY: -28, sunVis: 0.7, expo: 0.9, tint: 0x8a7a40, line: 0x7aff9a },
  { id: 8, theme: "strato", base: 4, name: "平流层边缘", subtitle: "天穹之缘", length: 3000, bossName: "轨道炮台「天枢」", fog: 0x2a4a8a, fogNear: 300, fogFar: 1600, tdFog: [300, 1800], tdGround: null, groundY: -40, sunVis: 0.9, expo: 0.9, tint: 0xd8dce8, line: 0x9ad8ff },
  { id: 9, theme: "space", base: 4, name: "太空星云", subtitle: "星环远征", length: 3000, bossName: "星云主宰「赫利俄斯」", fog: 0x090614, fogNear: 260, fogFar: 1400, tdFog: [400, 2400], tdGround: null, groundY: -40, sunVis: 0.75, expo: 0.95 },
  { id: 10, theme: "mothership", base: 5, name: "外星母舰", subtitle: "终焉决战", length: 2800, bossName: "外星母核「阿特拉斯」", fog: 0x0a1422, fogNear: 90, fogFar: 760, tdFog: [110, 560], tdGround: -36, groundY: -36, sunVis: 0, expo: 0.92 },
  { id: 11, theme: "rift", base: 5, name: "异次元裂隙", subtitle: "虚空尽头", length: 3000, bossName: "虚空之主「混沌」", fog: 0x1a0828, fogNear: 200, fogFar: 1100, tdFog: [140, 700], tdGround: -34, groundY: -34, sunVis: 0, expo: 0.95, tint: 0x6a3aa8, line: 0xff5af0, scale: 1.15 }
];

/* v6 俯视镜头参数：布景只能在战斗平面（y=4）以下；纵向压缩 / 横向收拢，适配俯视画面 */
const TD_CAP = 1.5;          // 布景最高点（战斗平面 y=4 以下 2.5）
const TD_XK = 0.5;           // 横向收拢
const TD_ZK = 0.3;           // 纵向压缩（布景间距）
const TD_AHEAD = 85, TD_SPREAD = 230, TD_BEHIND = 48;
const _tdBox = new THREE.Box3();

export class World {
  constructor(scene, fogScene = null) {
    this.scene = scene;
    this.fogScene = fogScene || scene;
    this.distScale = 1;
    this.capGround = null;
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
    this.layers = [];
    this.cloudSeas = [];
    this.clouds = [];
    this.cloudBatch = null;
    this.embers = [];
    this.detail = 1;
    this.hasSun = true;
    this.time = 0;
    this.oct = 4;
    this.ticks = [];
    this.pieces = [];
    this.pending = [];
    this.k = 0.35;
    this.needAlign = true;
    this.startPZ = null;
    this.lp = 0;
    this.grounds = [];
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
    this.ticks = [];
    this.pieces = [];
    this.pending = [];
    this.needAlign = true;
    this.startPZ = null;
    this.layers = [];
    this.cloudSeas = [];
    this.clouds = [];
    this.embers = [];
    for (const g of this.grounds) for (const t of g.texs) t.dispose();
    this.grounds = [];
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
    this.fogScene.fog = null;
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
        uMode: { value: mode },
        uDetail: { value: this.detail }
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      defines: { FBM_OCT: this.oct },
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
      const ms = shadows === "ultra" ? 2048 : 1024; // v5：只给玩家附近区域一张小阴影图
      this.sun.shadow.mapSize.set(ms, ms);
      this.sun.shadow.radius = shadows === "ultra" ? 3 : 1.5;
      this.sun.shadow.normalBias = 0.02;
      const s = shadows === "ultra" ? 34 : 26;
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

  /** 关卡大场面：at = 关卡内飞行距离触发（0 = 开局即在前方），z = 相对玩家的前方距离 */
  setPiece(factory, opt) { this.pending.push({ factory, ...opt, prebuilt: null }); }

  spawnPiece(pc) {
    const obj = pc.prebuilt || compactScenery(pc.factory());
    pc.prebuilt = null;
    obj.visible = true;
    obj.position.set((pc.x || 0) * TD_XK, pc.y || 0, this.lp + (pc.z || -600) * TD_ZK);
    this.group.add(obj);
    this.tdCap(obj);
    const bb = new THREE.Box3().setFromObject(obj);
    const piece = { obj, tick: pc.tick, name: pc.name, minZ: bb.min.z - obj.position.z };
    this.pieces.push(piece);
    return piece;
  }

  build(level, quality = "high") {
    this.clear();
    this.level = level;
    this.quality = quality;
    const shadows = quality === "ultra" ? "ultra" : quality === "high" ? "high" : quality === "medium" ? "med" : false;
    const dense = quality === "low" ? 0.45 : quality === "medium" ? 0.75 : quality === "ultra" ? 1.4 : 1;
    this.detail = quality === "ultra" || quality === "high" ? 1 : quality === "medium" ? 0.45 : 0.35;
    this.oct = quality === "ultra" ? 6 : quality === "high" ? 4 : quality === "medium" ? 3 : 2;
    const info = LEVELS[level - 1];
    this.theme = info.theme;
    this.hasSun = info.sunVis > 0;
    const tf = info.tdFog;
    this.fogScene.fog = new THREE.Fog(info.fog, tf ? tf[0] : info.fogNear, tf ? tf[1] : info.fogFar);
    this.capGround = info.tdGround;
    const T = info.theme;
    if (T === "sky") this.buildSkySea(shadows, dense);
    else if (T === "ocean") this.buildOcean(shadows, dense);
    else if (T === "volcano") this.buildVolcano(shadows, dense);
    else if (T === "space") this.buildSpace(shadows, dense);
    else if (T === "mothership") this.buildMothership(shadows, dense);
    else if (THEMES[T]) THEMES[T](this, shadows, dense, info);
    else this.buildSkySea(shadows, dense);
    // v5：合并静态布景；途中大场面提前建好（避免飞行途中临时建模卡顿）
    const emits = this.recycle.map((r) => r.emit).filter(Boolean);
    for (const r of this.recycle) if (!r.billboard) compactScenery(r.obj, emits);
    for (const L of this.layers) compactScenery(L.obj);
    for (const pc of this.pending) { pc.prebuilt = compactScenery(pc.factory()); }
    // v6：俯视适配——收拢 / 压缩 / 限高
    for (const r of this.recycle) {
      if (r.step || r.followX) continue;
      r.obj.position.x *= TD_XK;
      r.obj.position.z *= TD_ZK;
      this.tdCap(r.obj);
    }
    this.group.traverse((o) => { if (o.isMesh && !o.userData.castOK) o.castShadow = false; });
  }
  /** v6：布景限高——不允许任何布景高过战斗平面（俯视镜头下会挡住战斗）。
   *  贴地物体按比例压低高度（俯视时几乎看不出），悬浮物体整体下移。 */
  tdCap(obj) {
    if (!obj || obj.isLight || !obj.isObject3D) return;
    obj.updateMatrixWorld(true);
    _tdBox.setFromObject(obj);
    if (_tdBox.isEmpty()) return;
    const top = _tdBox.max.y, bot = _tdBox.min.y;
    if (top <= TD_CAP) return;
    const g = this.capGround;
    if (obj.userData.tdSY == null) obj.userData.tdSY = obj.scale.y;
    const squash = (b) => {
      const k = Math.max(0.05, (TD_CAP - b) / Math.max(0.01, top - b));
      obj.scale.y *= k;
      obj.position.y = b + (obj.position.y - b) * k;
    };
    if (g != null && bot < g + 4) { squash(bot); return; }
    const dy = top - TD_CAP;
    if (g != null && bot - dy < g + 1) {
      obj.position.y -= Math.max(0, bot - (g + 1));
      _tdBox.setFromObject(obj);
      const t2 = _tdBox.max.y, b2 = _tdBox.min.y;
      if (t2 > TD_CAP) { const k = Math.max(0.05, (TD_CAP - b2) / Math.max(0.01, t2 - b2)); obj.scale.y *= k; obj.position.y = b2 + (obj.position.y - b2) * k; }
      return;
    }
    obj.position.y -= dy;
  }

  /** 预热用：临时把预建的大场面挂到场景中以便统一编译着色器 */
  prebuiltPieces() { return this.pending.map((p) => p.prebuilt).filter(Boolean); }

  /* ---------- Level 1: 云海上空 ---------- */
  buildSkySea(shadows, dense) {
    const sunDir = new THREE.Vector3(0.42, 0.22, -1);
    this.makeSky(0x2c4d96, 0xeea072, 0xc0705c, sunDir, 0xffd8a0, 0);
    this.lights({
      hemiSky: 0xffd2a8, hemiGround: 0x8a4a3a, hemiInt: 0.75,
      amb: 0.42, sunColor: 0xffd2a0, sunInt: 2.35, sunDir, shadows
    });
    // low sea of clouds
    const nLow = Math.floor(55 * dense);
    for (let i = 0; i < nLow; i++) this.addCloud(rand(-220, 220), rand(-24, -14), rand(-40, -1000), 1.4);
    // mid / flying-height wisps on the sides
    const nMid = Math.floor(28 * dense);
    for (let i = 0; i < nMid; i++) {
      const side = Math.random() > 0.5 ? rand(42, 180) : rand(-180, -42);
      this.addCloud(side, rand(-4, 16), rand(-40, -900), 1.0);
    }
    // distant mountain silhouettes BELOW the cloud sea, out of the flight corridor
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a3040, roughness: 1, metalness: 0, flatShading: true, fog: true });
    for (let i = 0; i < (this.quality === "low" ? 14 * dense : 0); i++) {
      const h = rand(40, 90);
      const m = new THREE.Mesh(new THREE.ConeGeometry(rand(22, 50), h, 5), mat);
      const x = Math.random() > 0.5 ? rand(90, 300) : rand(-300, -90);
      m.position.set(x, -22 - h * 0.5, rand(-400, -1200));
      m.receiveShadow = true;
      this.group.add(m);
      this.recycle.push({ obj: m, span: 1200, y: m.position.y, x: m.position.x });
    }
    this.addCloudSea(-13, 0xf0d0c0, 0x7a5068, 0xf0c4ac, 0.78);
    if (this.quality === "ultra") this.addCloudSea(-26, 0xf0c8c0, 0x6a4a60, 0xffd4b8, 0.55);
    this.addParallax(mountainTex(["#9a7088", "#6e4a6a", "#4a3050"], 3, false, 1, 0xffd4b8), 3, 0xffc8b0);
    this.addLightShafts(0xffe0b0, 0.05);
    decorateSky(this, dense);
  }

  /* v5：云朵全部进一个批次（1 个 draw call，带雾效），不再每朵云一个材质 + 多个网格 */
  addCloud(x, y, z, scale = 1) {
    const g = new THREE.Object3D();
    const color = new THREE.Color().setHSL(0.07, 0.26, rand(0.74, 0.9));
    const op = rand(0.42, 0.78);
    const puffs = [];
    const n = 3 + irand(0, 4);
    for (let i = 0; i < n; i++) {
      const s = rand(14, 32) * scale;
      puffs.push({ x: rand(-10, 10) * scale, y: rand(-2, 2), z: rand(-8, 8) * scale, w: s, h: s * rand(0.4, 0.65) });
    }
    g.position.set(x, y, z);
    this.group.add(g);
    this.clouds.push({ g, color, op, puffs });
    this.recycle.push({ obj: g, span: 1100, y, x });
  }
  drawClouds() {
    if (!this.cloudBatch) this.cloudBatch = new BillboardBatch(this.scene, { max: 900, map: this.cloudTex, tint: false, blending: THREE.NormalBlending, renderOrder: -1, fog: true, name: "clouds" });
    const b = this.cloudBatch;
    b.begin();
    const gz = this.group.position.z;
    this.clouds.sort((a, c) => a.g.position.z - c.g.position.z);
    for (const c of this.clouds) {
      const p = c.g.position;
      for (const q of c.puffs) b.push(p.x + q.x, Math.min(p.y + q.y, TD_CAP - 3 - q.h * 0.25), p.z + q.z + gz, q.w, q.h, c.color, c.op);
    }
    b.end();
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
    this.makeSky(0x1f6fc8, 0x9fd0f0, 0x87c6e8, sunDir, 0xfff0c8, 0);
    this.lights({
      hemiSky: 0xcfefff, hemiGround: 0x1a4a58, hemiInt: 0.75,
      amb: 0.4, sunColor: 0xfff0d0, sunInt: 2.3, sunDir, shadows
    });
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x0c4a70) },
        uShallow: { value: new THREE.Color(0x2fa8b8) },
        uSkyTop: { value: new THREE.Color(0x3a8ad8) },
        uSkyHorizon: { value: new THREE.Color(0xd8f0ff) },
        uFog: { value: new THREE.Color(LEVELS[1].fog) },
        uDetail: { value: this.detail },
        uSunDir: { value: sunDir.clone().normalize() }
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      defines: { FBM_OCT: this.oct },
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1600, this.quality === "ultra" ? 220 : this.quality === "low" ? 60 : 140, this.quality === "ultra" ? 260 : this.quality === "low" ? 70 : 160), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -16, -400);
    water.receiveShadow = true;
    water.frustumCulled = false;
    this.group.add(water);
    this.anim.push(water);
    this.recycle.push({ obj: water, span: 1200, y: -16, x: 0, followX: true });


    // rock arches
    const rock = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 0.8, metalness: 0.1 });
    for (let i = 0; i < 3 * dense; i++) {
      const a = new THREE.Mesh(new THREE.TorusGeometry(rand(8, 14), rand(1.2, 2), 8, 18, Math.PI), rock);
      a.rotation.set(0, 0, 0);
      a.position.set((Math.random() < 0.5 ? -1 : 1) * rand(30, 70), -14, rand(-100, -800));
      a.castShadow = true;
      this.group.add(a);
      this.recycle.push({ obj: a, span: 1000, y: a.position.y, x: a.position.x });
    }
    // a few clouds high
    for (let i = 0; i < 18 * dense; i++) this.addCloud(rand(-150, 150), rand(18, 40), rand(-40, -800));
    this.addParallax(mountainTex(["#8fb8c8", "#5e8ea4", "#3e6a80"], 3, false, 0.35, 0xb3dff0), 3, 0xb3dff0);
    this.addLightShafts(0xfff4d0, 0.035);
    decorateOcean(this, dense);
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
      hemiSky: 0xff7a3a, hemiGround: 0x2a0a08, hemiInt: 0.85,
      amb: 0.42, sunColor: 0xff9a5a, sunInt: 1.75, sunDir, shadows
    });
    const lavaLight = new THREE.PointLight(0xff5510, 4, 180, 1.4);
    lavaLight.position.set(0, 8, -40);
    this.scene.add(lavaLight);
    this.extraLights.push(lavaLight);
    this.anim.push(lavaLight);

    const tex = lavaTex();
    this.lavaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTex: { value: tex }, uDetail: { value: this.detail }, uFog: { value: new THREE.Color(0x3a100c) } },
      vertexShader: LAVA_FRAG_VERT,
      fragmentShader: LAVA_FRAG,
      defines: { FBM_OCT: this.oct },
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 1400, 40, 60), this.lavaMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -18, -400);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.recycle.push({ obj: ground, span: 1200, y: -18, x: 0, followX: true });

    const rock = new THREE.MeshStandardMaterial({ color: 0x5a3c30, roughness: 0.9, metalness: 0.15, flatShading: true }); // v6：俯视下提亮岩石
    const n = Math.floor(8 * dense);
    const lavaGlow = new THREE.MeshStandardMaterial({
      color: 0xff3300, emissive: 0xff2a00, emissiveIntensity: 1.3, roughness: 0.5
    });
    for (let i = 0; i < n; i++) {
      const side = Math.random() > 0.5 ? rand(40, 100) : rand(-100, -40);
      const vol = new THREE.Group();
      const hh = rand(20, 44);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(rand(9, 18), hh, 6), rock);
      vol.add(cone);
      const crater = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), lavaGlow);
      crater.position.y = hh * 0.42;
      crater.scale.y = 0.45;
      vol.add(crater);
      vol.position.set(side, -12, rand(-60, -900));
      vol.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(vol);
      this.recycle.push({ obj: vol, span: 1000, y: vol.position.y, x: side, emit: crater });
    }
    // rocks only on corridor edges
    for (let i = 0; i < 18 * dense; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(2, 6), 0), rock);
      const x = Math.random() > 0.5 ? rand(26, 70) : rand(-70, -26);
      r.position.set(x, -15, rand(-40, -800));
      r.rotation.set(rand(0, 2), rand(0, 2), rand(0, 2));
      r.castShadow = true;
      this.group.add(r);
      this.recycle.push({ obj: r, span: 900, y: r.position.y, x: r.position.x });
    }
    this.addParallax(mountainTex(["#5a2418", "#3a1610", "#22100c"], 3, true, 1.25, 0x3a100c), 3, 0x7a2412);
    this.addEmbers(Math.floor(650 * dense), 0xff7a2a);
    this.addSmokeColumns(Math.floor(8 * dense));
    decorateVolcano(this, dense);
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
      a.position.set((Math.random() < 0.5 ? -1 : 1) * rand(26, 80), rand(-20, 30), rand(-40, -900));
      a.rotation.set(rand(0, 3), rand(0, 3), 0);
      a.userData.spin = new THREE.Vector3(rand(-0.4, 0.4), rand(-0.6, 0.6), rand(-0.3, 0.3));
      a.castShadow = true;
      this.group.add(a);
      this.recycle.push({ obj: a, span: 1000, y: a.position.y, x: a.position.x, spin: true });
    }
    this.addGiantPlanet();
    this.addStarLayers(dense);
    decorateSpace(this, dense);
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
    g.position.set(x, Math.min(y, -60 - r * 2.4), z); // v6：行星沉到战场下方深处（俯视远景）
    g.userData.spinY = 0.05;
    this.group.add(g);
    this.anim.push(g);
    this.recycle.push({ obj: g, span: 1400, y, x });
  }

  /* ---------- Level 5: 母舰内部 ---------- */
  buildMothership(shadows, dense) {
    const sunDir = new THREE.Vector3(0.3, 0.6, -1);
    this.makeSky(0x04060e, 0x10203a, 0x03040a, sunDir, 0x88ccff, 1);
    this.skyMat.uniforms.uDetail.value = this.detail * 0.6;
    this.lights({
      hemiSky: 0x8ad0e8, hemiGround: 0x2a2438, hemiInt: 0.95,
      amb: 0.42, sunColor: 0xc8e8ff, sunInt: 1.6, sunDir, shadows
    });
    buildTrench(this, dense);
    this.addTunnelCore();
    this.addEmbers(Math.floor(260 * dense), 0x44ffee);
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

  /* ---------- 远景视差层 / 云海 / 余烬 等「史诗级」背景 ---------- */
  addParallax(textures, n, tint) {
    const dists = [840, 760, 680, 600];
    for (let i = 0; i < Math.min(n, textures.length); i++) {
      const t = textures[i];
      const H = t.userData.h || 300;
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, color: 0xffffff });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3600, H), mat);
      m.renderOrder = -5 + i;
      m.frustumCulled = false;
      this.group.add(m);
      this.layers.push({ obj: m, dist: dists[i], y: t.userData.y ?? -150 + H / 2, par: 0.06 + i * 0.05, td: false });
    }
  }

  addCloudSea(y, lit, shade, fog, density) {
    if (this.quality === "low") return;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: rand(0, 100) }, uLit: { value: new THREE.Color(lit) }, uShade: { value: new THREE.Color(shade) },
        uSunDir: { value: new THREE.Vector3(0.42, 0.22, -1).normalize() }, uFog: { value: new THREE.Color(fog) }, uDensity: { value: density }
      },
      vertexShader: CLOUDSEA_VERT, fragmentShader: CLOUDSEA_FRAG,
      defines: { FBM_OCT: this.oct },
      transparent: true, depthWrite: false, side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.renderOrder = -3;
    m.frustumCulled = false;
    this.group.add(m);
    this.cloudSeas.push(m);
  }

  addLightShafts(color, opacity) {
    if (this.quality === "low") return;
    const tex = canvasTex(64, 512, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, "rgba(255,255,255,0)");
      grd.addColorStop(0.25, "rgba(255,255,255,0.9)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      const sg = g.createLinearGradient(0, 0, w, 0);
      sg.addColorStop(0, "rgba(0,0,0,1)"); sg.addColorStop(0.5, "rgba(0,0,0,0)"); sg.addColorStop(1, "rgba(0,0,0,1)");
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = sg; g.fillRect(0, 0, w, h);
    }, { wrap: false });
    const grp = new THREE.Group();
    const n = this.quality === "ultra" ? 9 : 6;
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: opacity * rand(0.6, 1.3), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(rand(30, 70), 700), mat);
      m.position.set(rand(-260, 260), 120, rand(-60, 60));
      m.rotation.z = -0.35 + rand(-0.12, 0.12);
      grp.add(m);
    }
    grp.renderOrder = -2;
    this.group.add(grp);
    this.layers.push({ obj: grp, dist: 520, y: 40, par: 0.3, td: false });
  }

  addEmbers(count, color) {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(-130, 130);
      pos[i * 3 + 1] = rand(0, 70);
      pos[i * 3 + 2] = rand(-500, 0);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uCenter: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(color) } },
      vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    this.group.add(p);
    this.embers.push(p);
  }

  addSmokeColumns(n) {
    const tex = cloudSpriteTex();
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      const x = Math.random() > 0.5 ? rand(40, 160) : rand(-160, -40);
      for (let k = 0; k < 7; k++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color().setHSL(0.03, 0.3, rand(0.08, 0.16)), transparent: true, opacity: 0.6 - k * 0.06, depthWrite: false }));
        const sz = 14 + k * 9;
        s.scale.set(sz, sz, 1);
        s.position.set(Math.sin(k * 0.8) * k * 2.5, k * 11, 0);
        g.add(s);
      }
      g.position.set(x, -4, rand(-100, -900));
      this.group.add(g);
      this.recycle.push({ obj: g, span: 1000, y: g.position.y, x, smoke: true });
    }
  }

  addGiantPlanet() {
    const tex = planetTex("#6a3a8a", "#e0a0ff", "#2a1a5a", 22);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.0, fog: false, emissive: 0x1a0a2a, emissiveIntensity: 0.3 });
    const g = new THREE.Group();
    const r = 230;
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), mat));
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 64, 48), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x9a7aff) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(uColor * 1.6, f); }`,
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false
    }));
    g.add(atmo);
    const ringTex = canvasTex(1024, 32, (ctx, w, h) => {
      for (let x = 0; x < w; x++) {
        const a = (0.25 + 0.6 * Math.abs(Math.sin(x * 0.05) * Math.sin(x * 0.013))) * (x > 40 && x < w - 20 ? 1 : 0);
        ctx.fillStyle = `rgba(${200 + (x % 40)},${180 + (x % 30)},${230},${a})`;
        ctx.fillRect(x, 0, 1, h);
      }
    }, { wrap: false });
    const ringGeo = new THREE.RingGeometry(r * 1.35, r * 2.3, 128, 1);
    const uv = ringGeo.attributes.uv; const pp = ringGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) { const d = Math.hypot(pp.getX(i), pp.getY(i)); uv.setXY(i, (d - r * 1.35) / (r * 0.95), 0.5); }
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false, opacity: 0.42 }));
    ring.rotation.set(Math.PI / 2.25, 0.25, 0);
    g.add(ring);
    g.userData.spinY = 0.01;
    this.group.add(g);
    this.anim.push(g);
    this.layers.push({ obj: g, dist: 1250, y: -40, par: 0.02, xOff: -520, td: { x: -230, y: -560, dz: -140 } });
  }

  addStarLayers(dense) {
    for (let L = 0; L < 2; L++) {
      const count = Math.floor((L ? 900 : 1600) * dense);
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = rand(-700, 700); pos[i * 3 + 1] = rand(-400, 400); pos[i * 3 + 2] = rand(-200, 200);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size: L ? 2.2 : 1.3, sizeAttenuation: false, color: L ? 0xcfe0ff : 0xffffff, transparent: true, opacity: L ? 0.9 : 0.6, fog: false, depthWrite: false }));
      p.frustumCulled = false;
      this.group.add(p);
      this.layers.push({ obj: p, dist: 700 - L * 200, y: 0, par: 0.1 + L * 0.2, td: { y: -440 + L * 40, dz: -60 } });
    }
  }

  addTunnelCore() {
    const tex = cloudSpriteTex();
    const g = new THREE.Group();
    const s1 = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x44ffee, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s1.scale.set(90, 90, 1);
    const s2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffa040, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s2.scale.set(160, 120, 1);
    g.add(s2, s1);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(30, 1.2, 12, 64), new THREE.MeshBasicMaterial({ color: 0x66ffee, fog: false, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending }));
    ring.name = "ring";
    g.add(ring);
    this.group.add(g);
    this.layers.push({ obj: g, dist: 300, y: 3, par: 0.9, pulse: true, td: false });
  }

  update(dt, playerZ, playerX, cam) {
    this.time += dt;
    // 近景视差减速：布景组以 k 倍速度随镜头前移，地面相对速度降为 (1-k)
    const gz = playerZ * this.k;
    this.group.position.z = gz;
    const lp = playerZ - gz;
    if (this.needAlign) {
      // 重建关卡时把布景整体平移到当前位置附近，保持原有纵深分布
      for (const r of this.recycle) if (!r.step) r.obj.position.z += lp;
      for (const r of this.recycle) if (r.step) r.obj.position.z += Math.round(lp / 80) * 80;
      this.needAlign = false;
      this.startPZ = playerZ;
    }
    this.lp = lp;
    if (this.sky) {
      this.sky.position.copy(cam.position);
      if (this.skyMat) this.skyMat.uniforms.uTime.value += dt;
    }
    if (this.waterMat) this.waterMat.uniforms.uTime.value += dt;
    if (this.lavaMat) this.lavaMat.uniforms.uTime.value += dt;
    if (this.stars) { this.stars.position.z = playerZ - 200; this.stars.position.y = -262; }
    const camLZ = cam.position.z - gz;
    for (const L of this.layers) {
      if (L.td === false) { L.obj.visible = false; continue; }
      if (L.td) {
        // v6：远景层平铺在战斗平面下方深处
        L.obj.position.set(cam.position.x * (1 - L.par) + (L.td.x || 0), L.td.y, camLZ + (L.td.dz ?? -60));
        if (L.td.flat) L.obj.rotation.set(-Math.PI / 2, 0, L.td.rot || 0);
      } else L.obj.position.set(cam.position.x * (1 - L.par) + (L.xOff || 0), L.y, camLZ - L.dist);
      if (L.pulse) {
        const k = 1 + Math.sin(this.time * 0.8) * 0.05;
        L.obj.scale.setScalar(k);
        const r = L.obj.getObjectByName("ring");
        if (r) r.rotation.z += dt * 0.3;
      }
    }
    // v7：贴图地面——平面跟随镜头，贴图偏移与卷动同步（看起来是静止的大地）
    for (const g of this.grounds) {
      const pz = lp - (g.ahead ?? 300);
      g.mesh.position.set(playerX * 0.05, g.y, pz);
      for (const t of g.texs) t.offset.y = -t.repeat.y * pz / g.H + (g.drift ? this.time * g.drift : 0);
    }
    for (const c of this.cloudSeas) {
      c.material.uniforms.uTime.value += dt;
      c.position.x = cam.position.x;
      c.position.z = camLZ - 300;
    }
    for (const e of this.embers) {
      e.material.uniforms.uTime.value += dt;
      e.material.uniforms.uCenter.value.set(playerX, 0, lp);
    }
    for (const o of this.anim) {
      if (o.userData?.spinY) o.rotation.y += o.userData.spinY * dt;
      if (o.isPointLight) {
        o.intensity = 3.5 + Math.sin(this.time * 1.2) * 0.6;
        o.position.z = playerZ - 22;
      }
    }
    for (const o of this.ticks) o.userData.tick(o, dt, this.time);
    if (this.clouds.length || this.cloudBatch) this.drawClouds();

    // 大场面
    const dist = this.startPZ == null ? 0 : this.startPZ - playerZ;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (dist >= (this.pending[i].at || 0) * this.distScale) { this.spawnPiece(this.pending[i]); this.pending.splice(i, 1); }
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const pc = this.pieces[i];
      if (pc.tick) pc.tick(pc.obj, dt, this.time);
      if (pc.obj.position.z + pc.minZ > lp + 120) { this.group.remove(pc.obj); this.pieces.splice(i, 1); }
    }

    const ahead = TD_AHEAD;
    const behind = TD_BEHIND;
    for (const r of this.recycle) {
      const obj = r.obj;
      if (r.spin && obj.userData.spin) {
        obj.rotation.x += obj.userData.spin.x * dt;
        obj.rotation.y += obj.userData.spin.y * dt;
      }
      if (r.billboard) {
        for (const c of obj.children) c.quaternion.copy(cam.quaternion);
      }
      if (obj.position.z > lp + (r.step ? behind + 40 : behind)) {
        const step = r.step || 0;
        if (step) obj.position.z -= r.span;
        else {
          obj.position.z = lp - ahead - rand(0, TD_SPREAD);
          const x0 = obj.position.x;
          if (r.onRecycle) {
            obj.scale.y = obj.userData.tdSY || obj.scale.y;
            r.onRecycle(obj);
            if (obj.position.x !== x0) obj.position.x *= TD_XK;
            this.tdCap(obj);
          }
        }
      }
      if (r.followX) {
        obj.position.x = playerX * 0.05;
        obj.position.z = lp - 400;
      }
    }

    if (this.sun && this.skyMat) {
      const d = this.skyMat.uniforms.uSunDir.value;
      // v6：俯视镜头下用更陡的光照方向（顶面受光、阴影短），阴影区域对准战场中心
      const l = Math.hypot(d.x, Math.max(d.y, 1.25), d.z) || 1;
      this.sun.position.set(d.x / l * 110, -4 + Math.max(d.y, 1.25) / l * 110, playerZ - 20 + d.z / l * 110);
      this.sun.target.position.set(0, -4, playerZ - 20);
      this.sun.target.updateMatrixWorld();
    }
  }
}
