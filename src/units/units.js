// Герои: установка, выбор цели, атаки всех 10 типов, улучшение, продажа, оглушение, баффы
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import { UNITS, ECONOMY, UNIT_KNOCKOUT_SECONDS } from '../config/balance.js';
import { unitModel, wagonCart } from './models.js';
import { M } from '../core/materials.js';
import { COLS, T, cellToWorld } from '../map/layout.js';

// режимы прицеливания (у стреляющих героев)
export const TARGET_MODES = ['castle', 'first', 'strong', 'weak', 'near'];
export const TARGET_ICONS = { castle: '🏰', first: '🚩', strong: '💪', weak: '🪶', near: '🎯' };
export const TARGETABLE = new Set(['archer', 'crossbow', 'spearman', 'fireMage', 'iceMage', 'catapult', 'ballista']);

const lv = (arr, level) => (Array.isArray(arr) ? arr[level - 1] : arr);
const _v = new THREE.Vector3();

// особое поведение типов
const BEHAVIOR = {
  bell: { noTarget: true, noTurn: true },
  wagon: { noTarget: true, noTurn: true },
  catapult: {},
};

/** Снаряд по прямой, пробивающий до N врагов */
function piercingShot(game, u, kind, { speed, damage, pierce, dmgKind, width = 0.9, arc = 0.4 }) {
  const t = u.target;
  const dx = t.x - u.x, dz = t.z - u.z, l = Math.hypot(dx, dz) || 1;
  const len = u.range() + 2;
  let hits = 0;
  const hitSet = new Set();
  game.projectiles.launch({
    kind, from: { x: u.x + (dx / l) * 0.8, y: 1.7, z: u.z + (dz / l) * 0.8 }, to: { x: u.x + (dx / l) * len, y: 0.9, z: u.z + (dz / l) * len },
    speed, arc,
    onTick: (p) => {
      game.enemies.forEachNear(p.x, p.z, width, (e) => {
        if (hits >= pierce || hitSet.has(e)) return;
        hitSet.add(e); hits++;
        game.enemies.damage(e, damage, { kind: dmgKind, from: u, ranged: true });
      });
      return hits < pierce;
    },
  });
}

