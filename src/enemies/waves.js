// Бесконечные волны: состав, распределение по дорогам, перерывы, боссы, день/ночь
import { WAVES, ENEMIES, ECONOMY } from '../config/balance.js';

export class WaveManager {
  constructor(game) {
    this.game = game;
    this.wave = 0;            // номер текущей (или последней начатой) волны
    this.state = 'break';     // 'break' — перерыв, 'active' — идёт волна
    this.timer = WAVES.breakSeconds;
    this.queues = [[], [], []];
    this.laneTimers = [0, 0, 0];
    this.baseDamagedThisWave = false;
  }

  get breakLeft() { return this.state === 'break' ? Math.max(0, this.timer) : 0; }

  /** Состав волны */
  compose(w) {
    const count = WAVES.count(w);
    const pool = Object.entries(ENEMIES).filter(([, d]) => d.weight > 0 && d.unlock <= w);
    const total = pool.reduce((s, [, d]) => s + d.weight, 0);
    // перекос по дорогам: случайные веса в степени roadSkew
    const lw = [0, 1, 2].map(() => Math.pow(0.15 + Math.random(), WAVES.roadSkew));
    const ls = lw.reduce((a, b) => a + b, 0);
    const pickLane = () => { let r = Math.random() * ls; for (let i = 0; i < 3; i++) { r -= lw[i]; if (r <= 0) return i; } return 2; };
    const list = [];
    const isBoss = w % WAVES.bossEvery === 0;
    const bosses = isBoss ? WAVES.bossCount(w) : 0;
    for (let i = 0; i < count - bosses; i++) {
      let r = Math.random() * total, type = pool[0][0];
      for (const [t, d] of pool) { r -= d.weight; if (r <= 0) { type = t; break; } }
      list.push({ type, lane: pickLane() });
    }
    for (let b = 0; b < bosses; b++) list.unshift({ type: 'boss', lane: b === 0 ? pickLane() : (list[0].lane + b) % 3, boss: true });
    return list;
  }

  /** Запустить следующую волну. early — вызвана кнопкой раньше времени */
  startNext(early = false) {
    if (this.state === 'active') return;
    const game = this.game;
    if (early && this.timer > 0) {
      const bonus = Math.round(this.timer * ECONOMY.earlyCallPerSecond);
      if (bonus > 0) game.addCoins(bonus, 'early');
    }
    this.wave++;
    const w = this.wave;
    this.state = 'active';
    this.baseDamagedThisWave = false;
    this.hpMul = WAVES.hpMultiplier(w);
    this.speedMul = WAVES.speedMultiplier(w);
    this.interval = WAVES.spawnInterval(w);
    this.queues = [[], [], []];
    for (const s of this.compose(w)) this.queues[s.lane].push(s);
    this.laneTimers = [0.2, 0.9, 1.6];
    game.onWaveStart?.(w);
  }

  isNightWave(w) { return Math.floor((w - 1) / WAVES.dayNightEvery) % 2 === 1; }

  update(dt) {
    const game = this.game;
    if (this.state === 'break') {
      if (game.waitingFirstWave) return;
      this.timer -= dt;
      if (this.timer <= 0) this.startNext(false);
      return;
    }
    let pending = 0;
    for (let l = 0; l < 3; l++) {
      const q = this.queues[l];
      pending += q.length;
      if (!q.length) continue;
      this.laneTimers[l] -= dt;
      if (this.laneTimers[l] <= 0) {
        const s = q.shift();
        const e = game.enemies.spawn(s.type, l, { hpMul: this.hpMul, speedMul: this.speedMul });
        if (s.boss) game.onBossSpawn?.(e);
        this.laneTimers[l] = this.interval * (0.7 + Math.random() * 0.6) * (s.type === 'ram' ? 1.6 : 1);
      }
    }
    if (pending === 0 && game.enemies.count === 0) this._complete();
  }

  _complete() {
    const game = this.game, w = this.wave;
    let bonus = Math.round(ECONOMY.waveBonusBase * Math.pow(ECONOMY.waveBonusGrowth, w));
    const perfect = !this.baseDamagedThisWave;
    if (perfect) bonus = Math.round(bonus * (1 + ECONOMY.perfectWaveBonus));
    this.state = 'break';
    this.timer = WAVES.breakSeconds;
    game.addCoins(bonus, 'wave');
    // смена дня/ночи — плавно, во время перерыва
    game.env.setNightTarget(this.isNightWave(w + 1) ? 1 : 0);
    game.onWaveComplete?.(w, bonus, perfect);
  }
}
