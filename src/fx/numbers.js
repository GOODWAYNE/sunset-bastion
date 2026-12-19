// Всплывающие цифры урона (DOM, пул элементов, проекция из 3D на экран)
import * as THREE from 'three/webgpu';

const _v = new THREE.Vector3();

export class DamageNumbers {
  constructor(parent, camera, max = 70) {
    this.camera = camera;
    this.root = document.createElement('div');
    this.root.className = 'dmg-layer';
    parent.appendChild(this.root);
    this.pool = [];
    this.active = [];
    for (let i = 0; i < max; i++) {
      const el = document.createElement('div');
      el.className = 'dmg';
      el.style.display = 'none';
      this.root.appendChild(el);
      this.pool.push({ el, x: 0, y: 0, z: 0, t: 0, life: 0.9, vx: 0 });
    }
  }

  spawn(x, y, z, value, kind = 'normal') {
    const it = this.pool.pop();
    if (!it) return;
    it.x = x; it.y = y; it.z = z; it.t = 0; it.vx = (Math.random() - 0.5) * 1.2;
    it.life = kind === 'crit' ? 1.2 : 0.85;
    it.el.textContent = kind === 'heal' ? `+${Math.round(value)}` : kind === 'gold' ? `+${Math.round(value)}` : Math.round(value);
    it.el.className = `dmg dmg-${kind}`;
    it.el.style.display = 'block';
    this.active.push(it);
  }

  update(dt, w, h) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const it = this.active[i];
      it.t += dt;
      if (it.t >= it.life) {
        it.el.style.display = 'none';
        this.active.splice(i, 1);
        this.pool.push(it);
        continue;
      }
      _v.set(it.x + it.vx * it.t, it.y + it.t * 1.6, it.z).project(this.camera);
      if (_v.z > 1) { it.el.style.opacity = 0; continue; }
      const sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h;
      const k = it.t / it.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
      it.el.style.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      it.el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(${pop})`;
    }
  }
}
