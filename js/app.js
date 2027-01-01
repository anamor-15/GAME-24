import { Room, LIMITS, CHALLENGE_MS, CHAT_MAX, SYMBOL, pretty, evaluate, isCorrect, solve, allSolutions, randomPuzzle } from './logic.js';
import { play, unlock, isMuted, setMuted } from './sound.js';
import { AVATARS, avatarOf, avatarSvg, validAvatar } from './avatars.js';
import { hostChannel, playerChannel, cleanCode, randomId, CODE_LENGTH } from './net.js';

const $ = (s) => document.querySelector(s);
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const store = {
  get(area, key) { try { return JSON.parse(globalThis[area].getItem(key)); } catch { return null; } },
  set(area, key, v) { try { v == null ? globalThis[area].removeItem(key) : globalThis[area].setItem(key, JSON.stringify(v)); } catch {} },
};

let me = null;      // { pid, name, code, isHost }
let room = null;    // hanya di host
let net = null;
let state = null;   // keadaan room yang terakhir diterima
let tokens = [];    // jawaban yang sedang disusun: [{c, i}] (i = urutan kartu angka)
let draftRound = '';
let sent = null;    // jawaban "saya tahu" yang sudah ditekan {round, expr}
let myPick = '';    // pemain yang kutantang (bila aku penentu)
let myDone = '';
let booting = true, deadline = 0, lastHeard = 0, connected = true, timers = [], lastHtml = '', busy = false, notice = '';
let installPrompt = null, wakeLock = null;
let chatLog = [], unread = 0, bubbles = {}, seenChat = new Set(), popupTimer = 0, popupOpenedAt = 0;
const fresh = new Set(); // pemain yang baru saja menekan bel: ikonnya dianimasikan sekali
let screen = 'home';     // di luar room: home | solo | solver
let lastTick = -1;
let solo = null;
let soloParens = !!store.get('localStorage', 'g24soloParens');
let solver = { cards: [], faceTen: !!store.get('localStorage', 'g24faceTen'), result: null, all: false };
const later = (ms, fn) => setTimeout(fn, ms);

const QUICK = [
  'Gampang banget, kalian lambat!', 'Siap-siap kalah ya', 'Aku sudah tahu jawabannya', 'Cepetan, jangan bengong!',
  'Hitung pakai jari dong', 'Hayo siapa berani nantang?', 'Nyerah aja deh', 'Hahaha kena mental',
];

/* ---------- Sesi tersimpan, supaya bisa kembali setelah layar mati / refresh ---------- */
function persist() {
  if (!me) return;
  const data = { ...me, at: Date.now(), room: room ? room.toJSON() : null };
  store.set('sessionStorage', 'g24', data);
  store.set('localStorage', 'g24', data);
}
function forget() {
  store.set('sessionStorage', 'g24', null);
  store.set('localStorage', 'g24', null);
}

/* ---------- Host ---------- */
function broadcast() {
  const s = room.publicState(Date.now());
  net.send('s', s);
  receive(s);
  persist();
}

function hostChat(pid, text) {
  const msg = room.chat(pid, text, Date.now());
  if (!msg) return;
  const event = { ev: 'chat', ...msg };
  net.send('s', event);
  onChat(event);
}

function onHostMessage(_topic, m) {
  const now = Date.now();
  if (m?.t === 'hello') {
    const reason = room.join(m.pid, m.name, now, m.avatar);
    if (reason) net.send(`p/${m.pid}`, { t: 'rejected', reason });
    else broadcast();
  } else if (m?.t === 'chat') {
    if (m.pid !== me.pid) hostChat(m.pid, m.text);
  } else if (m && m.pid !== me.pid) {
    if (room.handle(m, now)) broadcast();
  }
}

async function startHost(name, saved) {
  const pid = saved?.pid || randomId();
  const ch = await hostChannel(saved?.code, onHostMessage, setConnected);
  net = ch;
  me = { pid, name, code: ch.code, isHost: true };
  room = new Room(saved?.room || { code: ch.code, hostId: pid });
  if (!saved) room.join(pid, name, Date.now(), myAvatarPref());
  else room.players.forEach((p) => { p.seen = Date.now(); });
  let beat = 0, lastTick = Date.now();
  timers.push(setInterval(() => {
    const now = Date.now();
    if (!connected || now - lastTick > 5000) room.players.forEach((p) => { if (p.online) p.seen = now; });
    lastTick = now;
    const changed = room.tick(Date.now());
    if (changed || ++beat >= 6) { beat = 0; broadcast(); }
  }, 500));
  broadcast();
}

/* ---------- Pemain ---------- */
function toHost(m) {
  const msg = { ...m, pid: me.pid };
  if (!me.isHost) return net.send('h', msg);
  if (msg.t === 'chat') hostChat(msg.pid, msg.text);
  else if (room.handle(msg, Date.now())) broadcast();
}

function resend() {
  if (!state) return;
  const p = state.players.find((x) => x.id === me.pid);
  if (sent && sent.round === state.round && state.phase === 'play' && !p?.knew) toHost({ t: 'know', round: sent.round, expr: sent.expr });
  if (state.phase === 'challenge' && state.decider === me.pid && !state.challenges.length) {
    if (myPick) toHost({ t: 'challenge', round: state.round, target: myPick });
    else if (myDone === state.round && !p.done) toHost({ t: 'done', round: state.round });
  }
}

async function startPlayer(code, name, pid = randomId()) {
  let answered = null;
  const reply = new Promise((resolve, reject) => { answered = { resolve, reject }; });
  const ch = await playerChannel(code, pid, (topic, data) => {
    if (topic === 's') {
      if (data?.ev === 'chat') return onChat(data);
      if (data?.closed) return leave('Host sudah menutup room.');
      if (data?.players?.some((p) => p.id === pid)) { receive(data); answered.resolve(); }
      else if (state) leave('Kamu dikeluarkan dari room.');
    } else if (data?.t === 'rejected') {
      const why = { full: 'Room sudah penuh.', removed: 'Host mengeluarkan kamu dari room ini.' }[data.reason] || 'Tidak bisa masuk room.';
      if (state) leave(why); else answered.reject(new Error(why));
    }
  }, setConnected);
  net = ch;
  me = { pid, name, code, isHost: false };
  const hello = () => net?.send('h', { t: 'hello', pid, name, avatar: myAvatarPref() });
  hello();
  const retry = setInterval(hello, 2000);
  const timeout = setTimeout(() => answered.reject(new Error('Room tidak ditemukan. Cek kodenya, dan pastikan host masih membuka game.')), 10000);
  try { await reply; } finally { clearInterval(retry); clearTimeout(timeout); }
  timers.push(setInterval(() => {
    // Host yang diam lama berarti kita perlu menyapa ulang.
    if (Date.now() - lastHeard > 7000) hello();
    else net.send('h', { t: 'ping', pid });
    resend();
  }, 4000));
  persist();
}

