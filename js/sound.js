// Efek suara sintetis. Tidak ada berkas audio: semuanya dibuat dari osilator dan derau,
// jadi ringan dan tetap jalan saat offline. Ini efek suara, bukan musik.
const KEY = 'g24mute';
let ctx = null, out = null, muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch {}

export const isMuted = () => muted;
export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch {}
}

/** Browser baru mengizinkan suara setelah disentuh. Dipanggil dari setiap sentuhan pertama. */
export function unlock() {
  try {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = 0.9;
      out.connect(comp);
      comp.connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume();
  } catch {}
}

export function play(name, opts = {}) {
  if (muted || !ctx || ctx.state === 'closed') return;
  try {
    if (ctx.state !== 'running') ctx.resume();
    SOUNDS[name]?.(ctx, out, ctx.currentTime + 0.02, opts);
  } catch {}
}

/* ---------- Bahan dasar ---------- */
const FLOOR = 0.0001;

function tone(ctx, out, { type = 'sine', f0, f1 = f0, t, dur, peak = 0.25, attack = 0.005, hold = 0 }) {
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

let noise = null;
const noiseOf = (ctx) => {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
};

function burst(ctx, out, { t, dur, f, q = 1, type = 'bandpass', peak = 0.3, f1 = f }) {
  const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noiseOf(ctx);
  src.loop = true;
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t);
  if (f1 !== f) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(FLOOR, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.004, dur / 3));
  g.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
  src.connect(flt);
  flt.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

