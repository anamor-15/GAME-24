// Jalankan: node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { AVATARS, validAvatar } from '../js/avatars.js';
import { Room, isCorrect, evaluate, solve, puzzlePool, pointsFor, allSolutions, joinNames, pretty, randomPuzzle } from '../js/logic.js';

test('pemeriksa jawaban', () => {
  assert.ok(isCorrect('6*4*1*1', [1, 1, 4, 6], false));
  assert.ok(isCorrect('8*(4-1)*1', [1, 1, 4, 8], true));
  assert.ok(!isCorrect('8*(4-1)*1', [1, 1, 4, 8], false), 'kurung ditolak bila dimatikan');
  assert.ok(!isCorrect('8+8+8', [3, 3, 8, 8], true), 'harus empat angka');
  assert.ok(!isCorrect('8*3*1*1', [1, 2, 3, 8], true), 'angka harus sama dengan soal');
  for (const bad of ['', '12+4', '1++2', '(1+2', '1/(2-2)+3', 'alert(1)']) {
    const r = evaluate(bad);
    assert.ok(!r || r.value === null, bad);
  }
});

test('hasil tiap operasi wajib bilangan bulat', () => {
  assert.ok(!isCorrect('8/(3-8/3)', [3, 3, 8, 8], true), '8/3 adalah pecahan');
  assert.equal(evaluate('6/4*4').value, null, '6/4 = 1,5 tidak boleh, walau akhirnya 6');
  assert.equal(evaluate('7/2').value, null);
  assert.deepEqual(evaluate('8/4*3').value, [6, 1]);
  assert.deepEqual(evaluate('2-9+5').value, [-2, 1], 'hasil antara negatif tetap bilangan bulat');
  assert.ok(!puzzlePool(true).some((n) => n.join() === '3,3,8,8'), '3,3,8,8 hanya bisa lewat pecahan, jadi tidak jadi soal');
});

test('setiap soal di kedua mode punya jawaban yang lolos pemeriksa', () => {
  for (const parens of [false, true]) {
    const pool = puzzlePool(parens);
    assert.ok(pool.length > 100);
    for (const n of pool) {
      assert.ok(n.every((x) => x >= 1 && x <= 9));
      assert.ok(isCorrect(solve(n, parens), n, parens), `${n} ${solve(n, parens)}`);
    }
  }
  console.log('soal tanpa kurung:', puzzlePool(false).length, '| dengan kurung:', puzzlePool(true).length);
});

test('tabel poin', () => {
  assert.equal(pointsFor({ knew: false }), -1);
  assert.equal(pointsFor({ knew: true, challenged: false, correct: false }), 1);
  assert.equal(pointsFor({ knew: true, challenged: true, correct: true }), 2);
  assert.equal(pointsFor({ knew: true, challenged: true, correct: false }), -2);
});


/** Jawaban yang bentuknya sah (4 angka dipakai) tetapi hasilnya bukan 24. */
function wrongAnswer(n, parens = false) {
  for (const ops of ['+++', '---', '**-', '-++', '*+-', '+*-']) {
    const e = `${n[0]}${ops[0]}${n[1]}${ops[1]}${n[2]}${ops[2]}${n[3]}`;
    if (!isCorrect(e, n, parens)) return e;
  }
  throw new Error('tidak ada jawaban salah');
}

function setup(ids = ['host', 'b', 'c', 'd'], settings = {}, random = Math.random) {
  const room = new Room({ code: 'ABCDE', hostId: 'host' }, random);
  room.setSettings({ sessions: 2, minutes: 1, ...settings });
  ids.forEach((id) => assert.equal(room.join(id, id, 0), null));
  return room;
}
const msg = (room, pid, t, extra = {}, now = 0) => room.handle({ t, pid, round: room.round, ...extra }, now);
const beat = (room, now) => room.players.forEach((p) => { p.seen = now; });
const know = (room, pid, ok = true, now = 0) => msg(room, pid, 'know', { expr: ok ? solve(room.numbers, false) : wrongAnswer(room.numbers) }, now);

