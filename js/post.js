import * as THREE from "three";

/**
 * 苍穹征途 · 电影级后期：热浪扭曲 + 屏幕空间体积光（God Rays）+ 镜头光晕 + 色差 + 暗角
 * 在线性 HDR 空间运行（Bloom 之后、OutputPass 之前）。
 */
export function makeCinematicShader(samples = 48) {
  return {
    name: "CinematicShader",
    defines: { SAMPLES: samples, MAX_HAZE: 8 },
    uniforms: {
      tDiffuse: { value: null },
      uAspect: { value: 1.0 },
      uTime: { value: 0 },
      uSun: { value: new THREE.Vector3(0.5, 0.7, 0) },
      uSunColor: { value: new THREE.Color(1, 0.85, 0.6) },
      uRays: { value: 0.6 },
      uFlare: { value: 0.6 },
      uCA: { value: 0.0015 },
      uVignette: { value: 0.35 },
      uHaze: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      uHazeCount: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      uniform float uAspect;
      uniform float uTime;
      uniform vec3 uSun;
      uniform vec3 uSunColor;
      uniform float uRays;
      uniform float uFlare;
      uniform float uCA;
      uniform float uVignette;
      uniform vec4 uHaze[MAX_HAZE];
      uniform int uHazeCount;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      float disc(vec2 uv, vec2 c, float r, float soft) {
        vec2 d = uv - c; d.x *= uAspect;
        return smoothstep(r, r * (1.0 - soft), length(d));
      }

      void main() {
        vec2 uv = vUv;
        // ---- heat haze behind engines ----
        for (int i = 0; i < MAX_HAZE; i++) {
          if (i >= uHazeCount) break;
          vec4 h = uHaze[i];
          vec2 d = uv - h.xy; d.x *= uAspect;
          float k = smoothstep(h.z, 0.0, length(d)) * h.w;
          uv += k * vec2(sin(uv.y * 180.0 + uTime * 9.0), cos(uv.x * 150.0 + uTime * 7.0)) * 0.0012;
        }
        // ---- chromatic aberration (radial) ----
        vec2 cdir = (uv - 0.5);
        float ca = uCA * dot(cdir, cdir) * 4.0;
        vec3 col;
        col.r = texture2D(tDiffuse, uv + cdir * ca).r;
        col.g = texture2D(tDiffuse, uv).g;
        col.b = texture2D(tDiffuse, uv - cdir * ca).b;

        float vis = uSun.z;
        if (vis > 0.001) {
          // ---- screen-space volumetric light shafts ----
          if (uRays > 0.0) {
            vec2 delta = (uv - uSun.xy) * (0.92 / float(SAMPLES));
            vec2 c = uv - delta * hash(uv * 913.0);
            float illum = 1.0;
            vec3 acc = vec3(0.0);
            for (int i = 0; i < SAMPLES; i++) {
              c -= delta;
              vec3 s = texture2D(tDiffuse, clamp(c, 0.001, 0.999)).rgb;
              // 仅太阳附近的高亮像素参与（被战机/云遮挡处即形成光柱）
              float l = smoothstep(1.6, 4.0, dot(s, vec3(0.2126, 0.7152, 0.0722)));
              vec2 sd = c - uSun.xy; sd.x *= uAspect;
              acc += l * illum * exp(-length(sd) * 6.0);
              illum *= 0.965;
            }
            vec2 sd0 = uv - uSun.xy; sd0.x *= uAspect;
            float fall = exp(-length(sd0) * 1.6);
            col += uSunColor * acc * (uRays * vis / float(SAMPLES)) * 0.9 * fall;
          }
          // ---- lens flare: ghosts along the sun→centre axis + anamorphic streak ----
          if (uFlare > 0.0) {
            vec2 axis = vec2(0.5) - uSun.xy;
            vec3 fl = vec3(0.0);
            fl += vec3(1.0, 0.55, 0.25) * disc(uv, uSun.xy + axis * 0.55, 0.035, 0.6) * 0.30;
            fl += vec3(0.35, 0.8, 1.0)  * disc(uv, uSun.xy + axis * 0.95, 0.07, 0.35) * 0.18;
            fl += vec3(0.7, 0.4, 1.0)   * disc(uv, uSun.xy + axis * 1.35, 0.022, 0.7) * 0.35;
            fl += vec3(0.4, 1.0, 0.6)   * disc(uv, uSun.xy + axis * 1.7, 0.11, 0.25) * 0.10;
            fl += vec3(1.0, 0.9, 0.6)   * disc(uv, uSun.xy + axis * 2.1, 0.045, 0.5) * 0.16;
            vec2 sd = uv - uSun.xy; sd.x *= uAspect;
            float r = length(sd);
            float halo = smoothstep(0.03, 0.0, abs(r - 0.32)) * 0.04;
            float streak = exp(-abs(sd.y) * 320.0) * exp(-abs(sd.x) * 3.2) * 0.35;
            float star = pow(max(0.0, 1.0 - r * 7.0), 3.0) * 0.3;
            fl += uSunColor * (halo + streak + star);
            col += fl * uFlare * vis * 0.6;
          }
        }
        // ---- vignette ----
        vec2 v = vUv - 0.5; v.x *= uAspect * 0.8;
        col *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(v));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  };
}
