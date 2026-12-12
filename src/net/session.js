// Mehrspieler-Sitzung: Anwesenheit, Host-Wahl, Zustandsaustausch, Gegner-Snapshots, Trefferprüfung, Korrekturen.
// Aufteilung (wie im Plan): lokale Simulation = sim.js, Netzwerk-Sync = diese Datei + transport.js,
// autoritative Prüfung = hier im Host (Zwischenlösung, solange es keinen Cloud-Run-/Functions-Server gibt).
import { InterpBuffer } from './interp.js';
import { Predictor } from './reconcile.js';
import { netDamage, netBurn, killReward, hurtPlayer, CFG } from '../game/sim.js';
import { solidCell } from '../game/world.js';

export const MAX_PLAYERS = 5; // Lobby und Dungeon: bis zu 5 Spieler, danach neue Lobby
const SEND_HZ = 15;
const WORLD_HZ = 10;
const FULL_EVERY = 2;
const STALE = 10; // Sekunden ohne Paket bis „veraltet“, doppelt so lange bis zum Entfernen (Tab im Hintergrund, WLAN-Aussetzer)
const DELAY = 0.14; // Wiedergabe-Verzögerung über den Broker (schluckt Schwankungen)
const DELAY_DIRECT = 0.07; // bei direkter WebRTC-Verbindung: kaum Schwankung, also kaum Verzögerung
const EXTRAP = 0.3;
const r2 = (v) => Math.round(v * 100) / 100;

export class Session {
  constructor({ transport, uid, clock = () => performance.now() / 1000, name = 'Schleim' }) {
    this.tr = transport;
    this.uid = uid;
    this.name = name;
    this.clock = clock;
    this.peers = new Map();
    this.seq = Date.now(); // Start nach Zeit, damit ein Neuladen nie „alte“ Paketnummern erzeugt
    this.worldSeq = Date.now();
    this.sendT = 0;
    this.worldT = 0;
    this.fullT = 0;
    this.forceFull = true;
    this.killed = new Map();
    this.predictor = new Predictor();
    this.hostBuf = new InterpBuffer({ delay: DELAY, maxExtrap: EXTRAP });
    this.hostOff = [];
    this.s = null;
    this.full = false;
    this.joinedAt = 0;
    this.log = { corrections: 0, rejectedHits: 0, acceptedHits: 0 };
  }

  async join(room, s) {
    this.s = s;
    this.room = room;
    this.joinedAt = this.clock();
    this.tr.on('peers', (m) => this._ingest(m));
    this.tr.on('world', (w, from) => this._world(w, from));
    this.tr.on('msg', (m, from) => this._msg(m, from));
    this.tr.on('bye', (id) => { this.peers.delete(id); this.forceFull = true; });
    await this.tr.join(room);
  }
  leave() { this.tr.leave(); this.peers.clear(); }

  attach(s) { this.s = s; }
  // Liste der Mitspieler im Raum (für Anzeige im Menü)
  roster() { return this.active().map((p) => ({ id: p.id, name: p.meta.name || 'Schleim', lv: p.meta.lv || 1, sc: p.meta.sc || '' })); }
  active() { return [...this.peers.values()].filter((p) => !p.stale); }
  hostId() { return [this.uid, ...this.active().map((p) => p.id)].sort()[0]; }
  isHost() { return this.hostId() === this.uid; }
  groupMult() { return 1 + 0.5 * this.active().length; }
  recordInput(mx, mz, dt) { return this.predictor.record(mx, mz, dt); }