test('waktu habis: penentu dipilih acak dari yang belum tahu, hanya dia yang boleh menantang', () => {
  const room = setup();
  room.start(0);
  know(room, 'host');
  know(room, 'b', false);
  assert.equal(room.phase, 'play', 'masih 2 yang belum menjawab');
  assert.ok(!JSON.stringify(room.publicState(0)).includes(solve(room.numbers, false)), 'jawaban tidak bocor');
  beat(room, 61000);
  assert.ok(room.tick(61000));
  assert.equal(room.phase, 'challenge');
  assert.ok(['c', 'd'].includes(room.decider));
  const other = room.decider === 'c' ? 'd' : 'c';
  msg(room, other, 'challenge', { target: 'host' }, 61100);
  msg(room, 'host', 'challenge', { target: 'b' }, 61100);
  assert.equal(room.challenges.length, 0, 'selain penentu tidak boleh menantang');
  msg(room, room.decider, 'challenge', { target: other }, 61200);
  assert.equal(room.challenges.length, 0, 'yang ditantang harus sudah menekan bel');
  msg(room, room.decider, 'challenge', { target: 'b' }, 61300);
  assert.equal(room.phase, 'reveal', 'tantangan langsung diungkap');
  msg(room, room.decider, 'challenge', { target: 'host' }, 61400);
  assert.equal(room.challenges.length, 1, 'hanya satu tantangan');
  const score = (id) => room.find(id).score;
  assert.equal(score('host'), 1, 'tidak ditantang: 1 poin');
  assert.equal(score('b'), -2, 'ditantang dan salah: -2');
  assert.equal(score('c') + score('d'), -2, 'yang terlambat: -1 masing-masing');
  const { roasts } = room.result;
  assert.equal(roasts.length, 1, 'hanya satu pop up per sesi');
  assert.equal(roasts[0].kind, 'soktau', 'ditantang lalu salah: pop up milik yang ditantang, bukan yang cemen');
  assert.deepEqual(roasts[0].ids, ['b']);
  assert.ok(roasts[0].text.includes('b') && !roasts[0].text.includes('{n}'));
});

test('ditantang dan benar dapat 2 poin, tanpa ejekan sok tau', () => {
  const room = setup(['host', 'b']);
  room.start(0);
  know(room, 'host');
  assert.equal(room.phase, 'challenge', 'tinggal 1 yang belum menjawab: langsung selesai');
  assert.equal(room.decider, 'b');
  msg(room, 'b', 'challenge', { target: 'host' }, 500);
  assert.equal(room.find('host').score, 2);
  assert.equal(room.find('b').score, -1);
  assert.deepEqual(room.result.roasts.map((r) => r.kind), ['cemen'], 'ditantang benar: pop up yang tidak menekan bel');
  assert.deepEqual(room.result.roasts[0].ids, ['b']);
});

test('tidak ada tantangan (penentu melewati): tetap pop up cemen', () => {
  const room = setup(['host', 'b', 'c']);
  room.start(0);
  know(room, 'host');
  know(room, 'b');
  assert.equal(room.phase, 'challenge');
  msg(room, 'c', 'done', {}, 800);
  assert.equal(room.phase, 'reveal');
  assert.equal(room.result.roasts.length, 1);
  assert.equal(room.result.roasts[0].kind, 'cemen');
  assert.deepEqual(room.result.roasts[0].ids, ['c']);
});

test('tinggal 1 pemain yang belum menjawab: sesi langsung selesai, tanpa menunggu waktu', () => {
  const room = setup(['host', 'b', 'c']);
  room.start(0);
  know(room, 'host', true, 5000);
  assert.equal(room.phase, 'play');
  know(room, 'b', true, 6000);
  assert.equal(room.phase, 'challenge', 'c sendirian yang belum menjawab');
  assert.equal(room.decider, 'c', 'satu-satunya yang tersisa jadi penentu');
  assert.ok(room.endsAt < 6000 + 21000);
  msg(room, 'c', 'done', {}, 7000);
  assert.equal(room.phase, 'reveal');
  assert.equal(room.find('host').score, 1);
  assert.equal(room.find('b').score, 1);
  assert.equal(room.find('c').score, -1);
});

test('semua menjawab: langsung diungkap tanpa fase tantangan', () => {
  const room = setup(['host', 'b']);
  room.start(0);
  know(room, 'host');
  room.phase = 'play'; // abaikan aturan sisa 1 untuk menguji kasus semua jawab
  room.decider = '';
  know(room, 'b');
  room.tick(100);
  assert.equal(room.phase, 'reveal');
});

