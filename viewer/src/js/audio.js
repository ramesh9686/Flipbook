/**
 * Synthesized Web Audio page-turn sound packs + optional ambient reading soundscapes.
 * Zero external MP3 files required; works completely offline.
 * Disabled by default on mobile/touch viewports per product spec.
 */
const SOUND_PACKS = {
  paper: { freqStart: 1100, freqMid: 2400, freqEnd: 850, q: 1.15, dur: 0.26, gain: 0.085 },
  magazine: { freqStart: 1900, freqMid: 3800, freqEnd: 1400, q: 1.65, dur: 0.19, gain: 0.075 },
  hardcover: { freqStart: 520, freqMid: 980, freqEnd: 310, q: 0.9, dur: 0.32, gain: 0.11 },
};

export class FlipAudio {
  constructor() {
    const isMobile =
      window.matchMedia("(max-width: 767px)").matches ||
      window.matchMedia("(pointer: coarse)").matches;
    this.enabled = !isMobile;
    this.pack = "paper";
    this.ambientMode = "off"; // "off" | "rain" | "wind" | "fireplace"
    this.ctx = null;
    this.noiseBuffer = null;
    this.ambientNode = null;
    this.ambientGain = null;

    try {
      const saved = localStorage.getItem("flipbook-sound");
      if (saved === "on") this.enabled = true;
      if (saved === "off") this.enabled = false;
      const savedPack = localStorage.getItem("flipbook-sound-pack");
      if (savedPack && SOUND_PACKS[savedPack]) this.pack = savedPack;
    } catch {
      // Ignore storage restrictions
    }
  }

  setPack(packId) {
    if (!SOUND_PACKS[packId]) return;
    this.pack = packId;
    try {
      localStorage.setItem("flipbook-sound-pack", packId);
    } catch {
      // Ignore storage limits
    }
    if (this.enabled) this.play(0.75);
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
      const length = Math.floor(sampleRate * 2.0);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        prev = prev * 0.55 + white * 0.45;
        data[i] = prev;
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

    const profile = SOUND_PACKS[this.pack] || SOUND_PACKS.paper;
    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(profile.freqStart, now);
      filter.frequency.exponentialRampToValueAtTime(profile.freqMid, now + profile.dur * 0.34);
      filter.frequency.exponentialRampToValueAtTime(profile.freqEnd, now + profile.dur * 0.92);
      filter.Q.setValueAtTime(profile.q, now);

      const gain = ctx.createGain();
      const peak = profile.gain * gainScale;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + profile.dur);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(now, Math.random() * 1.1, profile.dur + 0.02);
    } catch {
      // Never break navigation if Web Audio is blocked
    }
  }

  setAmbient(mode) {
    this.stopAmbient();
    this.ambientMode = mode || "off";
    if (this.ambientMode === "off") return;

    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      if (this.ambientMode === "rain") {
        filter.type = "lowpass";
        filter.frequency.value = 1350;
        gain.gain.value = 0.045;
      } else if (this.ambientMode === "wind") {
        filter.type = "bandpass";
        filter.frequency.value = 420;
        filter.Q.value = 1.6;
        gain.gain.value = 0.04;
      } else {
        // Warm low fireplace rumble
        filter.type = "lowpass";
        filter.frequency.value = 260;
        gain.gain.value = 0.09;
      }

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.ambientNode = source;
      this.ambientGain = gain;
    } catch {
      // Ignore Web Audio blocks
    }
  }

  stopAmbient() {
    if (this.ambientNode) {
      try {
        this.ambientNode.stop();
        this.ambientNode.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
      this.ambientNode = null;
      this.ambientGain = null;
    }
  }
}
