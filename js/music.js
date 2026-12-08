/* =====================================================================
 * 程序化配乐（WebAudio，纯离线，不加载任何音频文件）
 * - 每关一首循环曲 + 菜单 / 机库补给站 / 首领战 / 胜利 / 失败 主题
 * - 风格：管弦感合成器铺底 + 推进鼓组 + 低音 + 琶音 + 主旋律
 * - 小节级调度（提前 0.35 秒排程），曲目间平滑交叉淡入淡出
 * - 全部经过低通滤波 + 压缩器，避免刺耳；音乐与音效音量独立
 * ===================================================================== */

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixo: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  hmin: [0, 2, 3, 5, 7, 8, 11],
  phrydom: [0, 1, 4, 5, 7, 8, 10]
};

/* 曲目表：root = 主音 MIDI，prog = 和弦级数（0 起），drums/bass/arp/pad/lead = 编配风格 */
export const TRACKS = {
  menu:     { name: "苍穹序曲", bpm: 84, root: 50, scale: "minor", prog: [0, 5, 2, 6], drums: "epic", bass: "long", arp: "updown8", pad: "saw", lead: "horn", seed: 11, bright: 0.8 },
  hangar:   { name: "机库整备", bpm: 96, root: 53, scale: "major", prog: [0, 3, 4, 0, 5, 3, 1, 4], drums: "sparse", bass: "pulse", arp: "bell8", pad: "warm", lead: "pluck", seed: 12, bright: 0.9 },
  l1:       { name: "破晓远征", bpm: 120, root: 50, scale: "major", prog: [0, 4, 5, 3], drums: "drive", bass: "eighths", arp: "up16", pad: "saw", lead: "horn", seed: 21, bright: 1 },
  l2:       { name: "碧波航线", bpm: 124, root: 57, scale: "mixo", prog: [0, 6, 3, 0], drums: "drive", bass: "gallop", arp: "updown8", pad: "warm", lead: "flute", seed: 22, bright: 1 },
  l3:       { name: "雷暴都市", bpm: 132, root: 49, scale: "minor", prog: [0, 5, 6, 4], drums: "intense", bass: "eighths", arp: "up16", pad: "saw", lead: "horn", seed: 23, bright: 0.85 },
  l4:       { name: "流沙峡谷", bpm: 112, root: 50, scale: "phrydom", prog: [0, 1, 0, 6], drums: "tribal", bass: "pulse", arp: "updown8", pad: "warm", lead: "flute", seed: 24, bright: 0.9 },
  l5:       { name: "冰原寂光", bpm: 104, root: 47, scale: "minor", prog: [0, 5, 3, 4], drums: "sparse", bass: "long", arp: "bell8", pad: "choir", lead: "flute", seed: 25, bright: 1.1 },
  l6:       { name: "焦土炼狱", bpm: 140, root: 52, scale: "phrygian", prog: [0, 1, 5, 6], drums: "intense", bass: "gallop", arp: "up16", pad: "saw", lead: "horn", seed: 26, bright: 0.75 },
  l7:       { name: "密林古迹", bpm: 118, root: 55, scale: "dorian", prog: [0, 3, 0, 6], drums: "tribal", bass: "eighths", arp: "bell8", pad: "warm", lead: "pluck", seed: 27, bright: 0.95 },
  l8:       { name: "天穹之缘", bpm: 110, root: 53, scale: "lydian", prog: [0, 1, 4, 5], drums: "drive", bass: "long", arp: "updown8", pad: "choir", lead: "flute", seed: 28, bright: 1.1 },
  l9:       { name: "星环远征", bpm: 100, root: 45, scale: "minor", prog: [0, 6, 5, 6], drums: "sparse", bass: "pulse", arp: "up16", pad: "choir", lead: "horn", seed: 29, bright: 1 },
  l10:      { name: "终焉母舰", bpm: 138, root: 48, scale: "hmin", prog: [0, 5, 3, 4], drums: "intense", bass: "eighths", arp: "up16", pad: "saw", lead: "horn", seed: 30, bright: 0.85 },
  l11:      { name: "异次元裂隙", bpm: 146, root: 46, scale: "hmin", prog: [0, 1, 5, 4], drums: "intense", bass: "gallop", arp: "updown8", pad: "choir", lead: "horn", seed: 31, bright: 0.8 },
  boss:     { name: "首领决战", bpm: 152, root: 50, scale: "hmin", prog: [0, 0, 5, 4], drums: "boss", bass: "gallop", arp: "up16", pad: "saw", lead: "horn", seed: 40, bright: 0.85 },
  victory:  { name: "凯旋", bpm: 108, root: 48, scale: "major", prog: [0, 3, 4, 0], drums: "epic", bass: "long", arp: "updown8", pad: "saw", lead: "horn", seed: 50, bright: 1, bars: 8 },
  gameover: { name: "折翼", bpm: 70, root: 45, scale: "minor", prog: [0, 5, 3, 4], drums: "none", bass: "long", arp: "bell8", pad: "choir", lead: "flute", seed: 60, bright: 0.8, bars: 8 }
};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* 每首曲子的主旋律动机（按种子生成，8 小节一句，2 小节动机 + 变奏） */
function makeMelody(tr) {
  const r = rng(tr.seed * 977 + 3);
  const motif = [];
  let deg = 4 + Math.floor(r() * 3);
  for (let step = 0; step < 32;) {                         // 2 小节 = 32 个十六分
    const len = [2, 2, 4, 4, 4, 6, 8][Math.floor(r() * 7)];
    const rest = r() < 0.18;
    motif.push({ s: step, len: Math.min(len, 32 - step), deg, rest });
    deg += [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(r() * 8)];
    deg = Math.max(0, Math.min(11, deg));
    step += len;
  }
  const answer = motif.map((n, i) => ({ ...n, deg: Math.max(0, Math.min(11, n.deg + (i % 2 ? -2 : 1))) }));
  return [motif, answer, motif.map((n) => ({ ...n, deg: Math.min(12, n.deg + 2) })), answer.map((n, i) => (i === answer.length - 1 ? { ...n, deg: 0, len: Math.max(n.len, 6) } : n))];
}

