// Декор: деревья (с LOD), трава, цветы, камни, кусты. Всё на InstancedMesh.
import * as THREE from 'three/webgpu';
import { Builder } from '../core/geo.js';
import { mix, color, step, smoothstep as tslSmooth } from 'three/tsl';
import { mulberry32, smoothstep, fbm } from '../core/noise.js';
import { windMaterial, M } from '../core/materials.js';
import { riverZ, RIVER_HALF } from './layout.js';
import { terrainHeight } from './terrain.js';

function roundTree(detail) {
  const b = new Builder();
  const seg = detail ? 6 : 4;
  b.cyl(0.18, 0.28, 1.6, seg, { color: 0x7a5232, pos: [0, 0.8, 0] });
  b.ball(1.25, detail ? 1 : 0, { color: 0x4f9a36, pos: [0, 2.4, 0] });
  if (detail) {
    b.ball(0.9, 1, { color: 0x5fae3f, pos: [0.65, 2.0, 0.3] });
    b.ball(0.85, 1, { color: 0x67b845, pos: [-0.55, 2.9, -0.2] });
  }
  return b.geometry();
}

function pineTree(detail) {
  const b = new Builder();
  const seg = detail ? 7 : 5;
  b.cyl(0.15, 0.24, 1.2, 5, { color: 0x6b4428, pos: [0, 0.6, 0] });
  b.cone(1.3, 1.9, seg, { color: 0x2f7a46, pos: [0, 1.9, 0] });
  b.cone(1.0, 1.6, seg, { color: 0x388a50, pos: [0, 2.8, 0] });
  if (detail) b.cone(0.65, 1.3, seg, { color: 0x43995a, pos: [0, 3.6, 0] });
  return b.geometry();
}

function grassTuft() {
  const b = new Builder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.cone(0.07, 0.6, 3, { color: 0xffffff, pos: [Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12], rot: [Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3], jitter: 0.15 });
  }
  return b.geometry();
}

function flower() {
  const b = new Builder();
  b.cyl(0.02, 0.02, 0.35, 3, { color: 0x4f8f30, pos: [0, 0.17, 0] });
  b.ball(0.11, 0, { color: 0xffffff, pos: [0, 0.38, 0], jitter: 0 });
  return b.geometry();
}

function rock() {
  const b = new Builder();
  b.ball(0.5, 0, { color: 0xffffff, scale: [1, 0.65, 0.85], pos: [0, 0.18, 0], jitter: 0.12 });
  return b.geometry();
}