/** Атаки по типам. Возвращают false, если атаковать не получилось */
export const ATTACKS = {
  archer(u, game) {
    const t = u.target;
    game.projectiles.launch({
      kind: 'arrow', from: { x: u.x, y: 1.9, z: u.z }, target: t, targetY: 1.2 * t.scale, speed: 26,
      onHit: (e) => game.enemies.damage(e, u.damage(), { kind: 'phys', from: u, ranged: true }),
    });
    game.audio?.play('bow');
    gsap.fromTo(u.top.rotation, { x: -0.12 }, { x: 0, duration: 0.25, ease: 'power2.out' });
  },

  swordsman(u, game) {
    const range = u.range();
    let hit = 0;
    game.enemies.forEachNear(u.x, u.z, range, (e) => { game.enemies.damage(e, u.damage(), { kind: 'phys', from: u }); hit++; });
    gsap.fromTo(u.top.rotation, { y: u.top.rotation.y }, { y: u.top.rotation.y + Math.PI * 2, duration: 0.35, ease: 'power2.out' });
    game.fx.slash(u.x, u.z, range);
    game.audio?.play(hit ? 'sword' : 'swing');
    if (!hit) return false;
  },

  crossbow(u, game) {
    const t = u.target;
    game.projectiles.launch({
      kind: 'bolt', from: { x: u.x, y: 1.7, z: u.z }, target: t, targetY: 1.2 * t.scale, speed: 55, arc: 0.3,
      onHit: (e) => {
        const crit = e.hp / e.maxHp < u.def.critBelow;
        game.enemies.damage(e, u.damage() * (crit ? u.stat('critMult') : 1), { kind: 'phys', from: u, ranged: true, crit });
        if (crit) game.fx.sparks(e.x, 1.4 * e.scale, e.z, 10, 0xffa040);
      },
    });
    game.audio?.play('crossbow');
    gsap.fromTo(u.top.position, { z: -0.25 }, { z: 0, duration: 0.3 });
  },

  spearman(u, game) {
    piercingShot(game, u, 'javelin', { speed: 30, damage: u.damage(), pierce: u.stat('pierce'), dmgKind: 'phys' });
    game.audio?.play('throw');
    gsap.fromTo(u.top.rotation, { x: -0.25 }, { x: 0, duration: 0.35, ease: 'back.out(2)' });
  },

  ballista(u, game) {
    piercingShot(game, u, 'ballistaBolt', { speed: 42, damage: u.damage(), pierce: u.stat('pierce'), dmgKind: 'pierce', width: 1.0, arc: 0.15 });
    game.audio?.play('ballista');
    gsap.fromTo(u.top.position, { z: -0.35 }, { z: 0, duration: 0.4, ease: 'elastic.out(1, 0.5)' });
  },

  fireMage(u, game) {
    const t = u.target;
    const explode = (pos) => {
      const r = u.stat('splash');
      game.enemies.forEachNear(pos.x, pos.z, r, (e) => {
        game.enemies.damage(e, u.damage(), { kind: 'magic', from: pos, knock: 2 });
        game.enemies.burn(e, u.stat('burnDps'), u.def.burnTime);
      });
      game.fx.explosion(pos.x, 0.6, pos.z, r);
      game.audio?.play('fireball');
    };
    game.projectiles.launch({
      kind: 'fireball', from: { x: u.x, y: 2.8, z: u.z }, target: t, targetY: 0.9, speed: 16, arc: 2,
      onTick: (p) => { if (Math.random() < 0.8) game.fx.fire(p.x, p.y, p.z, 0.7); },
      onHit: (e, pos) => explode(pos), onMiss: explode,
    });
    game.audio?.play('magic');
  },

  iceMage(u, game) {
    const t = u.target;
    const burst = (pos) => {
      const r = u.stat('splash');
      game.enemies.forEachNear(pos.x, pos.z, r, (e) => {
        game.enemies.damage(e, u.damage(), { kind: 'magic', from: pos, silent: false });
        game.enemies.slowDown(e, u.stat('slow'), u.def.slowTime);
        game.fx.frost(e.x, 0.3, e.z);
      });
      game.audio?.play('ice');
    };
    game.projectiles.launch({
      kind: 'iceShard', from: { x: u.x, y: 2.6, z: u.z }, target: t, targetY: 1, speed: 22, arc: 1, spin: 12,
      onTick: (p) => { if (Math.random() < 0.5) game.fx.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.3, size: 0.15, size1: 0, color: 0xbfefff, bright: 2 }); },
      onHit: (e, pos) => burst(pos), onMiss: burst,
    });
  },

  catapult(u, game) {
    const t = u.target;
    const dist = Math.hypot(t.x - u.x, t.z - u.z);
    const T = 0.7 + dist / 16;
    const aim = { x: t.x + (t.vx ?? 0) * T * 0.8, y: 0.3, z: t.z + (t.vz ?? 0) * T * 0.8 };
    const impact = (pos) => {
      const r = u.stat('splash');
      game.enemies.forEachNear(pos.x, pos.z, r, (e) => {
        const d = Math.hypot(e.x - pos.x, e.z - pos.z);
        game.enemies.damage(e, u.damage() * (1 - (d / r) * 0.4), { kind: 'phys', from: pos, knock: u.stat('knock') });
      });
      game.fx.explosion(pos.x, 0.3, pos.z, r, false);
      game.fx.dustRing(pos.x, pos.z, r);
      game.fx.debris(pos.x, 0.4, pos.z, 0x8d8778, 6, 5);
      game.rig.addShake(0.25);
      game.audio?.play('boom');
    };
    if (u.arm) {
      gsap.timeline()
        .to(u.arm.rotation, { x: 1.25, duration: 0.18, ease: 'power3.in' })
        .to(u.arm.rotation, { x: u.armRest, duration: 0.8, ease: 'power2.out' });
    }
    gsap.delayedCall(0.16, () => {
      if (u.removed) return;
      _v.set(0, 2.4, 1.0).applyAxisAngle(new THREE.Vector3(0, 1, 0), u.top.rotation.y);
      const from = { x: u.x + _v.x, y: 3.2, z: u.z + _v.z };
      if (game.physics) game.physics.lobStone(from, aim, impact);
      else gsap.delayedCall(T, () => impact(aim));
      game.audio?.play('catapult');
    });
  },

  wagon(u, game) {
    if (u.raid) return false;
    const L = game.layout;
    u.laneInfo ??= L.nearestLane(u.x, u.z);
    const lane = L.lanes[u.laneInfo.lane];
    const range = u.range();
    // выезжаем, только если на участке дороги есть враги
    let any = false;
    for (let d = u.laneInfo.d; d > u.laneInfo.d - range && !any; d -= 3) {
      L.lanePoint(lane, d, _v);
      game.enemies.forEachNear(_v.x, _v.z, 3.5, () => { any = true; });
    }
    if (!any) return false;
    u.raid = { phase: 'exit', d: u.laneInfo.d, d0: u.laneInfo.d, end: Math.max(0, u.laneInfo.d - range), hit: new Set(), lane };
    u.top.visible = false;
    u.cart.visible = true;
    u.cart.position.set(u.x, 0, u.z);
    game.audio?.play('horn');
  },

  wagonUpdate(u, game, dt) {
    const R = u.raid;
    if (!R) return;
    const L = game.layout, sp = u.def.speed * (1 + u.buffRate);
    const c = u.cart.position;
    let tx, tz;
    if (R.phase === 'exit' || R.phase === 'enter') {
      if (R.phase === 'exit') { L.lanePoint(R.lane, R.d0, _v); tx = _v.x; tz = _v.z; }
      else { tx = u.x; tz = u.z; }
      const dx = tx - c.x, dz = tz - c.z, l = Math.hypot(dx, dz);
      if (l < 0.3) {
        if (R.phase === 'exit') R.phase = 'out';
        else { u.raid = null; u.cart.visible = false; u.top.visible = true; return; }
      } else {
        c.x += (dx / l) * Math.min(l, sp * dt); c.z += (dz / l) * Math.min(l, sp * dt);
        u.cart.rotation.y = Math.atan2(dx, dz);
      }
    } else {
      const dir = R.phase === 'out' ? -1 : 1;
      R.d += dir * sp * dt;
      if (R.phase === 'out' && R.d <= R.end) { R.d = R.end; R.phase = 'back'; R.hit.clear(); }
      if (R.phase === 'back' && R.d >= R.d0) { R.d = R.d0; R.phase = 'enter'; }
      L.lanePoint(R.lane, R.d, _v);
      const nx = _v.x, nz = _v.z;
      const yaw = Math.atan2(nx - c.x, nz - c.z);
      if (Math.hypot(nx - c.x, nz - c.z) > 1e-3) u.cart.rotation.y = yaw;
      c.x = nx; c.z = nz;
      // таран: бьём и раскидываем всех на пути
      game.enemies.forEachNear(c.x, c.z, 1.6, (e) => {
        if (R.hit.has(e)) return;
        R.hit.add(e);
        // раскидываем в стороны от дороги (и чуть вперёд), а не гоним назад к воротам —
        // иначе повозка бесконечно «держит» медленных врагов у ворот
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const side = (e.x - c.x) * fz - (e.z - c.z) * fx >= 0 ? 1 : -1;
        const fwd = { x: e.x - (fz * side * 2 + fx * 0.6), z: e.z - (-fx * side * 2 + fz * 0.6) };
        game.enemies.damage(e, u.damage(), { kind: 'phys', from: fwd, knock: u.stat('knock') });
        game.audio?.play('thud');
      });
      if (Math.random() < dt * 10) game.fx.puff(c.x, 0.2, c.z, 0xcbb89a, 1, 0.5);
    }
    c.y = Math.abs(Math.sin(performance.now() / 70)) * 0.08;
  },

  bell(u, game) {
    const r = u.range();
    for (const v of game.units.list) {
      if (v === u || v.type === 'bell') continue;
      if (Math.hypot(v.x - u.x, v.z - u.z) > r) continue;
      v.buffDmg = Math.max(v.buffDmg, u.stat('buffDamage'));
      v.buffRate = Math.max(v.buffRate, u.stat('buffRate'));
      v.buffT = 2.6;
    }
    game.units.goldWave(u, r);
    if (u.arm) gsap.fromTo(u.arm.rotation, { z: 0.6 }, { z: 0, duration: 1.2, ease: 'elastic.out(1, 0.25)' });
    game.audio?.play('bell');
  },
};

