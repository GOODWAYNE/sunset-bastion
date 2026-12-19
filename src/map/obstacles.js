// Препятствия на дорогах: частокол, каменная стена, баррикада с шипами.
// Враги ломают их (таран — втрое сильнее); при разрушении — физические обломки.
import * as THREE from 'three/webgpu';
import { t } from '../i18n/index.js';
import gsap from 'gsap';
import { OBSTACLES, ECONOMY } from '../config/balance.js';
import { Builder } from '../core/geo.js';
import { M } from '../core/materials.js';
import { COLS, T, cellToWorld } from './layout.js';

const MODELS = {
  palisade() {
    const b = new Builder();
    for (let i = -2; i <= 2; i++) {
      const h = 1.7 + (i % 2 ? 0.2 : 0);
      b.cyl(0.19, 0.21, h, 6, { color: i % 2 ? 0x8b5a2b : 0x7b4e2c, pos: [i * 0.42, h / 2, 0] });
      b.cone(0.19, 0.4, 6, { color: 0xb08050, pos: [i * 0.42, h + 0.2, 0] });
    }
    b.box(2.1, 0.14, 0.14, { color: 0x5a3820, pos: [0, 0.6, 0.2] });
    b.box(2.1, 0.14, 0.14, { color: 0x5a3820, pos: [0, 1.25, 0.2] });
    return b;
  },
  stone() {
    const b = new Builder();
    b.box(2.1, 1.5, 0.9, { color: 0xbab1a0, pos: [0, 0.75, 0] });
    for (let i = 0; i < 4; i++) b.box(0.42, 0.4, 0.95, { color: 0xc9c0ae, pos: [-0.78 + i * 0.52, 1.7, 0] });
    for (let y = 0.4; y < 1.5; y += 0.42) b.box(2.12, 0.05, 0.92, { color: 0x9a9182, pos: [0, y, 0] });
    b.box(0.6, 0.25, 0.1, { color: 0x6a8f4a, pos: [-0.5, 0.15, 0.46] });
    return b;
  },
  spikes() {
    const b = new Builder();
    b.cyl(0.18, 0.18, 2.2, 6, { color: 0x7b4e2c, pos: [0, 0.7, 0], rot: [0, 0, Math.PI / 2] });
    for (let i = -2; i <= 2; i++) {
      for (const s of [-1, 1]) {
        b.cyl(0.06, 0.06, 1.7, 4, { color: 0x8b5a2b, pos: [i * 0.45, 0.7, 0], rot: [s * 0.8, 0, 0] });
        b.cone(0.08, 0.3, 4, { color: 0xcfd4da, pos: [i * 0.45, 0.7 + 0.72 * Math.cos(0.8), s * 0.72 * Math.sin(0.8)], rot: [s * 0.8, 0, 0] });
        b.cone(0.08, 0.3, 4, { color: 0xcfd4da, pos: [i * 0.45, 0.7 - 0.72 * Math.cos(0.8), -s * 0.72 * Math.sin(0.8)], rot: [s * 0.8 + Math.PI, 0, 0] });
      }
    }
    return b;
  },
};

const built = {};
const model = (type) => (built[type] ??= MODELS[type]().build());

export class Obstacles {
  constructor(game) {
    this.game = game;
    this.byCell = new Map();
    this.list = [];
    this.thornT = 0;
    const bg = new THREE.PlaneGeometry(1.6, 0.2);
    const fg = new THREE.PlaneGeometry(1.5, 0.12);
    fg.translate(0.75, 0, 0.01);
    this.barGeo = { bg, fg };
    this.barBgMat = new THREE.MeshBasicNodeMaterial({ color: 0x1a120b, transparent: true, opacity: 0.85, depthWrite: false });
  }

  at(cell) { return this.byCell.get(cell) ?? null; }

  canPlace(cell) {
    const g = this.game;
    if (cell < 0 || g.layout.cells[cell] !== T.ROAD) return false;
    if (this.byCell.has(cell)) return false;
    return g.pathing.canBlock(cell);
  }