test('satu pemain online saja dan belum ada yang menjawab: sesi tidak berakhir sendiri', () => {
  const room = setup(['host', 'b', 'c']);
  room.start(0);
  room.find('b').online = false; room.find('b').seen = 0;
  room.find('c').online = false; room.find('c').seen = 0;
  room.players[0].seen = 1000;
  room.tick(1000);
  assert.equal(room.phase, 'play');
});

test('penentu benar-benar acak di antara yang belum tahu', () => {
  const seen = new Set();
  for (let k = 0; k < 40; k++) {
    const room = setup(['host', 'b', 'c', 'd']);
    room.start(0);
    know(room, 'host');
    beat(room, 61000);
    room.tick(61000);
    seen.add(room.decider);
  }
  assert.deepEqual([...seen].sort(), ['b', 'c', 'd']);
});

test('penentu bisa melewati tantangan, dan batas waktu tantangan memajukan sesi', () => {
  let room = setup(['host', 'b', 'c']);
  room.start(0);
  know(room, 'host');
  beat(room, 61000); room.tick(61000);
  msg(room, room.decider, 'done', {}, 62000);
  assert.equal(room.phase, 'reveal');
  assert.equal(room.find('host').score, 1);

  room = setup(['host', 'b', 'c']);
  room.start(0);
  know(room, 'host');
  beat(room, 61000); room.tick(61000);
  beat(room, 90000);
  assert.ok(room.tick(90000), 'tidak memutuskan sampai waktu habis');
  assert.equal(room.phase, 'reveal');
  assert.equal(room.find('host').score, 1);
});

test('tidak ada yang tahu: semua -1, yang online diejek cemen, yang terputus tidak', () => {
  const room = setup(['host', 'b', 'c']);
  room.start(0);
  room.find('c').online = false;
  beat(room, 61000);
  room.find('c').online = false;
  room.tick(61000);
  assert.equal(room.phase, 'reveal');
  assert.ok(room.players.every((p) => p.score === -1), 'semua terlambat: -1');
  assert.equal(room.result.roasts.length, 1);
  assert.deepEqual(room.result.roasts[0].ids, ['host', 'b']);
  assert.ok(room.result.roasts[0].text.includes('host & b'));
});

test('chat: dibersihkan, dibatasi lajunya, hanya dari pemain room', () => {
  const room = setup(['host', 'b']);
  assert.equal(room.chat('zzz', 'halo', 0), null);
  const m = room.chat('b', '  Kalian \n\t lambat\u0007 banget  ', 1000);
  assert.equal(m.text, 'Kalian lambat banget');
  assert.equal(m.name, 'b');
  assert.equal(room.chat('b', 'lagi', 1200), null, 'terlalu cepat');
  assert.ok(room.chat('b', 'lagi', 1700));
  assert.equal(room.chat('host', '   ', 5000), null);
  assert.equal(room.chat('host', 'x'.repeat(300), 5000).text.length, 80);
  const ids = new Set([room.chat('host', 'a', 9000).id, room.chat('host', 'b', 9700).id]);
  assert.equal(ids.size, 2);
});

test('batas pemain, nama kembar, pemain telat, terputus', () => {
  const room = setup(['host', 'b'], { maxPlayers: 3 });
  assert.equal(room.join('c', 'b', 0), null);
  assert.equal(room.find('c').name, 'b 2');
  assert.equal(room.join('d', 'd', 0), 'full');
  room.remove('c');
  assert.equal(room.join('c', 'x', 0), 'removed');
  room.start(0);
  assert.equal(room.join('e', 'e', 100), null);
  assert.ok(room.playing(room.find('e')));
  room.find('host').seen = 0;
  room.tick(20000);
  assert.equal(room.find('b').online, false);
  assert.equal(room.find('host').online, true);
});

test('pulih dari data tersimpan', () => {
  const room = setup(['host', 'b']);
  room.start(0);
  const copy = new Room(JSON.parse(JSON.stringify(room)));
  assert.deepEqual(copy.publicState(0), room.publicState(0));
});

