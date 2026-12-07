import * as THREE from "three";

/**
 * 批量广告牌渲染器：一个 draw call 画成百上千个面向镜头的发光粒子 / 曳光弹 / 闪电段。
 * 每帧 begin() → push…() → end()，零对象分配。
 *   mode "point"  : 正方形广告牌（世界尺寸或屏幕固定尺寸）
 *   mode "stretch": 沿速度方向在屏幕上拉长的曳光（长度为视空间单位，保证任何角度都细长可见）
 *   mode "segment": 从 A 到 B 的带状线段（闪电）
 * 纹理：tint=true 时 R 通道为辉光透明度、G 通道为白色弹芯；tint=false 时直接使用纹理颜色。
 */
export class BillboardBatch {
  constructor(scene, { max = 512, map, blending = THREE.AdditiveBlending, depthTest = true, renderOrder = 0, mode = "point", screen = false, tint = true, name = "batch", fog = false } = {}) {
    this.max = max;
    this.n = 0;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("uv", base.getAttribute("uv"));
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.dir = new Float32Array(max * 3);
    this.size = new Float32Array(max * 2);
    const mk = (arr, n) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(this.pos, 3); this.aCol = mk(this.col, 4); this.aDir = mk(this.dir, 3); this.aSize = mk(this.size, 2);
    g.setAttribute("iPos", this.aPos); g.setAttribute("iCol", this.aCol); g.setAttribute("iDir", this.aDir); g.setAttribute("iSize", this.aSize);
    g.instanceCount = 0;
    this.geo = g;
    const defines = {};
    if (mode === "stretch") defines.STRETCH = 1;
    if (mode === "segment") defines.SEGMENT = 1;
    if (screen) defines.SCREEN = 1;
    if (tint) defines.TINT = 1;
    this.mat = new THREE.ShaderMaterial({
      defines,
      uniforms: fog ? THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: map } }]) : { map: { value: map } },
      fog,
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec4 iCol; attribute vec3 iDir; attribute vec2 iSize;
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv; vCol = iCol;
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          vec2 axis = vec2(0.0, 1.0);
          #if defined(STRETCH) || defined(SEGMENT)
            vec4 mvB = viewMatrix * vec4(iPos + iDir, 1.0);
            vec4 c0 = projectionMatrix * mv; vec4 c1 = projectionMatrix * mvB;
            vec2 sd = c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3);
            sd = vec2(sd.x / projectionMatrix[0][0], sd.y / projectionMatrix[1][1]);
            float l = length(sd);
            axis = l > 1e-6 ? sd / l : vec2(0.0, 1.0);
          #endif
          vec2 perp = vec2(axis.y, -axis.x);
          #ifdef SEGMENT
            mv = mix(mv, mvB, position.y + 0.5);
            vec2 o = perp * position.x * iSize.x;
          #else
            vec2 o = perp * position.x * iSize.x + axis * position.y * iSize.y;
          #endif
          #ifdef SCREEN
            mv.xy += o * (-mv.z);
          #else
            mv.xy += o;
          #endif
          gl_Position = projectionMatrix * mv;
          #ifdef USE_FOG
            vFogDepth = -mv.z;
          #endif
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map;
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_fragment>
        void main() {
          vec4 t = texture2D(map, vUv);
          #ifdef TINT
            vec3 c = mix(vCol.rgb, vec3(1.0), t.g);
            float a = t.r * vCol.a;
          #else
            vec3 c = t.rgb * vCol.rgb;
            float a = t.a * vCol.a;
          #endif
          if (a < 0.004) discard;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, depthTest, blending, side: THREE.DoubleSide
    });
    if (fog) this.mat.uniforms.map.value = map;
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.name = name;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** 位置、宽、长、颜色(THREE.Color 线性)、透明度、方向(可选) */
  push(x, y, z, w, h, c, a, dx = 0, dy = 0, dz = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    const p = i * 3, q = i * 4, s = i * 2;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.dir[p] = dx; this.dir[p + 1] = dy; this.dir[p + 2] = dz;
    this.col[q] = c.r; this.col[q + 1] = c.g; this.col[q + 2] = c.b; this.col[q + 3] = a;
    this.size[s] = w; this.size[s + 1] = h;
  }
  end() {
    const n = this.n;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const [a, k] of [[this.aPos, 3], [this.aCol, 4], [this.aDir, 3], [this.aSize, 2]]) {
      a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true;
    }
  }
}

/** 辉光纹理：R=柔和光晕，G=白色核心（用于 TINT 模式） */
export function glowCoreTex(size = 64, core = 0.28, soft = 1.0) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d");
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1;
    const r = Math.sqrt(dx * dx + dy * dy);
    const glow = Math.max(0, 1 - r) ** (1.6 * soft);
    const k = Math.max(0, 1 - r / core);
    const i = (y * size + x) * 4;
    img.data[i] = Math.round(255 * Math.min(1, glow * 1.15));
    img.data[i + 1] = Math.round(255 * Math.min(1, k * 1.6));
    img.data[i + 2] = 0; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 曳光纹理：竖向胶囊，中间一条白芯 */
export function tracerTex(w = 32, h = 128) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w * 2 - 1;           // -1..1 横向
    const v = (y + 0.5) / h;                   // 0(尾) .. 1(头)；canvas y 向下 => flipY 后头在上
    const vv = 1 - v;
    const along = Math.min(1, vv / 0.18) * Math.min(1, (1 - vv) / 0.06); // 头部圆、尾部渐隐
    const tail = 0.35 + 0.65 * vv;             // 越靠近头部越亮
    const glow = Math.max(0, 1 - Math.abs(u)) ** 1.4 * along * tail;
    const core = Math.max(0, 1 - Math.abs(u) / 0.32) * Math.min(1, vv / 0.3) * Math.min(1, (1 - vv) / 0.1);
    const i = (y * w + x) * 4;
    img.data[i] = Math.round(255 * Math.min(1, glow * 1.2));
    img.data[i + 1] = Math.round(255 * Math.min(1, core * 1.3));
    img.data[i + 2] = 0; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 光束横截面纹理（闪电 / 激光段）：横向渐隐 + 白芯，纵向均匀 */
export function beamTex(w = 32, h = 8) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w * 2 - 1;
    const i = (y * w + x) * 4;
    img.data[i] = Math.round(255 * Math.max(0, 1 - Math.abs(u)) ** 1.3);
    img.data[i + 1] = Math.round(255 * Math.max(0, 1 - Math.abs(u) / 0.3));
    img.data[i + 2] = 0; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
