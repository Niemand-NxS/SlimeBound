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

// ---------------- MQTT über WebSocket (öffentlicher Broker, ohne Konto/Schlüssel/Regeln) ----------------
// Themen: nxs/mucoria/v1/{room}/p/{uid} (mein Zustand, retained; wird beim Verlassen und per Letzter-Wille geleert),
//         .../w (Welt-Snapshot des Hosts), .../m (kurzlebige Ereignisse). Unverschlüsselt und offen: jeder kann mitlesen
// und senden. Für ein Hobbyspiel ok, kein Schutz vor Manipulation (der Host-Vertrauens-Ansatz gilt ohnehin).
export const MQTT_URLS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export class MqttTransport extends Emitter {
  constructor(uid, urls = MQTT_URLS) { super(); this.uid = uid; this.urls = (typeof window !== 'undefined' && window.NXS_NET ? window.NXS_NET.mq([].concat(urls)) : [].concat(urls)); // NxS-Net: erst Relay, direkt wird nebenbei getestet
    this.peers = new Map(); this.seen = new Map(); this.connected = false; }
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
        if (typeof window !== 'undefined' && window.NXS_NET && !window.NXS_NET.isRelay(url)) window.NXS_NET.set('mq', true);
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
        if (m.rtc) { if (this._signal) this._signal(m); return; }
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

// ---------------- WebRTC direkt + MQTT als Verabredung/Rückfall ----------------
// Spielerdaten laufen direkt zwischen den Browsern (Datenkanal, ohne Wiederholung: wenig Verzögerung).
// MQTT bleibt für Anwesenheit/Signalisierung und als Rückfall, falls keine direkte Verbindung zustande kommt.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
export class RtcMqttTransport extends MqttTransport {
  constructor(uid, urls) {
    super(uid, urls);
    this.links = new Map(); this.early = new Map(); this.retry = new Map(); this.recent = new Set();
    this.rtcOk = typeof RTCPeerConnection === 'function';
    this.merges = this.rtcOk; // Spielerzustand darf als Teil-Paket gesendet werden (Empfänger führt zusammen)
  }
  rtcCount() { let n = 0; for (const L of this.links.values()) if (L.open) n++; return n; }
  async join(room) {
    await super.join(room);
    if (!this.rtcOk) return;
    this.on('peers', () => this._scan());
    this.on('bye', (id) => this._drop(id, 0));
    this._rtcT = setInterval(() => this._scan(), 2000);
    this._scan();
  }
  emit(k, ...a) {
    if (k === 'msg' && a[0] && a[0].id) { if (this.recent.has(a[0].id)) return; this.recent.add(a[0].id); if (this.recent.size > 200) this.recent.delete(this.recent.values().next().value); }
    super.emit(k, ...a);
  }
  _scan() {
    const now = Date.now();
    for (const id of this.peers.keys()) {
      if (this.links.has(id) || this.uid > id || (this.retry.get(id) || 0) > now) continue;
      this._open(id).catch(() => this._drop(id));
    }
    for (const [id, L] of this.links) if (!L.open && now - L.t > 12000) this._drop(id);
  }
  _sig(id, kind, data) { if (this.c && this.connected) this.c.publish(this._topic('m'), JSON.stringify({ rtc: 1, to: id, from: this.uid, kind, data }), { qos: 0 }); }
  _make(id, initiator) {
    this._drop(id, 0);
    const pc = new RTCPeerConnection({ iceServers: (typeof window !== 'undefined' && window.NXS_NET ? window.NXS_NET.iceNow() : ICE) });
    const L = { pc, u: null, r: null, open: false, pend: this.early.get(id) || [], t: Date.now() };
    this.early.delete(id);
    this.links.set(id, L);
    pc.onicecandidate = (e) => { if (e.candidate) this._sig(id, 'ice', e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') { if (this.links.get(id) === L) this._drop(id); }
      else if (st === 'disconnected') setTimeout(() => { if (this.links.get(id) === L && pc.connectionState !== 'connected') this._drop(id); }, 5000);
    };
    const wire = (ch) => {
      if (ch.label === 'u') L.u = ch; else L.r = ch;
      ch.onmessage = (e) => this._recv(id, e.data);
      const upd = () => { const was = L.open; L.open = !!(L.u && L.r && L.u.readyState === 'open' && L.r.readyState === 'open'); if (was !== L.open) this.emit('rtc', id, L.open); };
      ch.onopen = upd; ch.onclose = upd;
    };
    pc.ondatachannel = (e) => wire(e.channel);
    if (initiator) { wire(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 })); wire(pc.createDataChannel('r')); }
    return L;
  }
  async _open(id) {
    const L = this._make(id, true);
    const o = await L.pc.createOffer();
    await L.pc.setLocalDescription(o);
    this._sig(id, 'offer', { type: o.type, sdp: o.sdp });
  }
  async _signal(m) {
    const id = m.from;
    try {
      if (m.kind === 'offer') {
        const L = this._make(id, false);
        await L.pc.setRemoteDescription(m.data);
        for (const c of L.pend.splice(0)) await L.pc.addIceCandidate(c).catch(() => {});
        const a = await L.pc.createAnswer();
        await L.pc.setLocalDescription(a);
        this._sig(id, 'answer', { type: a.type, sdp: a.sdp });
      } else if (m.kind === 'answer') {
        const L = this.links.get(id);
        if (!L || L.pc.signalingState !== 'have-local-offer') return;
        await L.pc.setRemoteDescription(m.data);
        for (const c of L.pend.splice(0)) await L.pc.addIceCandidate(c).catch(() => {});
      } else if (m.kind === 'ice') {
        const L = this.links.get(id);
        if (!L) { const q = this.early.get(id) || []; q.push(m.data); this.early.set(id, q.slice(-30)); return; }
        if (L.pc.remoteDescription) await L.pc.addIceCandidate(m.data).catch(() => {}); else L.pend.push(m.data);
      }
    } catch { this._drop(id); }
  }
  _drop(id, cool = 8000) {
    const L = this.links.get(id);
    this.links.delete(id);
    if (cool) this.retry.set(id, Date.now() + cool);
    if (!L) return;
    const was = L.open; L.open = false;
    try { L.u && L.u.close(); L.r && L.r.close(); L.pc.close(); } catch { /* egal */ }
    if (was) this.emit('rtc', id, false);
  }
  _recv(id, data) {
    let d; try { d = JSON.parse(data); } catch { return; }
    if (!d || typeof d !== 'object') return;
    if (d.k === 's' && d.v) { this.peers.set(id, { ...(this.peers.get(id) || {}), ...d.v }); this.seen.set(id, Date.now()); this.emit('peers', this.peers); }
    else if (d.k === 'w' && d.v && d.v.host !== this.uid) this.emit('world', d.v, d.v.host);
    else if (d.k === 'm' && d.v) { if (d.v.to && d.v.to !== this.uid) return; this.emit('msg', d.v, d.v.from || id); }
  }
  // sendet an alle direkt verbundenen Spieler; true, wenn wirklich alle bekannten Spieler direkt erreicht wurden
  _direct(kind, v, reliable, only) {
    const str = JSON.stringify({ k: kind, v });
    let all = true;
    for (const id of only ? [only] : this.peers.keys()) {
      const L = this.links.get(id);
      const ch = L && L.open ? (reliable ? L.r : L.u) : null;
      if (ch && ch.readyState === 'open') { try { ch.send(str); continue; } catch { /* Rückfall */ } }
      all = false;
    }
    return all;
  }
  setState(o) {
    if (!this.rtcOk) return super.setState(o);
    this._full = { ...(this._full || {}), ...o }; // vollständiger Zustand für Broker/Nachzügler
    this.state = this._full;
    const all = this._direct('s', o, false);
    if (!all || Date.now() - (this._lastPub || 0) > 2000) super.setState(this._full);
  }
  setWorld(o) {
    if (!this.rtcOk) return super.setWorld(o);
    const all = this._direct('w', { ...o, host: this.uid }, false);
    if (!all) super.setWorld(o);
  }
  sendMsg(m) {
    if (!this.rtcOk) return super.sendMsg(m);
    const full = { ...m, from: this.uid, ts: Date.now(), id: this.uid.slice(0, 4) + Math.random().toString(36).slice(2, 9) };
    const all = this._direct('m', full, true, m.to);
    if (!all) super.sendMsg({ ...m, id: full.id });
  }
  leave() {
    clearInterval(this._rtcT);
    for (const id of [...this.links.keys()]) this._drop(id, 0);
    super.leave();
  }
}
