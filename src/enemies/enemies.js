// Враги: движение по полю пути, расталкивание, атака стен и замка, урон, анимации, отрисовка инстансами
import * as THREE from 'three/webgpu';
import { ENEMIES, COMBAT } from '../config/balance.js';
import { ENEMY_MODELS, TORCH_BEARERS } from './models.js';
import { M, U } from '../core/materials.js';
import { COLS, ROWS, CELL, worldToCell, cellToWorld, CASTLE } from '../map/layout.js';
import { clamp, lerp } from '../core/noise.js';

const PARTS = ['body', 'legL', 'legR', 'armR', 'armL'];
const CAP = { peasant: 500, bandit: 300, knight: 260, archer: 200, ram: 100, rider: 200, shaman: 120, shield: 200, boss: 8 };

const _base = new THREE.Matrix4(), _local = new THREE.Matrix4(), _out = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _lp = new THREE.Vector3();
const _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

let nextId = 1;

class TypeRenderer {
  constructor(scene, type) {
    const model = ENEMY_MODELS[type]();
    this.model = model;
    this.cap = CAP[type];
    this.parts = [];
    for (const k of PARTS) {
      if (!model[k]) continue;
      const mesh = new THREE.InstancedMesh(model[k], M.std, this.cap);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3).fill(1), 3);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.parts.push({ key: k, mesh, pivot: new THREE.Vector3(...(model.pivots[k] ?? [0, 0, 0])) });
    }
    this.n = 0;
  }
}

