// Classroom microphone volume meter using Web Audio API (0..100 RMS level only — no audio recorded or transmitted)
import { L } from '../../shared/i18n.js';

export class MicMonitor {
  constructor(onLevel) {
    this.onLevel = onLevel;
    this.active = false;
    this.timer = null;
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.data = null;
    this.level = 0;
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(L('이 브라우저는 마이크 입력을 지원하지 않습니다.', "Mic input isn't supported in this browser."));
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    src.connect(this.analyser);
    this.data = new Uint8Array(this.analyser.fftSize);
    this.active = true;

    this.timer = setInterval(() => {
      if (!this.active || !this.analyser) return;
      this.analyser.getByteTimeDomainData(this.data);
      let sumSq = 0;
      for (let i = 0; i < this.data.length; i++) {
        const v = (this.data[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.data.length);
      // Map typical classroom speech/noise RMS (0.005..0.35) to 0..100
      this.level = Math.max(0, Math.min(100, Math.round(rms * 280)));
      this.onLevel(this.level);
    }, 1000);
  }

  stop() {
    this.active = false;
    if (this.timer) clearInterval(this.timer);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.ctx) this.ctx.close().catch(() => {});
  }
}
