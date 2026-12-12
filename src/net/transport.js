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
