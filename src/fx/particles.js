// Частицы на InstancedMesh: светящиеся (огонь, искры, магия) и облачные (дым, пыль).
// Каждая частица: позиция, скорость, жизнь, размер «от → до», цвет «от → до».
import * as THREE from 'three/webgpu';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const _c0 = new THREE.Color(), _c1 = new THREE.Color();

export class ParticleSystem {
  constructor(scene, { max = 3000, additive = false, geometry, material, shadow = false }) {
    this.max = max;
    const geo = geometry ?? new THREE.IcosahedronGeometry(0.5, 0);
    const mat = material ?? (additive
      ? new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      : new THREE.MeshStandardNodeMaterial({ transparent: true, opacity: 0.8, depthWrite: false, roughness: 1, flatShading: true }));
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.renderOrder = additive ? 5 : 4;
    scene.add(this.mesh);
    const F = (n = 1) => new Float32Array(max * n);
    this.p = F(3); this.v = F(3); this.life = F(); this.maxLife = F(); this.size = F(2);
    this.col = F(6); this.grav = F(); this.drag = F(); this.rot = F(3); this.spin = F();
    this.alive = 0;
    this.cursor = 0;
    this.n = 0; // занятых слотов
  }

  emit(o) {
    let i;
    if (this.n < this.max) i = this.n++;
    else { i = this.cursor; this.cursor = (this.cursor + 1) % this.max; }
    const p = this.p, v = this.v;
    p[i * 3] = o.x; p[i * 3 + 1] = o.y; p[i * 3 + 2] = o.z;
    v[i * 3] = o.vx ?? 0; v[i * 3 + 1] = o.vy ?? 0; v[i * 3 + 2] = o.vz ?? 0;
    this.life[i] = 0; this.maxLife[i] = o.life ?? 1;
    this.size[i * 2] = o.size ?? 0.3; this.size[i * 2 + 1] = o.size1 ?? 0;
    _c0.set(o.color ?? 0xffffff); _c1.set(o.color1 ?? o.color ?? 0xffffff);
    const k0 = o.bright ?? 1, k1 = o.bright1 ?? k0;
    const c = this.col;
    c[i * 6] = _c0.r * k0; c[i * 6 + 1] = _c0.g * k0; c[i * 6 + 2] = _c0.b * k0;
    c[i * 6 + 3] = _c1.r * k1; c[i * 6 + 4] = _c1.g * k1; c[i * 6 + 5] = _c1.b * k1;
    this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 0;
    this.rot[i * 3] = Math.random() * 6; this.rot[i * 3 + 1] = Math.random() * 6; this.rot[i * 3 + 2] = 0;
    this.spin[i] = o.spin ?? 0;
  }

  update(dt) {
    const { p, v, life, maxLife, size, col, grav, drag, rot, spin, mesh } = this;
    const colors = mesh.instanceColor.array;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      life[i] += dt;
      if (life[i] >= maxLife[i]) continue;
      const t = life[i] / maxLife[i];
      const d = Math.exp(-drag[i] * dt);
      v[i * 3] *= d; v[i * 3 + 1] = v[i * 3 + 1] * d - grav[i] * dt; v[i * 3 + 2] *= d;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (grav[i] > 0 && p[i * 3 + 1] < 0.05) { p[i * 3 + 1] = 0.05; v[i * 3 + 1] *= -0.3; v[i * 3] *= 0.6; v[i * 3 + 2] *= 0.6; }
      rot[i * 3] += spin[i] * dt;
      // упаковываем живые частицы в начало массива (чтобы не рисовать мёртвые)
      if (w !== i) this._move(i, w);
      const s = size[w * 2] + (size[w * 2 + 1] - size[w * 2]) * t;
      _e.set(rot[w * 3], rot[w * 3 + 1], 0);
      _m.compose(_p.set(p[w * 3], p[w * 3 + 1], p[w * 3 + 2]), _q.setFromEuler(_e), _s.set(s, s, s));
      mesh.setMatrixAt(w, _m);
      colors[w * 3] = col[w * 6] + (col[w * 6 + 3] - col[w * 6]) * t;
      colors[w * 3 + 1] = col[w * 6 + 1] + (col[w * 6 + 4] - col[w * 6 + 1]) * t;
      colors[w * 3 + 2] = col[w * 6 + 2] + (col[w * 6 + 5] - col[w * 6 + 2]) * t;
      w++;
    }
    this.n = w;
    this.cursor = 0;
    mesh.count = w;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  _move(i, w) {
    const cp = (arr, n) => { for (let k = 0; k < n; k++) arr[w * n + k] = arr[i * n + k]; };
    cp(this.p, 3); cp(this.v, 3); cp(this.size, 2); cp(this.col, 6); cp(this.rot, 3);
    this.life[w] = this.life[i]; this.maxLife[w] = this.maxLife[i];
    this.grav[w] = this.grav[i]; this.drag[w] = this.drag[i]; this.spin[w] = this.spin[i];
  }
}

/** Набор готовых эффектов */
export class Effects {
  constructor(scene) {
    this.glow = new ParticleSystem(scene, { max: 4000, additive: true });
    this.smoke = new ParticleSystem(scene, { max: 2500 });
    this.chunks = new ParticleSystem(scene, {
      max: 800, geometry: new THREE.BoxGeometry(0.5, 0.5, 0.5),
      material: new THREE.MeshStandardNodeMaterial({ roughness: 0.9, flatShading: true }), shadow: true,
    });
    this.quality = 1; // множитель количества частиц
  }