  // ---------- eingehend ----------
  _ingest(map) {
    const now = this.clock();
    for (const [id, st] of map) {
      if (!st || id === this.uid) continue;
      let p = this.peers.get(id);
      if (!p) {
        if (this.peers.size >= MAX_PLAYERS - 1) { if (this.clock() - this.joinedAt < 3) this.full = true; continue; }
        p = { id, buf: new InterpBuffer({ delay: DELAY, maxExtrap: EXTRAP }), offs: [], recv: now, meta: {}, good: null, tokens: 60, tokT: now, stale: false };
        this.peers.set(id, p);
        this.forceFull = true;
      }
      p.recv = now; // auch Herzschlag-Wiederholungen zählen als „noch da“
      p.stale = false;
      if (st.seq <= p.buf.lastSeq) continue;
      p.offs.push(now - st.t);
      if (p.offs.length > 40) p.offs.shift();
      p.off = Math.min(...p.offs);
      p.meta = { name: String(st.nm || '').slice(0, 16), lv: Math.max(1, Math.min(100, st.lv | 0)), hp: st.hp, mh: st.mh, sh: st.sh, ht: st.ht, sc: typeof st.sc === 'string' ? st.sc.slice(0, 8) : '', g: st.g, rl: st.rl, md: st.md };
      let ok = true;
      if (this.s && this.isHost()) ok = this._plausible(p, st);
      if (ok) p.buf.push({ seq: st.seq, t: st.t, x: st.x, z: st.z, vx: st.vx || 0, vz: st.vz || 0, fa: st.fa || 0 });
      else p.buf.lastSeq = st.seq; // Paket verworfen, Reihenfolge bleibt erhalten
    }
  }
  // Host prüft Bewegung der Mitspieler: Geschwindigkeit und Wände (Zwischenlösung gegen grobes Cheaten)
  _plausible(p, st) {
    const w = this.s.world;
    if (!p.good) { p.good = { x: st.x, z: st.z, t: st.t }; return true; }
    const dt = Math.min(1, Math.max(0, st.t - p.good.t));
    const dist = Math.hypot(st.x - p.good.x, st.z - p.good.z);
    const bad = !Number.isFinite(st.x) || !Number.isFinite(st.z) || dist > CFG.rollSpeed * 1.15 * dt + 0.8 || solidCell(w, Math.floor(st.x), Math.floor(st.z));
    if (bad) {
      this.log.corrections++;
      this.tr.sendMsg({ t: 'correct', to: p.id, x: p.good.x, z: p.good.z, vx: 0, vz: 0, ack: st.ps | 0 });
      return false;
    }
    p.good = { x: st.x, z: st.z, t: st.t };
    return true;
  }

  _msg(m, from) {
    const s = this.s;
    if (m && m.t === 'go') { this.onGo?.({ name: String(m.name || this.peers.get(from)?.meta.name || 'Mitspieler').slice(0, 16), theme: String(m.theme || ''), variant: String(m.variant || 'normal') }); return; }
    if (!s || !m) return;
    const p = this.peers.get(from);
    if (m.t === 'hit' && this.isHost() && s.netMode === 'host' && p) {
      const now = this.clock();
      p.tokens = Math.min(60, p.tokens + (now - p.tokT) * 40);
      p.tokT = now;
      const e = s.enemies.find((x) => x.id === m.id);
      const cap = 60 + (p.meta.lv || 1) * 45;
      const last = p.buf.latest;
      const near = e && last && Math.hypot(last.x - e.x, last.z - e.z) < 18;
      if (p.tokens < 1 || !(m.dmg > 0) || m.dmg > cap || !Number.isFinite(m.dmg) || !near) { this.log.rejectedHits++; return; }
      p.tokens--;
      this.log.acceptedHits++;
      netDamage(s, m.id, m.dmg, this.groupMult());
    } else if (m.t === 'burn' && this.isHost() && s.netMode === 'host' && p) {
      netBurn(s, m.id, +m.t2 || 0, +m.dmg || 0);
    } else if (m.t === 'hurt' && m.to === this.uid) {
      hurtPlayer(s, Math.min(1000, +m.dmg || 0), m.x, m.z);
    } else if (m.t === 'kill' && s.netMode === 'client' && m.e) {
      this.killed.set(m.e.id, this.clock() + 10);
      s.enemies = s.enemies.filter((e) => e.id !== m.e.id);
      killReward(s, { ...m.e, hp: 0 }, true);
    } else if (m.t === 'correct' && m.to === this.uid) {
      this.predictor.reconcile(s.world, s.player, m, CFG.speed * s.stats.speedMult);
    }
  }

