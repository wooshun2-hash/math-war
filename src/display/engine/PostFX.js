// Post-processing pipeline (Bloom, Vignette, SMAA, ACES Filmic Tone Mapping)
// + adaptive quality preset manager (high / medium / low)
import * as THREE from 'three';
import {
  EffectComposer,
  RenderPass,
  EffectPass,
  BloomEffect,
  VignetteEffect,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';

export const QUALITY_PRESETS = {
  high: { pixelRatioCap: 1.0, postfx: false, bloom: false, smaa: false, shadow: 'medium' },
  medium: { pixelRatioCap: 0.9, postfx: false, bloom: false, smaa: false, shadow: 'low' },
  low: { pixelRatioCap: 0.75, postfx: false, bloom: false, smaa: false, shadow: 'low' },
};

export class PostFX {
  constructor(renderer, scene, camera, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    this.composer = null;
    this._rebuild();
  }

  _rebuild() {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.high;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));

    if (!preset.postfx) return;

    this.composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const effects = [];
    if (preset.bloom) {
      effects.push(
        new BloomEffect({
          intensity: 0.45,
          luminanceThreshold: 0.84,
          luminanceSmoothing: 0.3,
          mipmapBlur: true,
        })
      );
    }
    effects.push(
      new VignetteEffect({
        eskil: false,
        offset: 0.24,
        darkness: 0.38,
      })
    );
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));

    this.composer.addPass(new EffectPass(this.camera, ...effects));
  }

  setQuality(quality) {
    if (this.quality === quality || !QUALITY_PRESETS[quality]) return;
    this.quality = quality;
    this._rebuild();
  }

  setSize(w, h) {
    if (this.composer) this.composer.setSize(w, h);
  }

  render(dt) {
    if (this.composer) {
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
