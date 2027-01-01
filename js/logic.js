import { AVATAR_IDS, validAvatar } from './avatars.js';
// Aturan game: pemeriksa jawaban, pembuat soal, dan jalannya room (dipegang host).
export const TARGET = 24;
export const CHALLENGE_MS = 20000;
const REJOIN_MS = 45000;
const GRACE_MS = 1000; // toleransi pesan yang masih di jalan saat waktu habis
const OPS = ['+', '-', '*', '/'];
export const SYMBOL = { '+': '+', '-': '−', '*': '×', '/': '÷', '(': '(', ')': ')' };
export const pretty = (expr) => (String(expr).match(/\d+|[-+*/()]/g) || []).map((t) => SYMBOL[t] || t).join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');

/* ---------- Hitung tepat; hasil tiap operasi wajib bilangan bulat (tanpa pecahan/koma) ---------- */
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const frac = (n, d = 1) => {
  if (d === 0) return null;
  const g = gcd(n, d) || 1, s = d < 0 ? -1 : 1;
  return [(s * n) / g, (s * d) / g];
};
function apply(op, a, b) {
  if (!a || !b) return null;
  let v;
  if (op === '+') v = frac(a[0] + b[0]);
  else if (op === '-') v = frac(a[0] - b[0]);
  else if (op === '*') v = frac(a[0] * b[0]);
  else v = b[0] !== 0 && a[0] % b[0] === 0 ? frac(a[0] / b[0]) : null; // bagi harus habis
  return v;
}
const isTarget = (v) => !!v && v[0] === TARGET && v[1] === 1;

/** Hitung ekspresi seperti "8*(4-1)". Mengembalikan {value, used} atau null bila bentuknya salah. */
export function evaluate(expr, allowParens = true) {
  if (typeof expr !== 'string' || expr.length > 40) return null;
  let i = 0, bad = false;
  const used = [];
  const factor = () => {
    const c = expr[i++];
    if (c >= '1' && c <= '9') { used.push(+c); return frac(+c); }
    if (c === '(' && allowParens) {
      const v = sum();
      if (expr[i++] !== ')') bad = true;
      return v;
    }
    bad = true;
    return null;
  };
  const term = () => {
    let v = factor();
    while (!bad && (expr[i] === '*' || expr[i] === '/')) v = apply(expr[i++], v, factor());
    return v;
  };
  function sum() {
    let v = term();
    while (!bad && (expr[i] === '+' || expr[i] === '-')) v = apply(expr[i++], v, term());
    return v;
  }
  const value = sum();
  return bad || i !== expr.length ? null : { value, used };
}

const sameNumbers = (a, b) => [...a].sort().join() === [...b].sort().join();

export function isCorrect(expr, numbers, allowParens) {
  const r = evaluate(expr, allowParens);
  return !!r && sameNumbers(r.used, numbers) && isTarget(r.value);
}

/* ---------- Pencari solusi ---------- */
const PREC = { '+': 1, '-': 1, '*': 2, '/': 2 };
function solveFlat(nums) {
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) for (let d = 0; d < 4; d++) {
    if (new Set([a, b, c, d]).size < 4) continue;
    for (const x of OPS) for (const y of OPS) for (const z of OPS) {
      const e = `${nums[a]}${x}${nums[b]}${y}${nums[c]}${z}${nums[d]}`;
      if (isTarget(evaluate(e, false).value)) return e;
    }
  }
  return null;
}
function solveTree(items) {
  if (items.length === 1) return isTarget(items[0].v) ? items[0].s : null;
  for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
    if (i === j) continue;
    const a = items[i], b = items[j], rest = items.filter((_, k) => k !== i && k !== j);
    for (const op of OPS) {
      const v = apply(op, a.v, b.v);
      if (!v) continue;
      const p = PREC[op];
      const left = a.p < p ? `(${a.s})` : a.s;
      const right = b.p < p || (b.p === p && (op === '-' || op === '/')) ? `(${b.s})` : b.s;
      const found = solveTree([...rest, { v, s: left + op + right, p }]);
      if (found) return found;
    }
  }
  return null;
}
export function solve(numbers, allowParens) {
  const flat = solveFlat(numbers);
  if (flat || !allowParens) return flat;
  return solveTree(numbers.map((n) => ({ v: frac(n), s: String(n), p: 3 })));
}