  _world(w, from) {
    const s = this.s;
    if (!s || s.netMode !== 'client' || !w || from !== this.hostId()) return;
    const now = this.clock();
    this.hostOff.push(now - w.t);
    if (this.hostOff.length > 40) this.hostOff.shift();
    this.hostBufOff = Math.min(...this.hostOff);
    if (w.seq <= this.hostBuf.lastSeq) return;
    this.hostBuf.lastSeq = w.seq;
    const have = new Map(s.enemies.map((e) => [e.id, e]));
    const seen = new Set();
    for (const r of w.en || []) {
      if (this.killed.has(r.id)) continue;
      seen.add(r.id);
      let e = have.get(r.id);
      if (!e) {
        e = { id: r.id, kx: 0, kz: 0, hitT: 0, shootT: 99, burn: null, cdA: 0, sumT: 0, busy: 0, net: true, buf: new InterpBuffer({ delay: DELAY, maxExtrap: EXTRAP }), x: r.x, z: r.z };
        s.enemies.push(e);
      }
      e.kind = r.k; e.hp = r.hp; e.maxHp = r.mh; e.lvl = r.lv; e.dmg = r.d; e.speed = r.sp; e.aggro = !!r.a; e.boss = r.b; e.phase = r.ph;
      e.expose = r.ex ? 3 : 0; e.r = r.r; e.xp = r.xp; e.gold = r.g; e.room = r.rm;
      e.buf.push({ seq: w.seq, t: w.t, x: r.x, z: r.z });
    }
    if (w.full) s.enemies = s.enemies.filter((e) => seen.has(e.id) && e.net);
    s.eshots = (w.es || []).map((a) => ({ id: a[0], x: a[1], z: a[2], vx: a[3], vz: a[4], life: a[5], dmg: a[6] }));
    s.tele = (w.te || []).map((t) => ({ ...t, kind: t.k, t0: t.t0 }));
    s.netReady = true;
  }

  // ---------- ausgehend / pro Frame ----------
  // Muss jedes Frame vor dem Verbrauch der Ereignisse aufgerufen werden.
  handleEvents(s) {
    for (const ev of s.events) {
      if (ev.type === 'nethit' && s.netMode === 'client') this.tr.sendMsg({ t: 'hit', to: this.hostId(), id: ev.id, dmg: ev.dmg, crit: !!ev.crit });
      else if (ev.type === 'netburn' && s.netMode === 'client') this.tr.sendMsg({ t: 'burn', to: this.hostId(), id: ev.id, t2: ev.t, dmg: ev.dmg });
      else if (ev.type === 'nethurt' && s.netMode === 'host') this.tr.sendMsg({ t: 'hurt', to: ev.to, dmg: ev.dmg, x: ev.x, z: ev.z });
      else if (ev.type === 'kill' && ev.meta && s.netMode === 'host') this.tr.sendMsg({ t: 'kill', e: ev.meta });
    }
  }

  _setRole(s, want) {
    const was = s.netMode;
    if (want === 'client') {
      s.enemies = []; s.eshots = []; s.tele = [];
      s.netReady = false;
      this.hostBuf = new InterpBuffer({ delay: DELAY, maxExtrap: EXTRAP });
      this.hostOff = [];
    } else if (was === 'client') {
      // Host-Wechsel: die zuletzt bekannten Gegner werden übernommen und laufen ab jetzt hier
      for (const e of s.enemies) { e.net = false; delete e.buf; }
      this.forceFull = true;
    }
    s.netMode = want;
  }

