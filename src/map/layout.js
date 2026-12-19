// Раскладка карты: сетка клеток, три дороги-«Y», тропы-перемычки, река, мосты, ворота.
import * as THREE from 'three/webgpu';

export const COLS = 36;
export const ROWS = 40;
export const CELL = 2; // метров в клетке

// Типы клеток
export const T = { GRASS: 0, BUILD: 1, ROAD: 2, RIVER: 3, CASTLE: 4 };

export const cellToWorld = (c, r) => [(c - COLS / 2 + 0.5) * CELL, (r - ROWS / 2 + 0.5) * CELL];
export const worldToCell = (x, z) => [Math.floor(x / CELL + COLS / 2), Math.floor(z / CELL + ROWS / 2)];

// Река: извилистая лента поперёк карты
export const RIVER_HALF = 1.9;
export function riverZ(x) {
  const c = x / CELL + COLS / 2 - 0.5;
  const r = 13.6 + 1.3 * Math.sin(c * 0.33 + 0.5);
  return (r - ROWS / 2 + 0.5) * CELL;
}

// Опорные точки дорог в координатах клеток [столбец, ряд]. Ряд 0 — дальний край (ворота врагов).
const ARMS = [
  [[3, -3], [3.5, 4], [6, 10], [10, 16], [14, 22], [17.5, 27]],    // левая
  [[18, -3], [19, 5], [16.5, 11], [17, 17], [18.5, 22], [17.5, 27]], // центральная
  [[32, -3], [31, 6], [27, 12], [24, 18], [21, 23], [17.5, 27]],    // правая
];
const TRUNK = [[17.5, 27], [17.5, 31], [17.5, 35]];                 // общий отрезок к замку
const CONNECTORS = [
  [[4.8, 7.2], [11, 7.6], [18.3, 7.4]],   // тропа слева-центр (до реки)
  [[18, 20.2], [20.5, 20.3], [22.9, 20.1]], // тропа центр-справа (после реки)
];

export const ROAD_RADIUS = { arm: 1.3 * CELL, trunk: 1.6 * CELL, conn: 0.8 * CELL };
const VISUAL_EXTRA = 0.55;

function curveFrom(pts) {
  return new THREE.CatmullRomCurve3(
    pts.map(([c, r]) => { const [x, z] = cellToWorld(c, r); return new THREE.Vector3(x, 0, z); }),
    false, 'centripetal'
  );
}

function samplePolyline(curve, step = 0.5) {
  const len = curve.getLength();
  const n = Math.max(2, Math.ceil(len / step));
  return curve.getSpacedPoints(n);
}

export class Layout {
  constructor() {
    this.cells = new Uint8Array(COLS * ROWS);
    this.roads = [];   // { kind, radius, half, points }
    this.samples = []; // { x, z, half } — для отрисовки и расстояний
    this.lanes = [];   // полные пути от ворот до замка (для повозки и спауна)

    const trunkCurve = curveFrom(TRUNK);
    const trunkPts = samplePolyline(trunkCurve);
    ARMS.forEach((arm) => {
      const pts = samplePolyline(curveFrom(arm));
      this.roads.push({ kind: 'arm', radius: ROAD_RADIUS.arm, points: pts });
      const lane = [...pts, ...trunkPts.slice(1)];
      this.lanes.push(this._withLengths(lane));
    });
    this.roads.push({ kind: 'trunk', radius: ROAD_RADIUS.trunk, points: trunkPts });
    CONNECTORS.forEach((c) => this.roads.push({ kind: 'conn', radius: ROAD_RADIUS.conn, points: samplePolyline(curveFrom(c)) }));

    for (const rd of this.roads) {
      rd.half = rd.radius + VISUAL_EXTRA + (rd.kind === 'conn' ? 0.2 : 0.4);
      for (const p of rd.points) this.samples.push({ x: p.x, z: p.z, half: rd.half });
    }
    this._buildBuckets();
    this._rasterize();
    this._findBridges();
    this._findGates();
  }

  _withLengths(points) {
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
    return { points, cum, length: cum[cum.length - 1] };
  }

  /** Точка на пути по пройденной дистанции */
  lanePoint(lane, d, out = new THREE.Vector3()) {
    const { points, cum } = lane;
    d = Math.max(0, Math.min(lane.length, d));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    const t = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    return out.lerpVectors(points[lo], points[hi], t);
  }

