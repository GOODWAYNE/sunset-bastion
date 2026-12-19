// Камера «настольной игры»: перетаскивание с инерцией, мягкие границы, плавный зум, двойной тап — к базе
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import { clamp, lerp } from './noise.js';

const BOUNDS = { minX: -30, maxX: 30, minZ: -40, maxZ: 34 };
const HOME = { x: 0, z: 7, dist: 90 };

export class CameraRig {
  constructor(dom) {
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
    this.dom = dom;
    this.target = new THREE.Vector3(HOME.x, 0, HOME.z);
    this.vel = new THREE.Vector2();
    this.dist = HOME.dist;
    this.distTarget = HOME.dist;
    this.minDist = 26;
    this.maxDist = 120;
    this.shake = 0;
    this.enabled = true;
    this.listeners = { tap: [], hover: [] };
    this.pointers = new Map();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.ray = new THREE.Raycaster();
    this.lastTap = 0;
    this.orbit = null; // режим пролёта для меню
    this._bind();
    this.update(0);
  }

  on(ev, fn) { this.listeners[ev].push(fn); }
  emit(ev, ...a) { for (const f of this.listeners[ev]) f(...a); }

  /** Точка на земле под экранной координатой */
  groundAt(clientX, clientY, out = new THREE.Vector3()) {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(this.ground, out);
  }

