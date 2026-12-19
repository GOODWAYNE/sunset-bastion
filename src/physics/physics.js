// Физика Rapier: ragdoll-падения врагов, разлетающиеся обломки, ядра катапульт.
// Пулы ограничены, чтобы при сотнях смертей игра не тормозила.
import * as THREE from 'three/webgpu';
// Rapier грузится отдельным файлом (он большой) — параллельно с остальной игрой
let RAPIER = null;
let loading = null;
import { Builder } from '../core/geo.js';
import { M } from '../core/materials.js';
import { CASTLE } from '../map/layout.js';

const G = 20;                // гравитация (м/с²) — чуть сильнее земной, так «сочнее»
const STEP = 1 / 60;
const MAX_RAGDOLLS = 70;
const MAX_DEBRIS = 260;
const MAX_STONES = 40;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

export class Physics {
  static preload() {
    loading ??= import('@dimforge/rapier3d-compat').then(async (m) => { RAPIER = m.default; await RAPIER.init(); });
    return loading;
  }

  static async create(game) {
    await Physics.preload();
    return new Physics(game);
  }

  constructor(game) {
    this.game = game;
    this.world = new RAPIER.World({ x: 0, y: -G, z: 0 });
    this.acc = 0;
    // земля
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, -40));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(160, 1, 160).setFriction(0.9).setRestitution(0.25), ground);
    // замок — чтобы обломки отскакивали от стен
    const castle = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(CASTLE.x, 2.3, 35.5));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(11.8, 2.3, 4.6).setRestitution(0.2), castle);

    this.ragdolls = [];
    this.debrisList = [];
    this.stones = [];

    // инстансы обломков: камень и дерево
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mk = (color, cap) => {
      const mat = new THREE.MeshStandardNodeMaterial({ color, roughness: 0.9, flatShading: true });
      const mesh = new THREE.InstancedMesh(box, mat, cap);
      mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false;
      game.scene.add(mesh);
      return mesh;
    };
    this.debrisMesh = { stone: mk(0xcfc6b2, MAX_DEBRIS), wood: mk(0x8a5a34, MAX_DEBRIS) };
    const sb = new Builder().ball(0.45, 1, { color: 0x77706a, jitter: 0.15 });
    this.stoneMesh = new THREE.InstancedMesh(sb.geometry(), M.std, MAX_STONES);
    this.stoneMesh.count = 0; this.stoneMesh.castShadow = true; this.stoneMesh.frustumCulled = false;
    game.scene.add(this.stoneMesh);
  }

  // ---------- ragdoll ----------
  /** Делает из убитого врага физическое тело. Возвращает { read(), release() } или null, если пул полон */
  ragdoll(e, from, power = 4) {
    if (this.ragdolls.length >= MAX_RAGDOLLS) return null;
    const s = e.scale;
    const hy = (e.type === 'rider' || e.type === 'ram' ? 0.75 : 0.85) * s;
    const hx = (e.type === 'ram' ? 0.7 : e.type === 'rider' ? 0.45 : 0.3) * s;
    const hz = (e.type === 'ram' || e.type === 'rider' ? 1.0 : 0.22) * s;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.yaw);
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(e.x, e.y + hy + 0.02, e.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.4).setAngularDamping(0.8);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(1).setRestitution(0.15).setDensity(1), body);
    const dx = e.x - from.x, dz = e.z - from.z, l = Math.hypot(dx, dz) || 1;
    const mass = body.mass();
    const p = Math.min(power, 12) * (e.def.scale ? 0.3 : 1);
    body.applyImpulse({ x: (dx / l) * p * mass, y: (2 + p * 0.6) * mass, z: (dz / l) * p * mass }, true);
    // опрокидываемся «от удара»
    body.applyTorqueImpulse({ x: (dz / l) * p * mass * 0.35, y: (Math.random() - 0.5) * mass, z: (-dx / l) * p * mass * 0.35 }, true);
    const r = { body, hy, alive: true };
    const off = new THREE.Vector3();
    const out = { x: 0, y: 0, z: 0, q: new THREE.Quaternion() };
    const self = this;
    const api = {
      read() {
        const t = body.translation(), rot = body.rotation();
        out.q.set(rot.x, rot.y, rot.z, rot.w);
        off.set(0, -hy, 0).applyQuaternion(out.q);
        out.x = t.x + off.x; out.y = t.y + off.y; out.z = t.z + off.z;
        return out;
      },
      release() {
        if (!r.alive) return;
        r.alive = false;
        self.world.removeRigidBody(body);
        const i = self.ragdolls.indexOf(r);
        if (i >= 0) self.ragdolls.splice(i, 1);
      },
    };
    this.ragdolls.push(r);
    return api;
  }

  // ---------- обломки ----------
  /** Разлёт обломков из точки. kind: 'stone' | 'wood' (или цвет-число → камень) */
  debris(pos, kind = 'stone', count = 6, power = 6, size = 0.45) {
    if (typeof kind === 'number') kind = 'stone';
    const q = this.game.fx?.quality ?? 1;
    count = Math.max(1, Math.round(count * q));
    for (let i = 0; i < count; i++) {
      if (this.debrisList.length >= MAX_DEBRIS) this._removeDebris(this.debrisList[0]);
      const sx = size * (0.6 + Math.random() * 0.8), sy = size * (0.4 + Math.random() * 0.6), sz = size * (0.6 + Math.random() * 0.8);
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x + (Math.random() - 0.5), pos.y + Math.random() * 0.6, pos.z + (Math.random() - 0.5))
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)))
        .setAngularDamping(0.5);
      const body = this.world.createRigidBody(desc);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setRestitution(0.3).setFriction(0.8), body);
      const m = body.mass();
      const a = Math.random() * Math.PI * 2;
      body.applyImpulse({ x: Math.cos(a) * power * m * Math.random(), y: (power * 0.6 + Math.random() * power) * m, z: Math.sin(a) * power * m * Math.random() }, true);
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * m, y: (Math.random() - 0.5) * m, z: (Math.random() - 0.5) * m }, true);
      this.debrisList.push({ body, kind, size: new THREE.Vector3(sx, sy, sz), t: 0, life: 3.5 + Math.random() * 1.5 });
    }
  }

  _removeDebris(d) {
    this.world.removeRigidBody(d.body);
    const i = this.debrisList.indexOf(d);
    if (i >= 0) this.debrisList.splice(i, 1);
  }

  // ---------- ядро катапульты ----------
  /** Баллистический бросок из from в to. onImpact(pos) — при касании земли */
  lobStone(from, to, onImpact) {
    if (this.stones.length >= MAX_STONES) { onImpact({ x: to.x, y: 0, z: to.z }); return; }
    const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
    const T = 0.7 + dist / 16;
    const vy = ((to.y ?? 0) - from.y + 0.5 * G * T * T) / T;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(from.x, from.y, from.z).setCcdEnabled(true));
    const col = this.world.createCollider(RAPIER.ColliderDesc.ball(0.45).setDensity(3).setRestitution(0.1), body);
    body.setLinvel({ x: dx / T, y: vy, z: dz / T }, true);
    body.setAngvel({ x: Math.random() * 8, y: 0, z: Math.random() * 8 }, true);
    this.stones.push({ body, col, t: 0, T, onImpact });
  }

  // ---------- шаг ----------
  update(dt) {
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 4) {
      this.world.step();
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;

    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i];
      s.t += dt;
      const p = s.body.translation();
      if ((s.t > 0.25 && p.y < 0.55) || s.t > s.T + 1.5) {
        this.world.removeRigidBody(s.body);
        this.stones.splice(i, 1);
        s.onImpact({ x: p.x, y: Math.max(0, p.y), z: p.z });
      }
    }
    for (let i = this.debrisList.length - 1; i >= 0; i--) {
      const d = this.debrisList[i];
      d.t += dt;
      if (d.t > d.life) this._removeDebris(d);
    }
  }

  render() {
    const counts = { stone: 0, wood: 0 };
    for (const d of this.debrisList) {
      const mesh = this.debrisMesh[d.kind];
      const t = d.body.translation(), r = d.body.rotation();
      const k = d.t > d.life - 0.6 ? Math.max(0, (d.life - d.t) / 0.6) : 1; // исчезают, уменьшаясь
      _m.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.copy(d.size).multiplyScalar(k));
      mesh.setMatrixAt(counts[d.kind]++, _m);
    }
    for (const k in this.debrisMesh) {
      this.debrisMesh[k].count = counts[k];
      this.debrisMesh[k].instanceMatrix.needsUpdate = true;
    }
    let n = 0;
    for (const s of this.stones) {
      const t = s.body.translation(), r = s.body.rotation();
      _m.compose(_p.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(1, 1, 1));
      this.stoneMesh.setMatrixAt(n++, _m);
    }
    this.stoneMesh.count = n;
    this.stoneMesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const s of this.stones) this.world.removeRigidBody(s.body);
    for (const d of this.debrisList) this.world.removeRigidBody(d.body);
    for (const r of [...this.ragdolls]) { r.alive = false; this.world.removeRigidBody(r.body); }
    this.stones.length = 0; this.debrisList.length = 0; this.ragdolls.length = 0;
  }
}
