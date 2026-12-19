// Постобработка: bloom, SSAO (GTAO), тёплая цветокоррекция, виньетка, FXAA/SMAA.
// Набор эффектов зависит от уровня графики.
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, sample, screenUV, renderOutput,
  uniform, vec3, vec4, float, mix, smoothstep, luminance, length,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { U } from '../core/materials.js';

export const QUALITY = {
  low:    { post: false, bloom: false, ao: false, aa: null,   shadows: 'low',    pixelRatio: 1,   grass: 0,    particles: 0.5, torches: false },
  medium: { post: true,  bloom: true,  ao: false, aa: 'fxaa', shadows: 'medium', pixelRatio: 1.5, grass: 0.55, particles: 0.8, torches: true },
  high:   { post: true,  bloom: true,  ao: true,  aa: 'fxaa', shadows: 'high',   pixelRatio: 2,   grass: 1,    particles: 1,   torches: true, aoScale: 0.5 },
  ultra:  { post: true,  bloom: true,  ao: true,  aa: 'smaa', shadows: 'ultra',  pixelRatio: 2,   grass: 1,    particles: 1.2, torches: true, aoScale: 1 },
};

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.pipeline = null;
    this.uVignette = uniform(0.32);
    this.uSat = uniform(1.12);
    this.uContrast = uniform(1.06);
    this.uBloom = uniform(0.55);
  }

  build(q) {
    const cfg = QUALITY[q];
    this.cfg = cfg;
    if (this.pipeline) { this.pipeline.dispose?.(); this.pipeline = null; }
    if (!cfg.post) return;

    const pipeline = new THREE.RenderPipeline(this.renderer);
    const scenePass = pass(this.scene, this.camera);
    if (cfg.ao) scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView) }));
    const color = scenePass.getTextureNode('output');
    let col = color;

    if (cfg.ao) {
      const depth = scenePass.getTextureNode('depth');
      const normalTex = scenePass.getTextureNode('normal');
      const sceneNormal = sample((uv) => unpackRGBToNormal(normalTex.sample(uv)));
      const aoPass = ao(depth, sceneNormal, this.camera);
      aoPass.resolutionScale = cfg.aoScale;
      aoPass.radius.value = 0.6;
      aoPass.thickness.value = 1.2;
      const aoTex = aoPass.getTextureNode().x;
      col = vec4(color.rgb.mul(mix(float(0.35), float(1), aoTex)), color.a);
    }
    if (cfg.bloom) {
      const b = bloom(col, 0.6, 0.4, 1.15);
      this.bloomNode = b;
      col = col.add(b);
    }

    // тон-маппинг + sRGB, дальше — цветокоррекция в «экранных» цветах
    const out = renderOutput(col);
    let c = out.rgb;
    const warm = mix(vec3(1.06, 1.0, 0.9), vec3(0.9, 0.97, 1.1), U.night);
    c = c.mul(warm);
    c = mix(vec3(luminance(c)), c, this.uSat);
    c = c.sub(0.5).mul(this.uContrast).add(0.5);
    const d = length(screenUV.sub(0.5).mul(vec3(1.15, 1, 1).xy));
    const vig = smoothstep(0.85, 0.3, d);
    c = c.mul(mix(float(1).sub(this.uVignette), float(1), vig));
    let final = vec4(c, 1);
    if (cfg.aa === 'fxaa') final = fxaa(final);
    else if (cfg.aa === 'smaa') final = smaa(final);

    pipeline.outputColorTransform = false;
    pipeline.outputNode = final;
    this.pipeline = pipeline;
  }

  render() {
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
