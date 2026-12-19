// Местность: холмы, трава, дороги с колеями, русло реки, вода
import * as THREE from 'three/webgpu';
import { fbm, smoothstep, lerp } from '../core/noise.js';
import { riverZ, RIVER_HALF, CASTLE } from './layout.js';
import { waterMaterial } from '../core/materials.js';

const PLAY = { x: 36, zMin: -44, zMax: 44 };
const col = (hex) => new THREE.Color(hex);
const C = {
  grassA: col(0x6cae3f), grassB: col(0x9ccc55), grassDark: col(0x4a8636), forest: col(0x3f7a33),
  rock: col(0x8d8778), snow: col(0xe9eef2),
  road: col(0xc79d63), roadLight: col(0xd8b47a), rut: col(0x9a7346), rim: col(0x9c8d56),
  sand: col(0xd7c08a), bed: col(0x4c7b74), court: col(0xb3aa98),
};
const tmp = new THREE.Color();

/** Внешнее расстояние от игровой зоны */
function outsideDist(x, z) {
  return Math.max(Math.abs(x) - PLAY.x, PLAY.zMin - z, z - PLAY.zMax, 0);
}

export function terrainHeight(layout, x, z, sdInfo) {
  const { sd } = sdInfo ?? layout.roadSD(x, z);
  const od = outsideDist(x, z);
  let h = (fbm(x * 0.07 + 3, z * 0.07 - 2) - 0.5) * 1.6 * smoothstep(4.8, 10, sd);
  h += smoothstep(0, 32, od) * (4 + fbm(x * 0.022, z * 0.022 + 7, 5) * 26);
  // площадка замка
  const cz = Math.max(Math.abs(x) - 14, 29 - z, z - 44, 0);
  h *= smoothstep(0, 6, cz) * 0.9 + 0.1 * (cz > 0 ? 1 : 0);
  // русло
  const rd = Math.abs(z - riverZ(x));
  const t = smoothstep(RIVER_HALF - 0.6, RIVER_HALF + 1.7, rd);
  h = lerp(-1.5, h, t);
  return h;
}

export function buildTerrain(layout) {
  const W = 300, D = 300, seg = 240;
  const geo = new THREE.PlaneGeometry(W, D, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -45);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const info = layout.roadSD(x, z);
    const h = terrainHeight(layout, x, z, info);
    pos.setY(i, h);

    const od = outsideDist(x, z);
    const n = fbm(x * 0.13, z * 0.13);
    tmp.copy(C.grassA).lerp(C.grassB, smoothstep(0.35, 0.7, n));
    tmp.lerp(C.grassDark, smoothstep(0.55, 0.8, fbm(x * 0.05 + 9, z * 0.05)) * 0.5);
    tmp.lerp(C.forest, smoothstep(0, 18, od) * 0.75);
    if (h > 12) tmp.lerp(C.rock, smoothstep(12, 20, h));
    if (h > 25) tmp.lerp(C.snow, smoothstep(25, 30, h));

    // берег и дно реки
    const rd = Math.abs(z - riverZ(x));
    if (rd < RIVER_HALF + 2.4) tmp.lerp(C.sand, smoothstep(RIVER_HALF + 2.4, RIVER_HALF + 0.6, rd));
    if (rd < RIVER_HALF) tmp.lerp(C.bed, smoothstep(RIVER_HALF, RIVER_HALF - 0.8, rd));

    // двор замка
    if (Math.abs(x) < 10.5 && z > 32 && z < 39.5) tmp.copy(C.court);

    // дорога с колеями
    const { sd, dc, half } = info;
    if (sd < 1.0 && rd > RIVER_HALF - 0.2) {
      const rutOff = half * 0.42;
      const road = C.road.clone();
      road.lerp(C.roadLight, smoothstep(half * 0.3, 0, Math.abs(dc - 0)) * 0.4);
      if (Math.abs(dc - rutOff) < 0.38) road.lerp(C.rut, 0.75);
      const rimT = smoothstep(-0.6, 0.3, sd) * (1 - smoothstep(0.3, 1.0, sd));
      road.lerp(C.rim, rimT * 0.6);
      tmp.lerp(road, smoothstep(1.0, -0.4, sd));
    }
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/** Чёткие ленты дорог поверх земли: светлая середина, колеи, края */
export function buildRoads(layout) {
  const prof = [-1, -0.86, -0.62, -0.5, -0.4, -0.3, -0.12, 0.12, 0.3, 0.4, 0.5, 0.62, 0.86, 1];
  const shade = (o) => {
    const a = Math.abs(o);
    if (a > 0.9) return 0.8;          // край
    if (a > 0.36 && a < 0.46) return 0.74; // колея
    if (a < 0.2) return 1.08;          // утоптанная середина
    return 1;
  };
  const positions = [], colors = [], index = [];
  const base = new THREE.Color(0xc99d62), c = new THREE.Color();
  let vbase = 0;
  layout.roads.forEach((rd, ri) => {
    const pts = rd.points, n = pts.length;
    // у каждой дороги своя высота, чтобы в местах наложения не было мерцания
    const yLift = 0.03 + (rd.kind === 'trunk' ? 0.05 : rd.kind === 'conn' ? 0 : 0.012 * (ri + 1));
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const nx = -dz, nz = dx;
      const wob = 1 + (fbm(p.x * 0.4, p.z * 0.4) - 0.5) * 0.12;
      for (const o of prof) {
        const x = p.x + nx * o * rd.half * wob, z = p.z + nz * o * rd.half * wob;
        const over = Math.abs(z - riverZ(x)) < RIVER_HALF + 1.2;
        positions.push(x, over ? -2 : yLift, z);
        const k = shade(o) * (0.92 + fbm(x * 0.9, z * 0.9) * 0.16);
        c.copy(base).multiplyScalar(k);
        if (Math.abs(o) > 0.9) c.lerp(new THREE.Color(0x8f9a4e), 0.35);
        colors.push(c.r, c.g, c.b);
      }
      if (i < n - 1) {
        const P = prof.length;
        for (let j = 0; j < P - 1; j++) {
          const v = vbase + i * P + j;
          index.push(v, v + 1, v + P, v + 1, v + P + 1, v + P);
        }
      }
    }
    vbase += n * prof.length;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'roads';
  return mesh;
}

export function buildWater() {
  const N = 260, X0 = -150, X1 = 150, half = RIVER_HALF + 1.6;
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= N; i++) {
    const x = X0 + ((X1 - X0) * i) / N;
    const z = riverZ(x);
    positions.push(x, -0.42, z - half, x, -0.42, z + half);
    uvs.push(i / N, 0, i / N, 1);
    if (i < N) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, waterMaterial());
  mesh.receiveShadow = true;
  mesh.name = 'water';
  return mesh;
}

export { PLAY };