export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.renderers = {};
    for (const t of Object.keys(ENEMIES)) this.renderers[t] = new TypeRenderer(game.scene, t);

    // спатиальный хеш по клеткам карты
    this.bucketHead = new Int32Array(COLS * ROWS);
    this.bucketNext = new Int32Array(4096);

    // полоски здоровья (billboard)
    const barGeo = new THREE.PlaneGeometry(1, 0.16);
    barGeo.translate(0.5, 0, 0);
    this.barBg = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.08, 0.24), new THREE.MeshBasicNodeMaterial({ color: 0x1a120b, depthWrite: false, transparent: true, opacity: 0.85 }), 1200);
    this.barFg = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicNodeMaterial({ depthWrite: false }), 1200);
    this.barFg.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1200 * 3), 3);
    for (const b of [this.barBg, this.barFg]) { b.count = 0; b.frustumCulled = false; b.renderOrder = 20; game.scene.add(b); }
    this.barFg.renderOrder = 21;

    // факелы врагов ночью
    const fg = new THREE.ConeGeometry(0.13, 0.42, 5);
    fg.translate(0, 0.25, 0);
    const flameMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.0, 0.55, 0.15).multiplyScalar(3) });
    this.torches = new THREE.InstancedMesh(fg, flameMat, 900);
    this.torches.count = 0; this.torches.frustumCulled = false;
    game.scene.add(this.torches);

    // аура шамана
    const ring = new THREE.RingGeometry(0.85, 1, 24);
    ring.rotateX(-Math.PI / 2);
    this.auras = new THREE.InstancedMesh(ring, new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.3, 1.6, 0.6), transparent: true, opacity: 0.28, depthWrite: false }), 150);
    this.auras.count = 0; this.auras.frustumCulled = false;
    game.scene.add(this.auras);

    this.kills = 0;
  }

  get count() { return this.list.length; }

  spawn(type, lane, opts = {}) {
    const def = ENEMIES[type];
    const g = this.game.layout.gates[lane];
    const hpMul = opts.hpMul ?? 1;
    const e = {
      id: nextId++, type, def, lane,
      x: g.spawn.x + (Math.random() - 0.5) * 2, z: g.spawn.z - Math.random() * 2, y: 0,
      vx: 0, vz: 1, yaw: 0, lean: 0,
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, speedMul: opts.speedMul ?? 1,
      scale: def.scale ?? 1, radius: def.radius,
      state: 'walk', t: 0, phase: Math.random() * 6, attackT: -1, attackCd: 0,
      flash: 0, slow: 0, slowT: 0, frostT: 0, burnT: 0, burnDps: 0, burnTick: 0,
      kx: 0, kz: 0, vy: 0, airborne: false,
      offset: (Math.random() - 0.5) * 1.6,
      dieT: 0, fall: 0, sink: 0, shootCd: 1 + Math.random(), healCd: 0.5,
      dead: false, ragdoll: null,
    };
    this.list.push(e);
    return e;
  }

  // ---------- урон ----------
  /** o: { kind: 'phys'|'magic'|'pierce'|'true', from: {x,z}, crit, knock, silent, ranged } */
  damage(e, amount, o = {}) {
    if (e.dead || e.state === 'dying') return 0;
    const fx = this.game.fx;
    let armor = e.def.armor;
    if (o.kind === 'pierce' || o.kind === 'true') armor = 0;
    else if (o.kind === 'magic') armor *= COMBAT.magicArmorFactor;
    let dmg = amount * (1 - armor);
    // щитоносец блокирует стрелы спереди
    if (e.def.frontBlock && o.ranged && o.from) {
      const dx = o.from.x - e.x, dz = o.from.z - e.z, l = Math.hypot(dx, dz) || 1;
      const fwd = Math.sin(e.yaw) * dx / l + Math.cos(e.yaw) * dz / l;
      if (fwd > COMBAT.shieldFrontAngle) {
        dmg *= 1 - e.def.frontBlock;
        fx?.sparks(e.x + Math.sin(e.yaw) * 0.5, 1.2, e.z + Math.cos(e.yaw) * 0.5, 6, 0xffe9a8);
        this.game.audio?.play('block');
      }
    }
    if (armor >= 0.3 && o.kind === 'phys' && !o.silent) {
      fx?.sparks(e.x, 1.2 * e.scale, e.z, 5);
      this.game.audio?.play('armor');
    }
    if (!o.silent) this.game.audio?.play('hit', 0.7);
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    e.flash = 1;
    if (o.knock && !e.def.scale) {
      const from = o.from ?? { x: e.x, z: e.z - 1 };
      const dx = e.x - from.x, dz = e.z - from.z, l = Math.hypot(dx, dz) || 1;
      e.kx = (dx / l) * o.knock; e.kz = (dz / l) * o.knock;
      if (o.knock > 4) { e.vy = o.knock * 0.9; e.airborne = true; }
    } else if (!e.def.scale) {
      // лёгкий отброс от любого попадания
      const from = o.from ?? { x: e.x, z: e.z - 1 };
      const dx = e.x - from.x, dz = e.z - from.z, l = Math.hypot(dx, dz) || 1;
      e.kx += (dx / l) * 1.2; e.kz += (dz / l) * 1.2;
    }
    if (!o.silent && this.game.numbers && dmg >= 1) {
      this.game.numbers.spawn(e.x, 2.2 * e.scale, e.z, dealt, o.crit ? 'crit' : o.kind === 'magic' ? 'magic' : 'normal');
    }
    this.game.stats && (this.game.stats.damage += dealt);
    if (e.hp <= 0) this.kill(e, o);
    return dmg;
  }

  slowDown(e, amount, time) {
    if (e.dead) return;
    e.slow = Math.max(e.slow, amount);
    e.slowT = Math.max(e.slowT, time);
    e.frostT = Math.max(e.frostT, time);
  }

  burn(e, dps, time) {
    if (e.dead) return;
    e.burnDps = Math.max(e.burnDps, dps);
    e.burnT = Math.max(e.burnT, time);
  }

  kill(e, o = {}) {
    if (e.state === 'dying') return;
    e.state = 'dying';
    e.dieT = 0;
    this.game.audio?.play('death');
    e.hp = 0;
    this.kills++;
    this.game.onEnemyKilled?.(e, o);
    // ragdoll через физику (если есть) — иначе простое падение
    const from = o.from ?? { x: e.x, z: e.z - 1 };
    e.ragdoll = this.game.physics?.ragdoll(e, from, (o.knock ?? 3) + 2) ?? null;
  }

  // ---------- обновление ----------
  update(dt) {
    const game = this.game;
    const L = game.layout, P = game.pathing;
    this._rebuildHash();
    const night = U.night.value;

    for (let k = this.list.length - 1; k >= 0; k--) {
      const e = this.list[k];
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt * 7);

      if (e.dead) continue;
      if (e.state === 'dying') {
        e.dieT += dt;
        if (e.ragdoll) {
          const r = e.ragdoll.read();
          e.x = r.x; e.y = r.y; e.z = r.z; e.q = r.q;
        } else {
          e.fall = Math.min(1, e.fall + dt * 3.2);
        }
        if (e.dieT > 1.4) e.sink = Math.min(1, (e.dieT - 1.4) / 0.6);
        if (e.dieT > 2.0) {
          e.ragdoll?.release();
          e.dead = true;
        }
        continue;
      }

      // статусы
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 0; }
      if (e.frostT > 0) e.frostT -= dt;
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.5;
          this.damage(e, e.burnDps * 0.5, { kind: 'true', silent: false });
          if (e.state === 'dying') continue;
        }
        if (Math.random() < dt * 12) game.fx?.fire(e.x, 1.0 * e.scale, e.z, 0.6);
      }
      if (e.def.healRadius) {
        e.healCd -= dt;
        if (e.healCd <= 0) {
          e.healCd = 0.5;
          this.forEachNear(e.x, e.z, e.def.healRadius, (o) => {
            if (o !== e && o.hp < o.maxHp && o.state !== 'dying') {
              o.hp = Math.min(o.maxHp, o.hp + e.def.healPerSecond * 0.5);
              game.fx?.heal(o.x, 0.6, o.z);
            }
          });
        }
      }

      // полёт после удара (катапульта, повозка)
      if (e.airborne) {
        e.y += e.vy * dt; e.vy -= 22 * dt;
        e.x += e.kx * dt; e.z += e.kz * dt;
        if (e.y <= 0) { e.y = 0; e.airborne = false; e.vy = 0; e.kx *= 0.3; e.kz *= 0.3; game.fx?.puff(e.x, 0.1, e.z, 0xcbb89a, 4, 0.5); }
        continue;
      }

      let speed = e.def.speed * e.speedMul * (1 - e.slow);
      if (game.castleState?.moat && Math.hypot(e.x - CASTLE.x, e.z - CASTLE.z) < game.castleState.moatRadius) speed *= 1 - game.castleState.moatSlow;

      if (e.state === 'walk') this._walk(e, dt, speed);
      else if (e.state === 'wall') this._attackWall(e, dt);
      else if (e.state === 'base') this._goBase(e, dt, speed);
      else if (e.state === 'hitBase') this._hitBase(e, dt, k);
      else if (e.state === 'shoot') this._shoot(e, dt);

      // остаточный отброс
      if (e.kx || e.kz) {
        const nx = e.x + e.kx * dt, nz = e.z + e.kz * dt;
        if (this._walkableAt(nx, nz) || !this._walkableAt(e.x, e.z)) { e.x = nx; e.z = nz; }
        const d = Math.exp(-8 * dt);
        e.kx *= d; e.kz *= d;
        if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) { e.kx = 0; e.kz = 0; }
      }
    }
    // удаляем выбывших одним проходом и пересобираем сетку соседей
    let w = 0;
    for (let i = 0; i < this.list.length; i++) if (!this.list[i].dead) this.list[w++] = this.list[i];
    this.list.length = w;
    this._rebuildHash();
    this._separate();
  }

  _walkableAt(x, z) {
    const [c, r] = worldToCell(x, z);
    if (r < 0) return Math.abs(c - COLS / 2) < COLS; // за краем карты — зона ворот
    return this.game.pathing.isWalkable(c, r);
  }

  _steer(e, tx, tz, speed, dt) {
    let dx = tx - e.x, dz = tz - e.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return;
    dx /= l; dz /= l;
    const a = 1 - Math.exp(-7 * dt);
    e.vx = lerp(e.vx, dx * speed, a);
    e.vz = lerp(e.vz, dz * speed, a);
    const nx = e.x + e.vx * dt, nz = e.z + e.vz * dt;
    const okBoth = this._walkableAt(nx, nz), here = this._walkableAt(e.x, e.z);
    if (okBoth || !here) { e.x = nx; e.z = nz; }
    else if (this._walkableAt(nx, e.z)) e.x = nx;
    else if (this._walkableAt(e.x, nz)) e.z = nz;
    const sp = Math.hypot(e.vx, e.vz);
    if (sp > 0.1) {
      const target = Math.atan2(e.vx, e.vz);
      let d = target - e.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      e.yaw += d * Math.min(1, dt * 10);
    }
    e.phase += sp * dt * 2.6 / e.scale;
  }

  _walk(e, dt, speed) {
    const game = this.game, P = game.pathing;
    const [c, r] = worldToCell(e.x, e.z);
    // лучник-враг: стреляет по героям в радиусе
    if (e.def.shootRange && game.units?.list.length) {
      e.shootCd -= dt;
      if (e.shootCd <= 0) {
        const u = game.units.nearestTarget(e.x, e.z, e.def.shootRange);
        if (u) { e.state = 'shoot'; e.attackT = 0; e.shootTarget = u; e.shootCd = 1 / e.def.shootRate; return; }
        e.shootCd = 0.4;
      }
    }
    let tx, tz;
    if (r < 0) {
      const g = game.layout.gates[e.lane];
      tx = g.x + e.offset * 0.6; tz = g.z + 1;
    } else if (!P.isWalkable(c, r)) {
      // вытолкнуло с дороги — возвращаемся к ближайшей дорожной клетке
      let best = null, bd = Infinity;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        if (!P.isWalkable(c + dc, r + dr)) continue;
        const [wx, wz] = cellToWorld(c + dc, r + dr);
        const d = (wx - e.x) ** 2 + (wz - e.z) ** 2;
        if (d < bd) { bd = d; best = [wx, wz]; }
      }
      if (best) [tx, tz] = best;
      else {
        // отбросило далеко от дороги — идём к ближайшей точке ближайшей дороги
        const L = game.layout, ln = L.nearestLane(e.x, e.z);
        const p = L.lanePoint(L.lanes[ln.lane], ln.d, _lp);
        tx = p.x; tz = p.z;
      }
    } else {
      const i = r * COLS + c;
      if (P.goal[i]) { e.state = 'base'; return; }
      const n = P.next[i];
      if (n < 0) return;
      if (P.hasObstacle(n)) {
        const [ox, oz] = P.cellCenter(n);
        if (Math.hypot(ox - e.x, oz - e.z) < CELL * 0.55 + e.radius + 0.5) {
          e.state = 'wall'; e.wallCell = n; e.attackT = -1; e.attackCd = 0.2; return;
        }
        tx = ox; tz = oz;
      } else {
        let t = n;
        const n2 = P.next[n];
        if (n2 >= 0 && !P.hasObstacle(n2)) t = n2;
        [tx, tz] = P.cellCenter(t);
        // поперечный сдвиг, чтобы толпа шла «потоком», а не гуськом
        const dx = tx - e.x, dz = tz - e.z, l = Math.hypot(dx, dz) || 1;
        tx += (-dz / l) * e.offset; tz += (dx / l) * e.offset;
      }
    }
    this._steer(e, tx, tz, speed, dt);
  }

  _attackWall(e, dt) {
    const game = this.game;
    const ob = game.obstacles?.at(e.wallCell);
    if (!ob) { e.state = 'walk'; e.attackT = -1; return; }
    const [ox, oz] = game.pathing.cellCenter(e.wallCell);
    e.yaw = Math.atan2(ox - e.x, oz - e.z);
    e.vx *= 0.8; e.vz *= 0.8;
    e.attackCd -= dt;
    if (e.attackT >= 0) {
      e.attackT += dt * 2.2;
      if (e.attackT >= 0.5 && !e.hitDone) {
        e.hitDone = true;
        const dmg = e.def.wallDamage * (e.def.wallMultiplier ?? 1);
        game.obstacles.damage(ob, dmg, e);
      }
      if (e.attackT >= 1) e.attackT = -1;
    } else if (e.attackCd <= 0) {
      e.attackT = 0; e.hitDone = false; e.attackCd = 1 / e.def.attackRate;
    }
  }

  _goBase(e, dt, speed) {
    const tx = clamp(e.x, -2.6, 2.6), tz = CASTLE.gateZ - 0.4 - e.radius;
    if (Math.hypot(tx - e.x, tz - e.z) < 0.7 + e.radius * 0.5) {
      e.state = 'hitBase'; e.attackT = 0; e.hitDone = false;
      e.yaw = 0;
      return;
    }
    // идём напрямую к воротам (это уже площадка перед замком)
    e.vx = lerp(e.vx, 0, 0.1);
    let dx = tx - e.x, dz = tz - e.z; const l = Math.hypot(dx, dz) || 1;
    e.x += (dx / l) * speed * dt; e.z += (dz / l) * speed * dt;
    e.yaw = Math.atan2(dx, dz);
    e.phase += speed * dt * 2.6 / e.scale;
  }

  _hitBase(e, dt, k) {
    e.attackT += dt * 1.6;
    if (e.attackT >= 0.5 && !e.hitDone) {
      e.hitDone = true;
      this.game.damageBase(e.def.baseDamage, e);
    }
    if (e.attackT >= 1) {
      this.game.fx?.puff(e.x, 0.5, e.z, 0xd9d0c0, 10, 0.8);
      e.dead = true;
    }
  }

  _shoot(e, dt) {
    const u = e.shootTarget;
    e.vx *= 0.8; e.vz *= 0.8;
    if (!u || u.removed) { e.state = 'walk'; e.attackT = -1; return; }
    e.yaw = Math.atan2(u.x - e.x, u.z - e.z);
    e.attackT += dt * 1.4;
    if (e.attackT >= 0.6 && !e.hitDone) {
      e.hitDone = true;
      this.game.projectiles?.enemyArrow(e, u);
    }
    if (e.attackT >= 1) { e.state = 'walk'; e.attackT = -1; e.hitDone = false; }
  }

  // ---------- соседи ----------
  _rebuildHash() {
    const head = this.bucketHead;
    head.fill(-1);
    if (this.bucketNext.length < this.list.length) this.bucketNext = new Int32Array(this.list.length * 2);
    const next = this.bucketNext;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.state === 'dying') { next[i] = -2; continue; }
      const [c, r] = worldToCell(e.x, e.z);
      const b = clamp(r, 0, ROWS - 1) * COLS + clamp(c, 0, COLS - 1);
      next[i] = head[b];
      head[b] = i;
    }
  }

  forEachNear(x, z, radius, fn) {
    const [c0, r0] = worldToCell(x - radius, z - radius);
    const [c1, r1] = worldToCell(x + radius, z + radius);
    const R2 = radius * radius;
    const head = this.bucketHead, next = this.bucketNext, list = this.list;
    for (let r = clamp(r0, 0, ROWS - 1); r <= clamp(r1, 0, ROWS - 1); r++) {
      for (let c = clamp(c0, 0, COLS - 1); c <= clamp(c1, 0, COLS - 1); c++) {
        for (let i = head[r * COLS + c]; i >= 0; i = next[i]) {
          const e = list[i];
          if (!e || e.state === 'dying') continue;
          const dx = e.x - x, dz = e.z - z;
          if (dx * dx + dz * dz <= R2 + e.radius * e.radius) fn(e);
        }
      }
    }
  }

  /** Цель для героя: ближайший к замку враг в радиусе */
  /**
   * Выбор цели в радиусе. mode — режим прицеливания героя:
   *  castle — ближайший к замку по пути (по умолчанию), first — самый дальний по пути (только вошёл в зону),
   *  strong — больше всего HP, weak — меньше всего HP, near — ближайший к самому герою.
   */
  findTarget(x, z, range, minRange = 0, filter = null, mode = 'castle') {
    let best = null, bestScore = Infinity;
    const P = this.game.pathing;
    this.forEachNear(x, z, range, (e) => {
      if (filter && !filter(e)) return;
      if (minRange > 0 && Math.hypot(e.x - x, e.z - z) < minRange) return;
      let score;
      if (mode === 'strong') score = -e.hp;
      else if (mode === 'weak') score = e.hp;
      else if (mode === 'near') score = (e.x - x) ** 2 + (e.z - z) ** 2;
      else {
        const [c, r] = worldToCell(e.x, e.z);
        const d = r < 0 ? 999 + (-r) : (P.dist[r * COLS + c] ?? 999);
        score = Number.isFinite(d) ? d : 500;
        if (mode === 'first') score = -score;
      }
      if (score < bestScore) { bestScore = score; best = e; }
    });
    return best;
  }

  _separate() {
    const list = this.list, head = this.bucketHead, next = this.bucketNext;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.state === 'dying' || a.airborne) continue;
      const [c, r] = worldToCell(a.x, a.z);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = clamp(r + dr, 0, ROWS - 1), cc = clamp(c + dc, 0, COLS - 1);
        for (let j = head[rr * COLS + cc]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const b = list[j];
          if (b.airborne) continue;
          let dx = b.x - a.x, dz = b.z - a.z;
          const min = (a.radius + b.radius) * 0.9;
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          let d = Math.sqrt(d2);
          if (d < 1e-4) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz); }
          const push = (min - d) * 0.5;
          const wa = b.def.scale ? 1 : a.def.scale ? 0 : 0.5;
          const nx = dx / d, nz = dz / d;
          const ax = a.x - nx * push * 2 * wa, az = a.z - nz * push * 2 * wa;
          const bx = b.x + nx * push * 2 * (1 - wa), bz = b.z + nz * push * 2 * (1 - wa);
          if (this._walkableAt(ax, az)) { a.x = ax; a.z = az; }
          if (this._walkableAt(bx, bz)) { b.x = bx; b.z = bz; }
        }
      }
    }
  }

  // ---------- отрисовка ----------
  render(camera) {
    for (const t in this.renderers) this.renderers[t].n = 0;
    let bars = 0, torches = 0, auras = 0;
    const night = U.night.value;
    const camQ = camera.quaternion;
    const m4 = _out;

    for (const e of this.list) {
      const R = this.renderers[e.type];
      if (R.n >= R.cap) continue;
      const i = R.n++;
      const model = R.model;
      const sc = e.scale * (1 - e.sink * 0.7);
      // базовая матрица
      if (e.ragdoll && e.q) {
        _q.copy(e.q);
        _p.set(e.x, e.y - e.sink * 0.8, e.z);
      } else {
        _q.setFromAxisAngle(_ay, e.yaw);
        let lean = 0;
        if (e.state === 'dying') lean = -Math.PI / 2 * easeOutBounce(e.fall);
        else if (e.attackT >= 0) lean = swing(e.attackT) * 0.12;
        _q2.setFromAxisAngle(_ax, -lean);
        _q.multiply(_q2);
        const walking = e.state === 'walk' || e.state === 'base';
        const bob = walking ? Math.abs(Math.sin(e.phase)) * 0.08 * e.scale : 0;
        _p.set(e.x, e.y + bob - e.sink * 0.8 + (e.state === 'dying' ? 0.15 * e.fall : 0), e.z);
      }
      _base.compose(_p, _q, _s.set(sc, sc, sc));

      const walking = e.state === 'walk' || e.state === 'base';
      const sw = walking ? Math.sin(e.phase) : 0;
      const atk = e.attackT >= 0 ? swing(e.attackT) : 0;
      const dying = e.state === 'dying';

      for (const part of R.parts) {
        let ang = 0;
        if (model.kind === 'ram') {
          if (part.key === 'legL' || part.key === 'legR') ang = e.phase * 1.4;
        } else if (part.key === 'legL') ang = dying ? 0.3 : sw * (model.kind === 'rider' ? 0.7 : 0.6);
        else if (part.key === 'legR') ang = dying ? -0.2 : -sw * (model.kind === 'rider' ? 0.7 : 0.6);
        else if (part.key === 'armR') ang = dying ? -1.2 : e.attackT >= 0 ? -2.3 * atk + (atk < 0 ? 0 : 0) : -sw * 0.35 - 0.15;
        else if (part.key === 'armL') ang = dying ? -1.4 : sw * 0.4 - (e.type === 'shield' ? 0.6 : 0);
        _local.makeRotationX(ang).setPosition(part.pivot);
        if (model.kind === 'ram' && part.key === 'body' && e.attackT >= 0) _local.setPosition(0, 0, atk * 0.6);
        m4.multiplyMatrices(_base, _local);
        part.mesh.setMatrixAt(i, m4);
        // цвет: вспышка, иней, горение
        if (e.flash > 0) _c.setScalar(1 + e.flash * 4);
        else if (e.frostT > 0) _c.setRGB(0.65, 0.9, 1.5);
        else if (e.burnT > 0) _c.setRGB(1.35, 0.8, 0.55);
        else if (dying && e.dieT > 0.3) _c.setScalar(Math.max(0.35, 1 - (e.dieT - 0.3)));
        else _c.setScalar(1);
        part.mesh.setColorAt(i, _c);
      }

      if (dying) continue;
      // факел в руке ночью
      if (night > 0.35 && TORCH_BEARERS.has(e.type) && torches < 900) {
        _p.set(model.hand[0], model.hand[1], model.hand[2] + 0.15).applyMatrix4(_base);
        const s = (0.6 + night * 0.6) * e.scale;
        m4.compose(_p, _q.identity(), _s.set(s, s * (0.9 + Math.sin(e.t * 20 + e.id) * 0.15), s));
        this.torches.setMatrixAt(torches++, m4);
      }
      if (e.def.healRadius && auras < 150) {
        const s = e.def.healRadius * (0.9 + Math.sin(e.t * 4) * 0.1);
        m4.compose(_p.set(e.x, 0.12, e.z), _q.identity(), _s.set(s, 1, s));
        this.auras.setMatrixAt(auras++, m4);
      }
      // полоска здоровья
      if (e.hp < e.maxHp && bars < 1200) {
        const y = (model.height + 0.45) * e.scale + e.y;
        const w = e.def.scale ? 3 : 1.2;
        _p.set(e.x, y, e.z);
        m4.compose(_p, camQ, _s.set(w, e.def.scale ? 1.6 : 1, 1));
        this.barBg.setMatrixAt(bars, m4);
        const f = clamp(e.hp / e.maxHp, 0, 1);
        // левый край заливки
        const off = new THREE.Vector3(-w * 0.5, 0, 0.01).applyQuaternion(camQ);
        m4.compose(_p.add(off), camQ, _s.set(w * f, e.def.scale ? 1.6 : 1, 1));
        this.barFg.setMatrixAt(bars, m4);
        _c.setRGB(lerp(1.4, 0.25, f), lerp(0.25, 1.1, f), 0.2);
        this.barFg.setColorAt(bars, _c);
        bars++;
      }
    }

    for (const t in this.renderers) {
      const R = this.renderers[t];
      for (const part of R.parts) {
        part.mesh.count = R.n;
        part.mesh.instanceMatrix.needsUpdate = true;
        if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
      }
    }
    this.barBg.count = bars; this.barFg.count = bars;
    this.barBg.instanceMatrix.needsUpdate = true; this.barFg.instanceMatrix.needsUpdate = true;
    if (bars) this.barFg.instanceColor.needsUpdate = true;
    this.torches.count = torches; this.torches.instanceMatrix.needsUpdate = true;
    this.auras.count = auras; this.auras.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const e of this.list) e.ragdoll?.release();
    this.list.length = 0;
  }
}

// кривая удара: замах (0..0.45) → резкий удар (0.45..0.6) → возврат
function swing(t) {
  if (t < 0.45) return t / 0.45;
  if (t < 0.6) return 1 - ((t - 0.45) / 0.15) * 1.25;
  return -0.25 + ((t - 0.6) / 0.4) * 0.25;
}

function easeOutBounce(x) {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
}