  ghostParts(type) { return [model(type)]; }

  menuItems() {
    const th = this.game.interaction?.thumbs ?? {};
    return Object.entries(OBSTACLES).map(([key, d]) => ({ key, name: d.name, cost: d.cost, img: th['ob:' + key], icon: '🧱' }));
  }

  /** Направление поперёк дороги в этой клетке */
  _angle(cell) {
    const P = this.game.pathing;
    const n = P.next[cell];
    const [x, z] = P.cellCenter(cell);
    if (n >= 0) { const [nx, nz] = P.cellCenter(n); return Math.atan2(nx - x, nz - z); }
    const L = this.game.layout, ln = L.nearestLane(x, z);
    const a = L.lanePoint(L.lanes[ln.lane], ln.d - 1, new THREE.Vector3()), b = L.lanePoint(L.lanes[ln.lane], ln.d + 1, new THREE.Vector3());
    return Math.atan2(b.x - a.x, b.z - a.z);
  }

  place(type, cell, { free = false, hp = null, silent = false } = {}) {
    const game = this.game, def = OBSTACLES[type];
    if (!this.canPlace(cell)) return null;
    if (!free && !game.spend(def.cost)) return null;
    const [x, z] = cellToWorld(cell % COLS, (cell / COLS) | 0);
    const m = model(type);
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(m.std, M.std);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
    group.position.set(x, 0, z);
    group.rotation.y = this._angle(cell);
    game.scene.add(group);
    const barBg = new THREE.Mesh(this.barGeo.bg, this.barBgMat);
    const barFg = new THREE.Mesh(this.barGeo.fg, new THREE.MeshBasicNodeMaterial({ color: 0x6fd14a, depthWrite: false }));
    barBg.add(barFg); barFg.position.x = -0.75;
    barBg.position.set(x, 2.6, z);
    barBg.visible = false;
    barBg.renderOrder = 22; barFg.renderOrder = 23;
    game.scene.add(barBg);
    const ob = {
      type, def, cell, x, z, group, mesh, barBg, barFg, hp: hp ?? def.hp, maxHp: def.hp, invested: def.cost,
      renderPanel: (el, g) => this.renderPanel(ob, el, g),
    };
    this.byCell.set(cell, ob);
    this.list.push(ob);
    game.pathing.setObstacle(cell, def.pathCost);
    this._updateBar(ob);
    if (!silent) {
      group.position.y = 7;
      gsap.to(group.position, { y: 0, duration: 0.6, ease: 'bounce.out' });
      gsap.delayedCall(0.22, () => { game.fx.dustRing(x, z, 1.4); game.rig.addShake(0.15); game.audio?.play('build'); });
    }
    game.emit('obstaclesChanged');
    return ob;
  }

  damage(ob, amount, enemy) {
    if (!this.byCell.has(ob.cell)) return;
    const game = this.game;
    ob.hp -= amount;
    game.numbers?.spawn(ob.x, 2.2, ob.z, amount, 'normal');
    const wood = ob.type !== 'stone';
    game.fx.debris(ob.x, 1.0, ob.z, wood ? 0x8b5a2b : 0xbab1a0, 2, 3);
    gsap.fromTo(ob.mesh.rotation, { z: (Math.random() - 0.5) * 0.12 }, { z: 0, duration: 0.3, ease: 'elastic.out(1, 0.3)' });
    game.audio?.play(wood ? 'woodHit' : 'stoneHit');
    this._updateBar(ob);
    if (ob.hp <= 0) this.destroy(ob);
    else if (game.interaction?.selected === ob) game.unitPanel?.render();
  }

