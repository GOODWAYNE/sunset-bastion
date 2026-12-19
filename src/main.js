// Точка входа: загрузка, запуск игры
import { Game } from './core/game.js';
import { t, applyNames } from './i18n/index.js';
import { Hud } from './ui/hud.js';
import { Shop } from './shop/shop.js';
import { Interaction } from './shop/placement.js';
import { UnitPanel } from './ui/unitPanel.js';
import { makeThumbs } from './ui/thumbs.js';
import { unitModel, UNIT_IMPL } from './units/models.js';
import { obstacleModel } from './map/obstacles.js';
import * as BALANCE from './config/balance.js';
const { OBSTACLES } = BALANCE;
import { CastlePanel } from './shop/castleShop.js';
import { Menu } from './ui/menu.js';
import { Saves } from './core/save.js';

const params = new URLSearchParams(location.search);
const loading = document.getElementById('loading');
const fill = loading.querySelector('.loading-fill');
const text = loading.querySelector('.loading-text');

async function boot() {
  applyNames();
  loading.querySelector('.loading-title').textContent = t('game.title');
  text.textContent = t('load.walls');
  const game = new Game(document.getElementById('app'), {
    quality: params.get('quality') ?? undefined,
    forceWebGL: params.has('webgl'),
    debug: params.has('debug'),
    autostart: params.has('autostart'),
  });
  window.__game = game; // для отладки и автотестов
  if (params.has('debug') || params.has('autostart')) window.__balance = BALANCE;
  await game.init((p, msg) => { fill.style.width = `${Math.round(p * 95)}%`; text.textContent = msg; });

  text.textContent = t('load.portraits');
  const items = [...UNIT_IMPL].map((t) => { const m = unitModel(t, 1); return { key: t, parts: [m.base, m.top, m.arm].filter(Boolean) }; });
  for (const k of Object.keys(OBSTACLES)) items.push({ key: 'ob:' + k, parts: [obstacleModel(k)] });
  const thumbs = await makeThumbs(game.renderer, items);
  fill.style.width = '100%';

  const ui = document.getElementById('ui');
  game.hud = new Hud(game, ui);
  game.interaction = new Interaction(game, thumbs);
  game.shop = new Shop(game, ui, thumbs);
  game.unitPanel = new UnitPanel(game, ui);
  game.castlePanel = new CastlePanel(game, ui);
  game.saves = new Saves(game);
  game.menu = new Menu(game, ui);

  loading.classList.add('hidden');
  setTimeout(() => loading.remove(), 800);
  game.newGame();
  const resume = sessionStorage.getItem('sunsetBastion.resume');
  sessionStorage.removeItem('sunsetBastion.resume');
  if (resume && game.saves.has()) game.menu.startGame(true); // после смены языка — сразу в партию
  else if (!params.has('autostart')) game.menu.showMain();
  game.start();
  console.info(`[Bastion] renderer: ${game.backend}`);
}

boot().catch((e) => {
  console.error(e);
  text.textContent = t('load.error', { msg: e.message });
});
