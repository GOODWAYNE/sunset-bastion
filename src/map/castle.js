// Замок игрока: стены, башни, донжон, ворота, флаги, факелы, трещины при уроне
import * as THREE from 'three/webgpu';
import { Builder } from '../core/geo.js';
import { M, flagMaterial } from '../core/materials.js';
import { CASTLE } from './layout.js';

const STONE = 0xd3c9b5, STONE_D = 0xaea392, ROOF_R = 0xc8463a, ROOF_B = 0x3b6fbf, WOOD = 0x8a5a34, GOLD = 0xe9b949, WIN = 0xffc766;

function tower(b, x, z, r, h, roof, opts = {}) {
  b.cyl(r, r * 1.08, h, 10, { color: STONE, pos: [x, h / 2, z] });
  b.cyl(r * 1.15, r * 1.15, 0.7, 10, { color: STONE_D, pos: [x, h + 0.35, z] });
  b.cone(r * 1.3, r * 1.7, 10, { color: roof, pos: [x, h + 0.7 + r * 0.85, z] });
  b.cyl(0.05, 0.05, 1.4, 4, { color: 0x553311, pos: [x, h + 0.7 + r * 1.7 + 0.5, z] });
  // окна-бойницы
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + (opts.winRot ?? 0.5);
    b.box(0.3, 0.6, 0.12, { color: WIN, glow: true, pos: [x + Math.sin(a) * (r + 0.02), h * 0.62, z + Math.cos(a) * (r + 0.02)], rot: [0, a, 0], jitter: 0 });
  }
}

