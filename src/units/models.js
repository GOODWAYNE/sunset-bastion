// Процедурные модели героев. Каждый уровень меняет модель:
// 2 — наплечники, 3 — нагрудник и флажок, 4 — шлем и плащ, 5 — золото и светящееся оружие.
// Модель смотрит вдоль +Z. Возвращает { base, top } — постамент (не вращается) и героя (поворачивается к цели).
import { Builder } from '../core/geo.js';

const SKIN = 0xf0c08a, TEAM = 0x2f63b8, TEAM_D = 0x23498a, GOLD = 0xf2c14e, SILVER = 0xd0d6de, LEATHER = 0x8a5a34, WOOD = 0x7b4e2c;
export const RIM = [0x8a5a34, 0xc07a3a, 0xc9d0d8, 0xe0a83a, 0xf2c14e];

/** Постамент: камень + цветная кромка уровня */
export function pedestal(level, r = 0.95) {
  const b = new Builder();
  b.cyl(r, r * 1.1, 0.34, 10, { color: 0xa59c8b, pos: [0, 0.17, 0] });
  b.cyl(r * 1.02, r * 1.02, 0.08, 10, { color: RIM[level - 1], pos: [0, 0.36, 0], jitter: 0 });
  for (let i = 0; i < level; i++) {
    const a = Math.PI + (i - (level - 1) / 2) * 0.32;
    b.box(0.12, 0.12, 0.05, { color: GOLD, pos: [Math.sin(a) * r * 1.08, 0.2, Math.cos(a) * r * 1.08], rot: [0, a, Math.PI / 4], jitter: 0 });
  }
  return b;
}

/** Базовая фигура героя с украшениями по уровню. y0 — высота стоп */
function hero(b, level, { tunic = TEAM, y0 = 0.38, bulk = 1 } = {}) {
  const y = y0;
  for (const sx of [-1, 1]) {
    b.box(0.2, 0.62, 0.22, { color: 0x4a3b2a, pos: [sx * 0.14, y + 0.31, 0] });
    b.box(0.22, 0.16, 0.3, { color: 0x3b2a1e, pos: [sx * 0.14, y + 0.08, 0.04] });
  }
  b.box(0.58 * bulk, 0.66, 0.36, { color: tunic, pos: [0, y + 0.95, 0] });
  b.box(0.62 * bulk, 0.1, 0.38, { color: LEATHER, pos: [0, y + 0.66, 0] });
  b.box(0.12, 0.1, 0.05, { color: GOLD, pos: [0, y + 0.66, 0.2], jitter: 0 });
  b.box(0.16, 0.12, 0.16, { color: SKIN, pos: [0, y + 1.33, 0] });
  b.ball(0.25, 1, { color: SKIN, pos: [0, y + 1.53, 0] });
  for (const sx of [-1, 1]) b.box(0.06, 0.07, 0.03, { color: 0x221a14, pos: [sx * 0.09, y + 1.56, 0.23], jitter: 0 });
  b.ball(0.26, 1, { color: 0x6b4423, pos: [0, y + 1.62, -0.05], scale: [1, 0.7, 1] }); // волосы

  if (level >= 2) for (const sx of [-1, 1]) {
    const c = level >= 5 ? GOLD : level >= 3 ? SILVER : LEATHER;
    b.ball(0.17, 0, { color: c, pos: [sx * 0.36, y + 1.22, 0], scale: [1.1, 0.7, 1.1] });
  }
  if (level >= 3) {
    b.box(0.62 * bulk, 0.42, 0.4, { color: level >= 5 ? GOLD : SILVER, pos: [0, y + 1.05, 0] });
    b.box(0.03, 1.3, 0.03, { color: WOOD, pos: [-0.18, y + 1.5, -0.24] });
    b.box(0.4, 0.28, 0.02, { color: level >= 5 ? GOLD : TEAM, pos: [0.02, y + 2.0, -0.24], jitter: 0 });
  }
  if (level >= 4) {
    b.cyl(0.27, 0.29, 0.28, 8, { color: level >= 5 ? GOLD : SILVER, pos: [0, y + 1.7, 0] });
    b.box(0.3, 0.06, 0.05, { color: 0x1a1a1a, pos: [0, y + 1.6, 0.26], jitter: 0 });
    b.box(0.62, 0.95, 0.06, { color: 0xb3392f, pos: [0, y + 0.85, -0.24], rot: [0.12, 0, 0] });
  }
  if (level >= 5) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.cone(0.05, 0.18, 4, { color: GOLD, pos: [Math.sin(a) * 0.24, y + 1.93, Math.cos(a) * 0.24] });
    }
  }
}