  /** Ближайшая точка любой полосы: { lane, dist, d } */
  nearestLane(x, z) {
    let best = null;
    this.lanes.forEach((lane, li) => {
      lane.points.forEach((p, i) => {
        const dd = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (!best || dd < best.dist) best = { lane: li, dist: dd, d: lane.cum[i] };
      });
    });
    best.dist = Math.sqrt(best.dist);
    return best;
  }

  _buildBuckets() {
    this.bs = 6;
    this.buckets = new Map();
    for (const s of this.samples) {
      const k = `${Math.floor(s.x / this.bs)},${Math.floor(s.z / this.bs)}`;
      if (!this.buckets.has(k)) this.buckets.set(k, []);
      this.buckets.get(k).push(s);
    }
  }

  /** Расстояние до края дороги (sd<0 — на дороге), dc — до осевой, half — полуширина */
  roadSD(x, z) {
    const bx = Math.floor(x / this.bs), bz = Math.floor(z / this.bs);
    let sd = 99, dc = 99, half = 3;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const arr = this.buckets.get(`${bx + i},${bz + j}`);
      if (!arr) continue;
      for (const s of arr) {
        const d = Math.hypot(s.x - x, s.z - z);
        const e = d - s.half;
        if (e < sd) { sd = e; dc = d; half = s.half; }
      }
    }
    return { sd, dc, half };
  }

  idx(c, r) { return r * COLS + c; }
  inBounds(c, r) { return c >= 0 && r >= 0 && c < COLS && r < ROWS; }
  type(c, r) { return this.inBounds(c, r) ? this.cells[this.idx(c, r)] : -1; }

  _rasterize() {
    const { cells } = this;
    // дороги
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const [x, z] = cellToWorld(c, r);
      for (const rd of this.roads) {
        let hit = false;
        for (const p of rd.points) {
          if ((p.x - x) ** 2 + (p.z - z) ** 2 <= rd.radius * rd.radius) { hit = true; break; }
        }
        if (hit) { cells[this.idx(c, r)] = T.ROAD; break; }
      }
    }
    // замок
    for (let r = 35; r < ROWS; r++) for (let c = 12; c <= 23; c++) cells[this.idx(c, r)] = T.CASTLE;
    // река (кроме мостов — там остаётся дорога)
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = this.idx(c, r);
      if (cells[i] !== T.GRASS) continue;
      const [x, z] = cellToWorld(c, r);
      if (Math.abs(z - riverZ(x)) < RIVER_HALF + 0.7) cells[i] = T.RIVER;
    }
    // клетки для героев: трава в пределах 2 клеток от дороги
    for (let r = 1; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = this.idx(c, r);
      if (cells[i] !== T.GRASS) continue;
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) for (let dc = -2; dc <= 2; dc++) {
        if (this.type(c + dc, r + dr) === T.ROAD) { near = true; break; }
      }
      if (near) cells[i] = T.BUILD;
    }
    // цели врагов — дорожные клетки у ворот замка
    this.goalCells = [];
    for (let c = 0; c < COLS; c++) if (cells[this.idx(c, 34)] === T.ROAD) this.goalCells.push(this.idx(c, 34));
  }

  _findBridges() {
    this.bridges = [];
    for (const rd of this.roads) {
      const pts = rd.points;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1].z - riverZ(pts[i - 1].x), b = pts[i].z - riverZ(pts[i].x);
        if (a * b <= 0) {
          const p = pts[i];
          const dir = new THREE.Vector3().subVectors(pts[Math.min(i + 2, pts.length - 1)], pts[Math.max(i - 2, 0)]).normalize();
          this.bridges.push({ x: p.x, z: p.z, angle: Math.atan2(dir.x, dir.z), width: rd.half * 2 + 0.6 });
        }
      }
    }
  }

  _findGates() {
    // Ворота врагов: где каждая полоса входит в ряд 0
    this.gates = this.lanes.map((lane, i) => {
      const [, z0] = cellToWorld(0, 0);
      let p = lane.points[0];
      for (const q of lane.points) { if (q.z >= z0) { p = q; break; } }
      const [c, r] = worldToCell(p.x, p.z);
      return { lane: i, x: p.x, z: p.z, cell: this.idx(c, Math.max(0, r)), spawn: lane.points[0].clone() };
    });
  }
}

// Зона замка в мировых координатах
export const CASTLE = { x: 0, z: 35.5, frontZ: 31.3, halfW: 11, gateZ: 30.2 };
