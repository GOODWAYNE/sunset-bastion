// Живой мир: стаи птиц днём, светлячки ночью у леса и реки
import * as THREE from 'three/webgpu';
import { uniform, positionGeometry, instanceIndex, hash, sin, float, vec3, mix, abs } from 'three/tsl';
import { U } from '../core/materials.js';
import { riverZ } from '../map/layout.js';
import { terrainHeight } from '../map/terrain.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();

export class Life {
  constructor(scene, layout) {
    this.scene = scene;
    this.uTime = uniform(0);

    // ---- птицы: V-силуэт, крылья машут в шейдере ----
    const g = new THREE.BufferGeometry();
    // центр тела и два крыла (кончики имеют x=±1 — по ним считаем взмах)
    const v = [0, 0, 0.35, -1, 0, -0.15, 0, 0, -0.2, 0, 0, 0.35, 0, 0, -0.2, 1, 0, -0.15];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    const bm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const flap = sin(this.uTime.mul(11).add(hash(instanceIndex).mul(40)));
    bm.positionNode = positionGeometry.add(vec3(0, abs(positionGeometry.x).mul(flap).mul(0.55), 0));
    bm.colorNode = mix(vec3(0.16, 0.12, 0.1), vec3(0.05, 0.06, 0.1), U.night);
    this.birdCount = 42;
    this.birds = new THREE.InstancedMesh(g, bm, this.birdCount);
    this.birds.frustumCulled = false;
    this.flocks = [];
    for (let f = 0; f < 6; f++) {
      const n = 7;
      const flock = { cx: (Math.random() - 0.5) * 160, cz: (Math.random() - 0.5) * 140, r: 30 + Math.random() * 40, a: Math.random() * 6.28,
        w: (0.08 + Math.random() * 0.06) * (Math.random() < 0.5 ? -1 : 1), y: 26 + Math.random() * 14, members: [] };
      for (let i = 0; i < n; i++) flock.members.push({ ox: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.6, oz: -Math.ceil(i / 2) * 1.4, oy: Math.random() });
      this.flocks.push(flock);
    }
    scene.add(this.birds);

    // ---- светлячки ----
    this.ffCount = 260;
    const fg = new THREE.IcosahedronGeometry(0.09, 0);
    const fm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const blink = sin(this.uTime.mul(2.2).add(hash(instanceIndex).mul(30))).mul(0.5).add(0.5);
    fm.colorNode = vec3(1.0, 1.35, 0.35).mul(3.2);
    fm.opacityNode = blink.mul(U.night).mul(float(0.95));
    this.ff = new THREE.InstancedMesh(fg, fm, this.ffCount);
    this.ff.frustumCulled = false;
    this.ffData = [];
    let tries = 0;
    while (this.ffData.length < this.ffCount && tries++ < 20000) {
      const x = (Math.random() - 0.5) * 130, z = (Math.random() - 0.5) * 120;
      const nearRiver = Math.abs(z - riverZ(x)) < 6;
      const { sd } = layout.roadSD(x, z);
      if (sd < 3 || (!nearRiver && Math.random() < 0.55)) continue;
      if (Math.abs(x) < 15 && z > 28) continue;
      this.ffData.push({ x, z, y: terrainHeight(layout, x, z) + 0.6 + Math.random() * 1.8, p: Math.random() * 100, s: 0.4 + Math.random() * 0.6 });
    }
    this.ff.count = this.ffData.length;
    scene.add(this.ff);
    this.t = 0;
  }

  update(dt) {
    this.t += dt;
    this.uTime.value = this.t;
    const night = U.night.value;

    // птицы: днём кружат стаями, ночью улетают выше и почти исчезают
    let k = 0;
    for (const f of this.flocks) {
      f.a += f.w * dt;
      const cx = f.cx + Math.cos(f.a) * f.r, cz = f.cz + Math.sin(f.a) * f.r;
      const heading = Math.atan2(-Math.sin(f.a) * f.w, Math.cos(f.a) * f.w);
      const y = f.y + night * 60;
      for (const m of f.members) {
        const c = Math.cos(heading), s = Math.sin(heading);
        _p.set(cx + m.ox * c + m.oz * s, y + Math.sin(this.t * 0.7 + m.oy * 6) * 0.6, cz - m.ox * s + m.oz * c);
        _q.setFromEuler(_e.set(0, heading, Math.sin(this.t + m.oy) * 0.15));
        _m.compose(_p, _q, _s.setScalar(0.9 * (1 - night * 0.6)));
        this.birds.setMatrixAt(k++, _m);
      }
    }
    this.birds.count = k;
    this.birds.instanceMatrix.needsUpdate = true;

    // светлячки — только если ночь
    this.ff.visible = night > 0.02;
    if (this.ff.visible) {
      this.ffData.forEach((d, i) => {
        const t = this.t * d.s + d.p;
        _p.set(d.x + Math.sin(t * 0.9) * 1.4, d.y + Math.sin(t * 1.7) * 0.5, d.z + Math.cos(t * 0.7) * 1.4);
        _m.makeTranslation(_p.x, _p.y, _p.z);
        this.ff.setMatrixAt(i, _m);
      });
      this.ff.instanceMatrix.needsUpdate = true;
    }
  }
}