function scaleNote(tr, deg, oct = 0) {
  const sc = SCALES[tr.scale] || SCALES.minor;
  const o = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7;
  return tr.root + sc[d] + 12 * (o + oct);
}
function chordNotes(tr, bar) {
  const d = tr.prog[bar % tr.prog.length];
  return [scaleNote(tr, d), scaleNote(tr, d + 2), scaleNote(tr, d + 4)];
}

/* ---------- 合成器（同一套代码用于实时播放和离线渲染检测） ---------- */
class Synth {
  constructor(ctx, out) {
    this.ctx = ctx; this.out = out;
    const n = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  env(g, t, a, peak, dur, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  }
  voice(dest, { type = "sawtooth", f, t, dur, vol = 0.1, a = 0.01, rel = 0.15, cut = 2000, q = 0.7, det = 0, vib = 0, cutEnv = 0 }) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (det) o.detune.setValueAtTime(det, t);
    const flt = c.createBiquadFilter(); flt.type = "lowpass"; flt.Q.value = q;
    flt.frequency.setValueAtTime(cut, t);
    if (cutEnv) { flt.frequency.setValueAtTime(cut * cutEnv, t); flt.frequency.exponentialRampToValueAtTime(cut, t + Math.min(0.4, dur)); }
    const g = c.createGain(); this.env(g, t, a, vol, dur, rel);
    if (vib) { const l = c.createOscillator(); const lg = c.createGain(); l.frequency.value = 5.2; lg.gain.value = vib; l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur + rel + 0.05); }
    o.connect(flt); flt.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + rel + 0.05);
  }
  noiseHit(dest, { t, dur, vol, type = "highpass", f = 7000, q = 0.7 }) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt); flt.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  kick(dest, t, vol = 0.7) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.36);
  }
  snare(dest, t, vol = 0.32) {
    this.noiseHit(dest, { t, dur: 0.17, vol, type: "bandpass", f: 1700, q: 0.6 });
    this.voice(dest, { type: "triangle", f: 185, t, dur: 0.05, vol: vol * 0.5, a: 0.002, rel: 0.06, cut: 1200 });
  }
  hat(dest, t, vol = 0.05, open = false) { this.noiseHit(dest, { t, dur: open ? 0.16 : 0.04, vol, f: 7200 }); }
  tom(dest, t, f = 110, vol = 0.42) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.3);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.45);
  }
  timpani(dest, t, f = 73, vol = 0.45) {
    this.tom(dest, t, f, vol);
    this.noiseHit(dest, { t, dur: 0.5, vol: vol * 0.12, type: "lowpass", f: 300 });
  }
}