function setConnected(ok) {
  connected = ok;
  updateBanner();
  if (ok && me && !me.isHost && net) net.send('h', { t: 'hello', pid: me.pid, name: me.name, avatar: myAvatarPref() });
}

/* ---------- Menerima keadaan room ---------- */
function receive(next) {
  const prev = state;
  const prevDeadline = deadline;
  state = next;
  lastHeard = Date.now();
  deadline = Date.now() + next.remaining;
  if (draftRound !== next.round) {
    draftRound = next.round;
    const saved = store.get('sessionStorage', 'g24draft');
    const mine = saved?.round === next.round && saved.code === next.code;
    tokens = mine ? saved.tokens : [];
    sent = mine ? saved.sent : null;
    myPick = '';
    myDone = '';
  }
  if (prev && prev.phase !== next.phase) { $('#toasts').replaceChildren(); window.scrollTo(0, 0); lastTick = -1; }
  if (prev) announce(prev, next, prevDeadline);
  render();
  popFresh();
}

const nameOf = (id) => state.players.find((p) => p.id === id)?.name || 'Pemain';

function announce(prev, next, prevDeadline = 0) {
  if (next.phase === 'play' && (prev.phase !== 'play' || prev.round !== next.round)) play('start');
  if (prev.round !== next.round) return;
  next.players.forEach((p, i) => {
    const before = prev.players.find((x) => x.id === p.id);
    if (p.knew && before && !before.knew) {
      fresh.add(p.id);
      if (p.id !== me.pid) { play('bell', { n: i }); navigator.vibrate?.(40); }
    }
  });
  let wait = 0; // jeda agar suara tidak saling menimpa
  if (prev.phase === 'play' && next.phase !== 'play') {
    const timeUp = Date.now() >= prevDeadline - 1500;
    play(timeUp ? 'timeup' : 'early');
    wait = timeUp ? 1000 : 750;
    const mine = next.players.find((p) => p.id === me.pid);
    if (sent?.round === next.round && mine && !mine.knew) toast('Belmu terlambat, sesi sudah selesai.');
  }
  if (prev.phase !== 'challenge' && next.phase === 'challenge') {
    later(wait, () => me && play('decider'));
    if (next.decider === me.pid) navigator.vibrate?.([80, 60, 80]);
  }
  if (prev.phase !== 'reveal' && next.phase === 'reveal') {
    if (prev.phase === 'challenge' && next.challenges.length) { play('ooh'); wait = 1100; }
    later(wait, () => {
      if (!me || state?.round !== next.round) return;
      if (next.result?.roasts?.length) roast(next.result.roasts);
      revealSounds(next);
    });
  }
  if (prev.phase !== 'final' && next.phase === 'final') {
    play('applause');
    const top = Math.max(...next.players.map((p) => p.score));
    if (next.players.find((p) => p.id === me.pid)?.score === top && top !== 0) later(300, () => play('fanfare'));
  }
}

function revealSounds(next) {
  if (next.result?.roasts?.length) return play('popup'); // suara pop up menyertai pop up-nya
  const pts = next.result.rows.find((r) => r.id === me.pid)?.points || 0;
  if (pts >= 2) play('cheer');
  else if (pts === 1) play('bell', { n: 0 });
}

function popFresh() {
  for (const id of fresh) document.querySelector(`.pl[data-id="${CSS.escape(id)}"]`)?.classList.add('pop');
  fresh.clear();
}

function toast(html, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = html;
  $('#toasts').append(el);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), 3200);
}

/* ---------- Pop up ejekan di akhir sesi: satu pop up, tampil di semua pemain ---------- */
const POPUP_MS = 8500;
function roast(items) {
  const d = $('#popup');
  clearTimeout(popupTimer);
  const r = items[0];
  const faces = r.ids.slice(0, 4).map((id) => ava(id, 'xl')).join('');
  const more = r.ids.length > 4 ? `<span class="ava xl more">+${r.ids.length - 4}</span>` : '';
  d.className = r.kind;
  d.innerHTML = `<div class="faces">${faces}${more}</div><p>${esc(r.text)}</p>
    <div class="timebar" aria-hidden="true"><i style="animation-duration:${POPUP_MS}ms"></i></div><small>Ketuk untuk menutup</small>`;
  popupOpenedAt = Date.now();
  if (!d.open) d.showModal();
  popupTimer = setTimeout(() => d.open && d.close(), POPUP_MS);
  navigator.vibrate?.([60, 40, 60]);
}

/* ---------- Chat ---------- */
function onChat(msg) {
  if (!me || !msg?.id || seenChat.has(msg.id)) return;
  seenChat.add(msg.id);
  chatLog.push(msg);
  if (chatLog.length > 60) chatLog.shift();
  const mine = msg.pid === me.pid;
  const open = $('#chat').open;
  if (open) appendChat(msg);
  else if (!mine) {
    unread += 1;
    if (!['play', 'challenge'].includes(state?.phase)) toast(`<b>${esc(msg.name)}</b> ${esc(msg.text)}`);
  }
  if (!mine) { navigator.vibrate?.(30); play('pop'); }
  bubbles[msg.pid] = { text: msg.text, until: Date.now() + 4500 };
  render();
  setTimeout(render, 4600);
}

const chatItem = (m) => `<li class="${m.pid === me.pid ? 'mine' : ''}"><b>${m.pid === me.pid ? 'Kamu' : esc(m.name)}</b>${esc(m.text)}</li>`;

function renderChat() {
  $('#chatlog').innerHTML = chatLog.length
    ? chatLog.map(chatItem).join('')
    : '<li class="empty">Belum ada pesan. Panas-panasin lawanmu dulu.</li>';
  $('#chatlog').scrollTop = 1e9;
}
function appendChat(msg) {
  const log = $('#chatlog');
  log.querySelector('.empty')?.remove();
  log.insertAdjacentHTML('beforeend', chatItem(msg));
  log.scrollTop = 1e9;
}
function sendChat(text) {
  const clean = String(text || '').trim().slice(0, CHAT_MAX);
  if (clean && me) toHost({ t: 'chat', text: clean });
}

/* ---------- Keluar ---------- */
function leave(message = '') {
  if (net && me) {
    if (me.isHost) net.send('s', { closed: true });
    else net.send('h', { t: 'leave', pid: me.pid });
    net.close();
  }
  timers.forEach(clearInterval);
  timers = [];
  net = room = state = me = sent = null;
  connected = true;
  screen = 'home';
  lastTick = -1;
  draftRound = '';
  tokens = [];
  chatLog = []; unread = 0; bubbles = {}; seenChat = new Set(); fresh.clear();
  for (const id of ['#sheet', '#chat', '#popup']) if ($(id).open) $(id).close();
  forget();
  store.set('sessionStorage', 'g24draft', null);
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  notice = message;
  lastHtml = '';
  updateBanner();
  render();
}

