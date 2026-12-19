// Верхняя панель: волна, HP замка, монеты, пауза, скорость, вызов волны.
// (Этап 2 — рабочая версия; оформление дорастёт на этапах 3 и 5.)
import gsap from 'gsap';
import { t } from '../i18n/index.js';
import { ECONOMY } from '../config/balance.js';
export class Hud {
  constructor(game, root) {
    this.game = game;
    const el = document.createElement('div');
    el.className = 'hud';
    el.innerHTML = `
      <div class="hud-box"><span class="hud-label">${t('hud.wave')}</span><b class="hud-wave">0</b></div>
      <div class="hud-box hud-hp"><span class="hud-label">${t('hud.castle')}</span>
        <div class="hp-bar"><div class="hp-fill"></div><span class="hp-text"></span></div></div>
      <div class="hud-box"><span class="hud-coin">●</span><b class="hud-coins">0</b></div>
      <div class="hud-spacer"></div>
      <button class="btn hud-call">${t('hud.callWave')}</button>
      <button class="btn hud-speed">x1</button>
      <button class="btn hud-pause">❚❚</button>`;
    root.appendChild(el);
    this.el = el;
    const $ = (s) => el.querySelector(s);
    this.waveEl = $('.hud-wave'); this.coinsEl = $('.hud-coins');
    this.hpFill = $('.hp-fill'); this.hpText = $('.hp-text');
    this.callBtn = $('.hud-call'); this.speedBtn = $('.hud-speed'); this.pauseBtn = $('.hud-pause');

    this.callBtn.onclick = () => game.callWave();
    this.speedBtn.onclick = () => game.setSpeed(game.timeScale >= 3 ? 1 : game.timeScale + 1);
    this.pauseBtn.onclick = () => game.setPaused(!game.paused);

    // баннер по центру, полоса босса, красная вспышка урона
    this.banner = document.createElement('div');
    this.banner.className = 'banner';
    root.appendChild(this.banner);
    this.bossBar = document.createElement('div');
    this.bossBar.className = 'boss-bar hidden';
    this.bossBar.innerHTML = '<div class="boss-name">' + t('enemy.boss') + '</div><div class="boss-track"><div class="boss-fill"></div><div class="boss-lag"></div></div>';
    root.appendChild(this.bossBar);
    this.bossFill = this.bossBar.querySelector('.boss-fill');
    this.bossLag = this.bossBar.querySelector('.boss-lag');
    this.bosses = [];
    this.hurt = document.createElement('div');
    this.hurt.className = 'hurt';
    root.appendChild(this.hurt);
    game.on('boss', (e) => {
      this.bosses.push(e);
      this.bossBar.classList.remove('hidden');
      gsap.fromTo(this.bossBar, { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'back.out(1.6)' });
      this.showBanner(t('banner.boss'), 'boss');
    });
    game.on('waveComplete', (w, bonus, perfect) => {
      this.showBanner(perfect ? t('banner.perfect') : t('banner.cleared'), 'win', `${t('banner.gold', { n: bonus })}${perfect ? ' (+25%)' : ''}`);
      if (game.waves.isNightWave(w + 1) !== game.waves.isNightWave(w)) {
        setTimeout(() => this.showBanner(game.waves.isNightWave(w + 1) ? t('banner.night') : t('banner.dawn'), 'night', game.waves.isNightWave(w + 1) ? t('banner.nightSub') : ''), 2400);
      }
    });
    this.lastHp = null;

    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'fps';
    this.fpsEl.style.display = game.opts.debug ? 'block' : 'none';
    root.appendChild(this.fpsEl);

    // анимированный счётчик монет: значение «докручивается» плавно
    this.shownCoins = 0;
    game.on('coins', (c, delta, reason) => {
      if (reason === 'kill') return; // за убийство цифра растёт, когда долетит монетка
      gsap.to(this, { shownCoins: c, duration: 0.45, ease: 'power2.out', overwrite: true,
        onUpdate: () => { this.coinsEl.textContent = Math.round(this.shownCoins); } });
      if (delta > 0) this._pulse();
    });
    game.on('coinArrive', () => {
      gsap.to(this, { shownCoins: game.coins, duration: 0.3, ease: 'power2.out', overwrite: true,
        onUpdate: () => { this.coinsEl.textContent = Math.round(this.shownCoins); } });
      this._pulse();
      game.audio?.play('coin');
    });

    // всплывающие подсказки
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast';
    root.appendChild(this.toastEl);
    game.on('toast', (msg) => {
      this.toastEl.textContent = msg;
      gsap.killTweensOf(this.toastEl);
      gsap.fromTo(this.toastEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.2 });
      gsap.to(this.toastEl, { opacity: 0, delay: 1.6, duration: 0.4 });
    });
    game.on('wave', (w) => {
      this.waveEl.textContent = w;
      if (w > 0) gsap.fromTo(this.waveEl, { scale: 1.8 }, { scale: 1, duration: 0.5, ease: 'back.out(2)' });
      if (w > 0 && w % 10 !== 0) this.showBanner(t('banner.wave', { n: w }), 'wave');
      if (w === 0) { this.bosses = []; this.bossBar.classList.add('hidden'); }
    });
    game.on('hp', (hp, max) => {
      this.hpFill.style.width = `${(hp / max) * 100}%`;
      this.hpText.textContent = `${Math.ceil(hp)} / ${max}`;
      this.hpFill.classList.toggle('low', hp / max < 0.3);
      if (this.lastHp != null && hp < this.lastHp) {
        gsap.fromTo(this.hurt, { opacity: Math.min(0.9, 0.35 + (this.lastHp - hp) / 80) }, { opacity: 0, duration: 0.8, ease: 'power2.out' });
        gsap.fromTo(this.hpFill.parentElement, { x: -4 }, { x: 0, duration: 0.3, ease: 'elastic.out(1, 0.3)' });
      }
      this.lastHp = hp;
    });
    this._pulse = () => {
      const box = this.coinsEl.parentElement;
      gsap.fromTo(box, { scale: 1.15 }, { scale: 1, duration: 0.25, ease: 'power2.out', overwrite: true });
    };
    game.on('speed', (s) => { this.speedBtn.textContent = `x${s}`; });
    game.on('pause', (p) => { this.pauseBtn.textContent = p ? '▶' : '❚❚'; });
    game.on('fps', (f) => {
      this.fpsEl.textContent = `${Math.round(f)} FPS · ${game.backend} · ${t('hud.enemies', { n: game.enemies.count })}`;
    });
    game.on('frame', () => {
      const w = game.waves;
      if (game.waitingFirstWave) this.callBtn.textContent = t('hud.firstWave');
      else if (w.state === 'break') { const b = Math.round(w.timer * ECONOMY.earlyCallPerSecond); this.callBtn.innerHTML = `${t('hud.callWave')} <small>${t('hud.sec', { n: Math.ceil(w.breakLeft) })}${b > 0 ? ` · +${b}` : ''}</small>`; }
      else this.callBtn.textContent = t('hud.waveRunning');
      this.callBtn.disabled = w.state !== 'break' || game.state !== 'playing';
      // босс
      if (this.bosses.length) {
        this.bosses = this.bosses.filter((e) => !e.dead && e.state !== 'dying' && e.hp > 0);
        if (!this.bosses.length) { gsap.to(this.bossBar, { opacity: 0, duration: 0.6, onComplete: () => this.bossBar.classList.add('hidden') }); }
        else {
          let hp = 0, max = 0;
          for (const e of this.bosses) { hp += e.hp; max += e.maxHp; }
          const f = Math.max(0, hp / max) * 100;
          this.bossFill.style.width = f + '%';
          const lag = parseFloat(this.bossLag.style.width || '100');
          this.bossLag.style.width = Math.max(f, lag - 0.6) + '%';
        }
      }
    });
  }

  showBanner(text, kind = 'wave', sub = '') {
    const b = this.banner;
    b.className = 'banner banner-' + kind;
    b.innerHTML = `<div class="banner-text">${text}</div>${sub ? `<div class="banner-sub">${sub}</div>` : ''}`;
    gsap.killTweensOf(b);
    gsap.fromTo(b, { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.8)' });
    gsap.to(b, { opacity: 0, y: -20, delay: 1.8, duration: 0.6, onComplete: () => gsap.set(b, { y: 0 }) });
  }
}
