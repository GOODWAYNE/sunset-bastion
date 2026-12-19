// =====================================================================
//  БАЛАНС ИГРЫ «Закатный Бастион»
//  Все числа и формулы — здесь. Меняйте смело, игра подхватит их сама.
//  Единицы: расстояние — «метры» мира (одна клетка = 2 м), время — секунды.
// =====================================================================

// ---------- Экономика ----------
export const ECONOMY = {
  startCoins: 300,          // монет на старте
  sellRefund: 0.7,          // продажа возвращает 70% всего вложенного в юнит
  waveBonusBase: 100,       // бонус за волну = 100 × 1.05^волна (округлённо)
  waveBonusGrowth: 1.05,    // было 1.08 — доход рос быстрее врагов, и игра становилась легче
  perfectWaveBonus: 0.25,   // +25% к бонусу, если база не получила урона за волну
  earlyCallPerSecond: 4,    // «Вызвать волну раньше»: монет за каждую сэкономленную секунду
};

// ---------- База (замок) ----------
export const BASE = {
  hp: 500,                  // здоровье замка
  damagePerEnemy: 20,       // урон от обычного дошедшего врага (у боссов свой, см. ниже)
  shakeThreshold: 40,       // урон за удар, начиная с которого трясётся экран
};

// ---------- Волны ----------
// Плавный рост HP врагов за КАЖДУЮ волну, поверх ступеньки ×1.35 раз в 10 волн.
// 0.03 = +3% за волну. Проверено ботом: после 20-й волны становится по-настоящему тяжело,
// средний игрок-бот падает около 30-й. 0 — игра со временем становится лёгкой.
export const WAVES_EXTRA = { extraHpPerWave: 0.03 };
export const WAVES = {
  breakSeconds: 15,                                       // перерыв между волнами
  count: (w) => Math.ceil(5 + w * 1.5),                   // сколько врагов в волне
  hpMultiplier: (w) => Math.pow(1.35, Math.floor(w / 10)) * Math.pow(1 + WAVES_EXTRA.extraHpPerWave, w), // HP растёт после каждой 10-й волны
  speedMultiplier: (w) => 1 + 0.06 * Math.floor(w / 20),  // скорость +6% каждые 20 волн
  spawnInterval: (w) => Math.max(0.18, 0.9 - w * 0.016),  // пауза между появлениями (на каждой дороге): чем меньше, тем плотнее толпа
  bossEvery: 10,                                          // каждая 10-я волна — босс-великан
  bossCount: (w) => 1 + Math.floor(w / 30),               // сколько великанов: 1, с 30-й волны 2, с 60-й 3…
  dayNightEvery: 10,                                      // смена дня и ночи каждые 10 волн
  roadSkew: 2.2,                                          // перекос по дорогам: чем больше, тем неравномернее
};

// ---------- Враги ----------
// Названия героев, врагов, препятствий и улучшений — в файлах переводов src/i18n/ru.js и en.js
// hp — здоровье, speed — м/с, armor — доля поглощаемого физического урона (0..0.9),
// reward — монет за убийство, baseDamage — урон по замку, wallDamage — урон по препятствию за удар,
// attackRate — ударов в секунду, unlock — с какой волны появляется, weight — частота в волне.
export const ENEMIES = {
  peasant: { hp: 60,  speed: 2.3, armor: 0,    reward: 5,  baseDamage: 20, wallDamage: 8,  attackRate: 1.0, unlock: 1,  weight: 10, radius: 0.5 },
  bandit:  { hp: 55,  speed: 3.7, armor: 0,    reward: 7,  baseDamage: 20, wallDamage: 7,  attackRate: 1.3, unlock: 3,  weight: 7,  radius: 0.5 },
  knight:  { hp: 340, speed: 1.7, armor: 0.5,  reward: 12, baseDamage: 20, wallDamage: 14, attackRate: 0.9, unlock: 5,  weight: 5,  radius: 0.6 },
  archer:  { hp: 130,  speed: 2.1, armor: 0,    reward: 10, baseDamage: 20, wallDamage: 6,  attackRate: 1.0, unlock: 7,  weight: 4,  radius: 0.5,
             shootRange: 10, shootRate: 0.55, unitDamage: 14 },          // стреляет по героям
  ram:     { hp: 640, speed: 1.35,armor: 0.3,  reward: 18, baseDamage: 40, wallDamage: 16, attackRate: 0.7, unlock: 9,  weight: 2.5,radius: 0.9,
             wallMultiplier: 3 },                                        // ×3 урон по стенам
  rider:   { hp: 230, speed: 5.2, armor: 0.15, reward: 12, baseDamage: 20, wallDamage: 10, attackRate: 1.0, unlock: 12, weight: 4,  radius: 0.75 },
  shaman:  { hp: 200, speed: 2.0, armor: 0,    reward: 15, baseDamage: 20, wallDamage: 5,  attackRate: 0.8, unlock: 15, weight: 2.5,radius: 0.5,
             healRadius: 5, healPerSecond: 7 },                          // лечит соседей
  shield:  { hp: 330, speed: 1.8, armor: 0.2,  reward: 14, baseDamage: 20, wallDamage: 10, attackRate: 0.9, unlock: 18, weight: 3.5,radius: 0.6,
             frontBlock: 0.85 },                                         // блокирует 85% урона стрел спереди
  boss:    { hp: 5200,speed: 1.1, armor: 0.3,  reward: 250,baseDamage: 120,wallDamage: 60, attackRate: 0.5, unlock: 10, weight: 0,  radius: 1.4,
             scale: 2.6 },
};