  _bind() {
    const el = this.dom;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
      this.vel.set(0, 0);
      this.moved = false;
      if (this.pointers.size === 2) this._pinchStart();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) { this.emit('hover', e.clientX, e.clientY); return; }
      if (!this.enabled) return;
      if (this.pointers.size === 1) {
        if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) this.moved = true;
        if (this.moved) {
          const a = this.groundAt(p.x, p.y), b = this.groundAt(e.clientX, e.clientY);
          if (a && b) {
            const dx = a.x - b.x, dz = a.z - b.z;
            this.target.x += dx; this.target.z += dz;
            const dt = Math.max(1, performance.now() - (p.lt ?? p.t)) / 1000;
            this.vel.set(lerp(this.vel.x, dx / dt, 0.5), lerp(this.vel.y, dz / dt, 0.5));
          }
        }
        this.emit('hover', e.clientX, e.clientY);
      } else if (this.pointers.size === 2) {
        this.moved = true;
        p.x = e.clientX; p.y = e.clientY;
        this._pinchMove();
      }
      p.x = e.clientX; p.y = e.clientY; p.lt = performance.now();
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0 && p.lt && performance.now() - p.lt > 60) this.vel.set(0, 0);
      if (!this.moved && this.pointers.size === 0 && performance.now() - p.t < 450) {
        const now = performance.now();
        if (now - this.lastTap < 320) { this.goHome(); this.lastTap = 0; }
        else {
          this.lastTap = now;
          // «призрачный клик»: после касания браузер шлёт click в ту же точку. Если там уже
          // открылось меню или панель, он нажал бы её кнопку — гасим этот один click
          const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); removeEventListener('click', swallow, true); };
          addEventListener('click', swallow, true);
          setTimeout(() => removeEventListener('click', swallow, true), 450);
          this.emit('tap', e.clientX, e.clientY, e);
        }
      }
      if (this.pointers.size < 2) this.pinch = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.distTarget = clamp(this.distTarget * Math.pow(1.0015, e.deltaY), this.minDist, this.maxDist);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _pinchStart() {
    const [a, b] = [...this.pointers.values()];
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.distTarget, mid: this.groundAt((a.x + b.x) / 2, (a.y + b.y) / 2) };
  }

  _pinchMove() {
    if (!this.pinch) return;
    const [a, b] = [...this.pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    this.distTarget = clamp(this.pinch.dist * (this.pinch.d / Math.max(10, d)), this.minDist, this.maxDist);
    const mid = this.groundAt((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (mid && this.pinch.mid) {
      this.target.x += this.pinch.mid.x - mid.x;
      this.target.z += this.pinch.mid.z - mid.z;
    }
  }

  goHome() {
    gsap.to(this.target, { x: HOME.x, z: HOME.z, duration: 0.9, ease: 'power3.inOut' });
    gsap.to(this, { distTarget: HOME.dist, duration: 0.9, ease: 'power3.inOut' });
    this.vel.set(0, 0);
  }

  focusOn(x, z, dist) {
    gsap.to(this.target, { x, z, duration: 0.8, ease: 'power2.inOut' });
    if (dist) gsap.to(this, { distTarget: dist, duration: 0.8, ease: 'power2.inOut' });
  }

  addShake(v) { this.shake = Math.min(1.5, this.shake + v); }

  resize(w, h) {
    this.camera.aspect = w / h;
    // на узких (портретных) экранах отодвигаемся, чтобы карта влезала по ширине
    this.aspectBoost = w < h ? clamp(h / w, 1, 2.2) * 0.85 : 1;
    this.camera.updateProjectionMatrix();
  }

  /** Включить/выключить пролёт для меню */
  setOrbit(on) {
    if (on) { this.orbit = { t: Math.random() * 6 }; this.enabled = false; return; }
    if (!this.orbit) return;
    this.orbit = null;
    this.enabled = true;
    this.blend = 1;
    this.blendStart = { p: this.camera.position.clone(), q: this.camera.quaternion.clone() };
    this.goHome?.();
  }

  update(dt) {
    const cam = this.camera;
    if (this.orbit) {
      // медленный пролёт над картой для главного меню
      this.orbit.t += dt * 0.05;
      const a = this.orbit.t;
      cam.position.set(Math.sin(a) * 85, 34 + Math.sin(a * 0.7) * 6, Math.cos(a) * 85 - 5);
      cam.lookAt(Math.sin(a + 0.6) * 10, 2, -5 + Math.cos(a * 0.5) * 8);
      return;
    }
    // плавный перелёт из пролёта меню к игровой камере
    const blendFrom = this.blend > 0 ? { p: cam.position.clone(), q: cam.quaternion.clone() } : null;
    const pressed = this.pointers.size > 0;
    if (!pressed && this.enabled) {
      // инерция
      this.target.x += this.vel.x * dt;
      this.target.z += this.vel.y * dt;
      this.vel.multiplyScalar(Math.pow(0.04, dt));
    }
    // мягкие границы: пружиним обратно
    const k = pressed ? 0 : 1 - Math.pow(0.002, dt);
    const cx = clamp(this.target.x, BOUNDS.minX, BOUNDS.maxX), cz = clamp(this.target.z, BOUNDS.minZ, BOUNDS.maxZ);
    this.target.x = lerp(this.target.x, cx, k);
    this.target.z = lerp(this.target.z, cz, k);
    if (pressed) {
      // сопротивление за границей
      const ox = this.target.x - cx, oz = this.target.z - cz;
      this.target.x = cx + ox * 0.6; this.target.z = cz + oz * 0.6;
    }

    this.dist = lerp(this.dist, this.distTarget, 1 - Math.pow(0.0005, dt || 0.016));
    const zoomT = (this.dist - this.minDist) / (this.maxDist - this.minDist);
    const pitch = THREE.MathUtils.degToRad(lerp(38, 52, zoomT));
    const d = this.dist * (this.aspectBoost ?? 1);
    cam.position.set(this.target.x, Math.sin(pitch) * d, this.target.z + Math.cos(pitch) * d);
    cam.lookAt(this.target.x, 0, this.target.z);
    if (blendFrom) {
      this.blend = Math.max(0, this.blend - dt / 1.8);
      const k = this.blend * this.blend * (3 - 2 * this.blend);
      cam.position.lerpVectors(cam.position, this.blendStart.p, k);
      cam.quaternion.slerpQuaternions(cam.quaternion, this.blendStart.q, k);
    }
    if (this.shake > 0) {
      const s = this.shake * 0.6;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
  }
}