async function keepAwake() {
  try { if (me && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
}

/* ---------- Tampilan ---------- */
const ICON_CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>';
const ICON_BELL = '<svg class="bell" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';

const ICON_SOUND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19 6.5a8 8 0 0 1 0 11"/></svg>';
const ICON_MUTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6"/><path d="M22 9l-5 6"/></svg>';
const soundBtn = () => `<button class="icon-btn" data-act="sound" aria-label="${isMuted() ? 'Nyalakan suara' : 'Matikan suara'}">${isMuted() ? ICON_MUTE : ICON_SOUND}</button>`;

const card = (n, cls = '') => `
  <div class="card24 ${cls}" role="img" aria-label="${n ? `Angka sesi ini: ${n.join(', ')}` : 'Game 24'}">
    <div class="diamond"></div>
    ${(n || [3, 8, 6, 4]).map((v, i) => `<span class="num n${i}">${v}</span>`).join('')}
    <span class="goal">24</span>
  </div>`;

/* ---------- Avatar benda ---------- */
function myAvatarPref() {
  let a = store.get('localStorage', 'g24avatar');
  if (!validAvatar(a)) { a = AVATARS[Math.floor(Math.random() * AVATARS.length)].id; store.set('localStorage', 'g24avatar', a); }
  return a;
}
const avatarIdOf = (id) => state?.players.find((p) => p.id === id)?.avatar;
/** Lingkaran avatar milik pemain (ukuran lewat --s). */
const ava = (id, cls = '') => `<span class="ava ${cls}" style="--c:${avatarOf(avatarIdOf(id)).bg}">${avatarSvg(avatarIdOf(id))}</span>`;

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

function homeView() {
  const saved = store.get('localStorage', 'g24');
  const resumable = saved?.code && Date.now() - saved.at < 3 * 3600e3;
  const invite = cleanCode(new URLSearchParams(location.search).get('room'));
  return `
  <section class="screen home">
    <img class="logo" src="icons/logo.svg" alt="" width="180" height="180">
    <h1>Game 24</h1>
    <p class="lead">Olah empat angka sampai jadi 24. Siapa cepat, tekan bel. Berani bohong? Siap-siap ditantang.</p>
    ${notice ? `<p class="notice" role="alert">${esc(notice)}</p>` : ''}
    ${resumable ? `<button class="btn ghost" data-act="resume">Kembali ke room ${esc(saved.code)}</button>` : ''}
    <div class="who">
      <button class="ava big pick" data-act="pickAvatar" aria-label="Pilih avatar, sekarang ${esc(avatarOf(myAvatarPref()).name)}">${avatarSvg(myAvatarPref())}<i class="edit" aria-hidden="true">Ganti</i></button>
      <div class="field">
        <label for="name">Nama kamu</label>
        <input id="name" maxlength="14" autocomplete="nickname" placeholder="Tulis nama" value="${esc(store.get('localStorage', 'g24name') || '')}">
      </div>
    </div>
    <div class="join">
      <label for="code">Kode room</label>
      <div class="row">
        <input id="code" maxlength="${CODE_LENGTH}" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABCDE" value="${invite}">
        <button class="btn primary" data-act="join" ${busy ? 'disabled' : ''}>Gabung</button>
      </div>
    </div>
    <button class="btn sun" data-act="create" ${busy ? 'disabled' : ''}>${busy ? 'Menyambungkan…' : 'Buat room baru'}</button>
    <div class="duo">
      <button class="btn" data-act="goSolo">Main sendiri</button>
      <button class="btn" data-act="goSolver">Cek kartu 24</button>
    </div>
    <p class="offline-note">Main sendiri dan Cek kartu jalan tanpa internet.</p>
    <div class="links">
      <button class="link" data-act="rules">Cara main</button>
      <button class="link" data-act="sound">Suara: ${isMuted() ? 'mati' : 'nyala'}</button>
      ${standalone() ? '' : '<button class="link" data-act="install">Pasang di HP</button>'}
    </div>
  </section>`;
}

const header = (title) => `
  <header class="bar">
    <button class="link" data-act="exit">Keluar</button>
    <strong>${title}</strong>
    <div class="tools">
      <button class="icon-btn" data-act="chat" aria-label="Chat${unread ? `, ${unread} pesan baru` : ''}">${ICON_CHAT}${unread ? `<i class="badge">${Math.min(unread, 9)}</i>` : ''}</button>
      ${soundBtn()}
      <button class="link" data-act="${state.phase === 'lobby' ? 'rules' : 'scores'}">${state.phase === 'lobby' ? 'Aturan' : 'Skor'}</button>
    </div>
  </header>`;

const stepper = (key, label, unit) => {
  const v = state.settings[key], [lo, hi] = LIMITS[key];
  const control = me.isHost
    ? `<div class="stepper">
        <button data-act="step" data-key="${key}" data-d="-1" aria-label="Kurangi ${label}" ${v <= lo ? 'disabled' : ''}>−</button>
        <output>${v}<small>${unit}</small></output>
        <button data-act="step" data-key="${key}" data-d="1" aria-label="Tambah ${label}" ${v >= hi ? 'disabled' : ''}>+</button>
      </div>`
    : `<output>${v}<small>${unit}</small></output>`;
  return `<div class="setting"><span>${label}</span>${control}</div>`;
};

function lobbyView() {
  const { players, settings } = state;
  const ready = players.filter((p) => p.online).length >= 2;
  return `
  <section class="screen lobby">
    ${header('Ruang tunggu')}
    <div class="codebox">
      <span>Kode room</span>
      <div class="code" aria-label="Kode room ${esc(state.code)}">${[...state.code].map((c) => `<b>${esc(c)}</b>`).join('')}</div>
      <button class="btn small" data-act="share">Bagikan undangan</button>
    </div>
    <h2>Pemain <span class="count">${players.length} dari ${settings.maxPlayers}</span></h2>
    <ul class="roster">
      ${players.map((p) => `
        <li class="${p.online ? '' : 'off'}">
          ${p.id === me.pid
            ? `<button class="ava pick" data-act="pickAvatar" style="--c:${avatarOf(p.avatar).bg}" aria-label="Ganti avatar, sekarang ${esc(avatarOf(p.avatar).name)}">${avatarSvg(p.avatar)}<i class="edit" aria-hidden="true">Ganti</i></button>`
            : ava(p.id)}
          <span class="pname">${esc(p.name)}${p.id === me.pid ? ' (kamu)' : ''}</span>
          ${p.id === state.hostId ? '<span class="tag">Host</span>' : !p.online ? '<span class="tag">Terputus</span>' : ''}
          ${me.isHost && p.id !== me.pid ? `<button class="kick" data-act="kick" data-id="${esc(p.id)}" aria-label="Keluarkan ${esc(p.name)}">×</button>` : ''}
        </li>`).join('')}
    </ul>
    <h2>Pengaturan</h2>
    <div class="settings">
      ${stepper('maxPlayers', 'Maksimal pemain', 'orang')}
      ${stepper('sessions', 'Jumlah sesi', 'sesi')}
      ${stepper('minutes', 'Waktu per sesi', 'menit')}
      <div class="setting"><span>Tombol kurung ( )</span>
        ${me.isHost
          ? `<button class="switch" role="switch" aria-checked="${settings.parens}" data-act="parens" aria-label="Tombol kurung"><i></i></button>`
          : `<output>${settings.parens ? 'Aktif' : 'Mati'}</output>`}
      </div>
    </div>
    <div class="foot">
      ${me.isHost
        ? `<button class="btn primary big" data-act="start" ${ready ? '' : 'disabled'}>${ready ? 'Mulai permainan' : 'Menunggu minimal 2 pemain'}</button>`
        : '<p class="wait">Menunggu host memulai permainan…</p>'}
    </div>
  </section>`;
}

const timerBlock = (label) => `
  <div class="timer"><span>${label}</span><time id="clock">0:00</time></div>
  <div class="track"><i id="fill"></i></div>`;

/* Ikon pemain: 4 pemain pertama di sudut layar, sisanya berjajar di sisi kiri dan kanan. */
const SLOTS = ['tl', 'tr', 'bl', 'br', 'sl', 'sr', 'sl', 'sr', 'sl', 'sr', 'sl', 'sr'];

function avatar(p, slot) {
  const b = bubbles[p.id];
  const bubble = b && b.until > Date.now() ? `<div class="bubble">${esc(b.text)}</div>` : '';
  const cls = ['pl', slot, p.knew && 'knew', !p.online && 'off', p.id === me.pid && 'me', p.from > state.session && 'later',
    state.phase === 'challenge' && state.decider === p.id && 'decider'].filter(Boolean).join(' ');
  return `<div class="${cls}" data-id="${esc(p.id)}" style="--c:${avatarOf(p.avatar).bg}" role="img"
      aria-label="${esc(p.name)}${p.knew ? ', sudah menekan bel' : ''}${state.phase === 'challenge' && state.decider === p.id ? ', penentu tantangan' : ''}">
    <span class="face">${avatarSvg(p.avatar)}</span>${ICON_BELL}<span class="q">?</span>
    <span class="pn">${p.id === me.pid ? 'Kamu' : esc(p.name)}</span>${bubble}
  </div>`;
}

function arena({ top, mid, bot = '' }) {
  const list = state.players.map((p, i) => ({ p, slot: SLOTS[i % SLOTS.length], corner: i < 4 }));
  const corner = (slot) => list.find((x) => x.corner && x.slot === slot);
  const rail = (slot) => list.filter((x) => !x.corner && x.slot === slot).map((x) => avatar(x.p, slot)).join('');
  const [tl, tr, bl, br] = ['tl', 'tr', 'bl', 'br'].map(corner);
  const left = rail('sl'), right = rail('sr');
  const span = (a, b) => `grid-column:${a ? 2 : 1} / ${b ? 3 : 4}`;
  return `
  <div class="arena ${left || right ? 'rails' : ''}">
    ${[tl, tr, bl, br].map((x) => (x ? avatar(x.p, x.slot) : '')).join('')}
    <div class="top" style="${span(tl, tr)}">${top}</div>
    ${left ? `<div class="rail l">${left}</div>` : ''}
    <div class="mid" style="${span(left, right)}">${mid}</div>
    ${right ? `<div class="rail r">${right}</div>` : ''}
    <div class="bot" style="${span(bl, br)}">${bot}</div>
  </div>`;
}

const expression = () => tokens.map((t) => t.c).join('');
const complete = () => {
  const r = evaluate(expression(), state.settings.parens);
  return !!r && r.used.length === 4;
};

const exprOf = (toks) => toks.map((t) => t.c).join('');
const answerBox = (toks, locked, lockedText = 'Jawaban terkunci') => `
  <div class="answer ${locked ? 'locked' : ''}" aria-live="polite" aria-label="Kolom jawaban">
    ${toks.length ? esc(pretty(exprOf(toks))) : `<span class="ph">${locked ? lockedText : 'Susun jawabanmu di sini'}</span>`}
  </div>`;
const isComplete = (toks, parens) => {
  const r = evaluate(exprOf(toks), parens);
  return !!r && r.used.length === 4;
};

/** Keypad terbatas: hanya angka kartu dan + − × ÷ (dan kurung bila diaktifkan). `pre` membedakan aksi mode solo. */
function keypad({ numbers, toks, locked, parens, pre = '' }) {
  const last = toks.at(-1)?.c;
  const wantsValue = !last || '+-*/('.includes(last);
  const open = toks.filter((t) => t.c === '(').length - toks.filter((t) => t.c === ')').length;
  const key = (c, enabled, label = SYMBOL[c]) => `<button data-act="${pre}key" data-c="${c}" ${enabled && !locked ? '' : 'disabled'} aria-label="${label}">${SYMBOL[c]}</button>`;
  return `
    <div class="keypad">
      <div class="keys nums">
        ${numbers.map((n, i) => `<button data-act="${pre}num" data-i="${i}" ${!locked && wantsValue && !toks.some((t) => t.i === i) ? '' : 'disabled'}>${n}</button>`).join('')}
      </div>
      <div class="keys ops">
        ${['+', '-', '*', '/'].map((c) => key(c, !wantsValue, { '+': 'tambah', '-': 'kurang', '*': 'kali', '/': 'bagi' }[c])).join('')}
      </div>
      <div class="keys edit ${parens ? 'with-parens' : ''}">
        ${parens ? key('(', wantsValue, 'buka kurung') + key(')', !wantsValue && open > 0, 'tutup kurung') : ''}
        <button data-act="${pre}back" ${toks.length && !locked ? '' : 'disabled'}>Hapus</button>
        <button data-act="${pre}clear" ${toks.length && !locked ? '' : 'disabled'}>Bersihkan</button>
      </div>
    </div>`;
}

function playView() {
  const p = state.players.find((x) => x.id === me.pid);
  const title = `Sesi ${state.session} dari ${state.settings.sessions}`;
  if (p.from > state.session) {
    return `<section class="screen play">${header(title)}
      ${arena({ top: timerBlock('Sisa waktu'), mid: `${card(state.numbers)}<p class="wait">Kamu mulai ikut di sesi berikutnya.</p>` })}</section>`;
  }
  const locked = p.knew || sent?.round === state.round;
  const mid = `
    ${card(state.numbers)}
    ${answerBox(tokens, locked)}
    ${keypad({ numbers: state.numbers, toks: tokens, locked, parens: state.settings.parens })}`;
  const bot = `
    <button class="buzzer" data-act="know" ${!locked && complete() ? '' : 'disabled'}>${locked ? 'Terkirim' : 'Saya tahu!'}</button>
    <p class="hint">${locked ? 'Benar atau salahnya diungkap di akhir sesi.' : complete() ? 'Sekali ditekan, jawaban tidak bisa diubah.' : 'Pakai keempat angka, lalu tekan bel.'}</p>`;
  return `<section class="screen play">${header(title)}${arena({ top: timerBlock('Sisa waktu'), mid, bot })}</section>`;
}

function challengeView() {
  const p = state.players.find((x) => x.id === me.pid);
  const decider = state.players.find((x) => x.id === state.decider);
  const dn = decider?.name || 'Seseorang';
  const amDecider = state.decider === me.pid;
  const knowers = state.players.filter((x) => x.knew);
  const picked = myPick || state.challenges[0]?.target;
  const decided = !!picked || myDone === state.round || !!decider?.done;
  const lead = amDecider
    ? 'Kamu terpilih acak! Tantang satu pemain, atau lewati. Kalau dia salah, poinnya −2. Kalau benar, dia dapat 2 poin.'
    : p.knew
      ? `${dn} terpilih acak untuk menentukan siapa yang ditantang. Semoga bukan kamu.`
      : `${dn} terpilih acak untuk menentukan siapa yang ditantang.`;
  const mid = `
    ${card(state.numbers, 'mini')}
    <p class="lead">${esc(lead)}</p>
    ${amDecider ? `<ul class="targets">
      ${knowers.map((k) => `<li>
        ${ava(k.id, 'sm')}
        <span class="pname">${esc(k.name)}</span>
        <button class="btn small challenge" data-act="challenge" data-id="${esc(k.id)}" ${decided ? 'disabled' : ''}>${picked === k.id ? 'Ditantang' : 'Tantang'}</button>
      </li>`).join('')}
    </ul>` : ''}`;
  const bot = amDecider
    ? `<button class="btn primary big" data-act="done" ${decided ? 'disabled' : ''}>${decided ? 'Menunggu hasil…' : 'Lewati, tidak menantang'}</button>`
    : '';
  return `<section class="screen play">${header('Waktu tantangan')}${arena({ top: timerBlock('Tutup dalam'), mid, bot })}</section>`;
}

const ranking = () => [...state.players].sort((a, b) => b.score - a.score);

const scoreList = () => {
  let rank = 0, last = null;
  return `<ol class="scores">${ranking().map((p, i) => {
    if (p.score !== last) { rank = i + 1; last = p.score; }
    const pts = p.score < 0 ? '−' + Math.abs(p.score) : String(p.score);
    return `<li class="${[p.id === me.pid && 'me', rank <= 3 && `r${rank}`, p.score < 0 && 'neg', !p.online && 'off'].filter(Boolean).join(' ')}">
      <span class="pos">${rank}</span>${ava(p.id)}<span class="pname">${esc(p.name)}${p.id === me.pid ? ' <small>kamu</small>' : ''}</span><b class="pts">${pts}</b>
    </li>`;
  }).join('')}</ol>`;
};

function verdict(r) {
  if (!r.knew) return ['none', 'Terlambat menekan bel'];
  if (r.challengers.length) return r.correct ? ['good', 'Benar, menang tantangan'] : ['bad', 'Salah, kena tantang'];
  return r.correct ? ['good', 'Benar'] : ['bad', 'Salah, tapi tidak ditantang'];
}

function revealView() {
  const rows = [...state.result.rows].sort((a, b) => b.points - a.points);
  const isLast = state.session >= state.settings.sessions;
  return `
  <section class="screen">
    ${header(`Hasil sesi ${state.session}`)}
    ${card(state.numbers, 'mini')}
    <p class="example">Contoh jawaban<b>${esc(pretty(state.result.example))} = 24</b></p>
    <ul class="results">
      ${rows.map((r) => {
        const [cls, text] = verdict(r);
        return `<li class="${cls}">
          ${ava(r.id)}
          <div><strong>${esc(nameOf(r.id))}</strong>
            ${r.expr ? `<code>${esc(pretty(r.expr))}</code>` : ''}
            <small>${text}${r.challengers.length ? ` (ditantang ${r.challengers.map((id) => esc(nameOf(id))).join(', ')})` : ''}</small></div>
          <b class="points ${r.points < 0 ? 'neg' : ''}">${r.points > 0 ? '+' : r.points < 0 ? '−' : ''}${Math.abs(r.points)}</b>
        </li>`;
      }).join('')}
    </ul>
    <h2>Skor sementara</h2>
    ${scoreList()}
    <div class="foot">
      ${me.isHost
        ? `<button class="btn primary big" data-act="next">${isLast ? 'Lihat pemenang' : `Mulai sesi ${state.session + 1}`}</button>`
        : '<p class="wait">Menunggu host melanjutkan…</p>'}
    </div>
  </section>`;
}

function finalView() {
  const top = ranking()[0].score;
  const winners = state.players.every((p) => p.score === 0) ? [] : ranking().filter((p) => p.score === top);
  return `
  <section class="screen final">
    ${header('Akhir ronde')}
    <div class="winner">
      ${winners.length ? `<div class="crowd">${winners.map((w) => ava(w.id, 'lg')).join('')}</div>` : ''}
      <span>${winners.length > 1 ? 'Seri! Pemenangnya' : winners.length ? 'Pemenangnya' : 'Belum ada pemenang'}</span>
      <h1>${winners.length ? winners.map((w) => esc(w.name)).join(' & ') : 'Semua 0 poin'}</h1>
      ${winners.length ? `<p>${top < 0 ? '−' + Math.abs(top) : top} poin dari ${state.settings.sessions} sesi</p>` : ''}
    </div>
    ${scoreList()}
    <div class="foot">
      ${me.isHost
        ? '<button class="btn primary big" data-act="again">Main lagi</button>'
        : '<p class="wait">Menunggu host memulai ronde baru…</p>'}
    </div>
  </section>`;
}

/* ---------- Mode solo (tanpa jaringan) ---------- */
const clockText = (ms) => { const sec = Math.floor(ms / 1000); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
const secText = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} detik`;
const fracText = (v) => (v[1] === 1 ? String(v[0]) : `${v[0]}/${v[1]}`);
const soloStats = () => ({ solved: 0, skipped: 0, best: 0, streak: 0, bestStreak: 0, ...(store.get('localStorage', 'g24solo') || {}) });
const saveSolo = (patch) => store.set('localStorage', 'g24solo', { ...soloStats(), ...patch });

function newSolo() {
  const recent = solo?.recent || [];
  const { index, numbers } = randomPuzzle(soloParens, recent);
  recent.push(index);
  if (recent.length > 25) recent.shift();
  solo = { numbers, tokens: [], startedAt: Date.now(), status: 'play', elapsed: 0, value: '', example: '', record: false, recent };
}

const miniHeader = (title) => `
  <header class="bar">
    <button class="link" data-act="goHome">Kembali</button>
    <strong>${title}</strong>
    <div class="tools">${soundBtn()}</div>
  </header>`;

function soloView() {
  const st = soloStats();
  const toks = solo.tokens;
  const switchBtn = `<button class="switch" role="switch" aria-checked="${soloParens}" data-act="sparens" aria-label="Tombol kurung"><i></i></button>`;
  let lower;
  if (solo.status === 'play') {
    lower = `
      ${keypad({ numbers: solo.numbers, toks, locked: false, parens: soloParens, pre: 's' })}
      <div class="foot">
        <button class="buzzer" data-act="sknow" ${isComplete(toks, soloParens) ? '' : 'disabled'}>Saya tahu!</button>
        <div class="duo tight">
          <button class="btn small ghost" data-act="sskip">Lewati</button>
          <button class="btn small ghost" data-act="sshow">Lihat jawaban</button>
        </div>
      </div>`;
  } else if (solo.status === 'right') {
    lower = `<div class="panel right"><h2>Benar!</h2>
      <p>${secText(solo.elapsed)}${solo.record ? '. Rekor tercepat baru!' : ''}</p>
      <button class="btn primary big" data-act="snext">Soal berikutnya</button></div>`;
  } else if (solo.status === 'wrong') {
    lower = `<div class="panel wrong"><h2>Belum tepat</h2>
      <p>${solo.value ? `Hasilnya <b>${esc(solo.value)}</b>, bukan 24.` : 'Ada hasil pecahan atau pembagian dengan nol. Semua hasil operasi harus bilangan bulat.'}</p>
      <div class="duo"><button class="btn primary" data-act="sretry">Coba lagi</button><button class="btn" data-act="sshow">Lihat jawaban</button></div></div>`;
  } else {
    lower = `<div class="panel shown"><h2>Salah satu jawaban</h2>
      <code>${esc(pretty(solo.example))} = 24</code>
      <button class="btn primary big" data-act="snext">Soal berikutnya</button></div>`;
  }
  return `
  <section class="screen play solo">
    ${miniHeader('Latihan solo')}
    <div class="stats">
      <div><b>${st.solved}</b><span>Benar</span></div>
      <div><b>${st.streak}</b><span>Beruntun</span></div>
      <div><b>${st.best ? (st.best / 1000).toFixed(1).replace('.', ',') : '–'}</b><span>Tercepat (detik)</span></div>
    </div>
    <div class="timer"><span>Waktu <time id="sclock">0:00</time></span><label class="parens">Kurung ( ) ${switchBtn}</label></div>
    ${card(solo.numbers)}
    ${answerBox(toks, solo.status !== 'play', solo.status === 'shown' ? 'Soal ini dilewati' : 'Jawaban terkunci')}
    ${lower}
  </section>`;
}

/* ---------- Solver: cek apakah 4 kartu remi bisa jadi 24 ---------- */
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const cardValue = (c) => (c === 'A' ? 1 : c === 'J' ? (solver.faceTen ? 10 : 11) : c === 'Q' ? (solver.faceTen ? 10 : 12) : c === 'K' ? (solver.faceTen ? 10 : 13) : +c);

function solveCards() {
  solver.all = false;
  solver.result = solver.cards.length === 4 ? allSolutions(solver.cards.map(cardValue)) : null;
  if (solver.result) play(solver.result.length ? 'cheer' : 'wrong');
}

function solverView() {
  const counts = {};
  solver.cards.forEach((c) => { counts[c] = (counts[c] || 0) + 1; });
  const r = solver.result;
  const list = r ? (solver.all ? r : r.slice(0, 6)) : [];
  const f = solver.faceTen;
  const values = solver.cards.filter((c) => !/^\d+$/.test(c) || c === '10').map((c) => `${c} = ${cardValue(c)}`);
  let result;
  if (!r) result = `<p class="verdict wait">${solver.cards.length ? `Pilih ${4 - solver.cards.length} kartu lagi.` : 'Ketuk kartu di bawah sesuai kartu yang kamu pegang.'}</p>`;
  else if (r.length) {
    result = `<div class="verdict yes"><strong>Bisa jadi 24!</strong><span>${r.length} cara</span></div>
      <ul class="ways">${list.map((w) => `<li>${esc(pretty(w.expr))} <small>= 24</small></li>`).join('')}</ul>
      ${r.length > list.length ? `<button class="btn small ghost" data-act="allWays">Lihat semua (${r.length})</button>` : ''}`;
  } else {
    result = `<div class="verdict no"><strong>Tidak bisa jadi 24</strong><span>Tidak ada susunan + − × ÷ dengan hasil bilangan bulat dari keempat kartu ini yang hasilnya 24. Tarik kartu lagi.</span></div>`;
  }
  return `
  <section class="screen solver">
    ${miniHeader('Cek kartu 24')}
    <p class="lead">Pilih 4 kartu yang keluar. A = 1, J = ${f ? 10 : 11}, Q = ${f ? 10 : 12}, K = ${f ? 10 : 13}.</p>
    <div class="slots">
      ${[0, 1, 2, 3].map((i) => (solver.cards[i]
        ? `<button class="slot filled" data-act="unpick" data-i="${i}" aria-label="Hapus kartu ${solver.cards[i]}">${solver.cards[i]}</button>`
        : '<span class="slot"></span>')).join('')}
    </div>
    <div class="deck">
      ${RANKS.map((c) => `<button class="rank" data-act="pick" data-c="${c}" ${solver.cards.length >= 4 || (counts[c] || 0) >= 4 ? 'disabled' : ''}>${c}</button>`).join('')}
    </div>
    <div class="setting"><span>J, Q, K bernilai 10</span>
      <button class="switch" role="switch" aria-checked="${f}" data-act="faceTen" aria-label="J, Q, K bernilai 10"><i></i></button>
    </div>
    ${values.length && r ? `<p class="values">Nilai kartu: ${values.join(', ')}</p>` : ''}
    <div class="result" aria-live="polite">${result}</div>
    <div class="foot"><button class="btn ghost" data-act="clearCards" ${solver.cards.length ? '' : 'disabled'}>Kosongkan kartu</button></div>
  </section>`;
}

/** Layar memuat: saat game dibuka, dan saat menyambung ke room. */
function syncLoader() {
  const text = booting ? 'Memuat game…' : busy ? 'Menyambungkan ke room…' : '';
  const el = $('#loader');
  if (!el) return;
  if (text) $('#loader-text').textContent = text;
  el.classList.toggle('on', !!text);
  el.classList.toggle('soon', !booting); // layar pembuka langsung tampil; layar sambungan menunggu sebentar
  el.setAttribute('aria-hidden', text ? 'false' : 'true');
}

function render() {
  syncLoader();
  const views = { lobby: lobbyView, play: playView, challenge: challengeView, reveal: revealView, final: finalView };
  const html = state && me ? views[state.phase]() : screen === 'solo' && solo ? soloView() : screen === 'solver' ? solverView() : homeView();
  if (html !== lastHtml) {
    // Pertahankan isian di halaman awal saat digambar ulang.
    const typed = ['name', 'code'].map((id) => $(`#${id}`)?.value);
    lastHtml = html;
    app.innerHTML = html;
    ['name', 'code'].forEach((id, i) => { if (typed[i] != null && $(`#${id}`)) $(`#${id}`).value = typed[i]; });
  }
  tickClock();
}

