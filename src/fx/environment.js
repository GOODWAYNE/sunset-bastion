// Небо, облака, свет, туман и смена дня/ночи
import * as THREE from 'three/webgpu';
import { uniform, positionLocal, normalize, mix, max, dot, pow, vec3, float, smoothstep, floor, hash, step } from 'three/tsl';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { Builder } from '../core/geo.js';
import { M, U } from '../core/materials.js';
import { lerp } from '../core/noise.js';

const DAY = {
  zenith: new THREE.Color(0x4f8fd6), horizon: new THREE.Color(0xffc48a), fog: new THREE.Color(0xf2c9a0),
  sun: new THREE.Color(0xffd6a3), sunI: 2.6, hemiSky: new THREE.Color(0xbfd8ff), hemiGround: new THREE.Color(0x7a6a4a), hemiI: 1.15,
  sunDir: new THREE.Vector3(-0.55, 0.62, -0.56).normalize(),
};
const NIGHT = {
  zenith: new THREE.Color(0x0b1430), horizon: new THREE.Color(0x2f3f6b), fog: new THREE.Color(0x1d2a48),
  sun: new THREE.Color(0xa9c2ff), sunI: 1.25, hemiSky: new THREE.Color(0x5a72b0), hemiGround: new THREE.Color(0x2a2636), hemiI: 0.95,
  sunDir: new THREE.Vector3(0.45, 0.7, -0.5).normalize(),
};

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.night = 0;
    this.target = 0;

    // небо
    this.uZenith = uniform(DAY.zenith.clone());
    this.uHorizon = uniform(DAY.horizon.clone());
    this.uSunDir = uniform(DAY.sunDir.clone());
    this.uSunCol = uniform(DAY.sun.clone());
    const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
    const d = normalize(positionLocal);
    const t = pow(max(d.y, 0), float(0.55));
    const sunAmt = max(dot(d, this.uSunDir), 0);
    const cell = floor(d.mul(260));
    const h = hash(dot(cell, vec3(1, 157, 113.7)));
    const stars = vec3(1, 0.97, 0.9).mul(step(0.9965, h).mul(h.sub(0.9965).mul(900)).mul(U.night).mul(smoothstep(0.05, 0.3, d.y)));
    skyMat.colorNode = mix(this.uHorizon, this.uZenith, t)
      .add(this.uSunCol.mul(pow(sunAmt, float(400)).mul(6)))
      .add(this.uSunCol.mul(pow(sunAmt, float(8)).mul(0.35)))
      .add(stars);
    skyMat.fog = false;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // облака
    const cb = new Builder();
    [[0, 0, 0, 3], [2.8, -0.3, 0.6, 2.4], [-2.6, -0.4, -0.3, 2.2], [1.2, 0.9, -0.5, 2.0], [-1, 0.8, 0.6, 1.8]].forEach(([x, y, z, r]) =>
      cb.ball(r, 1, { color: 0xffffff, pos: [x, y, z], scale: [1, 0.7, 1], jitter: 0.04 }));
    this.cloudMat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, flatShading: true, emissive: 0x553322 });
    this.cloudMat.fog = false;
    this.clouds = new THREE.InstancedMesh(cb.geometry(), this.cloudMat, 18);
    this.cloudData = [];
    for (let i = 0; i < 18; i++) {
      this.cloudData.push({ x: (Math.random() - 0.5) * 500, y: 70 + Math.random() * 40, z: -150 - Math.random() * 220, s: 2 + Math.random() * 3, v: 1 + Math.random() * 2 });
    }
    this.clouds.frustumCulled = false;
    scene.add(this.clouds);

    // туман
    scene.fog = new THREE.Fog(DAY.fog.clone(), 110, 300);

    // свет
    this.hemi = new THREE.HemisphereLight(DAY.hemiSky.clone(), DAY.hemiGround.clone(), DAY.hemiI);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(DAY.sun.clone(), DAY.sunI);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.setShadowQuality('medium');
    scene.add(this.sun, this.sun.target);

    // факелы (точечные источники) — ярче ночью
    this.torchLights = [];
  }

  addTorchLights(points, max = 8) {
    points.slice(0, max).forEach((p) => {
      const l = new THREE.PointLight(0xff9a40, 0, 14, 1.6);
      l.position.copy(p);
      this.scene.add(l);
      this.torchLights.push(l);
    });
  }

  setShadowQuality(q) {
    const sun = this.sun;
    const sizes = { low: 0, medium: 2048, high: 2048, ultra: 4096 };
    sun.castShadow = q !== 'low';
    if (this.csm) { sun.shadow.shadowNode = null; this.csm.dispose?.(); this.csm = null; }
    if (!sun.castShadow) return;
    sun.shadow.mapSize.set(sizes[q], sizes[q]);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    const cam = sun.shadow.camera;
    cam.left = -62; cam.right = 62; cam.top = 62; cam.bottom = -62; cam.near = 1; cam.far = 260;
    cam.updateProjectionMatrix();
    this.useCSM = (q === 'high' || q === 'ultra');
    if (this.useCSM && this.camera) {
      this.csm = new CSMShadowNode(sun, { cascades: q === 'ultra' ? 4 : 3, maxFar: 220, mode: 'practical', lightMargin: 60 });
      this.csm.fade = true;
      sun.shadow.shadowNode = this.csm;
    }
  }

  setCamera(camera) { this.camera = camera; }

  /** Плавный переход: 0 — день, 1 — ночь */
  setNightTarget(v) { this.target = v; }
  setNightImmediate(v) { this.night = this.target = v; this._apply(); }

  _apply() {
    const n = this.night;
    const lc = (a, b) => a.clone().lerp(b, n);
    this.uZenith.value.copy(lc(DAY.zenith, NIGHT.zenith));
    this.uHorizon.value.copy(lc(DAY.horizon, NIGHT.horizon));
    this.uSunCol.value.copy(lc(DAY.sun, NIGHT.sun));
    const dir = DAY.sunDir.clone().lerp(NIGHT.sunDir, n).normalize();
    this.uSunDir.value.copy(dir);
    this.scene.fog.color.copy(lc(DAY.fog, NIGHT.fog));
    this.hemi.color.copy(lc(DAY.hemiSky, NIGHT.hemiSky));
    this.hemi.groundColor.copy(lc(DAY.hemiGround, NIGHT.hemiGround));
    this.hemi.intensity = lerp(DAY.hemiI, NIGHT.hemiI, n);
    this.sun.color.copy(lc(DAY.sun, NIGHT.sun));
    this.sun.intensity = lerp(DAY.sunI, NIGHT.sunI, n);
    this.sunDir = dir;
    this.cloudMat.emissive.setRGB(0.33 * (1 - n) + 0.02, 0.2 * (1 - n) + 0.03, 0.13 * (1 - n) + 0.06);
    this.cloudMat.color.setScalar(1 - n * 0.75);
    U.night.value = n;
    for (const l of this.torchLights) l.intensity = lerp(0.6, 28, n);
  }

  update(dt, focus) {
    if (Math.abs(this.night - this.target) > 1e-3) {
      this.night += Math.sign(this.target - this.night) * Math.min(Math.abs(this.target - this.night), dt / 6);
    }
    this._apply();
    // солнце следует за областью обзора, чтобы тени были чёткими
    const d = this.sunDir ?? DAY.sunDir;
    this.sun.target.position.set(focus.x, 0, focus.z);
    this.sun.position.set(focus.x + d.x * 120, d.y * 120, focus.z + d.z * 120);
    // облака
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    this.cloudData.forEach((c, i) => {
      c.x += c.v * dt;
      if (c.x > 260) c.x = -260;
      m4.compose(p.set(c.x, c.y, c.z), q, s.set(c.s * 1.6, c.s, c.s));
      this.clouds.setMatrixAt(i, m4);
    });
    this.clouds.instanceMatrix.needsUpdate = true;
    if (this.camera) {
      this.sky.position.copy(this.camera.position);
      // туман начинается за областью обзора, где бы ни была камера
      const camD = this.camera.position.distanceTo(this.sun.target.position);
      this.scene.fog.near = camD + 25;
      this.scene.fog.far = camD + 230;
    }
  }
}
