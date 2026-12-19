// Главное меню, настройки, пауза, экран поражения, рекорды (localStorage)
import gsap from 'gsap';
import { t, tn, lang, setLang, LANGS } from '../i18n/index.js';

const SETTINGS_KEY = 'sunsetBastion.settings';
const RECORDS_KEY = 'sunsetBastion.records';

const load = (k, def) => { try { return { ...def, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return def; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } };

export const Settings = {
  get(isMobile) { return load(SETTINGS_KEY, { quality: isMobile ? 'medium' : 'high', master: 0.8, sfx: 0.8, music: 0.5, bells: 0.5, bellsOn: true }); },
  set(v) { save(SETTINGS_KEY, v); },
};
export const Records = {
  get() { return load(RECORDS_KEY, { bestWave: 0, bestKills: 0, games: 0, totalKills: 0 }); },
  submit(r) {
    const cur = Records.get();
    const isNew = r.wave > cur.bestWave;
    const next = { bestWave: Math.max(cur.bestWave, r.wave), bestKills: Math.max(cur.bestKills, r.kills), games: cur.games + 1, totalKills: cur.totalKills + r.kills };
    save(RECORDS_KEY, next);
    return { ...next, isNew };
  },
};

const QUALITIES = ['low', 'medium', 'high', 'ultra'];
const langSwitch = () => `<div class="lang-switch">${LANGS.map((l) => `<button class="seg-btn ${l === lang ? 'on' : ''}" data-lang="${l}">${l.toUpperCase()}</button>`).join('')}</div>`;

export class Menu {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.settings = Settings.get(game.isMobile);
    this.applySettings();

    this.el = document.createElement('div');
    this.el.className = 'overlay menu hidden';
    root.appendChild(this.el);
    this.modal = document.createElement('div');
    this.modal.className = 'overlay modal hidden';
    root.appendChild(this.modal);

    game.on('pause', (p) => {
      if (p && game.state === 'playing' && !this.silentPause) this.showPause();
      else if (!p) this.hideModal();
    });
    game.on('gameover', (s) => setTimeout(() => this.showGameOver(s), 2200));
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && game.state === 'playing') game.setPaused(!game.paused);
    });
    // автоподстройка графики: если долго ниже 26 FPS — снижаем на ступень
    this.lowFps = 0;
    game.on('fps', (f) => {
      if (game.state !== 'playing' || game.paused || this.settings.manual || document.hidden) { this.lowFps = 0; return; }
      this.lowFps = f < 26 ? this.lowFps + 1 : Math.max(0, this.lowFps - 1);
      if (this.lowFps >= 10) {
        this.lowFps = -20;
        const order = ['low', 'medium', 'high', 'ultra'];
        const i = order.indexOf(game.quality);
        if (i > 0) {
          this.settings.quality = order[i - 1];
          Settings.set(this.settings);
          game.setQuality(this.settings.quality);
          game.emit('toast', t('toast.qualityDown', { q: t('q.' + this.settings.quality) }));
        }
      }
    });
    // вкладка скрыта — ставим на паузу
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.state === 'playing' && !game.paused && performance.now() - (this.startedAt ?? 0) > 2000) game.setPaused(true);
    });
  }

  applySettings() {
    const s = this.settings, g = this.game;
    if (g.quality !== s.quality) g.setQuality(s.quality);
    for (const k of ['master', 'sfx', 'music', 'bells']) g.audio.setVolume(k, s[k]);
    g.audio.setBellsOn(s.bellsOn !== false);
  }

  // ---------- главное меню ----------
  showMain() {
    const g = this.game;
    g.state = 'menu';
    g.rig.setOrbit(true);
    document.body.classList.add('in-menu');
    const rec = Records.get();
    const canContinue = g.saves?.has();
    this.el.innerHTML = `
      <div class="menu-inner">
        <div class="menu-title"><span>${t('game.titleTop')}</span><span>${t('game.titleBottom')}</span></div>
        <div class="menu-sub">${t('game.tagline')}</div>
        <div class="menu-buttons">
          ${canContinue ? `<button class="btn btn-big" data-a="continue">${t('menu.continue')} <small>${t('menu.continueWave', { n: g.saves.peek()?.wave ?? '' })}</small></button>` : ''}
          <button class="btn btn-big" data-a="new">${t('menu.new')}</button>
          <button class="btn" data-a="settings">${t('menu.settings')}</button>
        </div>
        ${rec.games ? `<div class="menu-records">${t('menu.record', { w: rec.bestWave, wl: tn('wave', rec.bestWave), k: rec.bestKills, g: rec.games })}</div>` : ''}
        ${langSwitch()}
      </div>
      <div class="menu-copy">${t('game.copyright')} · <a href="./THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener">${t('menu.licenses')}</a></div>`;
    this.el.classList.remove('hidden');
    gsap.fromTo(this.el.querySelectorAll('.menu-title span, .menu-sub, .menu-buttons .btn, .menu-records, .lang-switch'),
      { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.08, ease: 'power3.out' });
    this.el.querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = () => {
        g.audio.unlock(); g.audio.play('click');
        const a = b.dataset.a;
        if (a === 'new') this.startGame(false);
        else if (a === 'continue') this.startGame(true);
        else if (a === 'settings') this.showSettings();
      };
    });
    this._bindLang(this.el);
  }

  /** Переключатель языка: сохраняем выбор и перезапускаем страницу (в партии — с последнего сохранения) */
  _bindLang(root) {
    root.querySelectorAll('[data-lang]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.lang === lang) return;
        this.game.audio.play('click');
        setLang(b.dataset.lang);
        if (this.game.state === 'playing') {
          this.game.saves?.saveNow();
          if (this.game.saves?.has()) sessionStorage.setItem('sunsetBastion.resume', '1');
        }
        const url = new URL(location.href);
        url.searchParams.delete('lang');
        if (url.href !== location.href) location.replace(url); else location.reload();
      };
    });
  }

  startGame(fromSave) {
    const g = this.game;
    this.startedAt = performance.now();
    // во время исчезновения меню не должно перехватывать касания по карте
    this.el.style.pointerEvents = 'none';
    gsap.to(this.el, { opacity: 0, duration: 0.5, onComplete: () => { this.el.classList.add('hidden'); this.el.style.opacity = ''; this.el.style.pointerEvents = ''; } });
    document.body.classList.remove('in-menu');
    requestAnimationFrame(() => g.shop?.fit?.());
    g.newGame();
    if (fromSave) g.saves?.load();
    g.rig.setOrbit(false);
    g.audio.duck(false);
  }

  // ---------- окна ----------
  _openModal(html) {
    this.modal.innerHTML = `<div class="modal-box">${html}</div>`;
    this.modal.classList.remove('hidden');
    gsap.fromTo(this.modal.querySelector('.modal-box'), { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(1.7)' });
    return this.modal.querySelector('.modal-box');
  }
  hideModal() { this.modal.classList.add('hidden'); }

  showPause() {
    const g = this.game;
    const box = this._openModal(`
      <h2>${t('pause.title')}</h2>
      <div class="modal-buttons">
        <button class="btn btn-big" data-a="resume">${t('pause.resume')}</button>
        <button class="btn" data-a="settings">${t('menu.settings')}</button>
        <button class="btn" data-a="menu">${t('pause.menu')}</button>
      </div>`);
    box.querySelector('[data-a=resume]').onclick = () => { g.audio.play('click'); g.setPaused(false); };
    box.querySelector('[data-a=settings]').onclick = () => { g.audio.play('click'); this.showSettings(() => this.showPause()); };
    box.querySelector('[data-a=menu]').onclick = () => {
      g.audio.play('click');
      this.hideModal();
      this.silentPause = true; g.setPaused(false); this.silentPause = false;
      g.saves?.saveNow();
      this.showMain();
    };
  }

  showSettings(back = null) {
    const g = this.game, s = this.settings;
    const box = this._openModal(`
      <h2>${t('set.title')}</h2>
      <div class="set-row"><span>${t('menu.language')}</span>${langSwitch()}</div>
      ${g.state === 'playing' ? `<div class="set-hint">${t('set.langNote')}</div>` : ''}
      <div class="set-row"><span>${t('set.graphics')}</span><div class="seg">${QUALITIES.map((k) => `<button class="seg-btn ${s.quality === k ? 'on' : ''}" data-q="${k}">${t('q.' + k)}</button>`).join('')}</div></div>
      ${['master', 'sfx', 'music', 'bells'].map((k) => `<div class="set-row"><span>${t('set.' + k)}</span>
        <input type="range" min="0" max="1" step="0.05" value="${s[k]}" data-v="${k}"></div>`).join('')}
      <div class="set-row"><span>${t('set.bellsOn')}</span><div class="seg">${[true, false].map((on) => `<button class="seg-btn ${(s.bellsOn !== false) === on ? 'on' : ''}" data-bells="${on}">${t(on ? 'set.on' : 'set.off')}</button>`).join('')}</div></div>
      <div class="set-hint">${g.backend} · ${g.isMobile ? t('set.phone') : t('set.pc')}</div>
      <div class="modal-buttons"><button class="btn btn-big" data-a="back">${t('set.done')}</button></div>`);
    this._bindLang(box);
    box.querySelectorAll('[data-q]').forEach((b) => {
      b.onclick = () => {
        s.quality = b.dataset.q; s.manual = true; Settings.set(s);
        box.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
        g.setQuality(s.quality);
        g.audio.play('click');
      };
    });
    box.querySelectorAll('[data-bells]').forEach((b) => {
      b.onclick = () => {
        s.bellsOn = b.dataset.bells === 'true'; Settings.set(s);
        box.querySelectorAll('[data-bells]').forEach((x) => x.classList.toggle('on', x === b));
        g.audio.setBellsOn(s.bellsOn);
        g.audio.play('click');
      };
    });
    box.querySelectorAll('[data-v]').forEach((r) => {
      r.oninput = () => { s[r.dataset.v] = +r.value; g.audio.setVolume(r.dataset.v, +r.value); };
      r.onchange = () => {
        Settings.set(s);
        if (r.dataset.v === 'bells') { g.audio.last.bell = -99; g.audio.play('bell'); } // послушать громкость колокола
        else g.audio.play('coin');
      };
    });
    box.querySelector('[data-a=back]').onclick = () => {
      g.audio.play('click');
      if (back) back(); else this.hideModal();
    };
  }

  showGameOver(st) {
    const g = this.game;
    const rec = Records.submit({ wave: st.wave, kills: st.kills });
    const box = this._openModal(`
      <h2 class="defeat">${t('over.title')}</h2>
      ${rec.isNew ? `<div class="new-record">${t('over.newRecord')}</div>` : ''}
      <div class="go-stats">
        <div><span>${t('over.survived')}</span><b>${st.wave}</b><small>${tn('wave', st.wave)}</small></div>
        <div><span>${t('over.kills')}</span><b>${st.kills}</b></div>
        <div><span>${t('over.gold')}</span><b>${st.coins}</b></div>
      </div>
      <div class="go-best">${t('over.best', { n: rec.bestWave, wl: tn('wave', rec.bestWave) })}</div>
      <div class="modal-buttons">
        <button class="btn btn-big" data-a="again">${t('over.again')}</button>
        <button class="btn" data-a="menu">${t('over.menu')}</button>
      </div>`);
    g.saves?.clear();
    gsap.from(box.querySelectorAll('.go-stats b'), { textContent: 0, duration: 1.2, snap: { textContent: 1 }, ease: 'power2.out', delay: 0.3 });
    box.querySelector('[data-a=again]').onclick = () => { g.audio.play('click'); this.hideModal(); g.newGame(); g.audio.duck(false); };
    box.querySelector('[data-a=menu]').onclick = () => { g.audio.play('click'); this.hideModal(); this.showMain(); };
  }
}