/* 排程一小节（bar = 第几小节，sec = 段落：0 前奏 / 1 主段 / 2 高潮），返回小节时长 */
function scheduleBar(sy, dest, tr, bar, t0, melody) {
  const beat = 60 / tr.bpm, s16 = beat / 4, barLen = beat * 4;
  const phase = bar % 16;
  const intro = bar < 4 && !tr.bars;
  const sec = phase < 4 ? 0 : phase < 12 ? 1 : 2;
  const ch = chordNotes(tr, bar);
  const br = tr.bright || 1;
  // 铺底（和弦 pad）：每小节一次，长音
  const padV = tr.pad === "choir" ? 0.035 : 0.03;
  for (let i = 0; i < 3; i++) {
    const f = mtof(ch[i]);
    if (tr.pad === "choir") { sy.voice(dest, { type: "sine", f, t: t0, dur: barLen, vol: padV, a: 0.35, rel: 0.6, cut: 2400, vib: 8 }); sy.voice(dest, { type: "triangle", f: f * 2, t: t0, dur: barLen, vol: padV * 0.35, a: 0.5, rel: 0.6, cut: 2400 }); }
    else if (tr.pad === "warm") { sy.voice(dest, { type: "triangle", f, t: t0, dur: barLen, vol: padV * 1.2, a: 0.25, rel: 0.5, cut: 1800 }); sy.voice(dest, { type: "sawtooth", f, t: t0, dur: barLen, vol: padV * 0.35, a: 0.3, rel: 0.5, cut: 900 * br, det: 7 }); }
    else { sy.voice(dest, { type: "sawtooth", f, t: t0, dur: barLen, vol: padV * 0.6, a: 0.3, rel: 0.5, cut: 1100 * br, det: -8 }); sy.voice(dest, { type: "sawtooth", f, t: t0, dur: barLen, vol: padV * 0.6, a: 0.3, rel: 0.5, cut: 1100 * br, det: 8 }); }
  }
  // 低音
  const bassN = ch[0] - 24;
  const bf = mtof(bassN), bv = 0.13;
  if (tr.bass === "long") sy.voice(dest, { type: "sawtooth", f: bf, t: t0, dur: barLen * 0.95, vol: bv, a: 0.05, rel: 0.2, cut: 380 });
  else if (tr.bass === "pulse") for (let b = 0; b < 4; b++) sy.voice(dest, { type: "sawtooth", f: bf, t: t0 + b * beat, dur: beat * 0.7, vol: bv, a: 0.01, rel: 0.1, cut: 420, cutEnv: 2 });
  else if (tr.bass === "gallop") for (let b = 0; b < 4; b++) for (const k of [0, 2, 3]) sy.voice(dest, { type: "sawtooth", f: k === 3 && b === 3 ? bf * 2 : bf, t: t0 + b * beat + k * s16, dur: s16 * 0.9, vol: bv * 0.9, a: 0.005, rel: 0.06, cut: 480, cutEnv: 2.2 });
  else for (let k = 0; k < 8; k++) sy.voice(dest, { type: "sawtooth", f: k % 4 === 3 ? bf * 2 : bf, t: t0 + k * beat / 2, dur: beat * 0.42, vol: bv * 0.9, a: 0.005, rel: 0.07, cut: 460, cutEnv: 2 });
  // 琶音
  if (!intro || tr.drums === "none" || tr.bars) {
    const arpNotes = [ch[0], ch[1], ch[2], ch[0] + 12, ch[1] + 12, ch[2] + 12];
    const oct = sec === 2 ? 12 : 0;
    if (tr.arp === "up16") for (let k = 0; k < 16; k++) sy.voice(dest, { type: "square", f: mtof(arpNotes[k % 6] + oct), t: t0 + k * s16, dur: s16 * 0.6, vol: 0.018, a: 0.003, rel: 0.08, cut: 1900 * br, cutEnv: 1.6 });
    else if (tr.arp === "updown8") { const seq = [0, 1, 2, 3, 4, 3, 2, 1]; for (let k = 0; k < 8; k++) sy.voice(dest, { type: "triangle", f: mtof(arpNotes[seq[k]] + oct), t: t0 + k * beat / 2, dur: beat * 0.4, vol: 0.04, a: 0.004, rel: 0.12, cut: 2600 }); }
    else if (tr.arp === "bell8") for (let k = 0; k < 8; k++) { const n = arpNotes[(k * 2) % 6] + 12 + oct; sy.voice(dest, { type: "sine", f: mtof(n), t: t0 + k * beat / 2, dur: 0.05, vol: 0.04, a: 0.002, rel: 0.55, cut: 5000 }); sy.voice(dest, { type: "sine", f: mtof(n) * 2.76, t: t0 + k * beat / 2, dur: 0.02, vol: 0.008, a: 0.002, rel: 0.25, cut: 6000 }); }
  }
  // 主旋律（主段 / 结尾曲全段）
  if ((sec === 1 || tr.bars) && melody) {
    const phrase = melody[Math.floor(bar / 2) % 4], half = bar % 2;
    for (const n of phrase) {
      if (n.rest) continue;
      const st = n.s - half * 16;
      if (st < 0 || st >= 16) continue;
      const f = mtof(scaleNote(tr, n.deg, 1));
      const dur = n.len * s16 * 0.92;
      if (tr.lead === "horn") { sy.voice(dest, { type: "sawtooth", f, t: t0 + st * s16, dur, vol: 0.05, a: 0.05, rel: 0.18, cut: 1500 * br, q: 1.2, vib: 6, cutEnv: 1.5 }); sy.voice(dest, { type: "sawtooth", f: f / 2, t: t0 + st * s16, dur, vol: 0.025, a: 0.06, rel: 0.18, cut: 900 }); }
      else if (tr.lead === "flute") sy.voice(dest, { type: "sine", f, t: t0 + st * s16, dur, vol: 0.06, a: 0.06, rel: 0.2, cut: 4000, vib: 12 });
      else sy.voice(dest, { type: "triangle", f, t: t0 + st * s16, dur: Math.min(dur, 0.2), vol: 0.06, a: 0.003, rel: 0.3, cut: 3000 });
    }
  }
  // 鼓组
  const dr = tr.drums;
  if (dr !== "none" && !(intro && dr !== "epic")) {
    const fill = phase === 15 || phase === 7;
    for (let k = 0; k < 16; k++) {
      const t = t0 + k * s16;
      if (dr === "drive") {
        if (k === 0 || k === 8 || (k === 10 && sec === 2)) sy.kick(dest, t, 0.6);
        if (k === 4 || k === 12) sy.snare(dest, t, 0.26);
        if (k % 2 === 0) sy.hat(dest, t, k % 4 === 2 ? 0.04 : 0.025);
      } else if (dr === "intense" || dr === "boss") {
        if (k % 4 === 0 || (dr === "boss" && k === 14) || (k === 6 && sec === 2)) sy.kick(dest, t, 0.6);
        if (k === 4 || k === 12) sy.snare(dest, t, 0.28);
        sy.hat(dest, t, k % 2 ? 0.018 : 0.034);
        if (dr === "boss" && k === 0 && bar % 2 === 0) sy.timpani(dest, t, mtof(tr.root - 24), 0.35);
      } else if (dr === "epic") {
        if (k === 0) { sy.kick(dest, t, 0.5); sy.timpani(dest, t, mtof(ch[0] - 24), 0.4); }
        if (k === 8 && !intro) sy.snare(dest, t, 0.2);
        if (k >= 12 && bar % 4 === 3) sy.timpani(dest, t, mtof(ch[0] - 24), 0.12 + (k - 12) * 0.05);
      } else if (dr === "tribal") {
        if (k === 0 || k === 7 || k === 10) sy.kick(dest, t, 0.5);
        if ([2, 6, 11, 14].includes(k)) sy.tom(dest, t, [160, 120, 140, 100][[2, 6, 11, 14].indexOf(k)], 0.32);
        if (k % 2) sy.hat(dest, t, 0.02);
        if (k === 12 && sec > 0) sy.snare(dest, t, 0.18);
      } else if (dr === "sparse") {
        if (k === 0 || (k === 10 && sec === 2)) sy.kick(dest, t, 0.45);
        if (k === 8) sy.snare(dest, t, 0.14);
        if (k % 4 === 0) sy.hat(dest, t, 0.025);
      }
      if (fill && k >= 12 && dr !== "sparse") sy.tom(dest, t, 180 - (k - 12) * 22, 0.3);
    }
  }
  return barLen;
}