function tickClock() {
  if (!state && screen === 'solo' && solo) {
    const c = $('#sclock');
    if (c) c.textContent = clockText(solo.status === 'right' || solo.status === 'shown' ? solo.elapsed : Date.now() - solo.startedAt);
    return;
  }
  const clock = $('#clock');
  if (!clock || !state) return;
  const left = Math.max(0, deadline - Date.now());
  const s = Math.ceil(left / 1000);
  clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const total = state.phase === 'challenge' ? CHALLENGE_MS : state.settings.minutes * 60000;
  $('#fill').style.transform = `scaleX(${Math.min(1, left / total)})`;
  clock.closest('.screen').classList.toggle('urgent', s <= 10);
  const limit = state.phase === 'play' ? 10 : state.phase === 'challenge' ? 8 : 0;
  if (limit && me && s > 0 && s <= limit && s !== lastTick) { lastTick = s; play('tick', { alt: s % 2 === 0, urgent: s <= 3 }); }
}

function updateBanner() {
  const el = $('#banner');
  let text = '';
  if (me && state) {
    if (!connected) text = 'Sambungan terputus, mencoba lagi…';
    else if (!me.isHost && Date.now() - lastHeard > 9000) text = 'Host tidak merespons. Minta host membuka game-nya.';
  }
  el.textContent = text;
  el.hidden = !text;
}