const pools = {};
/** Semua kombinasi 4 angka (1–9) yang pasti punya jawaban. */
export function puzzlePool(allowParens) {
  const key = allowParens ? 'p' : 'f';
  if (!pools[key]) {
    pools[key] = [];
    for (let a = 1; a <= 9; a++) for (let b = a; b <= 9; b++) for (let c = b; c <= 9; c++) for (let d = c; d <= 9; d++) {
      if (solve([a, b, c, d], allowParens)) pools[key].push([a, b, c, d]);
    }
  }
  return pools[key];
}

/* ---------- Semua cara menuju 24 (alat bantu kartu remi, angka boleh 1-13) ---------- */
const prio = (n) => (n.leaf ? 3 : PREC[n.op]);
function show(n) {
  if (n.leaf) return String(n.n);
  const p = PREC[n.op];
  const side = (c, right) => (prio(c) < p || (right && prio(c) === p && (n.op === '-' || n.op === '/')) ? `(${show(c)})` : show(c));
  return side(n.l, false) + n.op + side(n.r, true);
}
/* Bentuk kanonik: a+b−c, b+a−c, dan a−(c−b) dianggap satu cara; begitu juga untuk × dan ÷. */
function terms(n, sign, out) {
  if (!n.leaf && (n.op === '+' || n.op === '-')) { terms(n.l, sign, out); terms(n.r, n.op === '-' ? -sign : sign, out); }
  else out.push((sign > 0 ? '+' : '-') + shape(n));
  return out;
}
function factors(n, inverse, out) {
  if (!n.leaf && (n.op === '*' || n.op === '/')) { factors(n.l, inverse, out); factors(n.r, n.op === '/' ? !inverse : inverse, out); }
  else out.push((inverse ? '/' : '*') + shape(n));
  return out;
}
function shape(n) {
  if (n.leaf) return String(n.n);
  if (n.op === '+' || n.op === '-') return `[${terms(n, 1, []).sort().join('')}]`;
  return `{${factors(n, false, []).sort().join('')}}`;
}
const isOne = (n) => n.v[0] === 1 && n.v[1] === 1;
function cost(n) {
  if (n.leaf) return 0;
  const trivial = (n.op === '*' || n.op === '/') && (isOne(n.r) || (n.op === '*' && isOne(n.l))) ? 0.5 : 0;
  const parens = (c, right) => (prio(c) < PREC[n.op] || (right && prio(c) === PREC[n.op] && (n.op === '-' || n.op === '/')) ? 1 : 0);
  return trivial + parens(n.l, false) + parens(n.r, true) + cost(n.l) + cost(n.r);
}

/** Buang langkah "× 1" dan "÷ 1" supaya variasi sepele dianggap satu cara. */
function strip(n) {
  if (n.leaf) return n;
  const l = strip(n.l), r = strip(n.r);
  if ((n.op === '*' || n.op === '/') && isOne(n.r)) return l;
  if (n.op === '*' && isOne(n.l)) return r;
  return { ...n, l, r };
}

/** Semua ekspresi berbeda yang bernilai 24, yang paling sederhana lebih dulu. Kosong bila mustahil. */
export function allSolutions(numbers) {
  const found = new Map();
  const walk = (items) => {
    if (items.length === 1) {
      if (isTarget(items[0].v)) { const k = shape(items[0]); if (!found.has(k)) found.set(k, items[0]); }
      return;
    }
    for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) {
      if (i === j) continue;
      const rest = items.filter((_, k) => k !== i && k !== j);
      for (const op of OPS) {
        if ((op === '+' || op === '*') && i > j) continue;
        const v = apply(op, items[i].v, items[j].v);
        if (v) walk([...rest, { op, l: items[i], r: items[j], v }]);
      }
    }
  };
  walk(numbers.map((n) => ({ leaf: true, n, v: frac(n) })));
  const best = new Map(); // satu wakil untuk tiap cara yang pada dasarnya sama
  for (const n of found.values()) {
    const k = shape(strip(n)), cand = { expr: show(n), cost: cost(n) };
    const old = best.get(k);
    if (!old || cand.cost < old.cost || (cand.cost === old.cost && cand.expr.length < old.expr.length)) best.set(k, cand);
  }
  const unique = new Map([...best.values()].map((c) => [c.expr, c]));
  return [...unique.values()]
    .sort((a, b) => a.cost - b.cost || a.expr.length - b.expr.length || (a.expr < b.expr ? -1 : 1));
}

/** Soal acak untuk latihan solo; tidak mengulang soal yang baru saja keluar. */
export function randomPuzzle(allowParens, recent = [], random = Math.random) {
  const pool = puzzlePool(allowParens);
  let i;
  do i = Math.floor(random() * pool.length); while (recent.includes(i) && recent.length < pool.length);
  const numbers = [...pool[i]];
  for (let k = 3; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [numbers[k], numbers[j]] = [numbers[j], numbers[k]];
  }
  return { index: i, numbers };
}

