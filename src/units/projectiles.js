// Снаряды на InstancedMesh: летят по дуге к (движущейся) цели, нос смотрит по направлению полёта
import * as THREE from 'three/webgpu';
import { Builder } from '../core/geo.js';
import { M } from '../core/materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _d = new THREE.Vector3(), _Z = new THREE.Vector3(0, 0, 1);

function arrowGeo(fletch) {
  const b = new Builder();
  b.box(0.04, 0.04, 0.9, { color: 0xd9c49a, jitter: 0 });
  b.cone(0.06, 0.16, 4, { color: 0x8d939c, pos: [0, 0, 0.5], rot: [Math.PI / 2, 0, 0], jitter: 0 });
  b.box(0.16, 0.01, 0.16, { color: fletch, pos: [0, 0, -0.38], jitter: 0 });
  b.box(0.01, 0.16, 0.16, { color: fletch, pos: [0, 0, -0.38], jitter: 0 });
  return b.geometry();
}

export class Projectiles {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.kinds = {};
    this.addKind('arrow', arrowGeo(0xffffff), M.std, 800);
    this.addKind('enemyArrow', arrowGeo(0xc0392b), M.std, 300);
    const bolt = new Builder();
    bolt.box(0.06, 0.06, 0.7, { color: 0x6b4423, jitter: 0 });
    bolt.cone(0.08, 0.2, 4, { color: 0xcfd4da, pos: [0, 0, 0.42], rot: [Math.PI / 2, 0, 0], jitter: 0 });
    this.addKind('bolt', bolt.geometry(), M.std, 200);
    const jav = new Builder();
    jav.cyl(0.035, 0.035, 1.6, 4, { color: 0x8b5a2b, rot: [Math.PI / 2, 0, 0], jitter: 0 });
    jav.cone(0.07, 0.3, 4, { color: 0xdfe3e8, pos: [0, 0, 0.92], rot: [Math.PI / 2, 0, 0], jitter: 0 });
    this.addKind('javelin', jav.geometry(), M.std, 200);
    const bb = new Builder();
    bb.box(0.12, 0.12, 1.8, { color: 0x6b4423, jitter: 0 });
    bb.cone(0.16, 0.4, 4, { color: 0xcfd4da, pos: [0, 0, 1.05], rot: [Math.PI / 2, 0, 0], jitter: 0 });
    bb.box(0.4, 0.02, 0.3, { color: 0xeeeeee, pos: [0, 0, -0.75], jitter: 0 });
    this.addKind('ballistaBolt', bb.geometry(), M.std, 150);
    const fb = new Builder();
    fb.ball(0.38, 1, { color: 0xffb040, jitter: 0 });
    fb.ball(0.22, 1, { color: 0xfff0b0, pos: [0, 0, 0.12], jitter: 0 });
    this.addKind('fireball', fb.geometry(), M.glow, 200, false);
    const ib = new Builder();
    ib.cone(0.16, 0.7, 5, { color: 0x9ff0ff, rot: [Math.PI / 2, 0, 0], jitter: 0 });
    ib.cone(0.16, 0.25, 5, { color: 0x9ff0ff, pos: [0, 0, -0.45], rot: [-Math.PI / 2, 0, 0], jitter: 0 });
    this.addKind('iceShard', ib.geometry(), M.glow, 200, false);
  }

  addKind(name, geo, mat, cap, shadow = true) {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = shadow;
    this.game.scene.add(mesh);
    this.kinds[name] = { mesh, cap, n: 0 };
  }

  /**
   * Запустить снаряд.
   * o: { kind, from:{x,y,z}, target (объект с x,z) | to:{x,y,z}, speed, arc, targetY, onHit(target, pos), onMiss(pos), spin }
   */
  launch(o) {
    const tx = o.target ? o.target.x : o.to.x, tz = o.target ? o.target.z : o.to.z;
    const dist = Math.hypot(tx - o.from.x, tz - o.from.z);
    const p = {
      kind: o.kind, sx: o.from.x, sy: o.from.y, sz: o.from.z,
      target: o.target ?? null, tx, ty: o.targetY ?? (o.to?.y ?? 1), tz,
      t: 0, dur: Math.max(0.12, dist / (o.speed ?? 24)), arc: o.arc ?? dist * 0.12,
      onHit: o.onHit, onMiss: o.onMiss, onTick: o.onTick, spin: o.spin ?? 0, hitSet: null, data: o.data ?? null, rot: 0, x: o.from.x, y: o.from.y, z: o.from.z,
    };
    this.list.push(p);
    return p;
  }

  /** Стрела вражеского лучника по герою */
  enemyArrow(enemy, unit) {
    const game = this.game;
    this.launch({
      kind: 'enemyArrow', from: { x: enemy.x, y: 1.5, z: enemy.z }, target: unit, targetY: 1.4, speed: 20,
      onHit: (u) => { if (!u.removed) game.units.damage(u, enemy.def.unitDamage); },
    });
    game.audio?.play('bow', 0.5);
  }

  update(dt) {
    const list = this.list;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.t += dt / p.dur;
      const tg = p.target;
      if (tg && !tg.dead && !tg.removed && tg.state !== 'dying') { p.tx = tg.x; p.tz = tg.z; }
      const tt = Math.min(1, p.t);
      p.x = p.sx + (p.tx - p.sx) * tt;
      p.y = p.sy + (p.ty - p.sy) * tt + p.arc * 4 * tt * (1 - tt);
      p.z = p.sz + (p.tz - p.sz) * tt;
      if (p.onTick && p.onTick(p) === false) continue; // снаряд сам решил исчезнуть
      if (p.t >= 1) {
        const alive = tg && !tg.dead && !tg.removed && tg.state !== 'dying';
        const pos = { x: p.tx, y: p.ty, z: p.tz };
        if (!tg || alive) p.onHit?.(tg, pos);
        else p.onMiss?.(pos);
        continue;
      }
      list[w++] = p;
    }
    list.length = w;
  }

  render() {
    for (const k in this.kinds) this.kinds[k].n = 0;
    for (const p of this.list) {
      const K = this.kinds[p.kind];
      if (!K || K.n >= K.cap) continue;
      const t = Math.min(1, p.t);
      _p.set(p.x, p.y, p.z);
      if (p.spin) {
        p.rot += p.spin * 0.016;
        _q.setFromAxisAngle(_Z, p.rot);
        _d.set(p.tx - p.sx, p.ty - p.sy + p.arc * 4 * (1 - 2 * t), p.tz - p.sz).normalize();
        const q2 = new THREE.Quaternion().setFromUnitVectors(_Z, _d);
        _q.premultiply(q2);
      } else {
        _d.set(p.tx - p.sx, p.ty - p.sy + p.arc * 4 * (1 - 2 * t), p.tz - p.sz).normalize();
        _q.setFromUnitVectors(_Z, _d);
      }
      _m.compose(_p, _q, _s);
      K.mesh.setMatrixAt(K.n++, _m);
    }
    for (const k in this.kinds) {
      const K = this.kinds[k];
      K.mesh.count = K.n;
      K.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear() { this.list.length = 0; }
}
