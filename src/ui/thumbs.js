// 3D-превью для карточек магазина: рендерим модель в маленькую текстуру и превращаем в картинку
import * as THREE from 'three/webgpu';
import { M } from '../core/materials.js';

const SIZE = 128; // кратно 64 — удобно для чтения пикселей в WebGPU

export async function makeThumbs(renderer, items) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff2dd, 0x6b5a40, 1.6));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  const rt = new THREE.RenderTarget(SIZE, SIZE, { samples: 4 });
  const prevClear = new THREE.Color();
  renderer.getClearColor(prevClear);
  const prevAlpha = renderer.getClearAlpha();
  const flip = !renderer.backend.isWebGPUBackend;
  const out = {};

  for (const it of items) {
    const g = new THREE.Group();
    for (const part of it.parts) {
      if (part.std) g.add(new THREE.Mesh(part.std, M.std));
      if (part.glow) g.add(new THREE.Mesh(part.glow, M.glow));
    }
    g.rotation.y = 0.5;
    scene.add(g);
    const box = new THREE.Box3().setFromObject(g);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const d = Math.max(size.x, size.y, size.z) * 2.1;
    cam.position.set(c.x + d * 0.55, c.y + d * 0.45, c.z + d * 0.75);
    cam.lookAt(c);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, SIZE, SIZE);
    out[it.key] = toDataURL(px, flip);
    scene.remove(g);
  }
  renderer.setClearColor(prevClear, prevAlpha);
  rt.dispose();
  return out;
}

function toDataURL(px, flip) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const isFloat = !(px instanceof Uint8Array || px instanceof Uint8ClampedArray);
  const rowLen = px.length / SIZE; // учитываем возможное выравнивание строк
  for (let y = 0; y < SIZE; y++) {
    const sy = flip ? SIZE - 1 - y : y;
    for (let x = 0; x < SIZE; x++) {
      const si = sy * rowLen + x * 4, di = (y * SIZE + x) * 4;
      for (let k = 0; k < 3; k++) {
        let v = isFloat ? px[si + k] : px[si + k] / 255;
        v = v / (1 + v * 0.35);                          // мягкое тонирование
        v = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; // linear → sRGB
        img.data[di + k] = Math.max(0, Math.min(255, v * 255 * 1.08));
      }
      const a = isFloat ? px[si + 3] : px[si + 3] / 255;
      img.data[di + 3] = Math.min(255, a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}
