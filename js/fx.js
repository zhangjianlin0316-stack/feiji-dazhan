import * as THREE from "three";

const MAX = 420;
const _v = new THREE.Vector3();

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.shake = 0;
    this.particles = [];
    this.geo = new THREE.SphereGeometry(1, 6, 4);
    this.pool = [];
    for (let i = 0; i < MAX; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const m = new THREE.Mesh(this.geo, mat);
      m.visible = false;
      scene.add(m);
      this.pool.push(m);
    }
    this.cursor = 0;
    this.burstLights = [];
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 40, 2);
      scene.add(l);
      this.burstLights.push({ l, t: 0 });
    }
  }

  spawn(pos, color, speed, life, size, vel = null) {
    const m = this.pool[this.cursor++ % this.pool.length];
    m.visible = true;
    m.position.copy(pos);
    if (vel) m.userData.vel = vel.clone();
    else {
      _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed);
      m.userData.vel = _v.clone();
    }
    m.userData.life = life;
    m.userData.max = life;
    m.userData.size0 = size;
    m.scale.setScalar(size);
    m.material.color.set(color);
    m.material.opacity = 1;
    return m;
  }

  explode(pos, { color = 0xff8844, count = 28, speed = 18, life = 0.55, size = 0.28, big = false } = {}) {
    const n = Math.min(count, this.pool.length);
    for (let i = 0; i < n; i++) {
      const s = speed * (0.35 + Math.random());
      this.spawn(pos, color, s, life * (0.6 + Math.random() * 0.6), size * (0.5 + Math.random()));
    }
    if (big) {
      for (let i = 0; i < 10; i++) this.spawn(pos, 0xffeecc, speed * 0.4, life * 1.4, size * 2.2);
    }
    const slot = this.burstLights.find((b) => b.t <= 0) || this.burstLights[0];
    slot.l.position.copy(pos);
    slot.l.color.set(color);
    slot.l.intensity = big ? 18 : 8;
    slot.t = big ? 0.5 : 0.25;
    this.shake = Math.max(this.shake, big ? 1.15 : 0.4);
  }

  trail(pos, color, size = 0.16) {
    this.spawn(pos, color, 0.6, 0.22, size, _v.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 4));
  }

  spark(pos, color = 0xffffff) {
    for (let i = 0; i < 8; i++) this.spawn(pos, color, 10, 0.25, 0.1);
  }

  update(dt) {
    this.shake *= Math.pow(0.08, dt);
    if (this.shake < 0.01) this.shake = 0;
    for (const m of this.pool) {
      if (!m.visible) continue;
      m.userData.life -= dt;
      if (m.userData.life <= 0) { m.visible = false; continue; }
      m.position.addScaledVector(m.userData.vel, dt);
      m.userData.vel.y -= 4 * dt;
      m.userData.vel.multiplyScalar(0.98);
      const k = m.userData.life / m.userData.max;
      m.material.opacity = k;
      m.scale.setScalar(m.userData.size0 * (0.4 + k * 0.8));
    }
    for (const b of this.burstLights) {
      if (b.t > 0) {
        b.t -= dt;
        b.l.intensity = Math.max(0, b.l.intensity * (1 - dt * 6));
        if (b.t <= 0) b.l.intensity = 0;
      }
    }
  }

  cameraOffset(cam) {
    if (this.shake <= 0) return;
    cam.position.x += (Math.random() - 0.5) * this.shake * 1.4;
    cam.position.y += (Math.random() - 0.5) * this.shake * 1.0;
  }

  setBudget(mult) {
    this.budget = mult;
  }
}