  update(s, dt) {
    this.s = s;
    const now = this.clock();
    for (const p of this.peers.values()) if (now - p.recv > STALE) p.stale = true;
    for (const [id, p] of this.peers) if (p.stale && now - p.recv > STALE * 2) { this.peers.delete(id); this.forceFull = true; }
    for (const [id, t] of this.killed) if (t < now) this.killed.delete(id);

    const peers = this.active();
    const multi = peers.length > 0 && s.mode === 'dungeon';
    const want = !multi ? null : this.isHost() ? 'host' : 'client';
    if (want !== s.netMode) this._setRole(s, want);
    s.groupMult = this.groupMult();

    // Positionen der anderen: für Darstellung (interpoliert) und Gegner-Zielwahl (Host)
    s.remotes = [];
    s.others = [];
    for (const p of peers) {
      const want = this.tr.links && this.tr.links.get(p.id)?.open ? DELAY_DIRECT : DELAY;
      p.buf.delay += (want - p.buf.delay) * Math.min(1, dt * 2); // sanft angleichen, kein Ruck
      const smp = p.buf.sample(now - (p.off ?? 0));
      if (!smp) continue;
      s.remotes.push({ id: p.id, x: smp.x, z: smp.z, fa: smp.fa, extrap: smp.extrap, ...p.meta });
      if (p.meta.md === s.mode) s.others.push({ id: p.id, x: smp.x, z: smp.z, alive: (p.meta.hp ?? 1) > 0 });
    }
    if (s.netMode === 'client') {
      for (const e of s.enemies) {
        if (!e.net || !e.buf) continue;
        const smp = e.buf.sample(now - (this.hostBufOff ?? 0));
        if (smp) { e.x = smp.x; e.z = smp.z; }
      }
    }

    // eigener Zustand (15 Hz)
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / SEND_HZ;
      const pl = s.player;
      this.tr.setState({ seq: ++this.seq, ps: this.predictor.seq, t: r2(now), x: r2(pl.x), z: r2(pl.z), vx: r2(pl.vx), vz: r2(pl.vz), fa: r2(Math.atan2(pl.fx, pl.fz)), hp: Math.ceil(pl.hp), mh: pl.maxHp, lv: s.char.level, nm: this.name, sh: s.char.shape, ht: s.char.hat || '', sc: s.char.slime, g: r2(s.stats.growth), rl: pl.rollT > 0 ? 1 : 0, md: s.mode });
    }
    // Gegner-Snapshot (Host, 10 Hz; vollständig alle 2 s oder bei Änderungen der Gruppe)
    if (s.netMode === 'host') {
      this.worldT -= dt;
      this.fullT -= dt;
      if (this.worldT <= 0) {
        this.worldT = 1 / WORLD_HZ;
        const full = this.forceFull || this.fullT <= 0;
        if (full) { this.fullT = FULL_EVERY; this.forceFull = false; }
        this.tr.setWorld(this._build(s, full, now));
      }
    }
  }

  _build(s, full, now) {
    const list = (full ? s.enemies : s.enemies.filter((e) => e.aggro));
    return {
      seq: ++this.worldSeq, t: r2(now), full,
      en: list.map((e) => ({ id: e.id, k: e.kind, x: r2(e.x), z: r2(e.z), hp: e.hp, mh: e.maxHp, lv: e.lvl ?? 1, d: r2(e.dmg ?? 1), sp: e.speed ?? 0, a: e.aggro ? 1 : 0, b: e.boss || 0, ph: e.phase || 1, ex: e.expose > 0 ? 1 : 0, r: e.r ?? 0.55, xp: e.xp ?? 0, g: e.gold ?? 0, rm: e.room ?? 0 })),
      es: s.eshots.map((a) => [a.id, r2(a.x), r2(a.z), r2(a.vx), r2(a.vz), r2(a.life), r2(a.dmg)]),
      te: s.tele.map((t) => ({ id: t.id, k: t.kind, x: r2(t.x), z: r2(t.z), r: t.r ?? 0, dx: t.dx ?? 0, dz: t.dz ?? 0, len: t.len ?? 0, w: t.w ?? 0, t: r2(t.t), t0: t.t0 ?? 1 })),
    };
  }
}
