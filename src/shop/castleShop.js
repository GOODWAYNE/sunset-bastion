// Улучшения замка: крепкие стены, ремонт, стрелки на стенах, ров. Логика + окно.
import * as THREE from 'three/webgpu';
import { t } from '../i18n/index.js';
import gsap from 'gsap';
import { CASTLE_UPGRADES as CU } from '../config/balance.js';
import { waterMaterial } from '../core/materials.js';
import { CASTLE } from '../map/layout.js';

export class CastleUpgrades {
  constructor(game) {
    this.game = game;
    this.reset();
    // ров: дуга воды перед стенами (с проходом для дороги)
    const segs = [];
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(9.5, 2.2, 24, 1);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, waterMaterial());
      mesh.position.set(side * 8.3, 0.06, CASTLE.frontZ - 2.6);
      segs.push(mesh);
    }
    this.moat = new THREE.Group();
    for (const s of segs) this.moat.add(s);
    this.moat.visible = false;
    game.scene.add(this.moat);
    this.towerTops = [new THREE.Vector3(-11, 9.5, CASTLE.frontZ), new THREE.Vector3(11, 9.5, CASTLE.frontZ), new THREE.Vector3(-3.6, 8, CASTLE.frontZ), new THREE.Vector3(3.6, 8, CASTLE.frontZ)];
    this.arrowCd = 0;
    this.towerIdx = 0;
  }

  reset() {
    this.walls = 0; this.arrows = 0; this.moatOn = false;
    if (this.moat) this.moat.visible = false;
    if (this.game.castleState) Object.assign(this.game.castleState, { moat: false });
  }

  apply(state) {
    this.walls = state.walls ?? 0;
    this.arrows = state.arrows ?? 0;
    this.moatOn = !!state.moat;
    this.moat.visible = this.moatOn;
    Object.assign(this.game.castleState, { moat: this.moatOn, moatSlow: CU.moat.slow, moatRadius: CU.moat.radius });
  }

  buy(key) {
    const g = this.game;
    if (key === 'walls') {
      if (this.walls >= CU.walls.cost.length || !g.spend(CU.walls.cost[this.walls])) return false;
      this.walls++;
      g.baseMaxHp += CU.walls.hpPerLevel;
      g.healBase(CU.walls.hpPerLevel);
    } else if (key === 'repair') {
      if (g.baseHp >= g.baseMaxHp || !g.spend(CU.repair.cost)) return false;
      g.healBase(CU.repair.heal);
      g.castle.repairAll();
    } else if (key === 'arrows') {
      if (this.arrows >= CU.arrows.cost.length || !g.spend(CU.arrows.cost[this.arrows])) return false;
      this.arrows++;
    } else if (key === 'moat') {
      if (this.moatOn || !g.spend(CU.moat.cost)) return false;
      this.moatOn = true;
      this.moat.visible = true;
      g.castleState.moat = true;
      g.castleState.moatSlow = CU.moat.slow;
      g.castleState.moatRadius = CU.moat.radius;
      this.moat.scale.set(0.01, 1, 1);
      gsap.to(this.moat.scale, { x: 1, duration: 0.8, ease: 'power2.out' });
    }
    // эффект: золотые искры над замком
    for (let i = 0; i < 30; i++) {
      g.fx.glow.emit({ x: (Math.random() - 0.5) * 22, y: 5 + Math.random() * 4, z: CASTLE.frontZ + Math.random() * 6, vy: 2 + Math.random() * 2,
        life: 1, size: 0.2, size1: 0.02, color: 0xffe27a, bright: 3 });
    }
    g.audio?.play('upgrade');
    g.emit('castleChanged');
    return true;
  }

  update(dt) {
    if (!this.arrows) return;
    const g = this.game;
    this.arrowCd -= dt;
    if (this.arrowCd > 0) return;
    const L = this.arrows - 1;
    const t = g.enemies.findTarget(0, CASTLE.frontZ - 2, CU.arrows.range);
    if (!t) { this.arrowCd = 0.2; return; }
    this.arrowCd = 1 / CU.arrows.rate[L];
    const from = this.towerTops[this.towerIdx++ % this.towerTops.length];
    g.projectiles.launch({
      kind: 'arrow', from, target: t, targetY: 1.2 * t.scale, speed: 28,
      onHit: (e) => g.enemies.damage(e, CU.arrows.damage[L], { kind: 'phys', from, ranged: true }),
    });
    g.audio?.play('bow', 0.6);
  }
}

/** Окно улучшений замка */
export class CastlePanel {
  constructor(game, root) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'panel castle-panel hidden';
    root.appendChild(this.el);
    const refresh = () => { if (!this.el.classList.contains('hidden')) this.render(); };
    game.on('coins', refresh); game.on('hp', refresh); game.on('castleChanged', refresh);
    game.on('select', (o) => o && this.hide());
  }

  toggle() { if (this.el.classList.contains('hidden')) this.show(); else this.hide(); }

  show() {
    this.game.interaction?.select(null);
    this.game.interaction?.setMode(null);
    this.render();
    this.el.classList.remove('hidden');
    gsap.fromTo(this.el, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'back.out(1.6)' });
  }

  hide() { this.el.classList.add('hidden'); }

  render() {
    const g = this.game, c = g.castleUpgrades;
    const row = (key, title, desc, levelText, cost, canBuy) => `
      <div class="cu-row">
        <div class="cu-text"><b>${title}</b> <span class="cu-lvl">${levelText}</span><div class="cu-desc">${desc}</div></div>
        ${cost == null ? '<span class="cu-max">✔</span>' : `<button class="btn cu-buy" data-k="${key}" ${!canBuy || g.coins < cost ? 'disabled' : ''}><span class="coin-ico"></span>${cost}</button>`}
      </div>`;
    const wCost = c.walls < CU.walls.cost.length ? CU.walls.cost[c.walls] : null;
    const aCost = c.arrows < CU.arrows.cost.length ? CU.arrows.cost[c.arrows] : null;
    this.el.innerHTML = `
      <div class="panel-head"><b>${t('castle.title')}</b><span class="cu-hp">${Math.ceil(g.baseHp)} / ${g.baseMaxHp}</span><button class="panel-close">✕</button></div>
      ${row('walls', CU.walls.name, CU.walls.desc, `${c.walls}/${CU.walls.cost.length}`, wCost, true)}
      ${row('repair', CU.repair.name, CU.repair.desc, '', CU.repair.cost, g.baseHp < g.baseMaxHp)}
      ${row('arrows', CU.arrows.name, c.arrows ? t('castle.arrowsNow', { d: CU.arrows.damage[c.arrows - 1], r: CU.arrows.rate[c.arrows - 1] }) : CU.arrows.desc, `${c.arrows}/${CU.arrows.cost.length}`, aCost, true)}
      ${row('moat', CU.moat.name, CU.moat.desc, '', c.moatOn ? null : CU.moat.cost, true)}`;
    this.el.querySelector('.panel-close').onclick = () => this.hide();
    this.el.querySelectorAll('.cu-buy').forEach((b) => { b.onclick = () => { c.buy(b.dataset.k); this.render(); }; });
  }
}
