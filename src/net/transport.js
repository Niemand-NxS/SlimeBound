// Transportschicht: trennt Netzwerk (Wege) von Spiellogik. Drei Implementierungen mit gleicher Schnittstelle:
//  - MemoryHub/MemoryTransport: für Unit-Tests (deterministisch, mit Verzögerung/Verlust/Umsortierung steuerbar)
//  - BroadcastTransport: BroadcastChannel, mehrere Tabs desselben Browsers (lokaler Test, ohne Server)
//  - RtdbTransport: Firebase Realtime Database (Produktivweg; in der Sandbox NICHT live getestet)
// Schnittstelle: join(room), setState(o), setWorld(o), sendMsg(m), leave(), on(kind, fn) mit kind in
// 'peers' (Map uid -> letzter Zustand), 'world' (Snapshot des Hosts), 'msg' (Ereignis an mich/alle), 'bye' (uid).
class Emitter {
  constructor() { this.h = {}; }
  on(k, fn) { (this.h[k] ||= []).push(fn); return this; }
  emit(k, ...a) { for (const fn of this.h[k] || []) fn(...a); }
}

// ---------------- Memory ----------------
export class MemoryHub {
  constructor() { this.rooms = new Map(); this.queue = []; this.now = 0; this.latency = 0; this.drop = 0; }
  transport(uid) { return new MemoryTransport(this, uid); }
  _send(room, from, kind, payload, to) {
    this.queue.push({ at: this.now + this.latency, room, from, kind, payload, to });
  }
  // Zustellung aller fälligen Nachrichten; time in Sekunden
  pump(now = this.now) {
    this.now = now;
    const due = this.queue.filter((q) => q.at <= now);
    this.queue = this.queue.filter((q) => q.at > now);
    for (const q of due) {
      if (this.drop && Math.random() < this.drop && q.kind === 'state') continue;
      for (const t of this.rooms.get(q.room) || []) if (t.uid !== q.from && (!q.to || q.to === t.uid)) t._recv(q.kind, q.from, q.payload);
    }
  }
}
export class MemoryTransport extends Emitter {
  constructor(hub, uid) { super(); this.hub = hub; this.uid = uid; this.room = null; this.peers = new Map(); }
  async join(room) {
    this.room = room;
    if (!this.hub.rooms.has(room)) this.hub.rooms.set(room, new Set());
    this.hub.rooms.get(room).add(this);
  }
  setState(o) { this.hub._send(this.room, this.uid, 'state', o); }
  setWorld(o) { this.hub._send(this.room, this.uid, 'world', o); }
  sendMsg(m) { this.hub._send(this.room, this.uid, 'msg', m, m.to); }
  leave() {
    this.hub.rooms.get(this.room)?.delete(this);
    this.hub._send(this.room, this.uid, 'bye', null);
    this.hub.pump();
  }
  _recv(kind, from, payload) {
    if (kind === 'state') { this.peers.set(from, payload); this.emit('peers', this.peers); }
    else if (kind === 'world') this.emit('world', payload, from);
    else if (kind === 'msg') this.emit('msg', payload, from);
    else if (kind === 'bye') { this.peers.delete(from); this.emit('bye', from); this.emit('peers', this.peers); }
  }
}

// ---------------- BroadcastChannel (Tabs) ----------------
export class BroadcastTransport extends Emitter {
  constructor(uid) { super(); this.uid = uid; this.peers = new Map(); this.ch = null; this.state = null; }
  async join(room) {
    this.room = room;
    this.ch = new BroadcastChannel('mucoria:' + room);
    this.ch.onmessage = (e) => {
      const m = e.data;
      if (!m || m.from === this.uid) return;
      if (m.k === 'state') { this.peers.set(m.from, m.p); this.emit('peers', this.peers); }
      else if (m.k === 'world') this.emit('world', m.p, m.from);
      else if (m.k === 'msg') { if (!m.to || m.to === this.uid) this.emit('msg', m.p, m.from); }
      else if (m.k === 'bye') { this.peers.delete(m.from); this.emit('bye', m.from); this.emit('peers', this.peers); }
      else if (m.k === 'hello' && this.state) this.ch.postMessage({ k: 'state', from: this.uid, p: this.state });
    };
    this.ch.postMessage({ k: 'hello', from: this.uid });
    // Herzschlag: sendet den Zustand auch bei gedrosseltem Hintergrund-Tab weiter, damit man nicht als „weg“ gilt
    this._unload = () => this.leave();
    addEventListener('pagehide', this._unload);
  }
  setState(o) { this.state = o; this.ch?.postMessage({ k: 'state', from: this.uid, p: o }); }
  setWorld(o) { this.ch?.postMessage({ k: 'world', from: this.uid, p: o }); }
  sendMsg(m) { this.ch?.postMessage({ k: 'msg', from: this.uid, to: m.to, p: m }); }
  leave() {
    if (!this.ch) return;
    this.ch.postMessage({ k: 'bye', from: this.uid });
    this.ch.close();
    this.ch = null;
    removeEventListener('pagehide', this._unload);
  }
}

