// Конструктор процедурных моделей: собираем модель из примитивов,
// красим вершины и склеиваем всё в одну геометрию (1 вызов отрисовки).
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export class Builder {
  constructor() {
    this.std = [];
    this.glow = [];
  }

  /** Добавить геометрию. o: { color, pos, rot, scale, glow, jitter, matrix } */
  add(geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    g.clearGroups();
    const s = o.scale ?? 1;
    _e.set(...(o.rot ?? [0, 0, 0]));
    _m.compose(
      _p.fromArray(o.pos ?? [0, 0, 0]),
      _q.setFromEuler(_e),
      typeof s === 'number' ? _s.set(s, s, s) : _s.fromArray(s)
    );
    g.applyMatrix4(_m);
    if (o.matrix) g.applyMatrix4(o.matrix);

    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.set(o.color ?? 0xffffff);
    const j = o.jitter ?? 0.07;
    for (let i = 0; i < n; i += 3) {
      const k = 1 + (rnd() - 0.5) * 2 * j; // лёгкая разница яркости граней — «рукотворный» вид
      for (let v = 0; v < 3 && i + v < n; v++) {
        col[(i + v) * 3] = _c.r * k;
        col[(i + v) * 3 + 1] = _c.g * k;
        col[(i + v) * 3 + 2] = _c.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (o.glow ? this.glow : this.std).push(g);
    return this;
  }

  box(w, h, d, o) { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  cyl(rt, rb, h, seg, o) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), o); }
  cone(r, h, seg, o) { return this.add(new THREE.ConeGeometry(r, h, seg), o); }
  ball(r, detail, o) { return this.add(new THREE.IcosahedronGeometry(r, detail), o); }
  torus(r, t, rs, ts, o) { return this.add(new THREE.TorusGeometry(r, t, rs, ts), o); }

  /** Слить другой Builder внутрь этого с дополнительным смещением/поворотом */
  merge(other, o = {}) {
    const s = o.scale ?? 1;
    _e.set(...(o.rot ?? [0, 0, 0]));
    _m.compose(_p.fromArray(o.pos ?? [0, 0, 0]), _q.setFromEuler(_e),
      typeof s === 'number' ? _s.set(s, s, s) : _s.fromArray(s));
    for (const g of other.std) this.std.push(g.clone().applyMatrix4(_m));
    for (const g of other.glow) this.glow.push(g.clone().applyMatrix4(_m));
    return this;
  }

  build() {
    return {
      std: this.std.length ? mergeGeometries(this.std) : null,
      glow: this.glow.length ? mergeGeometries(this.glow) : null,
    };
  }

  /** Всё (включая glow) одной геометрией — для инстансов */
  geometry() {
    const all = [...this.std, ...this.glow];
    return all.length ? mergeGeometries(all) : new THREE.BufferGeometry();
  }
}

/** Пустая геометрия-заглушка */
export const emptyGeo = () => new THREE.BufferGeometry();
