// Главный класс игры: рендер, мир, системы, цикл обновления
import * as THREE from 'three/webgpu';
import { t } from '../i18n/index.js';
import { initMaterials } from './materials.js';
import { CameraRig } from './camera.js';
import { Layout } from '../map/layout.js';
import { Pathing } from '../map/pathing.js';
import { buildTerrain, buildWater, buildRoads } from '../map/terrain.js';
import { buildDecor } from '../map/decor.js';
import { Castle } from '../map/castle.js';
import { buildStructures } from '../map/structures.js';
import { Environment } from '../fx/environment.js';
import { Effects } from '../fx/particles.js';
import { DamageNumbers } from '../fx/numbers.js';
import { EnemyManager } from '../enemies/enemies.js';
import { WaveManager } from '../enemies/waves.js';
import { UnitManager } from '../units/units.js';
import { Projectiles } from '../units/projectiles.js';
import { CoinFx } from '../fx/coins.js';
import { Physics } from '../physics/physics.js';
import { PostFX, QUALITY } from '../fx/postfx.js';
import { Life } from '../fx/life.js';
import { Audio } from '../audio/audio.js';
import { Obstacles } from '../map/obstacles.js';
import { CastleUpgrades } from '../shop/castleShop.js';
import { BASE, ECONOMY, ENEMIES } from '../config/balance.js';

const SIM_STEP = 1 / 30; // максимальный шаг симуляции (при x3 делаем несколько шагов)