// ---------------- Firebase Realtime Database ----------------
// Pfade: rooms/{room}/players/{uid} (mein Zustand, wird bei Verbindungsabbruch gelöscht),
//        rooms/{room}/world (Snapshot des Hosts), rooms/{room}/msgs/{pushId} (Ereignisse, kurzlebig).
export class RtdbTransport extends Emitter {
  constructor(uid, rtdb) { super(); this.uid = uid; this.db = rtdb; this.peers = new Map(); this.unsubs = []; }
  async join(room) {
    const m = await import('firebase/database');
    this.m = m;
    this.room = room;
    const base = `rooms/${room}`;
    this.me = m.ref(this.db, `${base}/players/${this.uid}`);
    m.onDisconnect(this.me).remove();
    const joinedAt = Date.now();
    this.unsubs.push(m.onValue(m.ref(this.db, '.info/connected'), (snap) => { this.connected = !!snap.val(); this.emit('conn', this.connected); }));
    this.unsubs.push(m.onValue(m.ref(this.db, `${base}/players`), (snap) => {
      const v = snap.val() || {};
      const gone = [...this.peers.keys()].filter((k) => !(k in v) || k === this.uid);
      for (const k of gone) { this.peers.delete(k); this.emit('bye', k); }
      for (const [k, st] of Object.entries(v)) if (k !== this.uid) this.peers.set(k, st);
      this.emit('peers', this.peers);
    }, (err) => this.emit('error', err)));
    this.unsubs.push(m.onValue(m.ref(this.db, `${base}/world`), (snap) => { const w = snap.val(); if (w && w.host !== this.uid) this.emit('world', w, w.host); }));
    this.msgs = m.ref(this.db, `${base}/msgs`);
    this.unsubs.push(m.onChildAdded(m.query(this.msgs, m.limitToLast(50)), (snap) => {
      const v = snap.val();
      if (!v || v.from === this.uid || v.ts < joinedAt - 1000) return;
      if (v.to && v.to !== this.uid) return;
      this.emit('msg', v, v.from);
    }));
  }
  setState(o) { this.m && this.m.set(this.me, o); }
  setWorld(o) { this.m && this.m.set(this.m.ref(this.db, `rooms/${this.room}/world`), { ...o, host: this.uid }); }
  sendMsg(msg) {
    if (!this.m) return;
    const r = this.m.push(this.msgs, { ...msg, from: this.uid, ts: Date.now() });
    setTimeout(() => this.m.remove(r), 6000); // Ereignisse sind nur kurz relevant
  }
  leave() {
    if (!this.m) return;
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.m.remove(this.me);
    this.m = null;
  }
}

