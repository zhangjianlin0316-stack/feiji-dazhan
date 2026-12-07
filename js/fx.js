import * as THREE from "three";
import { BillboardBatch, glowCoreTex, beamTex } from "./batch.js";

/**
 * 粒子 / 碎片 / 冲击波 / 闪光 / 烟雾 / 闪电
 * v5：全部改为批量渲染（每类 1 个 draw call），对象池 + 零每帧分配。
 */
const MAX = 900;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();

function makeParticle() {
  const p = { position: new THREE.Vector3(), vel: new THREE.Vector3(), color: new THREE.Color(), life: 0, max: 1, size0: 0.2, grav: 4, active: false };
  p.userData = p; // 兼容旧代码：m.userData.grav = …
  return p;
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.shake = 0;
    this.shakeOn = true;
    this.flashScale = 1;
    this._t = 0;
    this.offset = new THREE.Vector3();
    this.budget = 1;

    // 发光粒子（火花、尾焰、碎屑余烬）
    this.pool = Array.from({ length: MAX }, makeParticle);
    this.cursor = 0;
    this.glowTex = glowCoreTex(64, 0.22);
    this.pBatch = new BillboardBatch(scene, { max: MAX, map: this.glowTex, renderOrder: 20, name: "fxParticles" });

    // 闪光（加色）与烟雾（普通混合）
    this.sprites = Array.from({ length: 160 }, () => ({ position: new THREE.Vector3(), vel: new THREE.Vector3(), hasVel: false, color: new THREE.Color(), life: 0, max: 1, size: 1, grow: 1, op: 1, smoke: false, active: false }));
    this.sCursor = 0;
    this.flashTex = glowCoreTex(64, 0.0, 0.8);
    this.smokeTex = glowCoreTex(64, 0.0, 0.55);
    this.flashBatch = new BillboardBatch(scene, { max: 160, map: this.flashTex, renderOrder: 22, name: "fxFlash" });
    this.smokeBatch = new BillboardBatch(scene, { max: 160, map: this.smokeTex, blending: THREE.NormalBlending, renderOrder: 18, name: "fxSmoke" });

    // 高温金属碎片（3 种形状 × InstancedMesh）
    this.debris = [];
    const dgeos = [new THREE.TetrahedronGeometry(1, 0), new THREE.BoxGeometry(1.4, 0.3, 0.8), new THREE.OctahedronGeometry(0.8, 0)];
    this.dMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.8, roughness: 0.4, emissive: 0xff6a20, emissiveIntensity: 1.2 });
    this.dMeshes = dgeos.map((g) => {
      const im = new THREE.InstancedMesh(g, this.dMat, 40);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, _c.set(0x3a3a40));
      im.count = 0; im.frustumCulled = false; im.name = "fxDebris";
      scene.add(im);
      return im;
    });
    for (let i = 0; i < 120; i++) this.debris.push({ kind: i % 3, position: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Vector3(), spin: new THREE.Vector3(), color: new THREE.Color(), scale: 1, life: 0, max: 1, active: false });
    this.dCursor = 0;

    // 冲击波环（数量少，保持独立网格）
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false;
      scene.add(m);
      this.rings.push(m);
    }
    this.rCursor = 0;

    // 闪电段
    this.bolts = Array.from({ length: 260 }, () => ({ a: new THREE.Vector3(), d: new THREE.Vector3(), w: 0.1, color: new THREE.Color(), life: 0, max: 1, op: 1, active: false }));
    this.bCursor = 0;
    this.boltBatch = new BillboardBatch(scene, { max: 260, map: beamTex(), mode: "segment", renderOrder: 24, name: "fxBolts" });

    // 爆炸点光源：数量固定（随画质设置），避免运行时增减灯光导致着色器重编译
    this.burstLights = [];
    this.setLights(2);
  }

  setBudget(mult) { this.budget = mult; }

  /** 清空所有在场特效（预热后/切关时用） */
  clear() {
    for (const p of this.pool) p.active = false;
    for (const s of this.sprites) s.active = false;
    for (const d of this.debris) d.active = false;
    for (const s of this.bolts) s.active = false;
    for (const r of this.rings) r.visible = false;
    for (const b of this.burstLights) { b.t = 0; b.l.intensity = 0; }
    this.shake = 0;
    this.update(0);
  }

  setLights(n) {
    while (this.burstLights.length > n) { const b = this.burstLights.pop(); this.scene.remove(b.l); }
    while (this.burstLights.length < n) {
      const l = new THREE.PointLight(0xffaa55, 0, 40, 2);
      this.scene.add(l);
      this.burstLights.push({ l, t: 0 });
    }
  }

  spawn(pos, color, speed, life, size, vel = null) {
    const p = this.pool[this.cursor++ % MAX];
    p.active = true;
    p.position.copy(pos);
    if (vel) p.vel.copy(vel);
    else p.vel.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed);
    p.life = p.max = life;
    p.size0 = size;
    p.grav = 4;
    p.color.set(color);
    return p;
  }

  sprite(pos, { color = 0xffffff, size = 4, life = 0.35, grow = 2.5, smoke = false, vel = null, opacity = 1 } = {}) {
    const s = this.sprites[this.sCursor++ % this.sprites.length];
    s.active = true;
    s.position.copy(pos);
    s.color.set(color);
    s.life = s.max = life; s.size = size; s.grow = grow; s.op = opacity; s.smoke = smoke;
    s.hasVel = !!vel; if (vel) s.vel.copy(vel);
    return s;
  }

  shockwave(pos, color = 0xffd8a0, size = 10, life = 0.55, cam = null) {
    const r = this.rings[this.rCursor++ % this.rings.length];
    r.visible = true;
    r.position.copy(pos);
    if (cam) r.quaternion.copy(cam.quaternion);
    else r.rotation.set(-Math.PI / 2.6, 0, 0);
    r.material.color.set(color);
    r.material.opacity = 0.6;
    r.scale.setScalar(0.5);
    r.userData.life = life; r.userData.max = life; r.userData.size = size;
  }

  debrisBurst(pos, n = 8, speed = 18, color = 0x3a3a40) {
    n = Math.round(n * this.budget);
    for (let i = 0; i < n; i++) {
      const d = this.debris[this.dCursor++ % this.debris.length];
      d.active = true;
      d.position.copy(pos);
      d.scale = 0.15 + Math.random() * 0.35;
      d.color.set(color);
      d.vel.set(Math.random() * 2 - 1, Math.random() * 1.6 - 0.3, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      d.spin.set(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6);
      d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.life = d.max = 1.1 + Math.random() * 0.8;
    }
  }

  explode(pos, { color = 0xff8844, count = 28, speed = 18, life = 0.55, size = 0.28, big = false, cam = null, debris = true } = {}) {
    const n = Math.min(Math.round(count * this.budget), MAX >> 1);
    for (let i = 0; i < n; i++) {
      const s = speed * (0.35 + Math.random());
      this.spawn(pos, color, s, life * (0.6 + Math.random() * 0.6), size * (0.5 + Math.random()));
    }
    const fs = this.flashScale;
    this.sprite(pos, { color: 0xffd8a8, size: (big ? 10 : 4) * (0.7 + 0.3 * fs), life: big ? 0.32 : 0.18, grow: 1.9, opacity: 0.55 * fs + 0.15 });
    this.sprite(pos, { color, size: big ? 16 : 6, life: big ? 0.55 : 0.28, grow: 1.5, opacity: 0.45 });
    if (this.budget >= 0.7) {
      const smokes = big ? 6 : 2;
      for (let i = 0; i < smokes; i++) {
        _v.set(Math.random() - 0.5, Math.random() * 0.6 + 0.2, Math.random() - 0.5).multiplyScalar(big ? 6 : 3);
        _a.copy(pos).addScaledVector(_v, 0.3);
        this.sprite(_a, { color: 0x2a2420, size: big ? 9 : 3.5, life: big ? 1.6 : 0.9, grow: 2.2, smoke: true, vel: _v, opacity: 0.55 });
      }
    }
    if (debris) this.debrisBurst(pos, big ? 18 : 5, big ? 26 : 14);
    if (big) {
      for (let i = 0; i < 10; i++) this.spawn(pos, 0xffeecc, speed * 0.4, life * 1.4, size * 2.2);
      // v6：俯视镜头下冲击波环缩小、更淡，避免大圆环盖住战场
      this.shockwave(pos, 0xffd8a0, 12, 0.6, cam);
      this.shockwave(pos, color, 8, 0.45, cam);
    } else if (count >= 18) {
      this.shockwave(pos, color, 4.5, 0.32, cam);
    }
    if (this.burstLights.length) {
      const slot = this.burstLights.find((b) => b.t <= 0) || this.burstLights[0];
      slot.l.position.copy(pos);
      slot.l.color.set(color);
      slot.l.intensity = (big ? 9 : 3.5) * (0.5 + 0.5 * this.flashScale);
      slot.t = big ? 0.5 : 0.25;
    }
    this.addShake(big ? 0.45 : 0.1);
  }

  trail(pos, color, size = 0.16) {
    this.spawn(pos, color, 0.6, 0.22, size, _v.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 4));
  }

  spark(pos, color = 0xffffff) {
    for (let i = 0; i < 8; i++) this.spawn(pos, color, 10, 0.25, 0.1);
  }

  /** 命中火花：一圈短促的亮点 + 一个小闪光，标出命中位置 */
  hit(pos, color = 0xffe0a0, n = 6) {
    for (let i = 0; i < n; i++) this.spawn(pos, i & 1 ? 0xffffff : color, 14 + Math.random() * 10, 0.16 + Math.random() * 0.1, 0.12);
    this.sprite(pos, { color, size: 2.6, life: 0.12, grow: 1.6, opacity: 0.85 });
  }

  /** jagged lightning from a to b */
  bolt(a, b, color = 0xaaddff, width = 0.09) {
    const segs = 7;
    const len = _a.subVectors(b, a).length();
    _s.copy(a);
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      _v.copy(a).lerp(b, t);
      if (i < segs) _v.x += (Math.random() - 0.5) * len * 0.12, _v.y += (Math.random() - 0.5) * len * 0.12, _v.z += (Math.random() - 0.5) * len * 0.12;
      for (let k = 0; k < 2; k++) {
        const s = this.bolts[this.bCursor++ % this.bolts.length];
        s.active = true;
        s.a.copy(_s); s.d.subVectors(_v, _s);
        s.w = k ? width * 5 : width * 2;
        s.color.set(k ? color : 0xffffff);
        s.op = k ? 0.5 : 1;
        s.life = s.max = 0.13;
      }
      _s.copy(_v);
    }
  }

  update(dt) {
    this.shake *= Math.pow(0.03, dt);
    if (this.shake < 0.01) this.shake = 0;
    this._t += dt;
    const pb = this.pBatch; pb.begin();
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.position.addScaledVector(p.vel, dt);
      p.vel.y -= p.grav * dt;
      p.vel.multiplyScalar(0.98);
      const k = p.life / p.max;
      const sz = p.size0 * (0.4 + k * 0.8) * 2.8;
      pb.push(p.position.x, p.position.y, p.position.z, sz, sz, p.color, k);
    }
    // 碎片
    for (const im of this.dMeshes) im.count = 0;
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) { d.active = false; continue; }
      d.vel.y -= 22 * dt;
      d.vel.multiplyScalar(Math.pow(0.6, dt));
      d.position.addScaledVector(d.vel, dt);
      d.rot.addScaledVector(d.spin, dt);
      const k = d.life / d.max;
      const im = this.dMeshes[d.kind];
      if (im.count >= 40) continue;
      _q.setFromEuler(_e.set(d.rot.x, d.rot.y, d.rot.z));
      _m.compose(d.position, _q, _s.setScalar(d.scale * (0.5 + 0.5 * k)));
      im.setMatrixAt(im.count, _m);
      im.setColorAt(im.count, d.color);
      im.count++;
      if (Math.random() < 0.35 * this.budget) this.spawn(d.position, 0xff8a3a, 0.5, 0.25, 0.12);
    }
    for (const im of this.dMeshes) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.visible = im.count > 0; }
    pb.end();
    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData;
      u.life -= dt;
      if (u.life <= 0) { r.visible = false; continue; }
      const k = 1 - u.life / u.max;
      r.scale.setScalar(0.5 + u.size * (1 - Math.pow(1 - k, 3)));
      r.material.opacity = 0.6 * (1 - k);
    }
    const fb = this.flashBatch, sb = this.smokeBatch; fb.begin(); sb.begin();
    for (const s of this.sprites) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; continue; }
      const k = 1 - s.life / s.max;
      const sz = s.size * (1 + (s.grow - 1) * k);
      if (s.hasVel) s.position.addScaledVector(s.vel, dt);
      (s.smoke ? sb : fb).push(s.position.x, s.position.y, s.position.z, sz, sz, s.color, s.op * (1 - k));
    }
    fb.end(); sb.end();
    const bb = this.boltBatch; bb.begin();
    for (const s of this.bolts) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; continue; }
      bb.push(s.a.x, s.a.y, s.a.z, s.w, 1, s.color, s.op * (s.life / s.max), s.d.x, s.d.y, s.d.z);
    }
    bb.end();
    for (const b of this.burstLights) {
      if (b.t > 0) {
        b.t -= dt;
        b.l.intensity = Math.max(0, b.l.intensity * (1 - dt * 6));
        if (b.t <= 0) b.l.intensity = 0;
      }
    }
  }

  /** 震动：限幅 + 平滑（低频正弦叠加，无随机抖动、无镜头滚转） */
  addShake(v) { if (!this.shakeOn) return; this.shake = Math.min(0.6, Math.max(this.shake, v * 0.7)); }

  cameraOffset(cam) {
    this.offset.set(0, 0, 0);
    if (this.shake <= 0 || !this.shakeOn) return;
    const t = this._t, k = this.shake;
    this.offset.set(
      (Math.sin(t * 13.0) + Math.sin(t * 21.7 + 1.3) * 0.5) * k * 0.45,
      (Math.cos(t * 11.3) + Math.sin(t * 18.1 + 0.7) * 0.5) * k * 0.32,
      0
    );
    cam.position.add(this.offset);
  }
}
