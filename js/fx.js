import * as THREE from "three";

const MAX = 520;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

function softTex(inner = "rgba(255,255,255,1)", mid = "rgba(255,255,255,0.35)") {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, mid);
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 粒子 / 碎片 / 冲击波 / 闪光 / 烟雾 / 闪电 */
export class FX {
  constructor(scene) {
    this.scene = scene;
    this.shake = 0;
    this.shakeOn = true;
    this.flashScale = 1;
    this._t = 0;
    this.offset = new THREE.Vector3();
    this.budget = 1;
    this.geo = new THREE.SphereGeometry(1, 6, 4);
    this.pool = [];
    for (let i = 0; i < MAX; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const m = new THREE.Mesh(this.geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.pool.push(m);
    }
    this.cursor = 0;

    // hot metal debris
    this.debris = [];
    const dgeos = [new THREE.TetrahedronGeometry(1, 0), new THREE.BoxGeometry(1.4, 0.3, 0.8), new THREE.OctahedronGeometry(0.8, 0)];
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.8, roughness: 0.4, emissive: 0xff6a20, emissiveIntensity: 1.6 });
      const m = new THREE.Mesh(dgeos[i % 3], mat);
      m.visible = false;
      m.castShadow = true;
      scene.add(m);
      this.debris.push(m);
    }
    this.dCursor = 0;

    // shockwave rings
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

    // flash + smoke sprites
    this.flashTex = softTex();
    this.smokeTex = softTex("rgba(255,255,255,0.75)", "rgba(255,255,255,0.25)");
    this.sprites = [];
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      scene.add(s);
      this.sprites.push(s);
    }
    this.sCursor = 0;

    // lightning segments
    this.bolts = [];
    const bgeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    bgeo.translate(0, 0.5, 0);
    for (let i = 0; i < 220; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xaaddff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(bgeo, mat);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.bolts.push(m);
    }
    this.bCursor = 0;

    this.burstLights = [];
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 40, 2);
      scene.add(l);
      this.burstLights.push({ l, t: 0 });
    }
  }

  setBudget(mult) { this.budget = mult; }

  spawn(pos, color, speed, life, size, vel = null) {
    const m = this.pool[this.cursor++ % this.pool.length];
    m.visible = true;
    m.position.copy(pos);
    if (!m.userData.vel) m.userData.vel = new THREE.Vector3();
    if (vel) m.userData.vel.copy(vel);
    else m.userData.vel.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed);
    m.userData.life = life;
    m.userData.max = life;
    m.userData.size0 = size;
    m.userData.grav = 4;
    m.scale.setScalar(size);
    m.material.color.set(color);
    m.material.opacity = 1;
    return m;
  }

  sprite(pos, { color = 0xffffff, size = 4, life = 0.35, grow = 2.5, smoke = false, vel = null, opacity = 1 } = {}) {
    const s = this.sprites[this.sCursor++ % this.sprites.length];
    s.visible = true;
    s.position.copy(pos);
    s.material.map = smoke ? this.smokeTex : this.flashTex;
    s.material.blending = smoke ? THREE.NormalBlending : THREE.AdditiveBlending;
    s.material.color.set(color);
    s.material.opacity = opacity;
    s.scale.setScalar(size);
    s.userData = { life, max: life, size, grow, op: opacity, vel: vel ? vel.clone() : null };
    return s;
  }

  shockwave(pos, color = 0xffd8a0, size = 10, life = 0.55, cam = null) {
    const r = this.rings[this.rCursor++ % this.rings.length];
    r.visible = true;
    r.position.copy(pos);
    if (cam) r.quaternion.copy(cam.quaternion);
    else r.rotation.set(-Math.PI / 2.6, 0, 0);
    r.material.color.set(color);
    r.material.opacity = 0.9;
    r.scale.setScalar(0.5);
    r.userData = { life, max: life, size };
  }

  debrisBurst(pos, n = 8, speed = 18, color = 0x3a3a40) {
    n = Math.round(n * this.budget);
    for (let i = 0; i < n; i++) {
      const m = this.debris[this.dCursor++ % this.debris.length];
      m.visible = true;
      m.position.copy(pos);
      m.scale.setScalar(0.15 + Math.random() * 0.35);
      m.material.color.set(color);
      m.material.emissiveIntensity = 1.8;
      m.userData.vel = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.6 - 0.3, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      m.userData.spin = new THREE.Vector3(Math.random() * 12 - 6, Math.random() * 12 - 6, Math.random() * 12 - 6);
      m.userData.life = 1.1 + Math.random() * 0.8;
      m.userData.max = m.userData.life;
    }
  }

  explode(pos, { color = 0xff8844, count = 28, speed = 18, life = 0.55, size = 0.28, big = false, cam = null, debris = true } = {}) {
    const n = Math.min(Math.round(count * this.budget), this.pool.length);
    for (let i = 0; i < n; i++) {
      const s = speed * (0.35 + Math.random());
      this.spawn(pos, color, s, life * (0.6 + Math.random() * 0.6), size * (0.5 + Math.random()));
    }
    // 暖色核心闪光（柔和、短促，不再是大面积白闪）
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
      this.shockwave(pos, 0xffd8a0, 26, 0.7, cam);
      this.shockwave(pos, color, 16, 0.5, cam);
    } else if (count >= 18) {
      this.shockwave(pos, color, 7, 0.35, cam);
    }
    const slot = this.burstLights.find((b) => b.t <= 0) || this.burstLights[0];
    slot.l.position.copy(pos);
    slot.l.color.set(color);
    slot.l.intensity = (big ? 9 : 3.5) * (0.5 + 0.5 * this.flashScale);
    slot.t = big ? 0.5 : 0.25;
    this.addShake(big ? 0.45 : 0.1);
  }

  trail(pos, color, size = 0.16) {
    this.spawn(pos, color, 0.6, 0.22, size, _v.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 4));
  }

  spark(pos, color = 0xffffff) {
    for (let i = 0; i < 8; i++) this.spawn(pos, color, 10, 0.25, 0.1);
  }

  /** jagged lightning from a to b */
  bolt(a, b, color = 0xaaddff, width = 0.09) {
    const segs = 7;
    let prev = a.clone();
    const dir = _a.subVectors(b, a);
    const len = dir.length();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const p = a.clone().addScaledVector(dir, t);
      if (i < segs) p.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(len * 0.12));
      for (const w of [width, width * 2.8]) {
        const m = this.bolts[this.bCursor++ % this.bolts.length];
        const d = _v.subVectors(p, prev);
        const l = d.length();
        m.visible = true;
        m.position.copy(prev);
        _q.setFromUnitVectors(UP, d.normalize());
        m.quaternion.copy(_q);
        m.scale.set(w, l, w);
        m.material.color.set(w === width ? 0xffffff : color);
        m.material.opacity = w === width ? 1 : 0.45;
        m.userData = { life: 0.13, max: 0.13, op: m.material.opacity };
      }
      prev = p;
    }
  }

  update(dt) {
    this.shake *= Math.pow(0.03, dt);
    if (this.shake < 0.01) this.shake = 0;
    this._t += dt;
    for (const m of this.pool) {
      if (!m.visible) continue;
      m.userData.life -= dt;
      if (m.userData.life <= 0) { m.visible = false; continue; }
      m.position.addScaledVector(m.userData.vel, dt);
      m.userData.vel.y -= m.userData.grav * dt;
      m.userData.vel.multiplyScalar(0.98);
      const k = m.userData.life / m.userData.max;
      m.material.opacity = k;
      m.scale.setScalar(m.userData.size0 * (0.4 + k * 0.8));
    }
    for (const m of this.debris) {
      if (!m.visible) continue;
      const u = m.userData;
      u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      u.vel.y -= 22 * dt;
      u.vel.multiplyScalar(Math.pow(0.6, dt));
      m.position.addScaledVector(u.vel, dt);
      m.rotation.x += u.spin.x * dt; m.rotation.y += u.spin.y * dt; m.rotation.z += u.spin.z * dt;
      m.material.emissiveIntensity = 1.8 * (u.life / u.max);
      if (Math.random() < 0.35 * this.budget) this.spawn(m.position, 0xff8a3a, 0.5, 0.25, 0.12);
    }
    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData;
      u.life -= dt;
      if (u.life <= 0) { r.visible = false; continue; }
      const k = 1 - u.life / u.max;
      r.scale.setScalar(0.5 + u.size * (1 - Math.pow(1 - k, 3)));
      r.material.opacity = 0.9 * (1 - k);
    }
    for (const s of this.sprites) {
      if (!s.visible) continue;
      const u = s.userData;
      u.life -= dt;
      if (u.life <= 0) { s.visible = false; continue; }
      const k = 1 - u.life / u.max;
      s.scale.setScalar(u.size * (1 + (u.grow - 1) * k));
      s.material.opacity = u.op * (1 - k);
      if (u.vel) s.position.addScaledVector(u.vel, dt);
    }
    for (const m of this.bolts) {
      if (!m.visible) continue;
      m.userData.life -= dt;
      if (m.userData.life <= 0) { m.visible = false; continue; }
      m.material.opacity = m.userData.op * (m.userData.life / m.userData.max);
    }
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