  destroy(ob, { silent = false } = {}) {
    const game = this.game;
    this._remove(ob);
    if (!silent) {
      const kind = ob.type === 'stone' ? 'stone' : 'wood';
      if (game.physics) game.physics.debris({ x: ob.x, y: 1, z: ob.z }, kind, ob.type === 'stone' ? 12 : 9, 6, ob.type === 'stone' ? 0.55 : 0.4);
      else game.fx.debris(ob.x, 1, ob.z, kind === 'stone' ? 0xbab1a0 : 0x8b5a2b, 10, 6);
      game.fx.puff(ob.x, 0.6, ob.z, 0xcbb89a, 12, 1);
      game.rig.addShake(0.3);
      game.audio?.play('crash');
    }
  }

  _remove(ob) {
    const game = this.game;
    game.scene.remove(ob.group);
    game.scene.remove(ob.barBg);
    ob.barFg.material.dispose();
    this.byCell.delete(ob.cell);
    const i = this.list.indexOf(ob);
    if (i >= 0) this.list.splice(i, 1);
    game.pathing.clearObstacle(ob.cell);
    if (game.interaction?.selected === ob) game.interaction.select(null);
    game.emit('obstaclesChanged');
  }

  repairCost(ob) { return Math.ceil(ob.def.cost * 0.6 * (1 - ob.hp / ob.maxHp)); }
  refund(ob) { return Math.floor(ob.invested * ECONOMY.sellRefund * Math.max(0.2, ob.hp / ob.maxHp)); }

  _updateBar(ob) {
    const f = Math.max(0, ob.hp / ob.maxHp);
    ob.barBg.visible = f < 1;
    ob.barFg.scale.x = Math.max(0.001, f);
    ob.barFg.material.color.setRGB(1.3 - f, 0.35 + f * 0.6, 0.2);
  }

  renderPanel(ob, el, game) {
    const rc = this.repairCost(ob);
    el.innerHTML = `
      <div class="panel-head"><b>${ob.def.name}</b><button class="panel-close">✕</button></div>
      <div class="panel-desc">${ob.type === 'spikes' ? t('panel.thorns', { n: ob.def.thornsDps }) : t('panel.wallHint')}</div>
      <div class="stats"><div class="stat"><span>${t('panel.durability')}</span><b>${Math.ceil(ob.hp)} / ${ob.maxHp}</b></div></div>
      <div class="hp-mini"><div style="width:${(ob.hp / ob.maxHp) * 100}%"></div></div>
      <div class="panel-actions">
        <button class="btn btn-up" ${rc <= 0 || game.coins < rc ? 'disabled' : ''}>${t('panel.repair')} <span class="coin-ico"></span>${rc}</button>
        <button class="btn btn-sell">${t('panel.sell')} <span class="coin-ico"></span>${this.refund(ob)}</button>
      </div>`;
    el.querySelector('.panel-close').onclick = () => game.interaction.select(null);
    el.querySelector('.btn-up').onclick = () => {
      if (rc > 0 && game.spend(rc)) { ob.hp = ob.maxHp; this._updateBar(ob); game.audio?.play('upgrade'); game.unitPanel.render(); }
    };
    el.querySelector('.btn-sell').onclick = () => {
      game.addCoins(this.refund(ob), 'sell');
      this._remove(ob);
      game.fx.puff(ob.x, 0.5, ob.z, 0xd9d0c0, 12, 0.9);
      game.audio?.play('sell');
    };
  }

  update(dt) {
    // шипы ранят всех рядом
    this.thornT -= dt;
    if (this.thornT > 0) return;
    this.thornT = 0.5;
    for (const ob of this.list) {
      if (!ob.def.thornsDps) continue;
      this.game.enemies.forEachNear(ob.x, ob.z, ob.def.thornsRadius, (e) => {
        this.game.enemies.damage(e, ob.def.thornsDps * 0.5, { kind: 'true', from: ob });
      });
    }
  }

  render(camera) {
    for (const ob of this.list) if (ob.barBg.visible) ob.barBg.quaternion.copy(camera.quaternion);
  }

  clear() { for (const ob of [...this.list]) this._remove(ob); }
}

export { model as obstacleModel };
