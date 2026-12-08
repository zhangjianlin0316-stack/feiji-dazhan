const AudioCtx = window.AudioContext || window.webkitAudioContext;

export const SFX = {
  ctx: null,
  master: null,
  enabled: true,
  engine: null,
  vol: 0.8,
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(0.22 * v, this.ctx.currentTime, 0.05); },

  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22 * this.vol;
      this.master.connect(this.ctx.destination);
      if (this.onInit) this.onInit(this.ctx);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },

  tone({ freq = 440, dur = 0.1, type = "square", vol = 0.2, slide = 0, delay = 0, q = 0 }) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    if (q) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = q;
      osc.connect(f); f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },

  noise({ dur = 0.2, vol = 0.15, freq = 800 }) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    const n = 2 * ctx.sampleRate * dur | 0;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t0 = ctx.currentTime;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(); src.stop(t0 + dur + 0.02);
  },

  shoot() { this.tone({ freq: 980, dur: 0.05, type: "square", vol: 0.06, slide: 620 }); },
  laser() { this.tone({ freq: 240, dur: 0.08, type: "sawtooth", vol: 0.05, slide: 180 }); },
  missile() { this.tone({ freq: 220, dur: 0.18, type: "triangle", vol: 0.1, slide: 140 }); },
  tick() { this.tone({ freq: 2100, dur: 0.028, type: "square", vol: 0.035, slide: 1500 }); },
  hit() { this.tone({ freq: 320, dur: 0.06, type: "square", vol: 0.07, slide: 140 }); },
  explode(big = false) {
    this.noise({ dur: big ? 0.55 : 0.22, vol: big ? 0.28 : 0.16, freq: big ? 500 : 900 });
    this.tone({ freq: big ? 90 : 160, dur: big ? 0.5 : 0.18, type: "triangle", vol: 0.16, slide: 40, q: 400 });
  },
  pickup() {
    this.tone({ freq: 520, dur: 0.1, type: "sine", vol: 0.12, slide: 780 });
    this.tone({ freq: 780, dur: 0.12, type: "sine", vol: 0.1, delay: 0.08, slide: 1040 });
  },
  coin() { this.tone({ freq: 880, dur: 0.08, type: "sine", vol: 0.08, slide: 1320 }); },
  bomb() {
    this.noise({ dur: 0.6, vol: 0.3, freq: 400 });
    this.tone({ freq: 70, dur: 0.7, type: "sine", vol: 0.22, slide: 28, q: 200 });
  },
  hurt() {
    this.tone({ freq: 180, dur: 0.3, type: "sawtooth", vol: 0.14, slide: 60 });
    this.noise({ dur: 0.25, vol: 0.12, freq: 600 });
  },
  shield() { this.tone({ freq: 400, dur: 0.2, type: "sine", vol: 0.1, slide: 900 }); },
  boss() {
    this.tone({ freq: 80, dur: 0.6, type: "sawtooth", vol: 0.16, slide: 40, q: 300 });
    this.tone({ freq: 160, dur: 0.8, type: "triangle", vol: 0.1, delay: 0.1 });
  },
  warn() { this.tone({ freq: 440, dur: 0.15, type: "square", vol: 0.1 }); this.tone({ freq: 440, dur: 0.15, type: "square", vol: 0.1, delay: 0.2 }); },
  ui() { this.tone({ freq: 660, dur: 0.05, type: "sine", vol: 0.08 }); },
  shop() { this.tone({ freq: 300, dur: 0.12, type: "triangle", vol: 0.1, slide: 600 }); },
  slowmo() { this.tone({ freq: 200, dur: 0.4, type: "sine", vol: 0.1, slide: 80 }); },
  plasma() { this.tone({ freq: 160, dur: 0.22, type: "sawtooth", vol: 0.07, slide: 520, q: 1800 }); },
  zap() { this.noise({ dur: 0.12, vol: 0.09, freq: 4200 }); this.tone({ freq: 1400, dur: 0.08, type: "square", vol: 0.05, slide: 300 }); },
  blackhole() { this.tone({ freq: 50, dur: 1.4, type: "sawtooth", vol: 0.16, slide: 30, q: 260 }); this.tone({ freq: 900, dur: 1.2, type: "sine", vol: 0.05, slide: 60 }); },
  ult() { this.noise({ dur: 1.2, vol: 0.22, freq: 1200 }); this.tone({ freq: 90, dur: 1.4, type: "sawtooth", vol: 0.18, slide: 220, q: 900 }); },
  star() { [784, 988, 1175, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.12, type: "square", vol: 0.06, delay: i * 0.06 })); },
  revive() { [440, 554, 659, 880].forEach((f, i) => this.tone({ freq: f, dur: 0.2, type: "triangle", vol: 0.1, delay: i * 0.08 })); },
  flame() { this.noise({ dur: 0.16, vol: 0.05, freq: 700 }); },
  reflect() { this.tone({ freq: 1200, dur: 0.06, type: "sine", vol: 0.06, slide: 2200 }); },
  win() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.25, type: "sine", vol: 0.1, delay: i * 0.12 }));
  }
};
