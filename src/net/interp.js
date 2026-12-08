// Interpolationspuffer für entfernte Objekte (Spieler, Gegner): Zeitstempel + Sequenznummern,
// Lerp für Position, kürzester Weg für Winkel, begrenzte Extrapolation (kein endloses Weiterlaufen).
export const lerp = (a, b, t) => a + (b - a) * t;
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * t;
}

export class InterpBuffer {
  constructor({ delay = 0.1, maxExtrap = 0.25, cap = 32 } = {}) {
    this.delay = delay; // Wiedergabe liegt bewusst etwas in der Vergangenheit
    this.maxExtrap = maxExtrap;
    this.cap = cap;
    this.snaps = [];
    this.lastSeq = -1;
  }
  // Alte oder doppelte Pakete (seq) werden verworfen. t in Sekunden (Absender-Zeit).
  push(snap) {
    if (snap.seq <= this.lastSeq) return false;
    this.lastSeq = snap.seq;
    this.snaps.push(snap);
    if (this.snaps.length > this.cap) this.snaps.shift();
    return true;
  }
  get latest() { return this.snaps[this.snaps.length - 1] || null; }
  // now = aktuelle Absenderzeit-Schätzung in Sekunden
  sample(now) {
    const s = this.snaps;
    if (!s.length) return null;
    const rt = now - this.delay;
    if (rt <= s[0].t) return { ...s[0], extrap: false };
    for (let i = s.length - 1; i > 0; i--) {
      if (s[i - 1].t <= rt && rt <= s[i].t) {
        const a = s[i - 1], b = s[i];
        const k = (rt - a.t) / Math.max(1e-6, b.t - a.t);
        return { ...b, x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), fa: lerpAngle(a.fa || 0, b.fa || 0, k), extrap: false };
      }
    }
    // Zukunft: kurz anhand der letzten Geschwindigkeit weiterlaufen, danach stehen bleiben
    const l = s[s.length - 1];
    const dt = Math.min(Math.max(0, rt - l.t), this.maxExtrap);
    return { ...l, x: l.x + (l.vx || 0) * dt, z: l.z + (l.vz || 0) * dt, extrap: true };
  }
}
