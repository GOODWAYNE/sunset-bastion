// Взаимодействие с картой: режим установки, подсветка клеток, «призрак», радиальное меню, выбор героя
import * as THREE from 'three/webgpu';
import { t } from '../i18n/index.js';
import gsap from 'gsap';
import { UNITS, UNIT_ORDER } from '../config/balance.js';
import { unitModel, UNIT_IMPL } from '../units/models.js';
import { COLS, ROWS, T, worldToCell, cellToWorld } from '../map/layout.js';

export class Interaction {
  constructor(game, thumbs) {
    this.game = game;
    this.thumbs = thumbs;
    this.mode = null;
    this.selected = null;
    this.hoverCell = -1;

    // сетка доступных клеток
    const quad = new THREE.PlaneGeometry(1.8, 1.8);
    quad.rotateX(-Math.PI / 2);
    this.gridMat = new THREE.MeshBasicNodeMaterial({ color: 0x9dff7a, transparent: true, opacity: 0.22, depthWrite: false });
    this.grid = new THREE.InstancedMesh(quad, this.gridMat, COLS * ROWS);
    this.grid.count = 0; this.grid.visible = false; this.grid.renderOrder = 2;
    game.scene.add(this.grid);

    // подсветка клетки под курсором / выбранной клетки
    const frame = new THREE.RingGeometry(1.05, 1.32, 4, 1);
    frame.rotateX(-Math.PI / 2); frame.rotateY(Math.PI / 4);
    this.hiMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.6, 2.2, 1.0), transparent: true, opacity: 0.9, depthWrite: false });
    this.hi = new THREE.Mesh(frame, this.hiMat);
    const fill = new THREE.Mesh(quad, new THREE.MeshBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    this.hiFill = fill;
    this.hi.add(fill);
    this.hi.visible = false; this.hi.renderOrder = 3;
    game.scene.add(this.hi);

    // «призрак» героя
    this.ghostMat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, flatShading: true });
    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    game.scene.add(this.ghost);

    // радиальное меню
    this.radial = document.createElement('div');
    this.radial.className = 'radial hidden';
    document.getElementById('ui').appendChild(this.radial);

    game.rig.on('tap', (x, y) => this.onTap(x, y));
    game.rig.on('hover', (x, y) => this.onHover(x, y));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { this.setMode(null); this.select(null); this.closeRadial(); } });
    window.addEventListener('keydown', (e) => this.onHotkey(e));
  }

  cellAt(clientX, clientY) {
    const p = this.game.rig.groundAt(clientX, clientY);
    if (!p) return null;
    const [c, r] = worldToCell(p.x, p.z);
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null;
    const i = r * COLS + c;
    return { c, r, i, type: this.game.layout.cells[i] };
  }

  // ---------- режим установки ----------
  setMode(m) {
    this.mode = m;
    this.closeRadial();
    if (m) this.select(null);
    this.game.emit('placeMode', m);
    this._buildGrid();
    this._buildGhost();
    if (!m) { this.hi.visible = false; this.game.units.hideRange(); }
  }

  _validCell(i) {
    const m = this.mode;
    if (!m) return false;
    if (m.kind === 'unit') return this.game.units.canPlace(i);
    if (m.kind === 'obstacle') return !!this.game.obstacles?.canPlace(i);
    return false;
  }

  _buildGrid() {
    const m4 = new THREE.Matrix4();
    let n = 0;
    if (this.mode) {
      for (let i = 0; i < COLS * ROWS; i++) {
        if (!this._validCell(i)) continue;
        const [x, z] = cellToWorld(i % COLS, (i / COLS) | 0);
        this.grid.setMatrixAt(n++, m4.makeTranslation(x, 0.1, z));
      }
      this.gridMat.color.set(this.mode.kind === 'obstacle' ? 0xffd27a : 0x9dff7a);
    }
    this.grid.count = n;
    this.grid.instanceMatrix.needsUpdate = true;
    this.grid.visible = n > 0;
  }

  _buildGhost() {
    while (this.ghost.children.length) this.ghost.remove(this.ghost.children[0]);
    this.ghost.visible = false;
    const m = this.mode;
    if (!m) return;
    let parts = [];
    if (m.kind === 'unit') { const md = unitModel(m.key, 1); parts = [md.base, md.top]; }
    else if (m.kind === 'obstacle' && this.game.obstacles) parts = this.game.obstacles.ghostParts(m.key);
    for (const p of parts) {
      if (p.std) this.ghost.add(new THREE.Mesh(p.std, this.ghostMat));
      if (p.glow) this.ghost.add(new THREE.Mesh(p.glow, this.ghostMat));
    }
    if (m.kind === 'unit') this.ghost.children.forEach((c, k) => { if (k > 0) c.scale.setScalar(1.15); });
  }

  onHover(x, y) {
    if (!this.mode) return;
    const cell = this.cellAt(x, y);
    this._showCell(cell);
  }

  _showCell(cell) {
    if (!cell) { this.hi.visible = false; this.ghost.visible = false; this.game.units.hideRange(); return; }
    const [wx, wz] = cellToWorld(cell.c, cell.r);
    const ok = this._validCell(cell.i);
    this.hi.visible = true;
    this.hi.position.set(wx, 0.14, wz);
    this.hiMat.color.setRGB(ok ? 1.4 : 2.6, ok ? 2.4 : 0.5, ok ? 1.0 : 0.4);
    this.hiFill.material.color.set(ok ? 0xc8ffb0 : 0xff5a4a);
    if (this.mode) {
      this.ghost.visible = true;
      this.ghost.position.set(wx, 0, wz);
      this.ghost.rotation.y = this.mode.kind === 'obstacle' && this.game.layout.cells[cell.i] === T.ROAD ? this.game.obstacles._angle(cell.i) : Math.PI;
      if (this.mode.kind === 'unit') this.game.units.showRangeAt(wx, wz, UNITS[this.mode.key].range[0]);
    }
  }

  // ---------- горячие клавиши (ПК) ----------
  // 1–9, 0 — герой из магазина (затем клик по клетке), Q — режим цели, U — улучшить, X — продать.
  // Берём e.code (физическая клавиша), чтобы работало и в русской раскладке.
  onHotkey(e) {
    const game = this.game;
    if (game.state !== 'playing' || game.paused || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target?.closest?.('input, textarea, select')) return;
    const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (m) {
      const idx = m[1] === '0' ? 9 : +m[1] - 1;
      const card = game.shop?.cards.filter((c) => c.kind === 'unit')[idx];
      if (card) { e.preventDefault(); this.closeRadial(); this.select(null); card.el.click(); }
      return;
    }
    const sel = this.selected;
    if (!sel) return;
    const panel = game.unitPanel?.el;
    if (e.code === 'KeyQ' && sel.def && game.units.setTargetMode(sel)) {
      e.preventDefault();
      game.emit('toast', `${t('target.label')}: ${t('target.' + sel.targetMode)}`);
    } else if (e.code === 'KeyU') {
      const b = panel?.querySelector('.btn-up');
      if (b && !b.disabled) { e.preventDefault(); b.click(); } else if (b) game.audio?.play('error');
    } else if (e.code === 'KeyX') {
      const b = panel?.querySelector('.btn-sell');
      if (b) { e.preventDefault(); b.click(); }
    }
  }

  // ---------- тапы ----------
  onTap(x, y) {
    const game = this.game;
    if (game.state !== 'playing') return;
    const radialWasOpen = !this.radial.classList.contains('hidden');
    this.closeRadial();
    const cell = this.cellAt(x, y);

    if (this.mode) {
      if (!cell) return;
      if (this._validCell(cell.i)) {
        const ok = this._placeCurrent(cell.i);
        if (ok) {
          // на ПК с Shift — ставим ещё; иначе выходим из режима
          if (!game.keys?.shift) this.setMode(null);
          else this._buildGrid();
        }
      } else {
        this._showCell(cell);
        game.emit('toast', this.mode.kind === 'obstacle' ? t('toast.blocksPath') : t('toast.cantPlace'));
        game.audio?.play('error');
      }
      return;
    }

    if (!cell) { this.select(null); return; }
    const unit = game.units.at(cell.i);
    if (unit) { this.select(unit); return; }
    const ob = game.obstacles?.at(cell.i);
    if (ob) { this.select(ob); return; }
    this.select(null);
    if (radialWasOpen) return;
    if (cell.type === T.CASTLE) { game.castlePanel?.toggle(); return; }
    if (cell.type === T.BUILD) this.openRadial(cell, x, y, 'unit');
    else if (cell.type === T.ROAD && game.obstacles) this.openRadial(cell, x, y, 'obstacle');
  }

  _placeCurrent(i) {
    const m = this.mode, game = this.game;
    if (m.kind === 'unit') {
      if (game.coins < UNITS[m.key].cost) { game.emit('toast', t('toast.noCoins')); game.audio?.play('error'); return false; }
      return !!game.units.place(m.key, i);
    }
    if (m.kind === 'obstacle') return !!game.obstacles?.place(m.key, i);
    return false;
  }

  // ---------- радиальное меню ----------
  openRadial(cell, x, y, kind) {
    const game = this.game;
    const items = kind === 'unit'
      ? UNIT_ORDER.filter((t) => UNIT_IMPL.has(t)).map((t) => ({ key: t, name: UNITS[t].name, cost: UNITS[t].cost, img: this.thumbs[t] }))
      : game.obstacles.menuItems();
    if (kind === 'obstacle' && !game.obstacles.canPlace(cell.i)) {
      game.emit('toast', t('toast.blocksPath'));
      return;
    }
    this._showCell(cell);
    this.hi.visible = true;
    this.radial.innerHTML = '';
    const n = items.length;
    const R = Math.min(118, 46 + n * 9);
    const cx = Math.min(Math.max(x, R + 40), game.w - R - 40), cy = Math.min(Math.max(y, R + 70), game.h - R - 40);
    this.radial.style.left = `${cx}px`;
    this.radial.style.top = `${cy}px`;
    const center = document.createElement('div');
    center.className = 'radial-center';
    center.textContent = '✕';
    // защита от «призрачного клика»: на телефоне после касания браузер шлёт click в ту же точку,
    // а там уже появилось меню — первые 0.4 с нажатия в меню игнорируем
    const openedAt = performance.now();
    const fresh = () => performance.now() - openedAt < 400;
    center.onclick = (ev) => { ev.stopPropagation(); if (!fresh()) this.closeRadial(); };
    this.radial.appendChild(center);
    items.forEach((it, k) => {
      const a = -Math.PI / 2 + (k / n) * Math.PI * 2;
      const b = document.createElement('button');
      b.className = 'radial-item' + (game.coins < it.cost ? ' locked' : '');
      b.innerHTML = `${it.img ? `<img src="${it.img}" alt="">` : `<span class="radial-icon">${it.icon}</span>`}<span class="radial-cost">${it.cost}</span>`;
      b.title = it.name + (kind === 'unit' && k < 10 ? ` · ${t('key.hint', { k: (k + 1) % 10 })}` : '');
      b.style.setProperty('--x', `${Math.cos(a) * R}px`);
      b.style.setProperty('--y', `${Math.sin(a) * R}px`);
      b.onclick = (ev) => {
        ev.stopPropagation();
        if (fresh()) return;
        if (game.coins < it.cost) { game.emit('toast', t('toast.noCoins')); game.audio?.play('error'); return; }
        this.mode = { kind, key: it.key };
        const ok = this._placeCurrent(cell.i);
        this.mode = null;
        this.closeRadial();
        if (!ok) game.emit('toast', t('toast.cantPlace'));
      };
      this.radial.appendChild(b);
    });
    this.radial.classList.remove('hidden');
    gsap.fromTo(this.radial.querySelectorAll('.radial-item'), { x: 0, y: 0, xPercent: -50, yPercent: -50, scale: 0.2, opacity: 0 },
      { xPercent: -50, yPercent: -50, x: (i, el) => parseFloat(el.style.getPropertyValue('--x')), y: (i, el) => parseFloat(el.style.getPropertyValue('--y')), scale: 1, opacity: 1, duration: 0.3, stagger: 0.02, ease: 'back.out(1.8)' });
    game.audio?.play('click');
  }

  closeRadial() {
    if (this.radial.classList.contains('hidden')) return;
    this.radial.classList.add('hidden');
    if (!this.mode && !this.selected) this.hi.visible = false;
  }

  // ---------- выбор ----------
  select(obj) {
    this.selected = obj;
    const units = this.game.units;
    if (obj && obj.def && UNITS[obj.type]) {
      units.showRange(obj);
      this.hi.visible = true;
      this.hi.position.set(obj.x, 0.14, obj.z);
      this.hiMat.color.setRGB(2.4, 2.0, 0.8);
      this.hiFill.material.color.set(0xffe9a0);
    } else if (obj) {
      units.hideRange();
      this.hi.visible = true;
      this.hi.position.set(obj.x, 0.14, obj.z);
      this.hiMat.color.setRGB(2.4, 2.0, 0.8);
    } else {
      units.hideRange();
      if (!this.mode) this.hi.visible = false;
    }
    this.game.emit('select', obj);
  }

  update() {
    if (this.ghost.visible) this.ghost.position.y = 0.15 + Math.sin(performance.now() / 200) * 0.12;
  }
}