function arm(b, side, y, color, rot = [0, 0, 0]) {
  b.box(0.15, 0.5, 0.17, { color, pos: [side * 0.37, y + 1.05, 0.05], rot });
  b.ball(0.09, 0, { color: SKIN, pos: [side * 0.4, y + 0.82, 0.18] });
}

const MODELS = {
  archer(level) {
    const top = new Builder();
    const y = 0.38;
    hero(top, level, { tunic: level >= 2 ? 0x2a7a4a : 0x3a8a4a });
    arm(top, 1, y, 0x2a6a3a, [-0.5, 0, 0]);
    arm(top, -1, y, 0x2a6a3a, [-0.9, 0, 0]);
    const bowGlow = level >= 5;
    top.torus(0.5, 0.035, 4, 12, { color: bowGlow ? 0x9ff0ff : WOOD, glow: bowGlow, pos: [-0.38, y + 1.15, 0.55], rot: [0, Math.PI / 2, 0], scale: [1, 1, 0.45] });
    top.box(0.02, 0.98, 0.02, { color: 0xeeeeee, pos: [-0.38, y + 1.15, 0.33], jitter: 0 });
    top.cyl(0.11, 0.11, 0.7, 6, { color: LEATHER, pos: [0.14, y + 1.15, -0.25], rot: [0.3, 0, -0.2] });
    for (let i = 0; i < 3; i++) top.box(0.03, 0.22, 0.03, { color: 0xffffff, pos: [0.1 + i * 0.05, y + 1.58, -0.36] });
    if (level < 4) top.cone(0.32, 0.4, 7, { color: 0x2a6a3a, pos: [0, y + 1.85, -0.04] });
    return { base: pedestal(level), top };
  },

  swordsman(level) {
    const top = new Builder();
    const y = 0.38;
    hero(top, level, { tunic: TEAM, bulk: 1.1 });
    arm(top, 1, y, TEAM_D, [-0.3, 0, 0]);
    arm(top, -1, y, TEAM_D, [-0.4, 0, 0]);
    const glow = level >= 5;
    const len = 1.0 + level * 0.08;
    top.box(0.08, len, 0.04, { color: glow ? 0x8fd8ff : 0xdfe3e8, glow, pos: [0.4, y + 0.85 + len / 2, 0.3], rot: [0.25, 0, 0] });
    top.box(0.34, 0.06, 0.08, { color: GOLD, pos: [0.4, y + 0.88, 0.25] });
    top.cyl(0.32 + level * 0.02, 0.32 + level * 0.02, 0.07, 10, { color: level >= 3 ? SILVER : 0x8a5a34, pos: [-0.46, y + 0.98, 0.15], rot: [0, 0, Math.PI / 2] });
    top.ball(0.1, 0, { color: level >= 4 ? GOLD : 0x2f63b8, pos: [-0.51, y + 0.98, 0.15] });
    return { base: pedestal(level), top };
  },

  crossbow(level) {
    const top = new Builder();
    const y = 0.38;
    hero(top, level, { tunic: 0x7a5a2a });
    arm(top, 1, y, 0x5a3f1c, [-1.1, 0, 0]);
    arm(top, -1, y, 0x5a3f1c, [-1.1, 0, 0]);
    const g = level >= 5;
    top.box(0.1, 0.1, 1.0, { color: WOOD, pos: [0.1, y + 1.12, 0.5] });
    top.box(1.0 + level * 0.06, 0.06, 0.08, { color: g ? 0x9ff0ff : 0x5a3820, glow: g, pos: [0.1, y + 1.14, 0.95] });
    top.box(0.04, 0.04, 0.7, { color: 0xcfd4da, pos: [0.1, y + 1.2, 0.6] });
    if (level < 4) {
      top.cyl(0.42, 0.42, 0.05, 10, { color: 0x3a2a1a, pos: [0, y + 1.78, 0] });
      top.cyl(0.24, 0.27, 0.3, 8, { color: 0x3a2a1a, pos: [0, y + 1.92, 0] });
      top.box(0.04, 0.4, 0.12, { color: 0xc0392b, pos: [0.22, y + 2.02, -0.05], rot: [0, 0, -0.4] });
    }
    return { base: pedestal(level), top };
  },

  spearman(level) {
    const top = new Builder();
    const y = 0.38;
    hero(top, level, { tunic: 0x8a3a2a, bulk: 1.05 });
    arm(top, 1, y, 0x6a2a1a, [-0.2, 0, -0.1]);
    arm(top, -1, y, 0x6a2a1a, [-0.3, 0, 0]);
    const g = level >= 5;
    top.cyl(0.04, 0.04, 2.6, 5, { color: WOOD, pos: [0.42, y + 1.3, 0.2] });
    top.cone(0.09, 0.4, 4, { color: g ? 0xffd27a : 0xdfe3e8, glow: g, pos: [0.42, y + 2.8, 0.2] });
    for (let i = 0; i < 2 + Math.min(level, 3); i++) top.cyl(0.025, 0.025, 1.3, 4, { color: WOOD, pos: [-0.1 + i * 0.07, y + 1.4, -0.3], rot: [0.2, 0, 0.3] });
    return { base: pedestal(level), top };
  },

  fireMage(level) {
    const top = new Builder();
    const y = 0.38;
    top.cone(0.55, 1.4, 8, { color: 0xa8321f, pos: [0, y + 0.7, 0] });
    hero(top, level, { tunic: 0xc0442a, y0: y });
    arm(top, 1, y, 0x8a2a1a, [-0.4, 0, 0]);
    arm(top, -1, y, 0x8a2a1a, [-0.6, 0, 0]);
    if (level < 4) top.cone(0.34, 0.8, 8, { color: 0x8a2a1a, pos: [0, y + 2.0, -0.02], rot: [-0.15, 0, 0] });
    top.cyl(0.04, 0.05, 2.0, 5, { color: 0x4a2a14, pos: [0.42, y + 1.2, 0.25] });
    top.ball(0.17 + level * 0.02, 1, { color: 0xff8a2a, glow: true, pos: [0.42, y + 2.3, 0.25], jitter: 0 });
    if (level >= 5) for (let i = 0; i < 3; i++) top.cone(0.07, 0.3, 4, { color: 0xffd060, glow: true, pos: [0.42 + Math.sin(i * 2.1) * 0.18, y + 2.55, 0.25 + Math.cos(i * 2.1) * 0.18] });
    return { base: pedestal(level), top };
  },

  iceMage(level) {
    const top = new Builder();
    const y = 0.38;
    top.cone(0.55, 1.4, 8, { color: 0x3a6fb0, pos: [0, y + 0.7, 0] });
    hero(top, level, { tunic: 0x5a9ad8, y0: y });
    arm(top, 1, y, 0x3a6fb0, [-0.4, 0, 0]);
    arm(top, -1, y, 0x3a6fb0, [-0.6, 0, 0]);
    if (level < 4) top.cone(0.34, 0.8, 8, { color: 0xe8f4ff, pos: [0, y + 2.0, -0.02], rot: [-0.15, 0, 0] });
    top.cyl(0.04, 0.05, 2.0, 5, { color: 0xbfd8f0, pos: [0.42, y + 1.2, 0.25] });
    top.cone(0.14 + level * 0.02, 0.6, 5, { color: 0x9ff0ff, glow: true, pos: [0.42, y + 2.45, 0.25], jitter: 0 });
    top.cone(0.14 + level * 0.02, 0.3, 5, { color: 0x9ff0ff, glow: true, pos: [0.42, y + 2.08, 0.25], rot: [Math.PI, 0, 0], jitter: 0 });
    return { base: pedestal(level), top };
  },

  catapult(level) {
    const top = new Builder();
    const wood = level >= 3 ? 0x6b4423 : WOOD;
    top.box(1.6, 0.25, 2.2, { color: wood, pos: [0, 0.75, 0] });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) top.cyl(0.32, 0.32, 0.14, 10, { color: 0x4a2f1a, pos: [sx * 0.85, 0.42, sz * 0.75], rot: [0, 0, Math.PI / 2] });
      top.box(0.16, 1.4, 0.16, { color: wood, pos: [sx * 0.55, 1.5, -0.2], rot: [0.25, 0, 0] });
      if (level >= 2) top.box(0.18, 0.18, 2.3, { color: 0x55585e, pos: [sx * 0.8, 0.9, 0] });
    }
    top.box(1.3, 0.16, 0.16, { color: wood, pos: [0, 2.1, -0.38] });
    top.box(0.9, 0.5, 0.6, { color: 0x77706a, pos: [0, 1.05, -0.8] }); // противовес
    if (level >= 4) top.box(0.06, 1.3, 0.06, { color: WOOD, pos: [0.7, 1.6, -0.9] }), top.box(0.5, 0.35, 0.02, { color: level >= 5 ? GOLD : TEAM, pos: [0.95, 2.05, -0.9] });
    const armB = new Builder();
    const len = 2.4;
    armB.box(0.18, 0.18, len, { color: 0x8b5a2b, pos: [0, 0, len / 2 - 0.4] });
    armB.cyl(0.32, 0.25, 0.22, 8, { color: 0x5a3820, pos: [0, 0.12, len - 0.4] });
    armB.ball(0.3, 0, { color: 0x77706a, pos: [0, 0.34, len - 0.4] });
    if (level >= 5) armB.ball(0.33, 0, { color: 0xffc060, glow: true, pos: [0, 0.34, len - 0.4] });
    return { base: pedestal(level, 1.25), top, arm: { b: armB, pivot: [0, 1.0, -0.6], rest: -0.35 } };
  },

  ballista(level) {
    const top = new Builder();
    const metal = level >= 5 ? GOLD : level >= 3 ? SILVER : 0x55585e;
    top.cyl(0.25, 0.35, 1.0, 8, { color: WOOD, pos: [0, 0.85, 0] });
    top.box(0.5, 0.3, 1.9, { color: 0x6b4423, pos: [0, 1.45, 0.1] });
    top.box(2.2 + level * 0.1, 0.16, 0.2, { color: 0x8b5a2b, pos: [0, 1.5, 0.75] });
    for (const sx of [-1, 1]) top.box(0.2, 0.3, 0.3, { color: metal, pos: [sx * (1.1 + level * 0.05), 1.5, 0.72] });
    top.box(0.06, 0.06, 1.5, { color: 0xddd6c8, pos: [0, 1.62, 0.4] });
    top.cone(0.09, 0.3, 4, { color: level >= 5 ? 0xffd27a : 0xcfd4da, glow: level >= 5, pos: [0, 1.62, 1.25], rot: [Math.PI / 2, 0, 0] });
    if (level >= 2) top.box(0.6, 0.4, 0.08, { color: metal, pos: [0, 1.35, 0.95] });
    if (level >= 4) top.box(0.04, 1.0, 0.04, { color: WOOD, pos: [-0.3, 2.0, -0.7] }), top.box(0.4, 0.28, 0.02, { color: level >= 5 ? GOLD : TEAM, pos: [-0.1, 2.35, -0.7] });
    return { base: pedestal(level, 1.0), top };
  },

  wagon(level) {
    // «гараж» — постамент-сарай; повозка — верх (выезжает)
    const base = new Builder();
    base.box(2.0, 0.2, 2.0, { color: 0x8d8371, pos: [0, 0.1, 0] });
    for (const sx of [-1, 1]) base.box(0.12, 2.0, 1.8, { color: 0x7b4e2c, pos: [sx * 0.94, 1.1, 0] });
    base.box(2.0, 2.0, 0.12, { color: 0x6b4423, pos: [0, 1.1, -0.92] });
    base.box(1.2, 0.12, 2.2, { color: RIM[level - 1], pos: [-0.5, 2.35, 0], rot: [0, 0, 0.5] });
    base.box(1.2, 0.12, 2.2, { color: RIM[level - 1], pos: [0.5, 2.35, 0], rot: [0, 0, -0.5] });
    const top = new Builder();
    top.merge(wagonCart(level));
    return { base, top };
  },

  bell(level) {
    const base = pedestal(level, 1.0);
    const top = new Builder();
    const stone = level >= 3 ? 0xe0d8c6 : 0xc8bfae;
    top.box(1.2, 2.2, 1.2, { color: stone, pos: [0, 1.45, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) top.box(0.22, 1.4, 0.22, { color: stone, pos: [sx * 0.5, 3.25, sz * 0.5] });
    top.box(1.35, 0.2, 1.35, { color: 0xa89f8e, pos: [0, 2.6, 0] });
    top.cone(1.05, 1.2 + level * 0.1, 4, { color: level >= 4 ? GOLD : 0x3b6fbf, pos: [0, 4.6, 0], rot: [0, Math.PI / 4, 0] });
    top.box(0.3, 0.5, 0.05, { color: 0x6b4423, pos: [0, 1.0, 0.62] });
    const armB = new Builder();
    armB.cone(0.38, 0.7, 10, { color: level >= 5 ? 0xffe27a : GOLD, glow: level >= 5, pos: [0, -0.4, 0] });
    armB.ball(0.1, 0, { color: 0x6b4423, pos: [0, -0.8, 0] });
    return { base, top, arm: { b: armB, pivot: [0, 3.7, 0], axis: 'z', rest: 0 } };
  },
};

/** Боевая повозка (и в гараже, и в рейде) */
export function wagonCart(level) {
  const b = new Builder();
  b.box(1.0, 0.5, 1.6, { color: 0x8b5a2b, pos: [0, 0.65, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(0.3, 0.3, 0.12, 10, { color: 0x3a2516, pos: [sx * 0.55, 0.32, sz * 0.55], rot: [0, 0, Math.PI / 2] });
  b.box(1.1, 0.12, 0.12, { color: 0x55585e, pos: [0, 0.75, 0.86] });
  const spikes = 2 + level;
  for (let i = 0; i < spikes; i++) b.cone(0.08, 0.5, 4, { color: level >= 5 ? GOLD : 0xcfd4da, pos: [-0.45 + (i / (spikes - 1)) * 0.9, 0.75, 1.1], rot: [Math.PI / 2, 0, 0] });
  b.box(0.9, 0.7, 0.08, { color: level >= 3 ? SILVER : 0x6b4423, pos: [0, 1.15, 0.6] });
  b.box(0.04, 0.9, 0.04, { color: WOOD, pos: [0.3, 1.5, -0.6] });
  b.box(0.36, 0.24, 0.02, { color: level >= 5 ? GOLD : TEAM, pos: [0.5, 1.8, -0.6] });
  return b;
}

/** Какие герои уже реализованы (остальные добавятся на этапе 4) */
export const UNIT_IMPL = new Set(Object.keys(MODELS));

const cache = new Map();
/** Геометрии модели героя (кешируются): { base: {std, glow}, top: {std, glow} } */
export function unitModel(type, level) {
  const key = `${type}:${level}`;
  if (!cache.has(key)) {
    const m = MODELS[type](level);
    cache.set(key, {
      base: m.base.build(), top: m.top.build(),
      arm: m.arm ? { ...m.arm.b.build(), pivot: m.arm.pivot, axis: m.arm.axis ?? 'x', rest: m.arm.rest ?? 0 } : null,
    });
  }
  return cache.get(key);
}

export { MODELS };
