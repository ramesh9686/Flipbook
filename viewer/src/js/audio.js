/**
 * Synthesized soft paper-flip sound via Web Audio API.
 * Zero external audio files required; works offline.
 * Disabled by default on mobile/touch viewports per product spec.
 */
export class FlipAudio {
  constructor() {
    const isMobile =
      window.matchMedia("(max-width: 767px)").matches ||
      window.matchMedia("(pointer: coarse)").matches;
    this.enabled = !isMobile;
    this.ctx = null;
    this.noiseBuffer = null;

    try {
      const saved = localStorage.getItem("flipbook-sound");
      if (saved === "on") this.enabled = true;
      if (saved === "off") this.enabled = false;
    } catch {
      // Ignore storage restrictions
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem("flipbook-sound", this.enabled ? "on" : "off");
    } catch {
      // Ignore storage restrictions
    }
    if (this.enabled) {
      this._ensureContext();
      this.play(0.65);
    }
    return this.enabled;
  }

  _ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.28);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Gentle pink-ish shaped noise for natural paper swoosh
        const white = Math.random() * 2 - 1;
        data[i] = i > 0 ? data[i - 1] * 0.45 + white * 0.55 : white;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  play(gainScale = 1) {
    if (!this.enabled) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(2400, now + 0.09);
      filter.frequency.exponentialRampToValueAtTime(850, now + 0.24);
      filter.Q.setValueAtTime(1.15, now);

      const gain = ctx.createGain();
      const peak = 0.085 * gainScale;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now);
      source.stop(now + 0.27);
    } catch {
      // Never break navigation if Web Audio is blocked
    }
  }
}
