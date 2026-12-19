// Процедурные модели врагов. Каждая — набор частей с точками вращения (для анимации).
// Модель смотрит вдоль +Z.
import { Builder } from '../core/geo.js';

const SKIN = 0xf0c08a, BOOT = 0x3b2a1e, BELT = 0x4a3322, STEEL = 0xb9c0ca, STEEL_D = 0x7d848f, WOOD = 0x7b4e2c;

function human({ tunic, pants, sleeve, head, weapon, left, extra, bulk = 1, boots = BOOT, skin = SKIN, skirt }) {
  const body = new Builder();
  body.box(0.56 * bulk, 0.62, 0.36, { color: tunic, pos: [0, 1.07, 0] });
  body.box(0.6 * bulk, 0.1, 0.38, { color: BELT, pos: [0, 0.8, 0] });
  body.box(0.16, 0.12, 0.16, { color: skin, pos: [0, 1.43, 0] });
  body.ball(0.25, 1, { color: skin, pos: [0, 1.63, 0] });
  for (const sx of [-1, 1]) body.box(0.06, 0.07, 0.03, { color: 0x221a14, pos: [sx * 0.09, 1.66, 0.23], jitter: 0 });
  if (skirt) body.cone(0.48, 0.85, 7, { color: skirt, pos: [0, 0.55, 0] });
  head?.(body);
  extra?.(body);

  const leg = () => {
    const b = new Builder();
    b.box(0.2, 0.56, 0.22, { color: pants, pos: [0, -0.28, 0] });
    b.box(0.22, 0.16, 0.3, { color: boots, pos: [0, -0.66, 0.04] });
    return b.geometry();
  };
  const arm = (fn) => {
    const b = new Builder();
    b.box(0.15, 0.5, 0.17, { color: sleeve ?? tunic, pos: [0, -0.25, 0] });
    b.ball(0.09, 0, { color: skin, pos: [0, -0.55, 0] });
    fn?.(b);
    return b.geometry();
  };
  return {
    kind: 'human',
    body: body.geometry(), legL: leg(), legR: leg(), armR: arm(weapon), armL: arm(left),
    pivots: { legL: [-0.14, 0.76, 0], legR: [0.14, 0.76, 0], armR: [0.37, 1.33, 0], armL: [-0.37, 1.33, 0] },
    hand: [-0.37, 0.78, 0.05], height: 1.95,
  };
}

