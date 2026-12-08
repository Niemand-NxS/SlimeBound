// Client Prediction + Reconciliation: Der Client bewegt sich sofort selbst (Vorhersage). Der Host schickt
// zusätzlich seine geprüfte Position samt letzter bestätigter Eingabe (ack). Der Client wiederholt alle noch
// unbestätigten Eingaben auf der Host-Position und gleicht Abweichungen weich aus.
import { moveOnly } from '../game/sim.js';

export class Predictor {
  constructor() { this.pending = []; this.seq = 0; }
  record(mx, mz, dt) { this.pending.push({ seq: ++this.seq, mx, mz, dt }); if (this.pending.length > 240) this.pending.shift(); return this.seq; }
  // auth: { x, z, vx, vz, ack } vom Host. Gibt den Korrekturvektor und die neue Position zurück.
  reconcile(world, local, auth, speed) {
    this.pending = this.pending.filter((i) => i.seq > auth.ack);
    const p = { x: auth.x, z: auth.z, vx: auth.vx || 0, vz: auth.vz || 0 };
    for (const i of this.pending) moveOnly(world, p, i.mx, i.mz, i.dt, speed);
    const ex = p.x - local.x;
    const ez = p.z - local.z;
    const err = Math.hypot(ex, ez);
    if (err < 0.05) return { err, snapped: false };
    if (err > 3) { local.x = p.x; local.z = p.z; local.vx = p.vx; local.vz = p.vz; return { err, snapped: true }; } // zu weit weg: hart korrigieren
    local.x += ex * 0.25; // sonst weich ausgleichen
    local.z += ez * 0.25;
    return { err, snapped: false };
  }
}