class Unit {
  constructor(type, cell, x, z) {
    this.type = type;
    this.def = { ...UNITS[type], ...(BEHAVIOR[type] ?? {}) };
    this.level = 1;
    this.cell = cell;
    this.x = x; this.z = z;
    this.cd = 0.3;
    this.target = null;
    this.retarget = 0;
    this.invested = this.def.cost;
    this.hp = this.def.hp; this.maxHp = this.def.hp;
    this.ko = 0;
    this.buffDmg = 0; this.buffRate = 0; this.buffT = 0;
    this.targetMode = 'castle';
    this.removed = false;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.top = new THREE.Group();
    this.base = new THREE.Group();
    this.group.add(this.base, this.top);
  }

  damage() { return lv(this.def.damage, this.level) * (1 + this.buffDmg); }
  range() { return lv(this.def.range, this.level); }
  stat(k) { return lv(this.def[k], this.level); }
  get upgradeCost() { return this.level < 5 ? this.def.upgrade[this.level - 1] : null; }
  get refund() { return Math.floor(this.invested * ECONOMY.sellRefund); }
}

export class UnitManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.byCell = new Map();

    const ring = new THREE.RingGeometry(0.97, 1, 64);
    ring.rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(ring, new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(2.2, 1.7, 0.6), transparent: true, opacity: 0.9, depthWrite: false }));
    const disc = new THREE.CircleGeometry(1, 64);
    disc.rotateX(-Math.PI / 2);
    this.rangeDisc = new THREE.Mesh(disc, new THREE.MeshBasicNodeMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.12, depthWrite: false }));
    this.rangeRing.add(this.rangeDisc);
    this.rangeRing.visible = false;
    this.rangeRing.renderOrder = 3;
    game.scene.add(this.rangeRing);

    const pillarGeo = new THREE.CylinderGeometry(0.9, 1.2, 14, 16, 1, true);
    pillarGeo.translate(0, 7, 0);
    this.pillarGeo = pillarGeo;
    this.pillarMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(2.5, 2.0, 0.8), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

    this.waveGeo = new THREE.RingGeometry(0.96, 1, 64); // тонкое кольцо
    this.waveGeo.rotateX(-Math.PI / 2);
    this.waveMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.3, 1.0, 0.35), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  }

  at(cell) { return this.byCell.get(cell) ?? null; }

  canPlace(cell) {
    return cell >= 0 && this.game.layout.cells[cell] === T.BUILD && !this.byCell.has(cell);
  }

  _buildModel(u) {
    const m = unitModel(u.type, u.level);
    for (const g of [u.base, u.top]) while (g.children.length) g.remove(g.children[0]);
    const add = (group, part) => {
      const meshes = [];
      if (part.std) { const mesh = new THREE.Mesh(part.std, M.std); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); meshes.push(mesh); }
      if (part.glow) { const mesh = new THREE.Mesh(part.glow, M.glow); group.add(mesh); meshes.push(mesh); }
      return meshes;
    };
    add(u.base, m.base);
    add(u.top, m.top);
    u.arm = null;
    if (m.arm) {
      const arm = new THREE.Group();
      arm.position.fromArray(m.arm.pivot);
      add(arm, m.arm);
      arm.rotation[m.arm.axis] = m.arm.rest;
      u.armRest = m.arm.rest;
      u.top.add(arm);
      u.arm = arm;
    }
    const human = !['catapult', 'ballista', 'wagon', 'bell'].includes(u.type);
    u.top.scale.setScalar(human ? 1.15 : 1);
    if (u.type === 'wagon') {
      const old = u.cart;
      if (old) this.game.scene.remove(old);
      const cg = wagonCart(u.level).build();
      u.cart = new THREE.Group();
      if (old) { u.cart.position.copy(old.position); u.cart.rotation.copy(old.rotation); }
      const cm = new THREE.Mesh(cg.std, M.std);
      cm.castShadow = true;
      u.cart.add(cm);
      u.cart.visible = !!u.raid;
      if (u.raid) u.top.visible = false;
      this.game.scene.add(u.cart);
    }
  }

  place(type, cell, { free = false, level = 1, silent = false } = {}) {
    const game = this.game;
    if (!this.canPlace(cell)) return null;
    const def = UNITS[type];
    if (!free && !game.spend(def.cost)) return null;
    const [x, z] = cellToWorld(cell % COLS, (cell / COLS) | 0);
    const u = new Unit(type, cell, x, z);
    u.level = level;
    this._buildModel(u);
    // смотрит в сторону дороги/ворот
    const ln = game.layout.nearestLane(x, z);
    const p = game.layout.lanePoint(game.layout.lanes[ln.lane], ln.d, new THREE.Vector3());
    u.top.rotation.y = ln.dist > 0.5 ? Math.atan2(p.x - x, p.z - z) : Math.PI;
    if (type === 'bell') u.top.rotation.y = 0;
    game.scene.add(u.group);
    this.list.push(u);
    this.byCell.set(cell, u);
    game.emit('unitPlaced', u);
    if (!silent) {
      u.group.position.y = 9;
      gsap.to(u.group.position, { y: 0, duration: 0.75, ease: 'bounce.out' });
      gsap.delayedCall(0.27, () => {
        game.fx.dustRing(x, z, 1.6);
        game.rig.addShake(0.12);
        game.audio?.play('build');
      });
    }
    return u;
  }

  upgrade(u) {
    const cost = u.upgradeCost;
    if (cost == null || !this.game.spend(cost)) return false;
    u.level++;
    u.invested += cost;
    u.maxHp = Math.round(u.def.hp * (1 + (u.level - 1) * 0.25));
    u.hp = u.maxHp;
    const rotY = u.top.rotation.y;
    this._buildModel(u);
    u.top.rotation.y = rotY;
    this._upgradeFx(u);
    this.game.emit('unitChanged', u);
    return true;
  }

  _upgradeFx(u) {
    const game = this.game;
    const pillar = new THREE.Mesh(this.pillarGeo, this.pillarMat.clone());
    pillar.position.set(u.x, 0, u.z);
    game.scene.add(pillar);
    pillar.scale.set(0.2, 0.2, 0.2);
    gsap.to(pillar.scale, { x: 1, y: 1, z: 1, duration: 0.25, ease: 'back.out(2)' });
    gsap.to(pillar.material, { opacity: 0, duration: 1.1, delay: 0.25, onComplete: () => { game.scene.remove(pillar); pillar.material.dispose(); } });
    gsap.fromTo(u.top.scale, { x: 1.5, y: 0.7, z: 1.5 }, { x: u.top.scale.x, y: u.top.scale.y, z: u.top.scale.z, duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      game.fx.glow.emit({ x: u.x + Math.cos(a) * 0.8, y: 0.4, z: u.z + Math.sin(a) * 0.8, vx: Math.cos(a) * 1.5, vy: 3 + Math.random() * 4, vz: Math.sin(a) * 1.5,
        life: 0.9, size: 0.18, size1: 0.02, color: 0xffe27a, bright: 3, drag: 1.5 });
    }
    game.audio?.play('upgrade');
  }

  /** Золотая волна колокольни */
  goldWave(u, r) {
    const game = this.game;
    const ring = new THREE.Mesh(this.waveGeo, this.waveMat.clone());
    ring.position.set(u.x, 0.2, u.z);
    ring.scale.set(0.5, 1, 0.5);
    game.scene.add(ring);
    gsap.to(ring.scale, { x: r, z: r, duration: 1.1, ease: 'power2.out' });
    gsap.to(ring.material, { opacity: 0, duration: 1.1, ease: 'power1.in', onComplete: () => { game.scene.remove(ring); ring.material.dispose(); } });
  }

  sell(u) {
    const game = this.game;
    game.addCoins(u.refund, 'sell');
    game.numbers?.spawn(u.x, 2.5, u.z, u.refund, 'gold');
    this.remove(u);
    game.fx.puff(u.x, 0.5, u.z, 0xd9d0c0, 14, 0.9);
    game.audio?.play('sell');
  }

  remove(u) {
    u.removed = true;
    gsap.killTweensOf([u.top.rotation, u.top.position, u.top.scale, u.group.position]);
    this.game.scene.remove(u.group);
    if (u.cart) this.game.scene.remove(u.cart);
    this.byCell.delete(u.cell);
    const i = this.list.indexOf(u);
    if (i >= 0) this.list.splice(i, 1);
    this.game.emit('unitRemoved', u);
  }

  /** Урон по герою (от вражеских лучников) */
  damage(u, amount) {
    if (u.ko > 0 || u.removed) return;
    u.hp -= amount;
    this.game.numbers?.spawn(u.x, 2.6, u.z, amount, 'normal');
    gsap.fromTo(u.top.position, { x: (Math.random() - 0.5) * 0.3 }, { x: 0, duration: 0.25 });
    if (u.hp <= 0) {
      u.hp = 0;
      u.ko = UNIT_KNOCKOUT_SECONDS;
      gsap.to(u.top.rotation, { x: -1.35, duration: 0.4, ease: 'bounce.out' });
      this.game.fx.puff(u.x, 0.6, u.z, 0xcfc4b0, 8, 0.6);
      this.game.emit('unitChanged', u);
    }
  }

  nearestTarget(x, z, range) {
    let best = null, bd = range * range;
    for (const u of this.list) {
      if (u.ko > 0 || u.type === 'wagon') continue;
      const d = (u.x - x) ** 2 + (u.z - z) ** 2;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  update(dt) {
    const game = this.game;
    for (const u of this.list) {
      if (u.buffT > 0) { u.buffT -= dt; if (u.buffT <= 0) { u.buffDmg = 0; u.buffRate = 0; } }
      if (u.ko > 0) {
        u.ko -= dt;
        if (Math.random() < dt * 4) game.fx.glow.emit({ x: u.x + (Math.random() - 0.5), y: 1.4, z: u.z + (Math.random() - 0.5), vy: 0.6, life: 0.6, size: 0.12, size1: 0.02, color: 0xfff1a0, bright: 2 });
        if (u.ko <= 0) {
          u.hp = u.maxHp;
          gsap.to(u.top.rotation, { x: 0, duration: 0.5, ease: 'back.out(2)' });
        }
        continue;
      }
      if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + dt * 2);

      ATTACKS[u.type + 'Update']?.(u, game, dt);

      u.cd -= dt * (1 + u.buffRate);
      u.retarget -= dt;
      const range = u.range();
      if (!u.def.noTarget) {
        const t = u.target;
        if (u.retarget <= 0 || !t || t.dead || t.state === 'dying' || Math.hypot(t.x - u.x, t.z - u.z) > range + t.radius) {
          u.retarget = 0.2;
          u.target = game.enemies.findTarget(u.x, u.z, range, u.def.minRange ?? 0, null, u.targetMode);
        }
        if (u.target && !u.def.noTurn) {
          const want = Math.atan2(u.target.x - u.x, u.target.z - u.z);
          let d = want - u.top.rotation.y;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          u.top.rotation.y += d * Math.min(1, dt * (u.type === 'catapult' ? 4 : 10));
        }
      }
      if (u.cd <= 0 && (u.target || u.def.noTarget)) {
        const ok = ATTACKS[u.type]?.(u, game);
        u.cd = ok === false ? 0.2 : 1 / lv(u.def.rate, u.level);
      }
    }
  }

  showRange(u, range) {
    const r = range ?? u.range();
    this.rangeRing.visible = true;
    this.rangeRing.position.set(u.x, 0.12, u.z);
    gsap.fromTo(this.rangeRing.scale, { x: r * 0.6, z: r * 0.6 }, { x: r, z: r, y: 1, duration: 0.25, ease: 'back.out(2)' });
  }

  showRangeAt(x, z, r) {
    this.rangeRing.visible = true;
    this.rangeRing.position.set(x, 0.12, z);
    this.rangeRing.scale.set(r, 1, r);
  }

  hideRange() { this.rangeRing.visible = false; }

  /** Сменить режим прицеливания (mode не задан — следующий по кругу) */
  setTargetMode(u, mode) {
    if (!TARGETABLE.has(u.type)) return false;
    u.targetMode = mode ?? TARGET_MODES[(TARGET_MODES.indexOf(u.targetMode) + 1) % TARGET_MODES.length];
    u.retarget = 0;
    this.game.audio?.play('click');
    this.game.emit('unitChanged', u);
    return true;
  }

  clear() { for (const u of [...this.list]) this.remove(u); }
}
