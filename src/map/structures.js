// Ворота врагов и мосты через реку
import * as THREE from 'three/webgpu';
import { Builder } from '../core/geo.js';
import { M, flagMaterial } from '../core/materials.js';
import { terrainHeight } from './terrain.js';

const WOOD = 0x7b4e2c, WOOD_D = 0x5a3820, IRON = 0x4a4a4f;

export function buildStructures(layout, scene) {
  const group = new THREE.Group();
  group.name = 'structures';
  const b = new Builder();
  const flames = new Builder();
  const flagGeo = new THREE.PlaneGeometry(1.2, 2.0, 6, 4);
  flagGeo.translate(0.6, -1.0, 0);
  {
    const c = new THREE.Color(0x5b1d1d), cols = [];
    for (let i = 0; i < flagGeo.attributes.position.count; i++) cols.push(c.r, c.g, c.b);
    flagGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  }
  const flagMat = flagMaterial();
  const torchPoints = [];

  // --- ворота ---
  for (const g of layout.gates) {
    const x = g.x, z = -41.5;
    const y0 = terrainHeight(layout, x, z) * 0.3;
    for (const sx of [-1, 1]) {
      const tx = x + sx * 4.2;
      b.box(1.8, 7, 1.8, { color: WOOD, pos: [tx, y0 + 3.5, z] });
      b.box(2.3, 0.5, 2.3, { color: WOOD_D, pos: [tx, y0 + 7.1, z] });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        b.cone(0.25, 0.9, 4, { color: WOOD_D, pos: [tx + Math.cos(a) * 0.9, y0 + 7.7, z + Math.sin(a) * 0.9] });
      }
      // частокол в стороны
      for (let k = 1; k <= 9; k++) {
        const px = tx + sx * (0.9 + k * 0.75);
        const h = 3.2 + Math.sin(k * 3.7 + x) * 0.5;
        b.cyl(0.32, 0.36, h, 5, { color: k % 2 ? WOOD : WOOD_D, pos: [px, y0 + h / 2, z + Math.sin(k) * 0.2] });
        b.cone(0.32, 0.7, 5, { color: WOOD_D, pos: [px, y0 + h + 0.35, z + Math.sin(k) * 0.2] });
      }
      // факел
      b.box(0.14, 0.7, 0.14, { color: 0x3a2516, pos: [tx - sx * 0.9, y0 + 4.2, z + 1.0], rot: [-0.3, 0, 0] });
      flames.cone(0.2, 0.6, 5, { color: 0xff9a2a, pos: [tx - sx * 0.9, y0 + 4.85, z + 1.15], jitter: 0 });
      torchPoints.push(new THREE.Vector3(tx - sx * 0.9, y0 + 5.1, z + 1.3));
      // знамя
      const f = new THREE.Mesh(flagGeo, flagMat);
      f.position.set(tx + sx * 0.95, y0 + 6.4, z + 0.95);
      f.rotation.y = sx > 0 ? 0 : Math.PI;
      group.add(f);
    }
    // перекладина и решётка
    b.box(10.2, 1.0, 1.2, { color: WOOD_D, pos: [x, y0 + 6.2, z] });
    b.box(10.2, 0.3, 1.3, { color: IRON, pos: [x, y0 + 5.6, z] });
    for (let i = -3; i <= 3; i++) b.box(0.12, 1.4, 0.12, { color: IRON, pos: [x + i * 0.95, y0 + 5.0, z] });
    // черепа-предостережения (стилизованные шары)
    b.ball(0.35, 0, { color: 0xe8e0c8, pos: [x, y0 + 6.95, z - 0.4] });
  }

  // --- мосты ---
  for (const br of layout.bridges) {
    const bb = new Builder();
    const len = 8.2, w = br.width;
    bb.box(w, 0.3, len, { color: WOOD, pos: [0, 0.02, 0] });
    for (let i = -len / 2 + 0.4; i < len / 2; i += 0.8) bb.box(w + 0.1, 0.08, 0.7, { color: i % 1.6 < 0.8 ? WOOD : 0x8b5d36, pos: [0, 0.2, i] });
    for (const sx of [-1, 1]) {
      for (let i = -len / 2; i <= len / 2 + 0.01; i += len / 4) {
        bb.box(0.28, 1.2, 0.28, { color: WOOD_D, pos: [sx * (w / 2 + 0.1), 0.6, i] });
        bb.box(0.4, 1.6, 0.4, { color: WOOD_D, pos: [sx * (w / 2 - 0.4), -0.8, i] });
      }
      bb.box(0.18, 0.18, len, { color: WOOD, pos: [sx * (w / 2 + 0.1), 1.05, 0] });
    }
    b.merge(bb, { pos: [br.x, 0, br.z], rot: [0, br.angle, 0] });
  }

  const built = b.build();
  const mesh = new THREE.Mesh(built.std, M.std);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  group.add(new THREE.Mesh(flames.geometry(), M.flame));
  scene.add(group);
  return { group, torchPoints };
}