function makeFlag(colorA, colorB) {
  const geo = new THREE.PlaneGeometry(1.6, 0.9, 10, 3);
  geo.translate(0.8, 0, 0);
  const cols = [];
  const ca = new THREE.Color(colorA), cb = new THREE.Color(colorB);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const stripe = Math.abs(pos.getY(i)) < 0.15 ? cb : ca;
    cols.push(stripe.r, stripe.g, stripe.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return geo;
}

export class Castle {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'castle';
    const b = new Builder();
    const fz = CASTLE.frontZ, bz = 39.6, hw = CASTLE.halfW, wh = 4.6;

    // фундамент
    b.box(hw * 2 + 3, 0.6, bz - fz + 3, { color: STONE_D, pos: [0, 0.2, (fz + bz) / 2] });
    // передняя стена с воротами
    b.box(hw - 2.3, wh, 1.7, { color: STONE, pos: [-(hw + 2.3) / 2, wh / 2, fz] });
    b.box(hw - 2.3, wh, 1.7, { color: STONE, pos: [(hw + 2.3) / 2, wh / 2, fz] });
    b.box(4.6, 1.2, 1.7, { color: STONE, pos: [0, wh - 0.6, fz] });
    b.box(4.0, 3.4, 0.5, { color: WOOD, pos: [0, 1.7, fz + 0.3] });
    for (let i = -1; i <= 1; i++) b.box(0.12, 3.3, 0.1, { color: 0x3a3a3a, pos: [i * 1.1, 1.7, fz - 0.02] });
    b.cyl(2.3, 2.3, 1.7, 10, { color: STONE, pos: [0, wh - 1.2, fz], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6] });
    // боковые и задняя стены
    b.box(1.7, wh, bz - fz, { color: STONE, pos: [-hw, wh / 2, (fz + bz) / 2] });
    b.box(1.7, wh, bz - fz, { color: STONE, pos: [hw, wh / 2, (fz + bz) / 2] });
    b.box(hw * 2, wh, 1.7, { color: STONE, pos: [0, wh / 2, bz] });
    // каменная кладка: полосы
    for (let y = 1; y < wh; y += 1.2) b.box(hw * 2 + 0.05, 0.08, 1.75, { color: STONE_D, pos: [0, y, fz] });
    // башни
    tower(b, -hw, fz, 2.2, 7.2, ROOF_R);
    tower(b, hw, fz, 2.2, 7.2, ROOF_R);
    tower(b, -hw, bz, 2.0, 6.6, ROOF_B);
    tower(b, hw, bz, 2.0, 6.6, ROOF_B);
    tower(b, -3.6, fz - 0.2, 1.4, 6.0, ROOF_B, { winRot: 0 });
    tower(b, 3.6, fz - 0.2, 1.4, 6.0, ROOF_B, { winRot: 0 });
    // донжон
    const kz = 36.4;
    b.box(9.5, 8.5, 6.2, { color: STONE, pos: [0, 4.25, kz] });
    b.box(10, 0.6, 6.7, { color: STONE_D, pos: [0, 8.6, kz] });
    b.box(6.2, 3.4, 4.6, { color: STONE, pos: [0, 10.6, kz] });
    b.cone(4.8, 4.2, 4, { color: ROOF_R, pos: [0, 14.4, kz], rot: [0, Math.PI / 4, 0] });
    b.cyl(0.08, 0.08, 2, 4, { color: 0x553311, pos: [0, 17.2, kz] });
    for (const sx of [-1, 1]) {
      b.cyl(1.0, 1.0, 5, 8, { color: STONE, pos: [sx * 4.9, 9.4, kz - 3.0] });
      b.cone(1.35, 2.4, 8, { color: ROOF_B, pos: [sx * 4.9, 13.1, kz - 3.0] });
    }
    // окна донжона
    for (let row = 0; row < 2; row++) for (let i = -1; i <= 1; i++) {
      b.box(0.7, 1.1, 0.12, { color: WIN, glow: true, pos: [i * 2.6, 3.4 + row * 3, kz - 3.12], jitter: 0 });
    }
    for (let i = -1; i <= 1; i += 2) b.box(0.7, 1.0, 0.12, { color: WIN, glow: true, pos: [i * 1.6, 10.8, kz - 2.32], jitter: 0 });
    // окна и знамя с тыльной стороны (её видит игрок)
    for (let row = 0; row < 2; row++) for (let i = -1; i <= 1; i++) {
      b.box(0.7, 1.1, 0.12, { color: WIN, glow: true, pos: [i * 2.6, 3.4 + row * 3, kz + 3.12], jitter: 0 });
    }
    for (let i = -1; i <= 1; i += 2) b.box(0.7, 1.0, 0.12, { color: WIN, glow: true, pos: [i * 1.6, 10.8, kz + 2.32], jitter: 0 });
    b.box(2.2, 3.0, 0.1, { color: 0x3b6fbf, pos: [0, 6.6, kz + 3.16] });
    b.box(0.9, 0.9, 0.12, { color: GOLD, pos: [0, 6.9, kz + 3.2], rot: [0, 0, Math.PI / 4] });
    // двери и лестница во двор
    b.box(1.6, 2.4, 0.15, { color: WOOD, pos: [0, 1.2, kz + 3.15] });
    for (let i = 0; i < 4; i++) b.box(3, 0.25, 0.5, { color: STONE_D, pos: [0, 0.4 + i * 0.25, kz + 4.5 - i * 0.45] });
    // гербовое знамя на донжоне
    b.box(2.2, 3.6, 0.1, { color: 0xa8322a, pos: [0, 6.2, kz - 3.16] });
    b.box(1.0, 1.0, 0.12, { color: GOLD, pos: [0, 6.6, kz - 3.2], rot: [0, 0, Math.PI / 4] });
    // трубы
    this.chimneys = [new THREE.Vector3(2.4, 13.4, kz + 1.6), new THREE.Vector3(-3.4, 10.4, kz + 2.2)];
    b.box(0.8, 2.6, 0.8, { color: STONE_D, pos: [2.4, 12, kz + 1.6] });
    b.box(0.8, 2.0, 0.8, { color: STONE_D, pos: [-3.4, 9.5, kz + 2.2] });

    const built = b.build();
    this.main = new THREE.Mesh(built.std, M.std);
    this.main.castShadow = true;
    this.main.receiveShadow = true;
    this.windows = new THREE.Mesh(built.glow, M.nightGlow);
    this.group.add(this.main, this.windows);

    // зубцы стен — отдельные инстансы, чтобы они могли отваливаться
    const mb = new Builder().box(0.85, 0.95, 0.6, { color: STONE });
    const merlonPos = [];
    for (let x = -hw + 1; x <= hw - 1; x += 1.45) {
      if (Math.abs(x) < 2.6) continue;
      merlonPos.push([x, wh + 0.47, fz - 0.55]);
    }
    for (let z = fz + 2; z < bz - 1; z += 1.45) { merlonPos.push([-hw - 0.55, wh + 0.47, z]); merlonPos.push([hw + 0.55, wh + 0.47, z]); }
    this.merlons = new THREE.InstancedMesh(mb.geometry(), M.std, merlonPos.length);
    this.merlonPos = merlonPos.map((p) => new THREE.Vector3(...p));
    this.merlonAlive = merlonPos.map(() => true);
    const m4 = new THREE.Matrix4();
    merlonPos.forEach((p, i) => this.merlons.setMatrixAt(i, m4.makeTranslation(...p)));
    this.merlons.castShadow = true;
    this.group.add(this.merlons);

    // факелы на стенах
    this.torches = [];
    const tb = new Builder(), fb = new Builder();
    for (const x of [-8.2, -5.6, 5.6, 8.2]) {
      tb.box(0.15, 0.8, 0.15, { color: 0x4a3020, pos: [x, 3.3, fz - 1.0], rot: [0.35, 0, 0] });
      fb.cone(0.18, 0.55, 5, { color: 0xffa030, pos: [x, 3.95, fz - 1.15], jitter: 0 });
      fb.ball(0.12, 0, { color: 0xfff0a0, pos: [x, 3.82, fz - 1.15], jitter: 0 });
      this.torches.push(new THREE.Vector3(x, 4.1, fz - 1.3));
    }
    for (const x of [-hw, hw]) {
      tb.box(0.15, 0.8, 0.15, { color: 0x4a3020, pos: [x, 5, fz - 2.4], rot: [0.35, 0, 0] });
      fb.cone(0.2, 0.6, 5, { color: 0xffa030, pos: [x, 5.7, fz - 2.55], jitter: 0 });
      this.torches.push(new THREE.Vector3(x, 5.9, fz - 2.7));
    }
    this.group.add(new THREE.Mesh(tb.geometry(), M.std));
    this.flames = new THREE.Mesh(fb.geometry(), M.flame);
    this.group.add(this.flames);

    // флаги
    const flagMat = flagMaterial();
    const flagGeo = makeFlag(0xc8463a, 0xf2c14e);
    const flagGeo2 = makeFlag(0x3b6fbf, 0xf2f2f2);
    const flagSpots = [[-hw, 7.2 + 0.7 + 2.2 * 1.7 + 0.9, fz, 0], [hw, 7.2 + 0.7 + 2.2 * 1.7 + 0.9, fz, 0],
      [0, 17.9, kz, 1], [-hw, 6.6 + 0.7 + 2 * 1.7 + 0.9, bz, 1], [hw, 6.6 + 0.7 + 2 * 1.7 + 0.9, bz, 1]];
    for (const [x, y, z, k] of flagSpots) {
      const f = new THREE.Mesh(k ? flagGeo2 : flagGeo, flagMat);
      f.position.set(x, y, z);
      f.rotation.y = Math.PI * 0.15;
      f.castShadow = true;
      this.group.add(f);
    }

    // трещины (видны при уроне), три стадии
    this.cracks = [];
    for (let stage = 0; stage < 3; stage++) {
      const cb = new Builder();
      const rnd = (s) => { const x = Math.sin(s * 99.1 + stage * 7.7) * 43758.5; return x - Math.floor(x); };
      for (let i = 0; i < 7; i++) {
        const x = (rnd(i) - 0.5) * hw * 1.8, y = 0.8 + rnd(i + 20) * 3.2;
        let px = x, py = y;
        for (let s = 0; s < 4; s++) {
          const nx = px + (rnd(i * 5 + s) - 0.5) * 0.9, ny = py - 0.35 - rnd(i * 3 + s) * 0.35;
          const len = Math.hypot(nx - px, ny - py), ang = Math.atan2(ny - py, nx - px);
          cb.box(len, 0.07, 0.06, { color: 0x2b2420, pos: [(px + nx) / 2, (py + ny) / 2, fz - 0.88], rot: [0, 0, ang], jitter: 0 });
          px = nx; py = ny;
        }
      }
      const mesh = new THREE.Mesh(cb.geometry(), M.std);
      mesh.visible = false;
      this.cracks.push(mesh);
      this.group.add(mesh);
    }

    // точки огня и дыма при уроне
    this.firePoints = [
      new THREE.Vector3(-6.5, wh + 0.5, fz + 0.2), new THREE.Vector3(5, wh + 0.5, bz), new THREE.Vector3(2.5, 9, kz - 2.5),
      new THREE.Vector3(hw, wh + 0.5, 35), new THREE.Vector3(-4.5, wh + 0.5, bz), new THREE.Vector3(6.5, wh + 0.5, fz + 0.2),
      new THREE.Vector3(-2, 11.8, kz - 1.5), new THREE.Vector3(-hw, wh + 0.5, 36.5),
    ];
    this.gatePoint = new THREE.Vector3(0, 0, CASTLE.gateZ);
    this.topPoint = new THREE.Vector3(0, 19.5, kz);
    this.damageFrac = 0;
    scene.add(this.group);
  }

  /** frac: 0 — цел, 1 — разрушен */
  setDamage(frac) {
    this.damageFrac = frac;
    this.cracks[0].visible = frac > 0.25;
    this.cracks[1].visible = frac > 0.5;
    this.cracks[2].visible = frac > 0.75;
  }

  /** Сбить случайный зубец: вернёт его позицию (для физических обломков) или null */
  knockMerlon() {
    const alive = [];
    this.merlonAlive.forEach((a, i) => a && alive.push(i));
    if (!alive.length) return null;
    const i = alive[(Math.random() * alive.length) | 0];
    this.merlonAlive[i] = false;
    const m4 = new THREE.Matrix4().makeScale(0, 0, 0);
    this.merlons.setMatrixAt(i, m4);
    this.merlons.instanceMatrix.needsUpdate = true;
    return this.merlonPos[i].clone();
  }

  repairAll() {
    const m4 = new THREE.Matrix4();
    this.merlonAlive.forEach((a, i) => {
      if (!a) { this.merlonAlive[i] = true; this.merlons.setMatrixAt(i, m4.makeTranslation(this.merlonPos[i])); }
    });
    this.merlons.instanceMatrix.needsUpdate = true;
  }
}
