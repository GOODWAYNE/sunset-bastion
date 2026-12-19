// Поиск пути.
// 1) Поле потока (алгоритм Дейкстры от замка): каждая дорожная клетка знает, куда идти дальше.
//    Так сотни врагов ходят без пересчёта пути для каждого. Препятствия — «дорогие» клетки:
//    враг сам решает, обойти по тропе или проломить стену.
// 2) A* — проверка при установке препятствия: путь от каждых ворот должен остаться (стены непроходимы).
import { COLS, ROWS, CELL, T, cellToWorld } from './layout.js';

const N = COLS * ROWS;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0; const n = k.length;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

export class Pathing {
  constructor(layout) {
    this.L = layout;
    this.walk = new Uint8Array(N);
    for (let i = 0; i < N; i++) this.walk[i] = layout.cells[i] === T.ROAD ? 1 : 0;
    this.obstacleCost = new Float32Array(N); // >0 — в клетке препятствие
    this.dist = new Float32Array(N);
    this.next = new Int32Array(N);
    this.goal = new Uint8Array(N);
    for (const g of layout.goalCells) this.goal[g] = 1;
    this.version = 0;
    this.compute();
  }

  isWalkable(c, r) { return c >= 0 && r >= 0 && c < COLS && r < ROWS && this.walk[r * COLS + c] === 1; }
  hasObstacle(i) { return this.obstacleCost[i] > 0; }

  setObstacle(i, cost) { this.obstacleCost[i] = cost; this.compute(); }
  clearObstacle(i) { this.obstacleCost[i] = 0; this.compute(); }

  _neighbors(i, fn) {
    const c = i % COLS, r = (i / COLS) | 0;
    for (const [dc, dr, w] of DIRS) {
      const nc = c + dc, nr = r + dr;
      if (!this.isWalkable(nc, nr)) continue;
      // не срезаем углы через траву
      if (dc && dr && (!this.isWalkable(c + dc, r) || !this.isWalkable(c, r + dr))) continue;
      fn(nr * COLS + nc, w);
    }
  }

  compute() {
    const { dist, next, walk, obstacleCost } = this;
    dist.fill(Infinity);
    next.fill(-1);
    const heap = new Heap();
    for (const g of this.L.goalCells) { dist[g] = 0; heap.push(0, g); }
    while (heap.size) {
      const i = heap.pop();
      const d = dist[i];
      this._neighbors(i, (n, w) => {
        // стоимость входа в клетку i из n: если в i препятствие — дорого
        const nd = d + w + obstacleCost[i];
        if (nd < dist[n]) { dist[n] = nd; heap.push(nd, n); }
      });
    }
    for (let i = 0; i < N; i++) {
      if (!walk[i] || this.goal[i]) continue;
      let best = -1, bd = dist[i];
      this._neighbors(i, (n, w) => {
        const v = dist[n] + w * 0.001;
        if (v < bd) { bd = v; best = n; }
      });
      next[i] = best;
    }
    this.version++;
  }

  /** A*: есть ли путь от клетки start до замка, если препятствия непроходимы */
  _astar(start, blockedExtra) {
    const { obstacleCost } = this;
    const gx = (COLS / 2) | 0, gr = 34;
    const h = (i) => { const c = i % COLS, r = (i / COLS) | 0; return Math.hypot(c - gx, r - gr) * 0.9; };
    const g = new Float32Array(N).fill(Infinity);
    const closed = new Uint8Array(N);
    const heap = new Heap();
    g[start] = 0; heap.push(h(start), start);
    while (heap.size) {
      const i = heap.pop();
      if (closed[i]) continue;
      closed[i] = 1;
      if (this.goal[i]) return true;
      this._neighbors(i, (n, w) => {
        if (closed[n] || n === blockedExtra || obstacleCost[n] > 0) return;
        const ng = g[i] + w;
        if (ng < g[n]) { g[n] = ng; heap.push(ng + h(n), n); }
      });
    }
    return false;
  }

  /** Можно ли поставить препятствие в клетку i (путь от всех ворот сохранится) */
  canBlock(i) {
    if (!this.walk[i] || this.goal[i] || this.obstacleCost[i] > 0) return false;
    const r = (i / COLS) | 0;
    if (r <= 0) return false;
    for (const gate of this.L.gates) {
      if (gate.cell === i) return false;
      if (!this._astar(gate.cell, i)) return false;
    }
    return true;
  }

  cellCenter(i) { return cellToWorld(i % COLS, (i / COLS) | 0); }
}

export { N as CELL_COUNT, CELL };