/* ---------- Daftar suara ---------- */
export const SOUNDS = {
  // Detak jam: tik dan tok bergantian, makin keras saat tinggal 3 detik.
  tick(ctx, out, t, { alt = false, urgent = false } = {}) {
    const peak = urgent ? 1.3 : 0.85;
    burst(ctx, out, { t, dur: 0.035, f: alt ? 1900 : 2600, q: 5, peak });
    tone(ctx, out, { type: 'square', f0: alt ? 900 : 1250, t, dur: 0.045, peak: peak * 0.12 });
  },

  // Ada pemain yang menekan bel. Nadanya berbeda per pemain.
  bell(ctx, out, t, { n = 0 } = {}) {
    const f = [1175, 1319, 1480, 1568, 1760, 1976][n % 6];
    tone(ctx, out, { f0: f, t, dur: 0.8, peak: 0.28 });
    tone(ctx, out, { f0: f * 2.76, t, dur: 0.35, peak: 0.07 });
    tone(ctx, out, { f0: f * 1.5, t: t + 0.13, dur: 0.9, peak: 0.26 });
    tone(ctx, out, { f0: f * 1.5 * 2.76, t: t + 0.13, dur: 0.35, peak: 0.06 });
  },

  // Ketukan tombol angka dan operasi.
  press(ctx, out, t) {
    burst(ctx, out, { t, dur: 0.02, f: 2200, q: 2, peak: 0.3 });
    tone(ctx, out, { f0: 620, f1: 480, t, dur: 0.05, peak: 0.12 });
  },

  // Waktu habis: dengung buzzer.
  timeup(ctx, out, t) {
    for (const f of [110, 116, 220]) {
      const osc = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(FLOOR, t);
      g.gain.exponentialRampToValueAtTime(f === 220 ? 0.12 : 0.22, t + 0.02);
      g.gain.setValueAtTime(f === 220 ? 0.12 : 0.22, t + 0.7);
      g.gain.exponentialRampToValueAtTime(FLOOR, t + 0.95);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 1);
    }
    tone(ctx, out, { f0: 90, f1: 40, t, dur: 0.25, peak: 0.4 });
  },

  // Sesi selesai lebih cepat karena tinggal satu pemain: "ting-tong".
  early(ctx, out, t) {
    tone(ctx, out, { f0: 784, t, dur: 0.55, peak: 0.28 });
    tone(ctx, out, { f0: 784 * 2.76, t, dur: 0.2, peak: 0.06 });
    tone(ctx, out, { f0: 587, t: t + 0.22, dur: 0.8, peak: 0.28 });
    tone(ctx, out, { f0: 587 * 2.76, t: t + 0.22, dur: 0.2, peak: 0.06 });
  },

  // Sesi baru dimulai.
  start(ctx, out, t) {
    burst(ctx, out, { t, dur: 0.3, f: 500, f1: 3500, q: 2, peak: 0.18 });
    tone(ctx, out, { f0: 440, f1: 1100, t, dur: 0.28, peak: 0.12, type: 'triangle' });
    tone(ctx, out, { f0: 1320, t: t + 0.28, dur: 0.5, peak: 0.25 });
    tone(ctx, out, { f0: 1760, t: t + 0.34, dur: 0.5, peak: 0.18 });
  },

  // Penentu tantangan dipilih: gulungan drum lalu "dum".
  decider(ctx, out, t) {
    [0, 0.12, 0.22, 0.3, 0.37, 0.43].forEach((d, i) => {
      burst(ctx, out, { t: t + d, dur: 0.07, f: 1600, q: 0.8, peak: 0.18 + i * 0.03 });
      tone(ctx, out, { f0: 180, f1: 110, t: t + d, dur: 0.07, peak: 0.12 });
    });
    tone(ctx, out, { type: 'sawtooth', f0: 196, t: t + 0.56, dur: 0.6, peak: 0.16 });
    tone(ctx, out, { type: 'sawtooth', f0: 98, t: t + 0.56, dur: 0.6, peak: 0.2 });
    burst(ctx, out, { t: t + 0.56, dur: 0.25, f: 900, q: 0.7, peak: 0.25 });
  },

  // Ada yang ditantang: sapuan naik lalu "tung" pendek, terasa tegang tapi seru.
  ooh(ctx, out, t) {
    tone(ctx, out, { type: 'sawtooth', f0: 180, f1: 760, t, dur: 0.5, peak: 0.07, attack: 0.15 });
    burst(ctx, out, { t, dur: 0.5, f: 1800, f1: 5200, q: 0.8, peak: 0.07 });
    tone(ctx, out, { type: 'triangle', f0: 392, t: t + 0.55, dur: 0.3, peak: 0.2 });
    tone(ctx, out, { type: 'triangle', f0: 523, t: t + 0.62, dur: 0.45, peak: 0.2 });
  },

  // Pop up akhir sesi: "blup" lalu tiga nada marimba naik, ceria.
  popup(ctx, out, t) {
    tone(ctx, out, { f0: 260, f1: 760, t, dur: 0.12, peak: 0.26 });
    [784, 988, 1319].forEach((f, i) => {
      tone(ctx, out, { type: 'triangle', f0: f, t: t + 0.12 + i * 0.09, dur: 0.22, peak: 0.24 });
      tone(ctx, out, { f0: f * 2, t: t + 0.12 + i * 0.09, dur: 0.12, peak: 0.07 });
    });
    tone(ctx, out, { f0: 2093, t: t + 0.42, dur: 0.35, peak: 0.1 });
    burst(ctx, out, { t: t + 0.4, dur: 0.25, f: 7000, q: 1, peak: 0.04 });
  },

  // Dapat poin.
  cheer(ctx, out, t) {
    [523, 659, 784, 1047].forEach((f, i) => {
      tone(ctx, out, { type: 'triangle', f0: f, t: t + i * 0.08, dur: i === 3 ? 0.55 : 0.2, peak: 0.22 });
    });
    burst(ctx, out, { t: t + 0.3, dur: 0.4, f: 5000, q: 1, peak: 0.06 });
  },

  // Jawaban salah (mode solo).
  wrong(ctx, out, t) {
    tone(ctx, out, { type: 'square', f0: 190, t, dur: 0.18, peak: 0.19 });
    tone(ctx, out, { type: 'square', f0: 140, t: t + 0.2, dur: 0.4, peak: 0.19 });
  },

  // Chat masuk.
  pop(ctx, out, t) {
    tone(ctx, out, { f0: 520, f1: 900, t, dur: 0.09, peak: 0.16 });
    tone(ctx, out, { f0: 1040, t: t + 0.06, dur: 0.12, peak: 0.1 });
  },

  // Tepuk tangan di akhir ronde.
  applause(ctx, out, t) {
    const span = 2.4;
    for (let i = 0; i < 110; i++) {
      const at = Math.random() * span, bump = Math.sin(Math.PI * Math.min(1, at / span)) ** 0.7;
      burst(ctx, out, { t: t + at, dur: 0.03 + Math.random() * 0.03, f: 1400 + Math.random() * 3200, q: 1.1, peak: 0.08 + 0.2 * bump * Math.random() });
    }
  },

  // Pemenang.
  fanfare(ctx, out, t) {
    [[392, 0], [523, 0.13], [659, 0.26], [784, 0.4]].forEach(([f, d], i) => {
      const osc = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), len = i === 3 ? 0.8 : 0.16;
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      g.gain.setValueAtTime(FLOOR, t + d);
      g.gain.exponentialRampToValueAtTime(0.22, t + d + 0.02);
      g.gain.setValueAtTime(0.22, t + d + len * 0.6);
      g.gain.exponentialRampToValueAtTime(FLOOR, t + d + len);
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(t + d);
      osc.stop(t + d + len + 0.05);
    });
  },
};