/* ---------- Dialog ---------- */
function sheet(html) {
  const d = $('#sheet');
  d.innerHTML = `${html}<button class="btn ghost" data-act="close">Tutup</button>`;
  d.showModal();
}
const RULES = `<h2>Cara main</h2>
  <ul class="rules">
    <li>Tiap sesi ada 4 angka (1–9). Pakai semuanya, masing-masing sekali, dengan + − × ÷ sampai hasilnya 24.</li>
    <li>Kali dan bagi dihitung lebih dulu daripada tambah dan kurang.</li>
    <li>Hasil setiap operasi harus <b>bilangan bulat</b>, tanpa pecahan atau koma. Jadi 8 ÷ 4 boleh, 8 ÷ 3 tidak boleh.</li>
    <li>Sudah ketemu? Susun jawabanmu lalu tekan <b>Saya tahu!</b> Ikonmu akan bergetar di layar pemain lain, tapi jawabanmu tidak terlihat.</li>
    <li>Sesi selesai saat waktu habis, atau saat tinggal 1 pemain yang belum menjawab.</li>
    <li>Pemain yang belum tahu: satu orang dipilih acak untuk menentukan siapa yang ditantang (atau melewatinya).</li>
    <li>Menekan bel dan tidak ditantang: <b>+1</b>, benar atau salah. Ditantang dan benar: <b>+2</b>. Ditantang dan salah: <b>−2</b>.</li>
    <li>Terlambat menekan bel: <b>−1</b>. Benar atau salahnya diungkap di akhir sesi.</li>
    <li>Pakai tombol chat untuk memanas-manasi lawan.</li>
  </ul>`;

