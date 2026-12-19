// Общие материалы и шейдеры (TSL работает и в WebGPU, и в WebGL2)
import * as THREE from 'three/webgpu';
import {
  uniform, vertexColor, positionLocal, time, sin, cos, vec3, hash, instanceIndex, mix, float,
  uv, smoothstep, abs, color, positionWorld, positionGeometry,
} from 'three/tsl';

export const U = {
  wind: uniform(1),          // сила ветра
  night: uniform(0),         // 0 — день, 1 — ночь (свечение окон, факелов)
  glow: uniform(2.4),        // яркость магии/огня (для bloom)
};

export const M = {};

export function initMaterials() {
  // Основной «мультяшный» материал: цвет из вершин, мягкий свет, плоские грани
  M.std = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true });
  M.stdSmooth = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });

  // Свечение (магия, огонь) — ярче 1.0, чтобы его подхватил bloom
  M.glow = new THREE.MeshBasicNodeMaterial();
  M.glow.colorNode = vertexColor().mul(U.glow);

  // Ночное свечение: окна и факелы тлеют днём и ярко горят ночью
  M.nightGlow = new THREE.MeshBasicNodeMaterial();
  M.nightGlow.colorNode = vertexColor().mul(mix(float(0.35), float(3.2), U.night));

  // Пламя факела: мерцание
  M.flame = new THREE.MeshBasicNodeMaterial();
  const flick = sin(time.mul(17).add(positionWorld.x.mul(3))).mul(0.15).add(sin(time.mul(23).add(positionWorld.z.mul(5))).mul(0.1)).add(1);
  M.flame.colorNode = vertexColor().mul(flick).mul(mix(float(1.2), float(3.5), U.night));
  const fl = positionLocal.y.max(0);
  M.flame.positionNode = positionLocal.add(vec3(sin(time.mul(11).add(positionWorld.x)).mul(fl).mul(0.25), 0, cos(time.mul(9).add(positionWorld.z)).mul(fl).mul(0.25)));

  M.dark = new THREE.MeshStandardNodeMaterial({ color: 0x2a2018, roughness: 1, flatShading: true });
}

/** Материал с ветром для инстансов (деревья, трава). amount — амплитуда, зависит от высоты точки */
export function windMaterial(amount = 0.02, opts = {}, tint = null) {
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: !tint, roughness: 0.9, metalness: 0, flatShading: true, ...opts });
  // Свой оттенок каждой копии считаем в шейдере (instanceColor вместе с positionNode даёт артефакты)
  if (tint) m.colorNode = tint(vertexColor(), hash(instanceIndex.add(17)));
  const phase = hash(instanceIndex).mul(6.283);
  // высота точки внутри модели (positionLocal здесь уже сдвинут инстансом на карту)
  const h = positionGeometry.y.max(0);
  const k = h.mul(h).mul(amount).mul(U.wind);
  const gust = sin(time.mul(0.6).add(phase.mul(0.2))).mul(0.4).add(1);
  m.positionNode = positionLocal.add(vec3(
    sin(time.mul(1.7).add(phase)).mul(k).mul(gust),
    0,
    cos(time.mul(1.25).add(phase.mul(1.3))).mul(k).mul(0.6)
  ));
  return m;
}

/** Вода: анимированные блики и лёгкие волны */
export function waterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.12, metalness: 0.05 });
  const u = uv();
  const edge = abs(u.y.sub(0.5)).mul(2);
  const deep = mix(color(0x1d6d9e), color(0x123f6e), U.night.mul(0.7));
  const shallow = mix(color(0x5cc6dc), color(0x2c6f8f), U.night.mul(0.7));
  const base = mix(deep, shallow, edge.pow(1.6));
  const t = time;
  const r1 = sin(u.x.mul(260).add(sin(u.y.mul(9).add(t)).mul(3)).sub(t.mul(2.3)));
  const r2 = sin(u.x.mul(170).sub(u.y.mul(19)).add(t.mul(1.6)));
  const sparkle = smoothstep(0.86, 1.0, r1.mul(r2));
  const foam = smoothstep(0.75, 0.98, edge).mul(sin(u.x.mul(400).add(t.mul(3))).mul(0.5).add(0.5)).mul(0.35);
  m.colorNode = base.add(sparkle.mul(0.75)).add(foam);
  m.opacityNode = mix(float(0.93), float(0.55), edge.pow(5));
  m.positionNode = positionLocal.add(vec3(0, sin(u.x.mul(90).add(t.mul(2))).mul(0.05), 0));
  return m;
}

/** Флаг: колышется, крепление (uv.x=0) неподвижно */
export function flagMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const u = uv();
  const w = sin(u.x.mul(7).sub(time.mul(6)).add(positionWorld.x.mul(0.7))).mul(u.x).mul(0.28).mul(U.wind);
  m.positionNode = positionLocal.add(vec3(0, w.mul(0.3), w));
  return m;
}