export const Music = {
  ctx: null, bus: null, comp: null, vol: 0.55, muted: false,
  cur: null, curId: null, nextT: 0, bar: 0, timer: null, synth: null, log: [], melodies: {},

  attach(ctx, destination) {
    if (this.ctx) return;
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 12; this.comp.ratio.value = 4; this.comp.attack.value = 0.01; this.comp.release.value = 0.25;
    this.tone = ctx.createBiquadFilter(); this.tone.type = "lowpass"; this.tone.frequency.value = 9000;   // 去掉刺耳的高频
    this.bus = ctx.createGain(); this.bus.gain.value = this.muted ? 0 : this.vol;
    this.tone.connect(this.comp); this.comp.connect(this.bus); this.bus.connect(destination);
    this.synth = new Synth(ctx, this.tone);
    this.timer = setInterval(() => this.pump(), 60);
    if (this.pending) { const p = this.pending; this.pending = null; this.play(p); }
  },
  melody(id) { return this.melodies[id] || (this.melodies[id] = makeMelody(TRACKS[id])); },
  /** 切换曲目：旧曲淡出、新曲在下一拍淡入 */
  play(id, fade = 1.6) {
    if (!TRACKS[id]) return;
    if (!this.ctx) { this.pending = id; return; }
    if (this.curId === id && this.cur) return;
    const c = this.ctx, now = c.currentTime;
    if (this.cur) {
      const g = this.cur.gain;
      g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0.0001, now + fade);
      const old = g; setTimeout(() => { try { old.disconnect(); } catch { /* ignore */ } }, (fade + 2.5) * 1000);
    }
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(1, now + fade * 0.8);
    g.connect(this.tone);
    this.cur = { gain: g, tr: TRACKS[id] };
    this.curId = id; this.bar = 0; this.nextT = now + 0.12;
    this.log.push({ t: +now.toFixed(2), track: id, name: TRACKS[id].name });
    if (this.log.length > 60) this.log.shift();
  },
  stop(fade = 1.2) {
    if (!this.cur || !this.ctx) return;
    const now = this.ctx.currentTime, g = this.cur.gain;
    g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0.0001, now + fade);
    this.cur = null; this.curId = null;
  },
  pump() {
    if (!this.cur || !this.ctx || this.ctx.state !== "running") return;
    const c = this.ctx, tr = this.cur.tr;
    if (this.nextT < c.currentTime) this.nextT = c.currentTime + 0.05;   // 标签页后台后追帧
    while (this.nextT < c.currentTime + 0.35) {
      if (tr.bars && this.bar >= tr.bars) { this.cur.done = true; return; }
      this.nextT += scheduleBar(this.synth, this.cur.gain, tr, this.bar, this.nextT, this.melody(this.curId));
      this.bar++;
    }
  },
  setVolume(v) { this.vol = Math.max(0, Math.min(1, v)); this.apply(); },
  setMuted(m) { this.muted = !!m; this.apply(); },
  duck: false,
  setDuck(d) { if (this.duck !== !!d) { this.duck = !!d; this.apply(); } },
  apply() { if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(this.muted ? 0 : this.vol * (this.duck ? 0.35 : 1), this.ctx.currentTime, 0.08); },
  status() { return { ctx: this.ctx ? this.ctx.state : "none", time: this.ctx ? +this.ctx.currentTime.toFixed(2) : 0, duck: this.duck, track: this.curId, name: this.curId ? TRACKS[this.curId].name : null, bar: this.bar, vol: this.vol, muted: this.muted, log: this.log.slice() }; },

  /** 离线渲染一段曲目，用于自检：返回峰值 / RMS / 削波采样数 */
  async renderOffline(id, seconds = 8, sampleRate = 22050) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const c = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 9000;
    const bus = c.createGain(); bus.gain.value = 0.55;
    lp.connect(comp); comp.connect(bus); bus.connect(c.destination);
    const sy = new Synth(c, lp);
    const tr = TRACKS[id], mel = makeMelody(tr);
    let t = 0.05, bar = 0;
    while (t < seconds && !(tr.bars && bar >= tr.bars)) { t += scheduleBar(sy, lp, tr, bar, t, mel); bar++; }
    const buf = await c.startRendering();
    let peak = 0, sum = 0, clip = 0, n = 0, silentWin = 0;
    const win = Math.round(sampleRate * 0.5); let wsum = 0, wn = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i]); if (a > peak) peak = a; if (a >= 0.99) clip++; sum += d[i] * d[i]; n++;
        if (ch === 0) { wsum += d[i] * d[i]; wn++; if (wn === win) { if (Math.sqrt(wsum / wn) < 0.002) silentWin++; wsum = 0; wn = 0; } }
      }
    }
    return { id, name: tr.name, seconds, bars: bar, peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(4), clipped: clip, silentHalfSeconds: silentWin };
  }
};