  n(k) { return Math.max(1, Math.round(k * this.quality)); }
  r(a = 1) { return (Math.random() - 0.5) * 2 * a; }

  puff(x, y, z, color = 0xd9d0c0, count = 8, size = 0.7) {
    for (let i = 0; i < this.n(count); i++) {
      this.smoke.emit({ x: x + this.r(0.4), y: y + Math.random() * 0.4, z: z + this.r(0.4), vx: this.r(1.6), vy: 0.6 + Math.random() * 1.4, vz: this.r(1.6),
        life: 0.6 + Math.random() * 0.5, size: size * (0.5 + Math.random() * 0.5), size1: size * 1.4, color, color1: color, drag: 2.5 });
    }
  }

  dustRing(x, z, radius = 1, color = 0xcbb89a) {
    const k = this.n(16);
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      this.smoke.emit({ x: x + Math.cos(a) * radius * 0.5, y: 0.2, z: z + Math.sin(a) * radius * 0.5, vx: Math.cos(a) * 4, vy: 0.5 + Math.random(), vz: Math.sin(a) * 4,
        life: 0.7, size: 0.6, size1: 1.1, color, drag: 4 });
    }
  }

  sparks(x, y, z, count = 8, color = 0xffd27a) {
    for (let i = 0; i < this.n(count); i++) {
      this.glow.emit({ x, y, z, vx: this.r(5), vy: 2 + Math.random() * 4, vz: this.r(5), life: 0.25 + Math.random() * 0.25,
        size: 0.13, size1: 0.02, color, bright: 3, bright1: 0.5, gravity: 14 });
    }
  }

  explosion(x, y, z, radius = 3, fire = true) {
    const k = this.n(26 + radius * 6);
    for (let i = 0; i < k; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * radius * 2.4;
      if (fire) this.glow.emit({ x, y: y + 0.3, z, vx: Math.cos(a) * s, vy: 1 + Math.random() * 5, vz: Math.sin(a) * s, life: 0.35 + Math.random() * 0.35,
        size: 0.5 + Math.random() * 0.6, size1: 0.1, color: 0xffc15a, color1: 0xff3b10, bright: 3.5, bright1: 0.4, drag: 3 });
      this.smoke.emit({ x, y: y + 0.4, z, vx: Math.cos(a) * s * 0.6, vy: 1 + Math.random() * 3, vz: Math.sin(a) * s * 0.6, life: 0.9 + Math.random() * 0.6,
        size: 0.6, size1: 1.5 + Math.random(), color: fire ? 0x6b5d55 : 0xb8aa92, color1: 0x4a4440, drag: 2.5 });
    }
  }

  fire(x, y, z, scale = 1) {
    this.glow.emit({ x: x + this.r(0.3 * scale), y, z: z + this.r(0.3 * scale), vx: this.r(0.3), vy: 1.5 + Math.random() * 1.5, vz: this.r(0.3),
      life: 0.5 + Math.random() * 0.4, size: 0.5 * scale, size1: 0.05, color: 0xffd06a, color1: 0xff3000, bright: 3, bright1: 0.6, drag: 1 });
  }

  smokePlume(x, y, z, scale = 1, dark = 0x4f4a46) {
    this.smoke.emit({ x: x + this.r(0.2), y, z: z + this.r(0.2), vx: 0.6 + this.r(0.3), vy: 1.2 + Math.random(), vz: this.r(0.3),
      life: 2.2 + Math.random(), size: 0.4 * scale, size1: 1.8 * scale, color: dark, color1: 0x9a948e, drag: 0.3 });
  }

  heal(x, y, z) {
    for (let i = 0; i < this.n(3); i++) {
      this.glow.emit({ x: x + this.r(0.4), y: y + Math.random(), z: z + this.r(0.4), vy: 1.5, life: 0.7, size: 0.16, size1: 0.02, color: 0x5dff8a, bright: 2.5 });
    }
  }

  frost(x, y, z) {
    for (let i = 0; i < this.n(10); i++) {
      this.glow.emit({ x: x + this.r(0.8), y: y + Math.random() * 1.4, z: z + this.r(0.8), vx: this.r(1), vy: this.r(1), vz: this.r(1), life: 0.6,
        size: 0.22, size1: 0.02, color: 0xbfefff, bright: 2.2, spin: 6 });
    }
  }

  /** Светящаяся дуга вращающегося удара мечом */
  slash(x, z, radius) {
    const k = this.n(28);
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      const r = radius * 0.75;
      this.glow.emit({ x: x + Math.cos(a) * r, y: 1.1, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 6, vy: 0.3, vz: Math.cos(a) * 6,
        life: 0.25, size: 0.22, size1: 0.02, color: 0xd8ecff, bright: 2.6, drag: 6 });
    }
  }

  debris(x, y, z, color, count = 6, power = 5) {
    for (let i = 0; i < this.n(count); i++) {
      this.chunks.emit({ x: x + this.r(0.5), y: y + Math.random() * 0.5, z: z + this.r(0.5), vx: this.r(power), vy: 2 + Math.random() * power, vz: this.r(power),
        life: 1.2 + Math.random() * 0.6, size: 0.3 + Math.random() * 0.35, size1: 0.05, color, gravity: 18, spin: 8 });
    }
  }

  update(dt) {
    this.glow.update(dt);
    this.smoke.update(dt);
    this.chunks.update(dt);
  }
}