test('joinNames dan pretty untuk angka dua digit', () => {
  assert.equal(joinNames(['A']), 'A');
  assert.equal(joinNames(['A', 'B']), 'A & B');
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B & C');
  assert.equal(joinNames(['A', 'B', 'C', 'D', 'E', 'F']), 'A, B, C & 3 lainnya');
  assert.equal(pretty('(13-1)*12'), '(13 − 1) × 12');
  assert.equal(pretty('8/(3-8/3)'), '8 ÷ (3 − 8 ÷ 3)');
});

test('ejekan banyak pemain memakai satu kalimat gabungan', () => {
  const room = setup(['host', 'b', 'c', 'd', 'e']);
  room.start(0);
  know(room, 'host');
  beat(room, 61000); room.tick(61000);
  msg(room, room.decider, 'done', {}, 62000);
  assert.equal(room.result.roasts.length, 1);
  assert.equal(room.result.roasts[0].ids.length, 4);
  assert.match(room.result.roasts[0].text, /b, c, d & 1 lainnya|b, d, e & 1 lainnya|[a-z], [a-z], [a-z] & 1 lainnya/);
});

// Menghitung ekspresi (angka boleh dua digit) untuk memeriksa hasil solver.
const calc = (expr) => Function(`"use strict"; return (${expr});`)();
const numsIn = (expr) => expr.match(/\d+/g).map(Number).sort((a, b) => a - b).join();

// Periksa lewat evaluator: setiap pembagian dalam ekspresi harus habis. Angka 10-13 diganti pengganti 1 digit tak berpengaruh,
// jadi cukup cek dengan menghitung ulang tiap sub-ekspresi pembagi lewat pecahan dari Function.
const integerSteps = (expr) => {
  let ok = true;
  const probe = expr.replace(/\d+/g, (m) => `N(${m})`);
  const N = (x) => ({ n: x, d: 1 });
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const mk = (n, d) => { if (d === 0) { ok = false; return { n: 0, d: 1 }; } const g = gcd(n, d); return { n: (d < 0 ? -n : n) / g, d: Math.abs(d) / g }; };
  const ops = { add: (a, b) => mk(a.n * b.d + b.n * a.d, a.d * b.d), sub: (a, b) => mk(a.n * b.d - b.n * a.d, a.d * b.d), mul: (a, b) => mk(a.n * b.n, a.d * b.d), div: (a, b) => { const r = mk(a.n * b.d, a.d * b.n); if (r.d !== 1) ok = false; return r; } };
  // ubah ekspresi infiks menjadi panggilan fungsi dengan parser kecil
  let i = 0; const src = probe;
  const sum = () => { let v = term(); while (src[i] === '+' || src[i] === '-') v = ops[src[i++] === '+' ? 'add' : 'sub'](v, term()); return v; };
  const term = () => { let v = fac(); while (src[i] === '*' || src[i] === '/') v = ops[src[i++] === '*' ? 'mul' : 'div'](v, fac()); return v; };
  const fac = () => { if (src[i] === '(') { i++; const v = sum(); i++; return v; } i += 2; let j = i; while (src[j] !== ')') j++; const v = N(+src.slice(i, j)); i = j + 1; return v; };
  sum();
  return ok;
};

