// Монетки: вылетают из врага, крутятся, подпрыгивают и улетают в счётчик монет
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import { Builder } from '../core/geo.js';
import { M } from '../core/materials.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
const MAX_FLYING = 24;

export class CoinFx {
  constructor(game) {
    this.game = game;
    const b = new Builder();
    b.cyl(0.3, 0.3, 0.08, 12, { color: 0xffc83a, rot: [Math.PI / 2, 0, 0], jitter: 0 });
    b.cyl(0.2, 0.2, 0.1, 12, { color: 0xffe07a, rot: [Math.PI / 2, 0, 0], jitter: 0 });
    this.mesh = new THREE.InstancedMesh(b.geometry(), M.std, 300);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    game.scene.add(this.mesh);
    this.list = [];
    this.flying = 0;
    this.layer = document.createElement('div');
    this.layer.className = 'coin-layer';
    document.getElementById('ui').appendChild(this.layer);
  }

  spawn(x, z, amount, y = 1.4) {
    const n = Math.min(4, Math.max(1, Math.round(amount / 8)));
    for (let i = 0; i < n; i++) {
      if (this.list.length >= 300) break;
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2;
      this.list.push({ x, y, z, vx: Math.cos(a) * s, vy: 6 + Math.random() * 3, vz: Math.sin(a) * s, t: 0, rot: Math.random() * 6, bounces: 0 });
    }
    this.game.audio?.play('coinDrop');
  }

  update(dt) {
    const counter = document.querySelector('.hud-coins');
    let w = 0;
    for (const c of this.list) {
      c.t += dt;
      c.rot += dt * 12;
      c.vy -= 22 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (c.y < 0.3) {
        c.y = 0.3;
        c.vy = Math.abs(c.vy) * 0.45;
        c.vx *= 0.5; c.vz *= 0.5;
        c.bounces++;
      }
      if (c.t > 0.8) { this._fly(c, counter); continue; }
      this.list[w++] = c;
    }
    this.list.length = w;
  }

  _fly(c, counter) {
    if (!counter || this.flying >= MAX_FLYING) { this.game.emit('coinArrive'); return; }
    const g = this.game;
    _p.set(c.x, c.y, c.z).project(g.camera);
    if (_p.z > 1) return;
    const sx = (_p.x * 0.5 + 0.5) * g.w, sy = (-_p.y * 0.5 + 0.5) * g.h;
    const r = counter.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'coin-fly';
    this.layer.appendChild(el);
    this.flying++;
    gsap.set(el, { x: sx, y: sy, scale: 0.9 });
    const tx = r.left + r.width / 2 - 12, ty = r.top + r.height / 2;
    gsap.to(el, { x: tx, duration: 0.65, ease: 'power1.in' });
    gsap.to(el, { y: ty, duration: 0.65, ease: 'back.in(1.4)' });
    gsap.to(el, { scale: 0.55, rotate: 360, duration: 0.65, ease: 'none', onComplete: () => {
      el.remove();
      this.flying--;
      g.emit('coinArrive');
    } });
  }

  render() {
    let i = 0;
    for (const c of this.list) {
      _e.set(0, c.rot, 0);
      _m.compose(_p.set(c.x, c.y, c.z), _q.setFromEuler(_e), _s);
      this.mesh.setMatrixAt(i++, _m);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { this.list.length = 0; }
}
