// Server relay (MQTT lewat WebSocket) yang menghubungkan para pemain.
// Bawaan: broker publik gratis. Bisa diganti dengan broker milikmu sendiri.
export const BROKERS = globalThis.G24_BROKERS || [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
export const TOPIC = 'g24-permainan/v1';