/* ---------- Poin satu sesi ---------- */
export function pointsFor({ knew, challenged, correct }) {
  if (!knew) return -1;            // terlambat menekan bel
  if (!challenged) return 1;       // benar atau salah, selama tidak ditantang
  return correct ? 2 : -2;         // 1 poin + 1 tambahan bila benar, -2 bila salah
}

/* ---------- Ejekan di akhir sesi ---------- */
export const CEMEN = [
  'Huuu, {n} cemen!', '{n} nyerah duluan, huuu!', 'Huuu {n} blank, kasihan!', 'Otak {n} masih loading, huuu!',
  '{n} kebanyakan bengong, cemen!', 'Jawab aja nggak berani, {n} cemen!', 'Huuu {n}, hitung 4 angka aja nyerah!',
];
export const CEMEN_BANYAK = [
  'Huuu {n} gak bisa mikir!', 'Hahaha {n}, segitu aja kemampuan otaknya!', 'Huuu {n} kompak nyerah!',
  'Otak {n} loading bareng, huuu!', '{n} cemen semua, huuu!', 'Hahaha {n} kompak bengong!',
];
export const SOKTAU = [
  'Dasar {n} sok tau!', 'Wkwk {n} sok tau, jawabannya zonk!', '{n} percaya diri tinggi, hitungannya rendah!',
  '{n} pencet bel doang, hitungnya salah!', 'Sok jago {n}, ketahuan salah!', 'Huuu {n}, sok tau banget!',
];
export const CHAT_MAX = 80;