function installHelp() {
  if (installPrompt) { installPrompt.prompt(); installPrompt = null; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  sheet(`<h2>Pasang di HP</h2><ol class="rules">${ios
    ? '<li>Buka halaman ini di Safari.</li><li>Tekan tombol <b>Bagikan</b> (kotak dengan panah ke atas).</li><li>Pilih <b>Tambah ke Layar Utama</b>, lalu <b>Tambah</b>.</li>'
    : '<li>Buka halaman ini di Chrome.</li><li>Tekan menu <b>⋮</b> di kanan atas.</li><li>Pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.</li>'}</ol>`);
}

/* ---------- Aksi tombol ---------- */
async function enter(fn) {
  busy = true; notice = ''; render();
  try {
    await fn();
    keepAwake();
  } catch (e) {
    const msg = e.message === 'offline' ? 'Tidak bisa tersambung ke server. Cek internetmu lalu coba lagi.' : e.message;
    net?.close();
    net = me = null;
    timers.forEach(clearInterval); timers = [];
    notice = msg;
  }
  busy = false; render();
}

function takeName() {
  const name = $('#name').value.trim().slice(0, 14);
  if (!name) { notice = 'Isi namamu dulu.'; render(); $('#name').focus(); return null; }
  store.set('localStorage', 'g24name', name);
  return name;
}

const saveDraft = () => store.set('sessionStorage', 'g24draft', { code: state.code, round: state.round, tokens, sent });

const actions = {
  create() { const name = takeName(); if (name) enter(() => startHost(name)); },
  join() {
    const name = takeName();
    if (!name) return;
    const code = cleanCode($('#code').value);
    if (code.length < CODE_LENGTH) { notice = `Kode room terdiri dari ${CODE_LENGTH} huruf/angka.`; return render(); }
    enter(() => startPlayer(code, name));
  },
  resume() { resume(store.get('localStorage', 'g24')); },
  pickAvatar() {
    const mineNow = state ? avatarIdOf(me.pid) : myAvatarPref();
    const owner = (id) => state?.players.find((p) => p.avatar === id && p.id !== me.pid);
    // Di beranda, nama yang sudah diketik jangan hilang saat layar digambar ulang.
    const typed = $('#name')?.value.trim().slice(0, 14);
    if (typed) store.set('localStorage', 'g24name', typed);
    sheet(`<h2>Pilih avatar</h2>
      <div class="avatar-grid" role="radiogroup" aria-label="Avatar">
        ${AVATARS.map((a) => {
          const taken = owner(a.id);
          return `<button class="opt ${a.id === mineNow ? 'on' : ''}" role="radio" aria-checked="${a.id === mineNow}" data-act="setAvatar" data-id="${a.id}" ${taken ? 'disabled' : ''}>
            <span class="ava xl" style="--c:${a.bg}">${avatarSvg(a.id)}</span><small>${taken ? esc(taken.name) : esc(a.name)}</small></button>`;
        }).join('')}
      </div>
      ${state ? '<p class="hint">Avatar yang sudah dipakai pemain lain tidak bisa dipilih.</p>' : '<p class="hint">Avatar ini dipakai saat membuat atau masuk room.</p>'}`);
  },
  setAvatar(el) {
    const id = el.dataset.id;
    if (!validAvatar(id)) return;
    store.set('localStorage', 'g24avatar', id);
    $('#sheet').close();
    if (state && me) toHost({ t: 'avatar', avatar: id });
    else render();
  },
  rules() { sheet(RULES); },
  install: installHelp,
  close() { $('#sheet').close(); },
  scores() { sheet(`<h2>Skor</h2>${scoreList()}`); },
  chat() { unread = 0; renderChat(); $('#chat').showModal(); $('#chatlog').scrollTop = 1e9; render(); },
  closeChat() { $('#chat').close(); },
  quick(el) { sendChat(el.dataset.text); },
  exit() {
    sheet(`<h2>Keluar dari room?</h2><p>${me.isHost ? 'Kamu host, jadi permainan berakhir untuk semua pemain.' : 'Poinmu di ronde ini tidak bisa dilanjutkan.'}</p>
      <button class="btn danger" data-act="confirmExit">${me.isHost ? 'Tutup room' : 'Keluar'}</button>`);
  },
  confirmExit() { $('#sheet').close(); leave(); },
  async share() {
    const url = `${location.origin}${location.pathname}?room=${state.code}`;
    const text = `Ayo main Game 24! Kode room: ${state.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Game 24', text, url });
      else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Undangan disalin'); }
    } catch {}
  },
  step(el) { room.setSettings({ [el.dataset.key]: room.settings[el.dataset.key] + +el.dataset.d }); broadcast(); },
  parens() { room.setSettings({ parens: !room.settings.parens }); broadcast(); },
  kick(el) { room.remove(el.dataset.id); broadcast(); },
  start() { if (room.start(Date.now())) broadcast(); },
  next() { room.next(Date.now()); broadcast(); },
  again() { room.again(); broadcast(); },
  sound() { setMuted(!isMuted()); if (!isMuted()) { unlock(); play('pop'); } render(); },
  goHome() { screen = 'home'; render(); },
  goSolo() { screen = 'solo'; if (!solo) newSolo(); render(); window.scrollTo(0, 0); },
  goSolver() { screen = 'solver'; render(); window.scrollTo(0, 0); },
  /* mode solo */
  snum(el) { const i = +el.dataset.i; solo.tokens.push({ c: String(solo.numbers[i]), i }); play('press'); render(); },
  skey(el) { solo.tokens.push({ c: el.dataset.c }); play('press'); render(); },
  sback() { solo.tokens.pop(); play('press'); render(); },
  sclear() { solo.tokens = []; play('press'); render(); },
  sknow() {
    const expr = exprOf(solo.tokens), st = soloStats();
    solo.elapsed = Date.now() - solo.startedAt;
    if (isCorrect(expr, solo.numbers, soloParens)) {
      solo.record = st.best > 0 && solo.elapsed < st.best;
      saveSolo({ solved: st.solved + 1, streak: st.streak + 1, bestStreak: Math.max(st.bestStreak, st.streak + 1), best: st.best ? Math.min(st.best, solo.elapsed) : solo.elapsed });
      solo.status = 'right';
      play('cheer');
    } else {
      const r = evaluate(expr, soloParens);
      solo.value = r?.value ? fracText(r.value) : '';
      solo.status = 'wrong';
      play('wrong');
    }
    render();
  },
  sretry() { solo.tokens = []; solo.status = 'play'; render(); },
  sshow() {
    if (solo.status !== 'right') saveSolo({ skipped: soloStats().skipped + 1, streak: 0 });
    solo.example = solve(solo.numbers, soloParens);
    solo.elapsed = Date.now() - solo.startedAt;
    solo.status = 'shown';
    render();
  },
  sskip() { saveSolo({ skipped: soloStats().skipped + 1, streak: 0 }); newSolo(); play('pop'); render(); },
  snext() { newSolo(); play('pop'); render(); },
  sparens() { soloParens = !soloParens; store.set('localStorage', 'g24soloParens', soloParens); solo.recent = []; newSolo(); render(); },
  /* solver kartu */
  pick(el) { solver.cards.push(el.dataset.c); play('press'); solveCards(); render(); },
  unpick(el) { solver.cards.splice(+el.dataset.i, 1); play('press'); solveCards(); render(); },
  clearCards() { solver.cards = []; solveCards(); render(); },
  faceTen() { solver.faceTen = !solver.faceTen; store.set('localStorage', 'g24faceTen', solver.faceTen); solveCards(); render(); },
  allWays() { solver.all = true; render(); },
  num(el) { const i = +el.dataset.i; tokens.push({ c: String(state.numbers[i]), i }); play('press'); saveDraft(); render(); },
  key(el) { tokens.push({ c: el.dataset.c }); play('press'); saveDraft(); render(); },
  back() { tokens.pop(); play('press'); saveDraft(); render(); },
  clear() { tokens = []; play('press'); saveDraft(); render(); },
  know() {
    play('bell', { n: Math.max(0, state.players.findIndex((p) => p.id === me.pid)) });
    sent = { round: state.round, expr: expression() };
    saveDraft();
    toHost({ t: 'know', round: sent.round, expr: sent.expr });
    render();
  },
  challenge(el) {
    myPick = el.dataset.id;
    toHost({ t: 'challenge', round: state.round, target: myPick });
    render();
  },
  done() { myDone = state.round; toHost({ t: 'done', round: state.round }); render(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act]?.(el);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'code') actions.join();
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'code') e.target.value = cleanCode(e.target.value);
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'chatform') return;
  e.preventDefault();
  sendChat($('#chatinput').value);
  $('#chatinput').value = '';
});
// Ketukan pertama diabaikan sebentar supaya pop up tidak tertutup tanpa sengaja oleh jari yang masih menekan tombol.
$('#popup').addEventListener('click', () => { if (Date.now() - popupOpenedAt > 1200) $('#popup').close(); });
$('#quick').innerHTML = QUICK.map((t) => `<button type="button" data-act="quick" data-text="${esc(t)}">${esc(t)}</button>`).join('');
$('#chatinput').maxLength = CHAT_MAX;
for (const ev of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(ev, unlock, { capture: true, passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !me) return;
  keepAwake();
  if (me.isHost) broadcast();
  else net?.send('h', { t: 'hello', pid: me.pid, name: me.name, avatar: myAvatarPref() });
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

function resume(saved) {
  if (!saved) return;
  enter(() => (saved.isHost ? startHost(saved.name, saved) : startPlayer(saved.code, saved.name, saved.pid)));
}

setInterval(() => { tickClock(); updateBanner(); }, 250);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

render();
// Layar pembuka tampil minimal ~1 detik sejak halaman dibuka, atau sampai font siap (maksimal 3 detik).
Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 3000))]).then(() => {
  setTimeout(() => { booting = false; syncLoader(); }, Math.max(0, 1100 - performance.now()));
});
const previous = store.get('sessionStorage', 'g24');
if (previous?.code) resume(previous);