export const ENEMY_MODELS = {
  peasant: () => human({
    tunic: 0x9a6b3f, pants: 0x6b4f2a, sleeve: 0xb48552,
    head: (b) => { b.cone(0.48, 0.3, 8, { color: 0xe2c46a, pos: [0, 1.88, 0] }); b.cyl(0.5, 0.5, 0.04, 8, { color: 0xd4b358, pos: [0, 1.76, 0] }); },
    weapon: (b) => {
      b.box(0.05, 0.05, 1.6, { color: WOOD, pos: [0, -0.55, 0.45] });
      for (const x of [-0.1, 0, 0.1]) b.box(0.03, 0.03, 0.32, { color: 0x9a9a9a, pos: [x, -0.55, 1.36] });
      b.box(0.26, 0.04, 0.04, { color: 0x9a9a9a, pos: [0, -0.55, 1.2] });
    },
  }),

  bandit: () => human({
    tunic: 0x4a3b2a, pants: 0x3a3226, sleeve: 0x3d6b3a,
    head: (b) => {
      b.ball(0.29, 1, { color: 0x3d6b3a, pos: [0, 1.68, -0.04], scale: [1, 1.05, 1.05] });
      b.box(0.5, 0.12, 0.08, { color: 0x222222, pos: [0, 1.58, 0.22] });
    },
    extra: (b) => b.box(0.6, 0.8, 0.05, { color: 0x2f5a2c, pos: [0, 1.0, -0.22] }),
    weapon: (b) => { b.box(0.05, 0.05, 0.6, { color: 0xc8ccd2, pos: [0, -0.55, 0.32] }); b.box(0.18, 0.04, 0.04, { color: 0x6b4f2a, pos: [0, -0.55, 0.05] }); },
    bulk: 0.9,
  }),

  knight: () => human({
    tunic: STEEL, pants: STEEL_D, sleeve: STEEL, boots: 0x55585e,
    head: (b) => {
      b.cyl(0.29, 0.29, 0.5, 8, { color: STEEL, pos: [0, 1.68, 0] });
      b.box(0.4, 0.05, 0.04, { color: 0x1a1a1a, pos: [0, 1.7, 0.28], jitter: 0 });
      b.box(0.08, 0.3, 0.45, { color: 0xc0392b, pos: [0, 2.02, -0.05] });
    },
    extra: (b) => { b.box(0.3, 0.4, 0.05, { color: 0xc0392b, pos: [0, 1.1, 0.19] }); b.box(0.72, 0.16, 0.42, { color: STEEL_D, pos: [0, 1.36, 0] }); },
    weapon: (b) => {
      b.box(0.07, 0.07, 1.1, { color: 0xdfe3e8, pos: [0, -0.55, 0.62] });
      b.box(0.3, 0.06, 0.06, { color: 0xe9b949, pos: [0, -0.55, 0.1] });
    },
    left: (b) => b.cyl(0.28, 0.28, 0.06, 8, { color: 0x2e5fa8, pos: [-0.08, -0.35, 0], rot: [0, 0, Math.PI / 2] }),
    bulk: 1.12,
  }),

  archer: () => human({
    tunic: 0x8b2f2f, pants: 0x4a3b2a, sleeve: 0x6e2424,
    head: (b) => b.cone(0.32, 0.55, 7, { color: 0x6e2424, pos: [0, 1.82, -0.04] }),
    extra: (b) => { b.cyl(0.11, 0.11, 0.7, 6, { color: 0x6b4f2a, pos: [0.12, 1.25, -0.24], rot: [0.3, 0, 0.2] }); b.box(0.04, 0.2, 0.04, { color: 0xeeeeee, pos: [0.18, 1.66, -0.32] }); },
    left: (b) => b.torus(0.42, 0.03, 4, 10, { color: WOOD, pos: [0, -0.55, 0.12], rot: [0, Math.PI / 2, 0], scale: [1, 1, 0.5] }),
  }),

  shaman: () => {
    const m = human({
      tunic: 0x5b3a7a, pants: 0x3c2752, sleeve: 0x5b3a7a, skirt: 0x4a2f66,
      head: (b) => {
        b.box(0.36, 0.42, 0.06, { color: 0xe8dcc0, pos: [0, 1.63, 0.24] });
        for (const sx of [-1, 1]) b.box(0.08, 0.06, 0.02, { color: 0x34ff7a, pos: [sx * 0.08, 1.68, 0.28], jitter: 0 });
        for (let i = -2; i <= 2; i++) b.box(0.06, 0.5, 0.03, { color: [0xe74c3c, 0xf1c40f, 0x2ecc71][(i + 3) % 3], pos: [i * 0.09, 2.0, -0.05], rot: [0, 0, i * 0.2] });
      },
      weapon: (b) => {
        b.box(0.06, 1.9, 0.06, { color: 0x5a3820, pos: [0, -0.2, 0.18] });
        b.ball(0.15, 1, { color: 0x6dff8a, pos: [0, 0.8, 0.18], jitter: 0 });
      },
    });
    return m;
  },

  shield: () => human({
    tunic: 0x3d5a78, pants: 0x2b3a4a, sleeve: 0x2f4760,
    head: (b) => { b.cyl(0.27, 0.32, 0.3, 8, { color: STEEL_D, pos: [0, 1.82, 0] }); b.cyl(0.42, 0.42, 0.04, 8, { color: STEEL_D, pos: [0, 1.72, 0] }); },
    weapon: (b) => { b.box(0.05, 0.05, 1.9, { color: WOOD, pos: [0, -0.55, 0.5] }); b.cone(0.07, 0.3, 4, { color: STEEL, pos: [0, -0.55, 1.55], rot: [Math.PI / 2, 0, 0] }); },
    left: (b) => {
      b.box(0.78, 1.2, 0.09, { color: 0x8a5a34, pos: [0.1, -0.35, 0.3] });
      b.box(0.82, 0.1, 0.1, { color: STEEL_D, pos: [0.1, 0.2, 0.31] });
      b.box(0.82, 0.1, 0.1, { color: STEEL_D, pos: [0.1, -0.9, 0.31] });
      b.ball(0.12, 0, { color: 0xe9b949, pos: [0.1, -0.35, 0.36] });
    },
    bulk: 1.05,
  }),

  rider: () => {
    const HORSE = 0x7a4a2b, MANE = 0x2a1a10;
    const body = new Builder();
    body.box(0.72, 0.75, 1.7, { color: HORSE, pos: [0, 1.35, 0] });
    body.box(0.42, 0.95, 0.5, { color: HORSE, pos: [0, 1.95, 0.85], rot: [-0.5, 0, 0] });
    body.box(0.36, 0.38, 0.72, { color: HORSE, pos: [0, 2.35, 1.2], rot: [0.25, 0, 0] });
    body.box(0.08, 0.6, 0.5, { color: MANE, pos: [0, 2.15, 0.72], rot: [-0.5, 0, 0] });
    body.box(0.12, 0.7, 0.14, { color: MANE, pos: [0, 1.2, -0.95], rot: [0.5, 0, 0] });
    body.box(0.8, 0.12, 0.8, { color: 0x8b2f2f, pos: [0, 1.78, -0.05] });
    // всадник
    body.box(0.5, 0.6, 0.32, { color: STEEL, pos: [0, 2.15, -0.1] });
    body.ball(0.23, 1, { color: SKIN, pos: [0, 2.68, -0.1] });
    body.cyl(0.26, 0.26, 0.4, 8, { color: STEEL, pos: [0, 2.78, -0.1] });
    body.box(0.08, 0.25, 0.4, { color: 0xc0392b, pos: [0, 3.05, -0.15] });
    for (const sx of [-1, 1]) body.box(0.16, 0.55, 0.2, { color: STEEL_D, pos: [sx * 0.42, 1.65, 0.0] });
    const legs = (z) => {
      const b = new Builder();
      for (const sx of [-1, 1]) {
        b.box(0.17, 0.9, 0.2, { color: HORSE, pos: [sx * 0.24, -0.45, 0] });
        b.box(0.19, 0.12, 0.22, { color: MANE, pos: [sx * 0.24, -0.92, 0] });
      }
      return b.geometry();
    };
    const armR = new Builder();
    armR.box(0.14, 0.45, 0.16, { color: STEEL, pos: [0, -0.22, 0] });
    armR.cyl(0.04, 0.06, 2.6, 5, { color: WOOD, pos: [0, -0.45, 0.9], rot: [Math.PI / 2, 0, 0] });
    armR.cone(0.08, 0.35, 4, { color: STEEL, pos: [0, -0.45, 2.35], rot: [Math.PI / 2, 0, 0] });
    const armL = new Builder();
    armL.box(0.14, 0.45, 0.16, { color: STEEL, pos: [0, -0.22, 0] });
    return {
      kind: 'rider', body: body.geometry(), legL: legs(), legR: legs(), armR: armR.geometry(), armL: armL.geometry(),
      pivots: { legL: [0, 1.05, 0.62], legR: [0, 1.05, -0.62], armR: [0.33, 2.38, -0.1], armL: [-0.33, 2.38, -0.1] },
      hand: [-0.36, 2.0, 0.05], height: 3.2,
    };
  },

  ram: () => {
    const body = new Builder();
    body.box(1.3, 0.2, 2.6, { color: WOOD, pos: [0, 0.6, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.box(0.14, 1.4, 0.14, { color: 0x5a3820, pos: [sx * 0.6, 1.3, sz * 1.15] });
    body.box(1.6, 0.12, 2.8, { color: 0x6b4a2a, pos: [-0.38, 2.15, 0], rot: [0, 0, 0.55] });
    body.box(1.6, 0.12, 2.8, { color: 0x6b4a2a, pos: [0.38, 2.15, 0], rot: [0, 0, -0.55] });
    body.cyl(0.26, 0.26, 3.2, 8, { color: 0x8b5a2b, pos: [0, 1.1, 0.35], rot: [Math.PI / 2, 0, 0] });
    body.cyl(0.32, 0.36, 0.5, 8, { color: 0x55585e, pos: [0, 1.1, 2.0], rot: [Math.PI / 2, 0, 0] });
    body.box(0.4, 0.2, 0.2, { color: 0x45484e, pos: [0, 1.32, 2.15] });
    const wheels = () => {
      const b = new Builder();
      for (const sx of [-1, 1]) b.cyl(0.42, 0.42, 0.16, 10, { color: 0x4a2f1a, pos: [sx * 0.75, 0, 0], rot: [0, 0, Math.PI / 2] });
      b.box(1.5, 0.1, 0.1, { color: 0x3a2516, pos: [0, 0, 0] });
      return b.geometry();
    };
    return {
      kind: 'ram', body: body.geometry(), legL: wheels(), legR: wheels(),
      pivots: { legL: [0, 0.42, 0.85], legR: [0, 0.42, -0.85] }, hand: [0, 1.6, 1.0], height: 2.8,
    };
  },

  boss: () => {
    const SK = 0x9c7a56;
    const body = new Builder();
    body.ball(0.6, 1, { color: SK, pos: [0, 1.15, 0.05], scale: [1, 0.95, 0.85] });
    body.box(0.95, 0.5, 0.6, { color: SK, pos: [0, 1.6, 0] });
    body.box(1.0, 0.35, 0.65, { color: 0x6b4a2a, pos: [0, 0.8, 0] });
    body.ball(0.3, 1, { color: SK, pos: [0, 2.05, 0.12] });
    for (const sx of [-1, 1]) {
      body.cone(0.08, 0.32, 5, { color: 0xeee6cc, pos: [sx * 0.22, 2.35, 0.08], rot: [0, 0, -sx * 0.5] });
      body.box(0.08, 0.07, 0.03, { color: 0xffd23a, pos: [sx * 0.1, 2.1, 0.4], jitter: 0 });
    }
    body.box(0.35, 0.1, 0.05, { color: 0x3a2516, pos: [0, 1.95, 0.4] });
    body.box(0.2, 0.1, 0.6, { color: 0x55585e, pos: [0.3, 1.85, 0], rot: [0, 0, 0.3] });
    const leg = () => { const b = new Builder(); b.cyl(0.18, 0.15, 0.7, 7, { color: SK, pos: [0, -0.35, 0] }); b.box(0.32, 0.14, 0.42, { color: 0x3b2a1e, pos: [0, -0.68, 0.06] }); return b.geometry(); };
    const armR = new Builder();
    armR.cyl(0.14, 0.12, 0.75, 7, { color: SK, pos: [0, -0.37, 0] });
    armR.cyl(0.06, 0.08, 1.3, 6, { color: 0x6b4a2a, pos: [0, -0.75, 0.55], rot: [Math.PI / 2 - 0.3, 0, 0] });
    armR.ball(0.26, 0, { color: 0x5a3820, pos: [0, -0.55, 1.15] });
    for (let i = 0; i < 4; i++) armR.cone(0.05, 0.2, 4, { color: 0xcccccc, pos: [Math.sin(i * 1.6) * 0.22, -0.55 + Math.cos(i * 1.6) * 0.22, 1.2] , rot: [i, i * 0.5, 0] });
    const armL = new Builder();
    armL.cyl(0.14, 0.12, 0.75, 7, { color: SK, pos: [0, -0.37, 0] });
    armL.ball(0.15, 0, { color: SK, pos: [0, -0.78, 0] });
    return {
      kind: 'human', body: body.geometry(), legL: leg(), legR: leg(), armR: armR.geometry(), armL: armL.geometry(),
      pivots: { legL: [-0.28, 0.75, 0], legR: [0.28, 0.75, 0], armR: [0.62, 1.7, 0], armL: [-0.62, 1.7, 0] },
      hand: [-0.62, 0.9, 0], height: 2.6,
    };
  },
};

// у каких врагов ночью в руке факел
export const TORCH_BEARERS = new Set(['peasant', 'bandit', 'rider', 'knight']);
