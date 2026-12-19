// Магазин внизу экрана: карточки героев с 3D-превью, ценой и характеристиками
import { UNITS, UNIT_ORDER, OBSTACLES } from '../config/balance.js';
import { t } from '../i18n/index.js';
import { UNIT_IMPL } from '../units/models.js';

export class Shop {
  constructor(game, root, thumbs) {
    this.game = game;
    this.thumbs = thumbs;
    this.el = document.createElement('div');
    this.el.className = 'shop';
    this.track = document.createElement('div');
    this.track.className = 'shop-track';
    this.el.appendChild(this.track);
    root.appendChild(this.el);
    this.cards = [];

    for (const type of UNIT_ORDER) {
      if (!UNIT_IMPL.has(type)) continue;
      this.addCard({
        key: type, kind: 'unit', name: UNITS[type].name, cost: UNITS[type].cost, img: thumbs[type],
        stats: unitStats(UNITS[type], 1), desc: UNITS[type].desc,
      });
    }

    for (const [key, d] of Object.entries(OBSTACLES)) {
      this.addCard({ key, kind: 'obstacle', name: d.name, cost: d.cost, img: thumbs['ob:' + key],
        stats: `<span>❤ ${d.hp}</span>${d.thornsDps ? `<span>✶ ${t('shop.perSec', { n: d.thornsDps })}</span>` : ''}`, desc: t('shop.onRoad') });
    }
    // кнопка замка
    const castle = document.createElement('button');
    castle.className = 'card card-castle';
    castle.innerHTML = '<div class="card-img"><img src="./favicon.svg" alt="" style="width:54px;height:54px;margin:0"></div><div class="card-name">' + t('shop.castle') + '</div><div class="card-stats"><span>' + t('shop.upgrades') + '</span></div>';
    castle.onclick = (ev) => { ev.stopPropagation(); game.audio?.play('click'); game.castlePanel?.toggle(); };
    castle.style.animationDelay = `${0.2 + this.cards.length * 0.05}s`;
    this.track.appendChild(castle);

    game.on('coins', () => this.refresh());
    game.on('placeMode', (m) => {
      for (const c of this.cards) c.el.classList.toggle('active', !!m && m.key === c.key);
    });
    // плавное появление карточек (CSS-анимация с задержкой по порядку)
    this.cards.forEach((c, i) => { c.el.style.animationDelay = `${0.2 + i * 0.05}s`; });
    // длинные названия («Crossbowman», «Баррикада с шипами») — уменьшаем шрифт, чтобы слово влезло целиком
    const fit = this.fit = () => {
      for (const el of this.track.querySelectorAll('.card-name')) {
        el.style.fontSize = '';
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth + 1 && size > 9) { size -= 0.5; el.style.fontSize = size + 'px'; }
      }
    };
    document.fonts?.ready.then(fit);
    requestAnimationFrame(fit);
    addEventListener('resize', fit);
  }

  addCard(item) {
    const el = document.createElement('button');
    el.className = 'card';
    el.innerHTML = `
      <div class="card-img">${item.img ? `<img src="${item.img}" alt="">` : `<span class="card-icon">${item.icon ?? '?'}</span>`}</div>
      <div class="card-name">${item.name}</div>
      <div class="card-stats">${item.stats ?? ''}</div>
      <div class="card-cost"><span class="coin-ico"></span>${item.cost}</div>`;
    el.title = item.desc ?? '';
    if (item.kind === 'unit') {
      const n = this.cards.filter((c) => c.kind === 'unit').length; // порядковый номер → клавиша 1..9, 0
      if (n < 10) el.title += ` · ${t('key.hint', { k: (n + 1) % 10 })}`;
    }
    el.onclick = (ev) => {
      ev.stopPropagation();
      if (el.classList.contains('locked')) { this.game.emit('toast', t('toast.noCoins')); this.game.audio?.play('error'); return; }
      this.game.audio?.play('click');
      const cur = this.game.interaction?.mode;
      if (cur && cur.key === item.key) this.game.interaction.setMode(null);
      else this.game.interaction?.setMode({ kind: item.kind, key: item.key });
    };
    this.track.appendChild(el);
    const card = { ...item, el };
    this.cards.push(card);
    this.refresh();
    return card;
  }

  refresh() {
    const coins = this.game.coins ?? 0;
    for (const c of this.cards) c.el.classList.toggle('locked', coins < c.cost);
  }
}

export function unitStats(def, level) {
  const v = (a) => (Array.isArray(a) ? a[level - 1] : a);
  if (def.buffDamage) return `<span>⬆ +${Math.round(v(def.buffDamage) * 100)}%</span><span>◎ ${v(def.range)}</span>`;
  return `<span>⚔ ${v(def.damage)}</span><span>◎ ${v(def.range)}</span><span>⏱ ${(+v(def.rate)).toFixed(2)}</span>`;
}