// ---------------- MQTT über WebSocket (öffentlicher Broker, ohne Konto/Schlüssel/Regeln) ----------------
// Themen: nxs/mucoria/v1/{room}/p/{uid} (mein Zustand, retained; wird beim Verlassen und per Letzter-Wille geleert),
//         .../w (Welt-Snapshot des Hosts), .../m (kurzlebige Ereignisse). Unverschlüsselt und offen: jeder kann mitlesen
// und senden. Für ein Hobbyspiel ok, kein Schutz vor Manipulation (der Host-Vertrauens-Ansatz gilt ohnehin).
export const MQTT_URLS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export class MqttTransport extends Emitter {
  constructor(uid, urls = MQTT_URLS) { super(); this.uid = uid; this.urls = [].concat(urls); this.peers = new Map(); this.seen = new Map(); this.connected = false; }
  _topic(s) { return `nxs/mucoria/v1/${this.room}/${s}`; }
  async join(room) {
    const mod = await import('mqtt');
    const connect = mod.connect || mod.default.connect;
    this.room = room;
    const pTopic = this._topic('p/' + this.uid);
    let last;
    for (const url of this.urls) {
      try {
        this.c = await new Promise((resolve, reject) => {
          const c = connect(url, { clientId: 'mc_' + this.uid + '_' + Math.random().toString(36).slice(2, 6), clean: true, reconnectPeriod: 2000, connectTimeout: 6000, keepalive: 20, will: { topic: pTopic, payload: '', retain: true, qos: 0 } });
          const t = setTimeout(() => { c.end(true); reject(new Error('Zeitüberschreitung ' + url)); }, 7000);
          c.once('connect', () => { clearTimeout(t); resolve(c); });
          c.once('error', (e) => { clearTimeout(t); c.end(true); reject(e); });
        });
        break;
      } catch (e) { last = e; }
    }
    if (!this.c) throw last || new Error('kein Broker erreichbar');
    this.connected = true; this.emit('conn', true);
    this.c.on('close', () => { this.connected = false; this.emit('conn', false); });
    this.c.on('connect', () => { this.connected = true; this.emit('conn', true); this.c.subscribe([this._topic('p/+'), this._topic('w'), this._topic('m')]); if (this.state) this.setState(this.state); });
    this.c.on('error', (e) => this.emit('error', e));
    this.c.on('message', (topic, buf) => {
      const sub = topic.slice(this._topic('').length);
      const raw = buf.toString();
      if (sub.startsWith('p/')) {
        const id = sub.slice(2);
        if (id === this.uid) return;
        if (!raw) { if (this.peers.delete(id)) { this.seen.delete(id); this.emit('bye', id); this.emit('peers', this.peers); } return; }
        let v; try { v = JSON.parse(raw); } catch { return; }
        this.peers.set(id, v); this.seen.set(id, Date.now()); this.emit('peers', this.peers);
      } else if (sub === 'w') {
        let w; try { w = JSON.parse(raw); } catch { return; }
        if (w && w.host !== this.uid) this.emit('world', w, w.host);
      } else if (sub === 'm') {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (!m || m.from === this.uid) return;
        if (m.to && m.to !== this.uid) return;
        this.emit('msg', m, m.from);
      }
    });
    await new Promise((res) => this.c.subscribe([this._topic('p/+'), this._topic('w'), this._topic('m')], res));
    // Verwaiste Spieler (Verbindung ohne Abschied verloren) nach 12 s entfernen
    this._gc = setInterval(() => {
      const now = Date.now();
      for (const [id, t] of this.seen) if (now - t > 30000) { this.seen.delete(id); if (this.peers.delete(id)) { this.emit('bye', id); this.emit('peers', this.peers); } }
    }, 3000);
    // Herzschlag: sendet den Zustand auch bei gedrosseltem Hintergrund-Tab weiter, damit man nicht als „weg“ gilt
    this._hb = setInterval(() => { if (this.state && this.connected && Date.now() - (this._lastPub || 0) > 2500) this.setState(this.state); }, 3000);
    this._unload = () => this.leave();
    if (typeof addEventListener === 'function') addEventListener('pagehide', this._unload);
  }
  setState(o) { this.state = o; if (this.c && this.connected) this._lastPub = Date.now(), this.c.publish(this._topic('p/' + this.uid), JSON.stringify(o), { retain: true, qos: 0 }); }
  setWorld(o) { if (this.c && this.connected) this.c.publish(this._topic('w'), JSON.stringify({ ...o, host: this.uid }), { qos: 0 }); }
  sendMsg(m) { if (this.c && this.connected) this.c.publish(this._topic('m'), JSON.stringify({ ...m, from: this.uid, ts: Date.now() }), { qos: 0 }); }
  leave() {
    if (!this.c) return;
    clearInterval(this._gc); clearInterval(this._hb);
    try { this.c.publish(this._topic('p/' + this.uid), '', { retain: true, qos: 0 }); } catch { /* egal */ }
    const c = this.c; this.c = null;
    setTimeout(() => c.end(), 150);
    if (typeof removeEventListener === 'function') removeEventListener('pagehide', this._unload);
  }
}