export class Game {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.time = 0;
    this.timeScale = 1;
    this.paused = false;
    this.fps = 60;
    this.state = 'loading'; // loading | menu | playing | over
    this.listeners = {};
  }

  on(ev, fn) { (this.listeners[ev] ??= []).push(fn); }
  emit(ev, ...a) { for (const f of this.listeners[ev] ?? []) f(...a); }

  async init(progress = () => {}) {
    // Рендер: WebGPU, а если браузер его не умеет — автоматически WebGL2
    Physics.preload().catch(() => {}); // начинаем качать физику сразу
    const forceWebGL = this.opts.forceWebGL || !navigator.gpu;
    this.renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL });
    await this.renderer.init();
    this.backend = this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);
    progress(0.15, t('load.paint'));

    this.scene = new THREE.Scene();
    initMaterials();
    this.rig = new CameraRig(this.renderer.domElement);
    this.camera = this.rig.camera;

    this.layout = new Layout();
    this.pathing = new Pathing(this.layout);
    progress(0.3, t('load.roads'));
    this.env = new Environment(this.scene, this.renderer);
    this.env.setCamera(this.camera);
    this.terrain = buildTerrain(this.layout);
    this.scene.add(this.terrain);
    this.scene.add(buildRoads(this.layout));
    this.water = buildWater();
    this.scene.add(this.water);
    progress(0.5, t('load.forest'));
    this.decor = buildDecor(this.layout, this.scene);
    progress(0.65, t('load.walls'));
    this.castle = new Castle(this.scene);
    this.structures = buildStructures(this.layout, this.scene);
    this.env.addTorchLights([...this.castle.torches.slice(0, 4), ...this.structures.torchPoints.slice(0, 3)], 7);
    this.env.setNightImmediate(0);
    this.life = new Life(this.scene, this.layout);

    progress(0.8, t('load.army'));
    this.fx = new Effects(this.scene);
    this.numbers = new DamageNumbers(document.getElementById('ui'), this.camera);
    this.enemies = new EnemyManager(this);
    this.waves = new WaveManager(this);
    this.obstacles = new Obstacles(this);
    this.units = new UnitManager(this);
    this.coinFx = new CoinFx(this);
    this.keys = { shift: false };
    addEventListener('keydown', (e) => { if (e.key === 'Shift') this.keys.shift = true; });
    addEventListener('keyup', (e) => { if (e.key === 'Shift') this.keys.shift = false; });
    progress(0.85, t('load.physics'));
    try { this.physics = await Physics.create(this); }
    catch (err) { console.warn('[Bastion] physics unavailable, playing without it', err); this.physics = null; }
    this.projectiles = new Projectiles(this);
    this.audio = new Audio();

    this.postfx = new PostFX(this.renderer, this.scene, this.camera);
    this.isMobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
    this.setQuality(this.opts.quality ?? (this.isMobile ? 'medium' : 'high'));
    window.addEventListener('resize', () => this.onResize());
    progress(0.9, t('load.torches'));
    await this.renderer.compileAsync(this.scene, this.camera);
    progress(1, t('load.done'));
  }

  // ---------- партия ----------
  newGame() {
    this.enemies.clear();
    this.units.clear();
    this.projectiles.clear();
    this.coinFx.clear();
    this.obstacles.clear();
    this.physics?.clear();
    this.interaction?.setMode(null);
    this.interaction?.select(null);
    this.coins = ECONOMY.startCoins;
    this.baseMaxHp = BASE.hp;
    this.baseHp = BASE.hp;
    this.castleState = { moat: false, moatRadius: 13, moatSlow: 0.4, arrows: 0 };
    this.castleUpgrades ??= new CastleUpgrades(this);
    this.castleUpgrades.reset();
    this.stats = { kills: 0, coinsEarned: 0, damage: 0 };
    this.waves = new WaveManager(this);
    this.waitingFirstWave = !this.opts.autostart;
    if (this.opts.autostart) this.waves.timer = 1;
    this.castle.setDamage(0);
    this.castle.repairAll();
    this.env.setNightImmediate(0);
    this.timeScale = 1;
    this.paused = false;
    this.state = 'playing';
    this.emit('coins', this.coins);
    this.emit('hp', this.baseHp, this.baseMaxHp);
    this.emit('wave', 0);
  }

  callWave() {
    if (this.state !== 'playing') return;
    if (this.waitingFirstWave) { this.waitingFirstWave = false; this.waves.timer = 0; }
    this.waves.startNext(this.waves.state === 'break');
  }

  setPaused(p) { this.paused = p; this.emit('pause', p); }
  setSpeed(s) { this.timeScale = s; this.emit('speed', s); }

  addCoins(n, reason = '') {
    this.coins += n;
    if (n > 0) this.stats.coinsEarned += n;
    this.emit('coins', this.coins, n, reason);
  }

  spend(n) {
    if (this.coins < n) return false;
    this.coins -= n;
    this.emit('coins', this.coins, -n, 'spend');
    return true;
  }

  onEnemyKilled(e) {
    this.stats.kills++;
    const reward = e.def.reward;
    this.addCoins(reward, 'kill');
    this.coinFx.spawn(e.x, e.z, reward);
    this.emit('kill', e, reward);
    if (e.type === 'boss') this.emit('bossDead', e);
  }

  onBossSpawn(e) {
    this.rig.addShake(1.2);
    const g = this.layout.gates[e.lane];
    this.fx.explosion(g.x, 0.5, g.z - 2, 4, false);
    this.emit('boss', e);
  }

  onWaveStart(w) { this.emit('wave', w); this.audio.play(w % 10 === 0 ? 'boss' : 'waveStart'); }
  onWaveComplete(w, bonus, perfect) { this.emit('waveComplete', w, bonus, perfect); this.audio.play('waveWin'); }

  damageBase(amount, enemy) {
    if (this.state !== 'playing') return;
    this.baseHp = Math.max(0, this.baseHp - amount);
    this.waves.baseDamagedThisWave = true;
    this.audio.play('baseHit');
    const frac = 1 - this.baseHp / this.baseMaxHp;
    this.castle.setDamage(frac);
    const g = this.castle.gatePoint;
    this.fx.debris(g.x + (enemy?.x ?? 0) * 0.5, 2.5, g.z + 0.8, 0xb8ae9c, 5, 4);
    this.fx.puff(enemy?.x ?? 0, 1.5, g.z + 0.5, 0xcfc4b0, 6, 0.9);
    // при сильном уроне отваливаются зубцы стен
    if (Math.random() < 0.25 + frac * 0.5 || amount >= BASE.shakeThreshold) {
      const p = this.castle.knockMerlon();
      if (p) {
        if (this.physics) this.physics.debris(p, 0xd3c9b5, 3);
        else this.fx.debris(p.x, p.y, p.z, 0xd3c9b5, 4, 4);
      }
    }
    this.rig.addShake(amount >= BASE.shakeThreshold ? 0.9 : 0.15);
    this.emit('hp', this.baseHp, this.baseMaxHp, -amount);
    if (this.baseHp <= 0) this.gameOver();
  }

  healBase(amount) {
    this.baseHp = Math.min(this.baseMaxHp, this.baseHp + amount);
    this.castle.setDamage(1 - this.baseHp / this.baseMaxHp);
    if (this.baseHp / this.baseMaxHp > 0.6) this.castle.repairAll();
    this.emit('hp', this.baseHp, this.baseMaxHp, amount);
  }

  gameOver() {
    this.state = 'over';
    this.rig.addShake(1.5);
    this.audio.play('defeat');
    this.audio.duck(true);
    for (let i = 0; i < 6; i++) {
      const p = this.castle.firePoints[i];
      this.fx.explosion(p.x, p.y, p.z, 3);
    }
    this.emit('gameover', { wave: this.waves.wave, kills: this.stats.kills, coins: this.stats.coinsEarned });
  }

  /** Уровень графики: low | medium | high | ultra */
  setQuality(q) {
    if (!QUALITY[q]) q = 'medium';
    this.quality = q;
    const cfg = QUALITY[q];
    this.env.setShadowQuality(cfg.shadows);
    this.renderer.shadowMap.enabled = cfg.shadows !== 'low';
    const gm = this.decor.grassMesh, fm = this.decor.flowerMesh;
    if (gm) { gm.userData.full ??= gm.count; gm.count = Math.floor(gm.userData.full * cfg.grass); gm.visible = gm.count > 0; }
    if (fm) { fm.userData.full ??= fm.count; fm.count = Math.floor(fm.userData.full * Math.max(0.35, cfg.grass)); }
    for (const l of this.env.torchLights) l.visible = cfg.torches;
    this.fx.quality = cfg.particles;
    this.postfx.build(q);
    this.onResize();
    this.emit('quality', q);
  }

  // ---------- кадр ----------
  onResize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    const pr = QUALITY[this.quality ?? 'medium'].pixelRatio;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobile ? Math.min(pr, 1.5) : pr));
    this.renderer.setSize(w, h);
    this.rig.resize(w, h);
    this.w = w; this.h = h;
  }

  start() {
    this.last = performance.now();
    this.frames = 0; this.fpsT = 0;
    this.renderer.setAnimationLoop(() => this.frame());
  }

  frame() {
    const now = performance.now();
    const rawDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.frames++; this.fpsT += rawDt;
    if (this.fpsT >= 0.5) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; this.emit('fps', this.fps); }

    const running = (this.state === 'playing' || this.state === 'over') && !this.paused;
    if (running) {
      let simDt = rawDt * (this.state === 'over' ? 0.4 : this.timeScale);
      while (simDt > 1e-5) {
        const step = Math.min(SIM_STEP, simDt);
        this.simulate(step);
        simDt -= step;
      }
    }
    // визуальные системы идут и на паузе медленно не нужно — только при беге
    const vdt = running ? rawDt * this.timeScale : 0;
    this.fx.update(vdt);
    this.coinFx.update(vdt);
    this.numbers.update(running ? rawDt : 0, this.w, this.h);
    this.rig.update(rawDt);
    this.env.update(rawDt, this.rig.target);
    this.life.update(rawDt);
    this.audio.setNight(this.env.night);
    this.ambient(rawDt);
    this.enemies.render(this.camera);
    this.projectiles.render();
    this.coinFx.render();
    this.physics?.render();
    this.obstacles.render(this.camera);
    this.interaction?.update();
    this.emit('frame', rawDt);
    this.render();
  }

  simulate(dt) {
    this.time += dt;
    if (this.state === 'playing') this.waves.update(dt);
    this.enemies.update(dt);
    this.obstacles?.update(dt);
    this.units?.update(dt);
    this.castleUpgrades?.update(dt);
    this.projectiles?.update(dt);
    this.physics?.update(dt);
  }

  /** Дым из труб, огонь на повреждённом замке */
  ambient(dt) {
    this._smokeT = (this._smokeT ?? 0) - dt;
    if (this._smokeT <= 0) {
      this._smokeT = 0.35;
      for (const c of this.castle.chimneys) this.fx.smokePlume(c.x, c.y, c.z, 0.8, 0x77706a);
    }
    const frac = this.castle.damageFrac;
    if (frac > 0.3 && !this.paused) {
      const n = Math.min(this.castle.firePoints.length, Math.ceil((frac - 0.3) * 10));
      for (let i = 0; i < n; i++) {
        const p = this.castle.firePoints[i];
        if (Math.random() < dt * 14) this.fx.fire(p.x, p.y, p.z, 1.3);
        if (Math.random() < dt * 3) this.fx.smokePlume(p.x, p.y + 0.8, p.z, 1.2, 0x3a3532);
      }
    }
  }

  render() {
    this.postfx.render();
  }
}