/** "A", "A & B", "A, B & C", atau "A, B, C & 4 lainnya". */
export function joinNames(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} & ${names[2]}`;
  return `${names.slice(0, 3).join(', ')} & ${names.length - 3} lainnya`;
}

/* ---------- Room: sumber kebenaran, hanya berjalan di HP host ---------- */
export const LIMITS = { maxPlayers: [2, 12], sessions: [1, 30], minutes: [1, 10] };
export const DEFAULTS = { maxPlayers: 6, sessions: 5, minutes: 2, parens: false };

const clamp = (v, [lo, hi], fallback) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : fallback);
const cleanName = (n) => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Pemain';

export class Room {
  constructor(data, random = Math.random) {
    this.random = random;
    Object.assign(this, {
      code: '', hostId: '', settings: { ...DEFAULTS }, phase: 'lobby', game: 1, session: 0,
      numbers: [], endsAt: 0, players: [], answers: {}, challenges: [], result: null,
      used: [], removed: [], decider: '', chatAt: {}, chatSeq: 0,
    }, data);
    // Room tersimpan dari versi lama belum punya avatar: bagikan yang masih kosong.
    for (const p of this.players) if (!validAvatar(p.avatar)) p.avatar = this.freeAvatar('', p.id);
  }

  toJSON() { const { random, ...rest } = this; return rest; }
  find(id) { return this.players.find((p) => p.id === id); }
  get round() { return `${this.game}:${this.session}`; }
  playing(p) { return p.from <= this.session; }

  /** Mengembalikan alasan penolakan, atau null bila berhasil masuk. */
  /** Avatar yang diminta dipakai bila valid dan belum diambil pemain lain; kalau tidak, diberi yang masih kosong. */
  freeAvatar(want, except = '') {
    const taken = new Set(this.players.filter((p) => p.id !== except).map((p) => p.avatar));
    return validAvatar(want) && !taken.has(want) ? want : AVATAR_IDS.find((a) => !taken.has(a)) || AVATAR_IDS[0];
  }

  join(id, name, now, avatar) {
    if (typeof id !== 'string' || !id || id.length > 40) return 'invalid';
    if (this.removed.includes(id)) return 'removed';
    const old = this.find(id);
    if (old) { old.online = true; old.seen = now; return null; }
    if (this.players.length >= this.settings.maxPlayers) return 'full';
    let unique = cleanName(name);
    for (let n = 2; this.players.some((p) => p.name === unique); n++) unique = `${cleanName(name).slice(0, 11)} ${n}`;
    const late = this.phase === 'lobby' ? 0 : this.phase === 'play' ? this.session : this.session + 1;
    this.players.push({ id, name: unique, avatar: this.freeAvatar(avatar), score: 0, online: true, seen: now, from: late, knew: false, done: false });
    return null;
  }

  /** Pesan dari pemain. Mengembalikan true bila keadaan room berubah. */
  handle(m, now) {
    const p = m && this.find(m.pid);
    if (!p) return false;
    const wasOffline = !p.online;
    p.seen = now;
    p.online = true;
    if (m.t === 'avatar') {
      if (this.phase !== 'lobby' || !validAvatar(m.avatar)) return wasOffline;
      const next = this.freeAvatar(m.avatar, p.id);
      if (next !== m.avatar) return wasOffline; // sudah dipakai pemain lain
      const changed = p.avatar !== next;
      p.avatar = next;
      return changed || wasOffline;
    }
    if (m.t === 'leave') {
      if (this.phase === 'lobby') this.players = this.players.filter((x) => x !== p);
      else { p.online = false; p.seen = 0; }
      return true;
    }
    if (m.round !== this.round || !this.playing(p)) return wasOffline;
    if (m.t === 'know' && this.phase === 'play' && !p.knew) {
      const shape = evaluate(m.expr, this.settings.parens);
      if (!shape || !sameNumbers(shape.used, this.numbers)) return wasOffline;
      p.knew = true;
      this.answers[p.id] = m.expr;
      this.checkPlay(now); // bila tinggal 1 pemain yang belum menjawab, sesi langsung selesai
      return true;
    }
    // Hanya penentu (dipilih acak) yang boleh menantang, dan hanya satu pemain.
    if (m.t === 'challenge' && this.phase === 'challenge' && p.id === this.decider) {
      const target = this.find(m.target);
      if (!target?.knew || this.challenges.length) return wasOffline;
      this.challenges.push({ by: p.id, target: target.id });
      p.done = true;
      this.reveal();
      return true;
    }
    if (m.t === 'done' && this.phase === 'challenge' && p.id === this.decider && !p.done) {
      p.done = true;
      this.reveal();
      return true;
    }
    return wasOffline;
  }

  /** Pesan chat. Mengembalikan pesan yang boleh disiarkan, atau null bila ditolak. */
  chat(pid, text, now) {
    const p = this.find(pid);
    if (!p) return null;
    p.seen = now;
    p.online = true;
    const clean = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    if (!clean || now - (this.chatAt[pid] || 0) < 400) return null;
    this.chatAt[pid] = now;
    this.chatSeq += 1;
    return { id: `${this.chatSeq}-${pid}`, pid, name: p.name, text: clean, at: now };
  }

  setSettings(patch) {
    if (this.phase !== 'lobby') return;
    const s = { ...this.settings, ...patch };
    this.settings = {
      maxPlayers: Math.max(this.players.length, clamp(s.maxPlayers, LIMITS.maxPlayers, DEFAULTS.maxPlayers)),
      sessions: clamp(s.sessions, LIMITS.sessions, DEFAULTS.sessions),
      minutes: clamp(s.minutes, LIMITS.minutes, DEFAULTS.minutes),
      parens: !!s.parens,
    };
  }

  remove(id) {
    if (this.phase !== 'lobby' || id === this.hostId) return;
    this.players = this.players.filter((p) => p.id !== id);
    this.removed.push(id);
  }

  start(now) {
    if (this.phase !== 'lobby' || this.players.filter((p) => p.online).length < 2) return false;
    this.session = 0;
    this.players.forEach((p) => { p.score = 0; p.from = 0; });
    this.used = [];
    this.startSession(now);
    return true;
  }

  startSession(now) {
    const pool = puzzlePool(this.settings.parens);
    let i;
    do i = Math.floor(this.random() * pool.length); while (this.used.includes(i));
    this.used.push(i);
    this.session += 1;
    this.numbers = [...pool[i]];
    for (let k = 3; k > 0; k--) {
      const j = Math.floor(this.random() * (k + 1));
      [this.numbers[k], this.numbers[j]] = [this.numbers[j], this.numbers[k]];
    }
    this.phase = 'play';
    this.endsAt = now + this.settings.minutes * 60000;
    this.answers = {};
    this.challenges = [];
    this.result = null;
    this.decider = '';
    this.players.forEach((p) => { p.knew = false; p.done = false; });
  }

  next(now) {
    if (this.phase !== 'reveal') return;
    if (this.session >= this.settings.sessions) this.phase = 'final';
    else this.startSession(now);
  }

  again() {
    if (this.phase !== 'final') return;
    this.phase = 'lobby';
    this.game += 1;
    this.session = 0;
    this.result = null;
    this.decider = '';
    this.players = this.players.filter((p) => p.online);
    this.players.forEach((p) => { p.score = 0; p.from = 0; p.knew = false; p.done = false; });
  }

  /** Pemain yang masih dihitung. Yang sinyalnya baru putus masih ditunggu agar sesi tidak berakhir terlalu cepat. */
  active(now) { return this.players.filter((p) => this.playing(p) && (p.online || now - p.seen < REJOIN_MS)); }

  /**
   * Fase bermain berakhir bila: waktu habis, semua sudah menjawab,
   * atau tinggal 1 pemain yang belum menjawab (setelah ada yang menjawab).
   */
  checkPlay(now) {
    if (this.phase !== 'play') return false;
    const active = this.active(now);
    const waiting = active.filter((p) => !p.knew);
    const anyKnew = this.players.some((p) => p.knew);
    const timeUp = now >= this.endsAt + GRACE_MS;
    const lastOne = anyKnew && waiting.length === 1;
    if (!timeUp && !lastOne && !(active.length && !waiting.length)) return false;
    if (anyKnew && waiting.length) this.startChallenge(now, waiting);
    else this.reveal();
    return true;
  }

  /** Satu dari pemain yang belum tahu dipilih acak untuk menentukan siapa yang ditantang. */
  startChallenge(now, waiting) {
    const online = waiting.filter((p) => p.online);
    const pool = online.length ? online : waiting;
    this.decider = pool[Math.floor(this.random() * pool.length)].id;
    this.phase = 'challenge';
    this.endsAt = now + CHALLENGE_MS;
  }

  /** Dipanggil berkala: menandai pemain terputus dan memajukan fase. */
  tick(now) {
    let changed = false;
    for (const p of this.players) {
      if (p.id !== this.hostId && p.online && now - p.seen > 14000) { p.online = false; changed = true; }
    }
    if (this.phase === 'play') {
      if (this.checkPlay(now)) changed = true;
    } else if (this.phase === 'challenge') {
      if (now >= this.endsAt + GRACE_MS || this.challenges.length || this.find(this.decider)?.done) {
        this.reveal();
        changed = true;
      }
    }
    return changed;
  }

  reveal() {
    const rows = this.players.filter((p) => this.playing(p)).map((p) => {
      const expr = p.knew ? this.answers[p.id] : '';
      const correct = p.knew && isCorrect(expr, this.numbers, this.settings.parens);
      const challengers = this.challenges.filter((c) => c.target === p.id).map((c) => c.by);
      const points = pointsFor({ knew: p.knew, challenged: challengers.length > 0, correct });
      p.score += points;
      return { id: p.id, knew: p.knew, expr, correct, challengers, points };
    });
    // Satu pop up saja: pemain yang diejek digabung per jenis ejekan.
    const groups = { cemen: [], soktau: [] };
    for (const r of rows) {
      const p = this.find(r.id);
      if (!r.knew && p.online) groups.cemen.push(p);
      else if (r.knew && r.challengers.length && !r.correct) groups.soktau.push(p);
    }
    // Hanya SATU pop up per sesi. Ada yang ditantang lalu salah: pop up "sok tau" untuknya.
    // Selain itu (ditantang benar, atau tidak ada tantangan): pop up "cemen" untuk yang tidak menekan bel.
    const kind = groups.soktau.length ? 'soktau' : groups.cemen.length ? 'cemen' : null;
    const lines = { cemen: (n) => (n > 1 ? CEMEN_BANYAK : CEMEN), soktau: () => SOKTAU };
    const roasts = !kind ? [] : [(() => {
      const list = lines[kind](groups[kind].length);
      const line = list[Math.floor(this.random() * list.length)];
      return { kind, ids: groups[kind].map((p) => p.id), text: line.replace('{n}', () => joinNames(groups[kind].map((p) => p.name))) };
    })()];
    this.result = { rows, roasts, example: solve(this.numbers, this.settings.parens) };
    this.phase = 'reveal';
    this.endsAt = 0;
  }

  /** Yang disiarkan ke semua pemain. Jawaban tidak ikut sampai sesi diungkap. */
  publicState(now) {
    return {
      code: this.code, hostId: this.hostId, settings: this.settings, phase: this.phase, round: this.round,
      session: this.session, numbers: this.numbers, decider: this.decider,
      remaining: this.endsAt ? Math.max(0, this.endsAt - now) : 0,
      players: this.players.map(({ seen, ...p }) => p),
      challenges: this.challenges,
      result: this.phase === 'reveal' ? this.result : null,
    };
  }
}
