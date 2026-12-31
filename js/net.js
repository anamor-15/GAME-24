// Sambungan antar HP lewat relay MQTT. Host memegang permainan, pemain hanya mengirim aksi.
import { BROKERS, TOPIC } from './config.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tanpa O/0 dan I/1 agar tidak tertukar
export const CODE_LENGTH = 5;
export const cleanCode = (s) => [...String(s || '').toUpperCase()].filter((c) => ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH);
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ALPHABET[b % 32]).join('');

// Huruf pertama kode menunjukkan relay mana yang dipakai room tersebut.
const brokerOf = (code) => ALPHABET.indexOf(code[0]) % BROKERS.length;
export function newCode(broker) {
  const r = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const firsts = [...ALPHABET].filter((_, i) => i % BROKERS.length === broker);
  return firsts[r[0] % firsts.length] + [...r.slice(1)].map((b) => ALPHABET[b % 32]).join('');
}

function open(url) {
  return new Promise((resolve, reject) => {
    const client = globalThis.mqtt.connect(url, {
      clientId: `g24_${randomId()}`, keepalive: 20, connectTimeout: 7000, reconnectPeriod: 2000,
    });
    const timer = setTimeout(() => { client.end(true); reject(new Error('offline')); }, 8000);
    client.once('connect', () => { clearTimeout(timer); resolve(client); });
    client.on('error', () => {});
  });
}

function channel(client, code, listenTo, onMessage, onStatus) {
  let closed = false; // setelah keluar room, kabar sambungan lama diabaikan
  const base = `${TOPIC}/${code}`;
  const topics = listenTo.map((t) => `${base}/${t}`);
  client.on('message', (topic, payload) => {
    let data;
    try { data = JSON.parse(payload.toString()); } catch { return; }
    onMessage(topic.slice(base.length + 1), data);
  });
  client.on('close', () => { if (!closed) onStatus(false); });
  client.on('connect', () => { client.subscribe(topics); if (!closed) onStatus(true); });
  return new Promise((resolve) => {
    client.subscribe(topics, { qos: 1 }, () => resolve({
      send: (to, data) => client.publish(`${base}/${to}`, JSON.stringify(data), { qos: to === 's' ? 0 : 1 }),
      close: () => { closed = true; client.end(); },
    }));
  });
}

export async function hostChannel(code, onMessage, onStatus) {
  let broker = code ? brokerOf(code) : 0;
  let client;
  for (;;) {
    try { client = await open(BROKERS[broker]); break; }
    catch (e) { if (code || ++broker >= BROKERS.length) throw e; }
  }
  const finalCode = code || newCode(broker);
  const ch = await channel(client, finalCode, ['h'], onMessage, onStatus);
  return { ...ch, code: finalCode };
}

export async function playerChannel(code, pid, onMessage, onStatus) {
  const client = await open(BROKERS[brokerOf(code)]);
  return channel(client, code, ['s', `p/${pid}`], onMessage, onStatus);
}