test('solver: semua jawaban benar-benar 24 dan memakai keempat kartu', () => {
  for (const n of [[1, 2, 3, 4], [3, 3, 8, 8], [10, 10, 4, 4], [13, 12, 1, 1], [5, 5, 5, 1], [11, 11, 2, 12], [9, 9, 9, 9]]) {
    for (const { expr } of allSolutions(n)) {
      assert.ok(Math.abs(calc(expr) - 24) < 1e-9, `${n} ${expr}`);
      assert.ok(!/\//.test(expr) || integerSteps(expr), `${n} ${expr}`);
      assert.equal(numsIn(expr), [...n].sort((a, b) => a - b).join(), `${n} ${expr}`);
    }
  }
  assert.deepEqual(allSolutions([3, 3, 8, 8]), [], 'satu-satunya cara memakai pecahan');
  assert.deepEqual(allSolutions([1, 1, 1, 1]), []);
  assert.deepEqual(allSolutions([13, 13, 13, 13]), []);
  assert.equal(allSolutions([1, 2, 3, 4])[0].expr, '1*2*3*4', 'yang paling sederhana lebih dulu');
});

test('solver cocok dengan pencari lama untuk semua 715 kombinasi angka 1-9', () => {
  for (let a = 1; a <= 9; a++) for (let b = a; b <= 9; b++) for (let c = b; c <= 9; c++) for (let d = c; d <= 9; d++) {
    assert.equal(allSolutions([a, b, c, d]).length > 0, !!solve([a, b, c, d], true), `${a}${b}${c}${d}`);
  }
});

test('soal solo acak tidak mengulang yang baru keluar', () => {
  const recent = [];
  for (let k = 0; k < 60; k++) {
    const { index, numbers } = randomPuzzle(false, recent);
    assert.ok(!recent.includes(index));
    assert.ok(isCorrect(solve(numbers, false), numbers, false));
    recent.push(index);
    if (recent.length > 20) recent.shift();
  }
});

test('solver lengkap untuk semua 1820 kombinasi kartu A-K (hanya hasil bilangan bulat)', () => {
  const reach = (xs) => {
    if (xs.length === 1) return Math.abs(xs[0] - 24) < 1e-9;
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < xs.length; j++) {
      if (i === j) continue;
      const rest = xs.filter((_, k) => k !== i && k !== j), a = xs[i], b = xs[j];
      for (const v of [a + b, a - b, a * b, b !== 0 && a % b === 0 ? a / b : null]) if (v !== null && reach([...rest, v])) return true;
    }
    return false;
  };
  let possible = 0;
  for (let a = 1; a <= 13; a++) for (let b = a; b <= 13; b++) for (let c = b; c <= 13; c++) for (let d = c; d <= 13; d++) {
    const expected = reach([a, b, c, d]);
    assert.equal(allSolutions([a, b, c, d]).length > 0, expected, `${a} ${b} ${c} ${d}`);
    if (expected) possible++;
  }
  console.log('kombinasi kartu yang bisa jadi 24:', possible, 'dari 1820');
});

test('avatar: unik per pemain, bisa diganti di lobi, tidak bisa merebut milik orang lain', () => {
  const room = new Room({ code: 'ABCDE', hostId: 'host' });
  assert.equal(room.join('host', 'Host', 0, 'roket'), null);
  assert.equal(room.join('b', 'B', 0, 'roket'), null);
  assert.equal(room.find('host').avatar, 'roket');
  assert.notEqual(room.find('b').avatar, 'roket', 'yang sudah dipakai diganti otomatis');
  assert.ok(validAvatar(room.find('b').avatar));
  assert.equal(room.join('c', 'C', 0, 'bukan-avatar'), null);
  assert.ok(validAvatar(room.find('c').avatar), 'avatar tidak dikenal diganti otomatis');
  assert.equal(msg(room, 'b', 'avatar', { avatar: 'roket' }, 1), false, 'milik host tidak bisa direbut');
  assert.notEqual(room.find('b').avatar, 'roket');
  assert.equal(msg(room, 'b', 'avatar', { avatar: 'kado' }, 2), true);
  assert.equal(room.find('b').avatar, 'kado');
  assert.equal(msg(room, 'host', 'avatar', { avatar: 'roket' }, 3), false, 'pilihan sama dengan sekarang: tidak berubah');
  assert.equal(room.join('b', 'B', 4, 'pizza'), null, 'masuk ulang tidak mengubah avatar');
  assert.equal(room.find('b').avatar, 'kado');
  room.players.push(...[]);
  const saved = JSON.parse(JSON.stringify(room));
  saved.players.forEach((p) => delete p.avatar);
  const old = new Room(saved);
  assert.equal(new Set(old.players.map((p) => p.avatar)).size, old.players.length, 'room lama: semua dapat avatar berbeda');
});

test('avatar: 12 pemain semuanya kebagian avatar berbeda, tidak memakai wajah/hewan', () => {
  const room = new Room({ code: 'ABCDE', hostId: 'p0' });
  room.setSettings({ maxPlayers: 12 });
  for (let i = 0; i < 12; i++) assert.equal(room.join(`p${i}`, `P${i}`, 0, 'roket'), null);
  assert.equal(new Set(room.players.map((p) => p.avatar)).size, 12);
  assert.ok(AVATARS.length >= 12);
});
