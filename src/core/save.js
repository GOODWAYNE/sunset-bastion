// Автосохранение партии в localStorage после каждой отбитой волны
import { WAVES } from '../config/balance.js';
import { t } from '../i18n/index.js';

const KEY = 'sunsetBastion.save';
const VERSION = 1;

export class Saves {
  constructor(game) {
    this.game = game;
    game.on('waveComplete', () => this.saveNow());
  }

  has() { return !!this.peek(); }

  peek() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      return d && d.v === VERSION ? d : null;
    } catch { return null; }
  }

  clear() { try { localStorage.removeItem(KEY); } catch { /* */ } }

  /** Сохраняем только в перерыве между волнами: тогда состояние полностью описывается этими данными */
  saveNow() {
    const g = this.game;
    if (g.state !== 'playing' && g.state !== 'menu') return;
    if (g.waves.state !== 'break' || g.waves.wave === 0) return;
    const c = g.castleUpgrades;
    const data = {
      v: VERSION, time: Date.now(),
      wave: g.waves.wave, coins: g.coins, baseHp: g.baseHp, baseMaxHp: g.baseMaxHp,
      castle: { walls: c.walls, arrows: c.arrows, moat: c.moatOn },
      units: g.units.list.map((u) => ({ t: u.type, c: u.cell, l: u.level, i: u.invested, r: +u.top.rotation.y.toFixed(3), m: u.targetMode })),
      obstacles: g.obstacles.list.map((o) => ({ t: o.type, c: o.cell, hp: Math.round(o.hp), i: o.invested })),
      stats: g.stats,
    };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* переполнено/приватный режим */ }
  }

  /** Восстановить (вызывается сразу после newGame) */
  load() {
    const d = this.peek();
    if (!d) return false;
    const g = this.game;
    g.waitingFirstWave = false;
    g.waves.wave = d.wave;
    g.waves.state = 'break';
    g.waves.timer = WAVES.breakSeconds;
    g.coins = d.coins;
    g.stats = { ...g.stats, ...d.stats };
    g.castleUpgrades.apply(d.castle);
    g.baseMaxHp = d.baseMaxHp;
    g.baseHp = d.baseHp;
    for (const u of d.units) {
      const unit = g.units.place(u.t, u.c, { free: true, level: u.l, silent: true });
      if (unit) { unit.invested = u.i; unit.top.rotation.y = u.r; unit.maxHp = Math.round(unit.def.hp * (1 + (u.l - 1) * 0.25)); unit.hp = unit.maxHp; if (u.m) unit.targetMode = u.m; }
    }
    for (const o of d.obstacles) {
      const ob = g.obstacles.place(o.t, o.c, { free: true, hp: o.hp, silent: true });
      if (ob) ob.invested = o.i;
    }
    g.castle.setDamage(1 - g.baseHp / g.baseMaxHp);
    g.env.setNightImmediate(g.waves.isNightWave(d.wave + 1) ? 1 : 0);
    g.emit('coins', g.coins);
    g.emit('hp', g.baseHp, g.baseMaxHp);
    g.emit('wave', d.wave);
    g.emit('castleChanged');
    g.emit('toast', t('toast.resumed', { n: d.wave }));
    return true;
  }
}
