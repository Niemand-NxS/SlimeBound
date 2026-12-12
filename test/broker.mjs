// Lokaler MQTT-Broker (WebSocket) für Browser-Tests: node test/broker.mjs [port]
import http from 'node:http';
import aedesPkg from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';
const mk = aedesPkg.Aedes || aedesPkg;
const aedes = mk.createBroker ? await mk.createBroker() : mk();
const server = http.createServer();
new WebSocketServer({ server }).on('connection', (ws) => aedes.handle(createWebSocketStream(ws)));
server.listen(+process.argv[2] || 18830, () => console.log('Broker auf Port', server.address().port));
