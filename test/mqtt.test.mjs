// MQTT-Transport gegen einen lokalen Broker (aedes + WebSocket): Zustand, Welt, Ereignisse, Verlassen, Letzter Wille.
// Der öffentliche Broker (emqx/hivemq) ist aus der Sandbox nicht erreichbar und daher NICHT getestet.
import assert from 'node:assert/strict';
import http from 'node:http';
import aedesPkg from 'aedes';
const aedes_ = aedesPkg.Aedes || aedesPkg;
import { WebSocketServer, createWebSocketStream } from 'ws';
import { MqttTransport } from '../src/net/transport.js';

const aedes = aedes_.createBroker ? await aedes_.createBroker() : aedes_();
const server = http.createServer();
const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => aedes.handle(createWebSocketStream(ws)));
await new Promise((r) => server.listen(0, r));
const url = `ws://127.0.0.1:${server.address().port}`;
const wait = (fn, ms = 4000) => new Promise((res, rej) => { const t0 = Date.now(); const i = setInterval(() => { if (fn()) { clearInterval(i); res(); } else if (Date.now() - t0 > ms) { clearInterval(i); rej(new Error('Zeitüberschreitung: ' + fn)); } }, 20); });
let ok = 0;
const test = async (n, f) => { await f(); ok++; console.log('ok - ' + n); };

const A = new MqttTransport('a1', [url]); const B = new MqttTransport('b2', [url]);
await A.join('village_1'); await B.join('village_1');

await test('Zustand: beide sehen sich', async () => {
  A.setState({ x: 1, z: 2, nm: 'A' }); B.setState({ x: 5, z: 6, nm: 'B' });
  await wait(() => A.peers.get('b2')?.x === 5 && B.peers.get('a1')?.x === 1);
});
await test('Retained: Neuankömmling sieht Bestehende sofort', async () => {
  const C = new MqttTransport('c3', [url]); await C.join('village_1');
  await wait(() => C.peers.has('a1') && C.peers.has('b2'));
  C.leave();
  await wait(() => !A.peers.has('c3'));
});
await test('Welt-Snapshot des Hosts kommt bei den anderen an, nicht beim Sender', async () => {
  let got = null, own = 0; B.on('world', (w, h) => { got = [w.seq, h]; }); A.on('world', () => own++);
  A.setWorld({ seq: 7, t: 1, en: [] });
  await wait(() => got);
  assert.deepEqual(got, [7, 'a1']); assert.equal(own, 0);
});
await test('Ereignisse: Broadcast und gezielt', async () => {
  const got = []; B.on('msg', (m, f) => got.push([m.t, f]));
  A.sendMsg({ t: 'go', theme: 'glut' }); A.sendMsg({ t: 'correct', to: 'zz' }); A.sendMsg({ t: 'hit', to: 'b2' });
  await wait(() => got.length >= 2);
  assert.deepEqual(got.map((g) => g[0]), ['go', 'hit']);
});
await test('Räume sind getrennt', async () => {
  const D = new MqttTransport('d4', [url]); await D.join('village_2'); D.setState({ x: 9 });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(A.peers.has('d4'), false); assert.equal(D.peers.size, 0);
  D.leave();
});
await test('Abschied: verlassender Spieler verschwindet', async () => {
  let bye = null; A.on('bye', (id) => { bye = id; });
  B.leave();
  await wait(() => bye === 'b2' && !A.peers.has('b2'));
});
await test('Letzter Wille: abgebrochene Verbindung löscht den Zustand', async () => {
  const E = new MqttTransport('e5', [url]); await E.join('village_1'); E.setState({ x: 3 });
  await wait(() => A.peers.has('e5'));
  E.c.stream.destroy(); // hartes Trennen ohne Abschied
  await wait(() => !A.peers.has('e5'), 6000);
  E.c.end(true);
});
await test('Zweiter Broker wird versucht, wenn der erste nicht erreichbar ist', async () => {
  const F = new MqttTransport('f6', ['ws://127.0.0.1:1', url]); await F.join('village_1');
  assert.ok(F.connected); F.leave();
});
A.leave();
await new Promise((r) => setTimeout(r, 300));
console.log(`\n${ok} MQTT-Tests bestanden`);
process.exit(0);