// ---------- Препятствия (ставятся на дорогу) ----------
// pathCost — насколько враги «не хотят» ломать препятствие (в клетках обхода).
export const OBSTACLES = {
  palisade: { cost: 25, hp: 160, pathCost: 7 },
  stone:    { cost: 70, hp: 520, pathCost: 18 },
  spikes:   { cost: 55, hp: 220, pathCost: 10, thornsDps: 16, thornsRadius: 2.4 },
};

// ---------- Герои (10 типов, 5 уровней) ----------
// cost — цена постройки, upgrade — цены улучшений до ур. 2..5,
// damage — урон, range — дальность (м), rate — атак в секунду, hp — здоровье героя.
// Массивы из 5 чисел — значения для уровней 1..5.
export const UNITS = {
  archer: {
    cost: 60, upgrade: [55, 120, 255, 545],
    damage: [10, 14, 19, 26, 36], range: [10, 10.5, 11, 11.5, 12.5], rate: [1.4, 1.55, 1.7, 1.9, 2.2], hp: 90,
  },
  crossbow: {
    cost: 120, upgrade: [100, 215, 450, 880],
    damage: [48, 68, 92, 125, 175], range: [20, 21, 22, 23.5, 25], rate: [0.35, 0.38, 0.42, 0.46, 0.52], hp: 80,
    critBelow: 0.4,                       // крит, если у цели меньше 40% HP
    critMult: [2, 2.2, 2.5, 2.8, 3.2],
  },
  swordsman: {
    cost: 80, upgrade: [70, 150, 320, 670],
    damage: [15, 21, 29, 40, 55], range: [3.6, 3.8, 4.0, 4.3, 4.7], rate: [0.9, 1.0, 1.1, 1.25, 1.4], hp: 160,
  },
  spearman: {
    cost: 100, upgrade: [85, 180, 385, 755],
    damage: [20, 27, 36, 48, 64], range: [11, 11.5, 12, 12.5, 13.5], rate: [0.6, 0.65, 0.72, 0.8, 0.9], hp: 110,
    pierce: [3, 3, 4, 5, 6],              // сколько врагов пробивает
  },
  fireMage: {
    cost: 160, upgrade: [130, 275, 575, 1135],
    damage: [24, 32, 43, 57, 76], range: [10, 10.5, 11, 11.5, 12.5], rate: [0.55, 0.6, 0.65, 0.72, 0.8], hp: 80,
    splash: [2.4, 2.6, 2.9, 3.2, 3.7],    // радиус взрыва
    burnDps: [6, 9, 13, 18, 25], burnTime: 3,
  },
  iceMage: {
    cost: 130, upgrade: [110, 225, 480, 945],
    damage: [8, 11, 15, 20, 27], range: [9.5, 10, 10.5, 11, 12], rate: [0.8, 0.85, 0.9, 1.0, 1.1], hp: 80,
    splash: [2.0, 2.2, 2.4, 2.7, 3.0],
    slow: [0.35, 0.4, 0.46, 0.52, 0.6],   // доля замедления
    slowTime: 2.5,
  },
  catapult: {
    cost: 220, upgrade: [180, 375, 770, 1470],
    damage: [60, 82, 110, 148, 200], range: [17, 18, 19, 20, 22], rate: [0.25, 0.28, 0.31, 0.35, 0.4], hp: 140,
    minRange: 5, splash: [3.0, 3.3, 3.6, 4.0, 4.6], knock: [5, 6, 7, 8, 10],
  },
  ballista: {
    cost: 180, upgrade: [150, 315, 640, 1260],
    damage: [36, 48, 64, 85, 115], range: [13, 13.5, 14, 15, 16], rate: [0.8, 0.9, 1.0, 1.15, 1.3], hp: 150,
    pierce: [2, 2, 3, 3, 4], armorPierce: true,
  },
  wagon: {
    cost: 200, upgrade: [160, 325, 670, 1300],
    damage: [45, 62, 85, 115, 155], range: [20, 23, 26, 30, 34], rate: [1 / 12, 1 / 11, 1 / 10, 1 / 8.5, 1 / 7], hp: 200,
    // range — длина рейда по дороге, rate — 1 / перезарядка
    speed: 9, knock: [6, 7, 8, 9, 11],
  },
  bell: {
    cost: 150, upgrade: [130, 265, 545, 1050],
    damage: [0, 0, 0, 0, 0], range: [7, 7.5, 8, 8.5, 9.5], rate: [0.5, 0.5, 0.5, 0.5, 0.5], hp: 160,
    buffDamage: [0.15, 0.2, 0.26, 0.33, 0.42],   // +% урона героям рядом
    buffRate: [0.1, 0.13, 0.17, 0.22, 0.3],      // +% скорости атаки
  },
};

export const UNIT_ORDER = ['archer', 'swordsman', 'crossbow', 'spearman', 'fireMage', 'iceMage', 'catapult', 'ballista', 'wagon', 'bell'];

// Герой с 0 HP не умирает, а падает оглушённым на это время
export const UNIT_KNOCKOUT_SECONDS = 6;

// ---------- Улучшения замка ----------
export const CASTLE_UPGRADES = {
  walls:  { cost: [150, 250, 400, 600, 900], hpPerLevel: 100 },
  repair: { cost: 100, heal: 150 },
  arrows: { cost: [200, 350, 550, 800],
            damage: [12, 20, 32, 48], rate: [1.0, 1.5, 2.0, 2.6], range: 16 },
  moat:   { cost: 300, slow: 0.4, radius: 13 },
};

// ---------- Эффекты урона ----------
export const COMBAT = {
  shieldFrontAngle: 0.35,    // косинус угла «спереди» для щитоносца
  magicArmorFactor: 0.5,     // магия игнорирует половину брони
};