function bush() {
  const b = new Builder();
  b.ball(0.6, 0, { color: 0x4d9638, pos: [0, 0.35, 0] });
  b.ball(0.45, 0, { color: 0x5aa83f, pos: [0.4, 0.3, 0.15] });
  b.ball(0.4, 0, { color: 0x58a03c, pos: [-0.35, 0.28, -0.1] });
  return b.geometry();
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

function makeInstanced(geo, mat, list, { shadow = false, colors = null } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  list.forEach((t, i) => {
    _e.set(t.tx ?? 0, t.ry, t.tz ?? 0);
    _m.compose(_p.set(t.x, t.y, t.z), _q.setFromEuler(_e), _s.set(t.sx ?? t.s, t.sy ?? t.s, t.sz ?? t.s));
    mesh.setMatrixAt(i, _m);
    if (colors) mesh.setColorAt(i, _c.set(t.color));
  });
  mesh.count = list.length;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function buildDecor(layout, scene) {
  const rnd = mulberry32(7);
  const group = new THREE.Group();
  group.name = 'decor';

  const okForTree = (x, z) => {
    const { sd } = layout.roadSD(x, z);
    if (sd < 6.5) return false;
    if (Math.abs(z - riverZ(x)) < RIVER_HALF + 2.8) return false;
    if (Math.abs(x) < 16 && z > 27 && z < 46) return false; // замок
    return true;
  };

  // --- деревья ---
  const near = { round: [], pine: [] }, far = { round: [], pine: [] };
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() - 0.5) * 290;
    const z = -45 + (rnd() - 0.5) * 290;
    const inPlay = Math.abs(x) < 36 && z > -44 && z < 44;
    const dens = fbm(x * 0.05 + 11, z * 0.05 - 4);
    const p = inPlay ? smoothstep(0.55, 0.7, dens) * 0.9 : 0.35 + dens * 0.6;
    if (rnd() > p * 0.55) continue;
    if (!okForTree(x, z)) continue;
    const y = terrainHeight(layout, x, z);
    if (y > 24) continue;
    const t = { x, y: y - 0.1, z, ry: rnd() * Math.PI * 2, s: 0.8 + rnd() * 0.7, tx: (rnd() - 0.5) * 0.08, tz: (rnd() - 0.5) * 0.08 };
    const kind = (dens + rnd() * 0.3 > 0.68 || y > 8) ? 'pine' : 'round';
    const d = Math.hypot(x, z - 0);
    (d < 75 ? near : far)[kind].push(t);
    if (near.round.length + near.pine.length + far.round.length + far.pine.length > 2600) break;
  }
  const treeMat = windMaterial(0.012);
  group.add(makeInstanced(roundTree(true), treeMat, near.round, { shadow: true }));
  group.add(makeInstanced(pineTree(true), treeMat, near.pine, { shadow: true }));
  // LOD: дальние деревья — упрощённая геометрия, без теней
  group.add(makeInstanced(roundTree(false), treeMat, far.round));
  group.add(makeInstanced(pineTree(false), treeMat, far.pine));

  // --- трава ---
  const grass = [];
  for (let i = 0; i < 40000 && grass.length < 9000; i++) {
    const x = (rnd() - 0.5) * 100, z = -45 + rnd() * 100;
    const { sd } = layout.roadSD(x, z);
    if (sd < 0.6) continue;
    if (Math.abs(z - riverZ(x)) < RIVER_HALF + 0.8) continue;
    if (Math.abs(x) < 12 && z > 30 && z < 41) continue;
    grass.push({ x, y: terrainHeight(layout, x, z) - 0.05, z, ry: rnd() * 6.28, s: 0.7 + rnd() * 0.8,
      color: new THREE.Color().setHSL(0.24 + rnd() * 0.06, 0.55, 0.42 + rnd() * 0.15).getHex() });
  }
  const grassTint = (vc, h) => vc.mul(mix(color(0x4f9a2e), color(0xa8d860), h));
  const grassMesh = makeInstanced(grassTuft(), windMaterial(0.5, {}, grassTint), grass);
  grassMesh.name = 'grass';
  grassMesh.userData.max = grass.length;
  group.add(grassMesh);

  // --- цветы ---
  const flowers = [];
  const fcols = [0xff6b6b, 0xffd93d, 0xffffff, 0xc77dff, 0xff9f43];
  for (let i = 0; i < 6000 && flowers.length < 900; i++) {
    const x = (rnd() - 0.5) * 100, z = -45 + rnd() * 100;
    if (fbm(x * 0.2, z * 0.2) < 0.55) continue;
    const { sd } = layout.roadSD(x, z);
    if (sd < 1.5 || Math.abs(z - riverZ(x)) < RIVER_HALF + 1) continue;
    if (Math.abs(x) < 12 && z > 30 && z < 41) continue;
    flowers.push({ x, y: terrainHeight(layout, x, z) - 0.03, z, ry: rnd() * 6, s: 0.8 + rnd() * 0.6, color: fcols[(rnd() * fcols.length) | 0] });
  }
  const flowerTint = (vc, h) => {
    const pal = mix(mix(color(0xff5a5a), color(0xffd93d), step(0.3, h)), mix(color(0xffffff), color(0xc77dff), step(0.8, h)), step(0.6, h));
    return mix(vc, vc.mul(pal), tslSmooth(0.8, 0.95, vc.r));
  };
  const flowerMesh = makeInstanced(flower(), windMaterial(1.2, {}, flowerTint), flowers);
  flowerMesh.name = 'flowers';
  group.add(flowerMesh);

  // --- камни вдоль дорог и в холмах ---
  const rocks = [];
  for (const rd of layout.roads) {
    for (let i = 0; i < rd.points.length; i += 3) {
      if (rnd() > 0.45) continue;
      const p = rd.points[i], q = rd.points[Math.min(i + 1, rd.points.length - 1)];
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const side = rnd() < 0.5 ? -1 : 1;
      const off = rd.half + 0.3 + rnd() * 0.6;
      const x = p.x + (-dz / l) * off * side, z = p.z + (dx / l) * off * side;
      if (Math.abs(z - riverZ(x)) < RIVER_HALF + 0.6) continue;
      if (layout.roadSD(x, z).sd < 0.1) continue;
      const g = 0.55 + rnd() * 0.25;
      rocks.push({ x, y: terrainHeight(layout, x, z), z, ry: rnd() * 6, s: 0.35 + rnd() * 0.45, color: new THREE.Color(g, g * 0.98, g * 0.93).getHex() });
    }
  }
  for (let i = 0; i < 2500 && rocks.length < 650; i++) {
    const x = (rnd() - 0.5) * 280, z = -45 + (rnd() - 0.5) * 280;
    if (Math.abs(x) < 38 && z > -46 && z < 46) continue;
    const y = terrainHeight(layout, x, z);
    const g = 0.5 + rnd() * 0.25;
    rocks.push({ x, y, z, ry: rnd() * 6, s: 1 + rnd() * 3.5, tx: rnd() * 0.4, color: new THREE.Color(g, g * 0.97, g * 0.92).getHex() });
  }
  group.add(makeInstanced(rock(), M.std, rocks, { shadow: true, colors: true }));

  // --- кусты на опушках ---
  const bushes = [];
  for (let i = 0; i < 6000 && bushes.length < 380; i++) {
    const x = (rnd() - 0.5) * 120, z = -45 + (rnd() - 0.5) * 120;
    const { sd } = layout.roadSD(x, z);
    if (sd < 5.2 || sd > 16) continue;
    if (Math.abs(z - riverZ(x)) < RIVER_HALF + 1.5) continue;
    if (Math.abs(x) < 15 && z > 28 && z < 46) continue;
    bushes.push({ x, y: terrainHeight(layout, x, z) - 0.05, z, ry: rnd() * 6, s: 0.7 + rnd() * 0.8 });
  }
  group.add(makeInstanced(bush(), windMaterial(0.08), bushes, { shadow: true }));

  scene.add(group);
  return { group, grassMesh, flowerMesh };
}
