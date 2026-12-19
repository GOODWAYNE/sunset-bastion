// Переводы: t('ключ', {параметры}), автоопределение языка, сохранение выбора
import ru from './ru.js';
import en from './en.js';
import { UNITS, ENEMIES, OBSTACLES, CASTLE_UPGRADES as CU } from '../config/balance.js';

const DICTS = { ru, en };
const KEY = 'sunsetBastion.lang';
export const LANGS = ['ru', 'en'];

function detect() {
  const q = new URLSearchParams(location.search).get('lang');
  if (DICTS[q]) return q;
  try { const s = localStorage.getItem(KEY); if (DICTS[s]) return s; } catch { /* */ }
  for (const l of navigator.languages ?? [navigator.language ?? 'en']) {
    const c = String(l).slice(0, 2).toLowerCase();
    if (['ru', 'uk', 'be', 'kk'].includes(c)) return 'ru';
    if (c === 'en') return 'en';
  }
  return 'en';
}

export let lang = detect();

export function t(key, p = {}) {
  const s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (p[k] ?? m));
}

/** Число + правильная форма слова: tn('wave', 5) → «волн» / «waves» */
export function tn(key, n) {
  const f = DICTS[lang]['plural.' + key] ?? DICTS.en['plural.' + key];
  if (lang === 'ru') {
    const a = n % 100, b = n % 10;
    return a > 10 && a < 20 ? f[2] : b === 1 ? f[0] : b >= 2 && b <= 4 ? f[1] : f[2];
  }
  return n === 1 ? f[0] : f[1];
}

export function setLang(l) {
  if (!DICTS[l]) return;
  try { localStorage.setItem(KEY, l); } catch { /* */ }
  lang = l;
}

/** Подставить названия и описания в описания героев/врагов/препятствий/улучшений */
export function applyNames() {
  for (const [k, d] of Object.entries(UNITS)) { d.name = t(`unit.${k}.name`); d.desc = t(`unit.${k}.desc`); }
  for (const [k, d] of Object.entries(ENEMIES)) d.name = t(`enemy.${k}`);
  for (const [k, d] of Object.entries(OBSTACLES)) d.name = t(`ob.${k}`);
  CU.walls.name = t('cu.walls.name'); CU.walls.desc = t('cu.walls.desc', { n: CU.walls.hpPerLevel });
  CU.repair.name = t('cu.repair.name'); CU.repair.desc = t('cu.repair.desc', { n: CU.repair.heal });
  CU.arrows.name = t('cu.arrows.name'); CU.arrows.desc = t('cu.arrows.desc');
  CU.moat.name = t('cu.moat.name'); CU.moat.desc = t('cu.moat.desc', { n: Math.round(CU.moat.slow * 100) });
  document.documentElement.lang = lang;
  document.title = t('game.title');
  document.querySelector('meta[name=description]')?.setAttribute('content', t('game.metaDesc'));
}
