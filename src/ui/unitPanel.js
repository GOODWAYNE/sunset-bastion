// Панель выбранного героя: уровень, характеристики, улучшение (с превью прироста), продажа
import gsap from 'gsap';
import { t } from '../i18n/index.js';
import { UNITS } from '../config/balance.js';
import { TARGET_MODES, TARGET_ICONS, TARGETABLE } from '../units/units.js';

const v = (a, l) => (Array.isArray(a) ? a[l - 1] : a);
const fmt = (x) => +(+x).toFixed(2);

export class UnitPanel {
  constructor(game, root) {
    this.game = game;
    this.el = document.createElement('div');
    this.el.className = 'panel unit-panel hidden';
    root.appendChild(this.el);
    this.obj = null;
    game.on('select', (o) => this.show(o));
    game.on('coins', () => this.obj && this.render());
    game.on('unitChanged', (u) => u === this.obj && this.render());
    game.on('unitRemoved', (u) => u === this.obj && this.show(null));
  }

  show(o) {
    const wasHidden = this.el.classList.contains('hidden');
    this.obj = o;
    if (!o) { this.el.classList.add('hidden'); return; }
    this.render();
    this.el.classList.remove('hidden');
    if (wasHidden) gsap.fromTo(this.el, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'back.out(1.6)' });
  }

  render() {
    const o = this.obj, game = this.game;
    if (o.renderPanel) { o.renderPanel(this.el, game); return; } // препятствия рисуют себя сами (этап 4)
    const d = UNITS[o.type], L = o.level, N = Math.min(5, L + 1);
    const rows = [];
    const row = (name, key, suffix = '') => {
      if (d[key] == null) return;
      const cur = v(d[key], L), nxt = v(d[key], N);
      const up = L < 5 && nxt !== cur ? `<em>→ ${fmt(nxt)}${suffix}</em>` : '';
      rows.push(`<div class="stat"><span>${name}</span><b>${fmt(cur)}${suffix}</b>${up}</div>`);
    };
    if (!d.buffDamage) row(t('panel.damage'), 'damage');
    row(o.type === 'wagon' ? t('panel.raid') : t('panel.range'), 'range', t('panel.m'));
    if (!d.buffDamage && o.type !== 'wagon') row(t('panel.rate'), 'rate');
    if (d.pierce) row(t('panel.pierce'), 'pierce');
    if (d.splash) row(t('panel.splash'), 'splash', t('panel.m'));
    if (d.critMult) row(t('panel.crit'), 'critMult');
    if (d.slow) rows.push(`<div class="stat"><span>${t('panel.slow')}</span><b>${Math.round(v(d.slow, L) * 100)}%</b>${L < 5 ? `<em>→ ${Math.round(v(d.slow, N) * 100)}%</em>` : ''}</div>`);
    if (d.burnDps) row(t('panel.burn'), 'burnDps');
    if (d.buffDamage) rows.push(`<div class="stat"><span>${t('panel.buff')}</span><b>+${Math.round(v(d.buffDamage, L) * 100)}%</b>${L < 5 ? `<em>→ +${Math.round(v(d.buffDamage, N) * 100)}%</em>` : ''}</div>`);
    const buff = o.buffDmg > 0 ? `<div class="buff-note">${t('panel.buffed', { n: Math.round(o.buffDmg * 100) })}</div>` : '';
    const targeting = TARGETABLE.has(o.type) ? `
      <div class="target-row"><span class="target-label" title="${t('key.hint', { k: 'Q' })}">${t('target.label')}: <b>${TARGET_ICONS[o.targetMode]} ${t('target.' + o.targetMode)}</b></span>
        <div class="target-seg">${TARGET_MODES.map((m) => `<button class="target-btn ${m === o.targetMode ? 'on' : ''}" data-m="${m}" title="${t('target.' + m)} — ${t('target.' + m + 'Desc')} (Q)">${TARGET_ICONS[m]}</button>`).join('')}</div>
      </div>` : '';
    const cost = o.upgradeCost;
    const stars = '★'.repeat(L) + '☆'.repeat(5 - L);
    this.el.innerHTML = `
      <div class="panel-head"><b>${d.name}</b><span class="stars">${stars}</span><button class="panel-close">✕</button></div>
      <div class="panel-desc">${d.desc}</div>
      <div class="stats">${rows.join('')}</div>
      <div class="hp-mini"><div style="width:${(o.hp / o.maxHp) * 100}%"></div></div>
      ${buff}
      ${targeting}
      <div class="panel-actions">
        ${cost != null
          ? `<button class="btn btn-up" title="${t('key.hint', { k: 'U' })}" ${game.coins < cost ? 'disabled' : ''}>${t('panel.upgrade')} <span class="coin-ico"></span>${cost}</button>`
          : `<div class="max-note">${t('panel.maxLevel')}</div>`}
        <button class="btn btn-sell" title="${t('key.hint', { k: 'X' })}">${t('panel.sell')} <span class="coin-ico"></span>${o.refund}</button>
      </div>`;
    this.el.querySelector('.panel-close').onclick = () => game.interaction.select(null);
    const up = this.el.querySelector('.btn-up');
    if (up) up.onclick = () => { if (game.units.upgrade(o)) { game.units.showRange(o); this.render(); } };
    this.el.querySelector('.btn-sell').onclick = () => { game.units.sell(o); game.interaction.select(null); };
    this.el.querySelectorAll('.target-btn').forEach((b) => { b.onclick = () => game.units.setTargetMode(o, b.dataset.m); });
  }
}
