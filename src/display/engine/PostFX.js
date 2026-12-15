// Lightweight adaptive quality preset manager (high / medium / low)
// Direct WebGLRenderer pass (avoids heavy multi-pass postprocessing bundle overhead on classroom iGPUs)

export const QUALITY_PRESETS = {
  high: { pixelRatioCap: 1.2, fpsCap: 60 },
  medium: { pixelRatioCap: 0.92, fpsCap: 60 },
  low: { pixelRatioCap: 0.72, fpsCap: 30 },
};

export class PostFX {
  constructor(renderer, scene, camera, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    this._applyPreset();
  }

  _applyPreset() {
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.high;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));
  }

  setQuality(quality) {
    if (this.quality === quality || !QUALITY_PRESETS[quality]) return;
    this.quality = quality;
    this._applyPreset();
  }

  setSize() {
    // Direct renderer resize is handled in BattleScene.resize()
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
