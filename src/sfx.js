// Soundeffekte per WebAudio, komplett synthetisiert (keine Dateien). Nur Darstellung, beeinflusst die Simulation nicht.
let ctx = null, master = null, noiseBuf = null;
let vol = 0.5;
export const setSfxVolume = (v) => { vol = Math.max(0, Math.min(1, v)); if (master) master.gain.value = vol * 0.5; };

const init = () => {
  if (ctx) return ctx.state !== 'closed';
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try {
    ctx = new AC(); master = ctx.createGain(); master.gain.value = vol * 0.5; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { ctx = null; return false; }
  return true;
};
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (init() && ctx.state === 'suspended') ctx.resume(); }, { passive: true });

// Ton mit Frequenzverlauf f0 -> f1 über d Sekunden
const tone = (type, f0, f1, d, g, t0 = 0) => {
  const t = ctx.currentTime + t0, o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g, t + 0.01); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a); a.connect(master); o.start(t); o.stop(t + d + 0.02);
};
// Rauschen mit Filter
const noise = (d, g, f0, f1, q = 1, ftype = 'bandpass') => {
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = noiseBuf; f.type = ftype; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + d);
  a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(a); a.connect(master); s.start(t); s.stop(t + d + 0.02);
};

const SOUNDS = {
  swing: () => noise(0.16, 0.5, 1800, 500, 1.2),
  hit: () => { noise(0.08, 0.5, 900, 300, 0.8); tone('square', 180, 70, 0.09, 0.25); },
  roll: () => noise(0.22, 0.3, 500, 1400, 0.8),
  fire: () => { tone('sawtooth', 700, 180, 0.2, 0.2); noise(0.14, 0.2, 2200, 800, 1); },
  slam: () => { tone('sine', 140, 40, 0.35, 0.7); noise(0.3, 0.45, 700, 120, 0.7); },
  explode: () => { tone('sine', 110, 35, 0.4, 0.6); noise(0.4, 0.5, 1200, 100, 0.6); },
  heal: () => { tone('sine', 520, 520, 0.15, 0.25); tone('sine', 780, 780, 0.25, 0.25, 0.1); },
  hurt: () => { tone('sawtooth', 220, 90, 0.22, 0.4); noise(0.1, 0.3, 600, 300, 0.8); },
  death: () => { tone('sawtooth', 300, 40, 0.9, 0.4); },
  kill: () => { tone('square', 420, 120, 0.15, 0.2); noise(0.1, 0.25, 1500, 400, 0.9); },
  levelup: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.28, 0.3, i * 0.09)),
  item: () => { tone('triangle', 880, 880, 0.1, 0.25); tone('triangle', 1320, 1320, 0.2, 0.25, 0.08); },
  chest: () => { noise(0.12, 0.3, 500, 250, 2); tone('triangle', 660, 660, 0.15, 0.25, 0.12); tone('triangle', 990, 990, 0.3, 0.25, 0.22); },
  locked: () => { tone('square', 120, 100, 0.1, 0.3); tone('square', 120, 100, 0.1, 0.3, 0.14); },
  brazier: () => noise(0.5, 0.35, 600, 2500, 0.6, 'lowpass'),
  bolt: () => { tone('sawtooth', 1600, 200, 0.12, 0.2); noise(0.1, 0.25, 3000, 900, 1); },
  spit: () => tone('sine', 300, 700, 0.12, 0.25),
  summon: () => { tone('sine', 200, 500, 0.4, 0.3); tone('sine', 205, 510, 0.4, 0.3); },
  phase: () => { tone('sawtooth', 100, 60, 0.7, 0.45); noise(0.6, 0.3, 300, 100, 0.8); },
  bossdead: () => { tone('sawtooth', 260, 30, 1.2, 0.5); noise(1, 0.4, 900, 80, 0.6); },
  travel: () => tone('sine', 300, 900, 0.45, 0.3),
  puzzle: () => [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.2, 0.28, i * 0.1)),
  secret: () => [784, 988, 1175].forEach((f, i) => tone('triangle', f, f, 0.2, 0.25, i * 0.08)),
  respawn: () => tone('sine', 200, 600, 0.4, 0.3),
};
let last = {};
// dist: Abstand zum eigenen Spieler (0 = eigener Effekt); ferne Effekte leiser, sehr ferne gar nicht
export const playSfx = (name, dist = 0) => {
  if (vol <= 0 || !SOUNDS[name] || !init() || ctx.state !== 'running') return;
  const now = performance.now();
  if (now - (last[name] || 0) < 60) return; // nicht jedes Gegnerzucken einzeln
  last[name] = now;
  const k = Math.max(0, 1 - dist / 22);
  if (k < 0.05) return;
  const old = master.gain.value; master.gain.value = old * k;
  try { SOUNDS[name](); } finally { setTimeout(() => { if (master) master.gain.value = vol * 0.5; }, 30); }
};
