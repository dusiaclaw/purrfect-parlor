// Tiny synthesized sound effects (WebAudio, no files).
let ctx = null;
let enabled = true;
export function setSound(on) { enabled = on; }

function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, start, dur, type = 'sine', vol = 0.15) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const FX = {
  tap: () => tone(660, 0, 0.06, 'triangle', 0.08),
  take: () => { tone(520, 0, 0.08, 'triangle'); tone(780, 0.06, 0.1, 'triangle'); },
  reserve: () => { tone(440, 0, 0.12, 'sine'); tone(554, 0.08, 0.14, 'sine'); },
  buy: () => { tone(523, 0, 0.12); tone(659, 0.08, 0.12); tone(784, 0.16, 0.2); },
  patron: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, 'triangle', 0.14)); },
  turn: () => tone(880, 0, 0.12, 'sine', 0.1),
  error: () => tone(200, 0, 0.18, 'square', 0.06),
  win: () => { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.25, 'triangle', 0.15)); },
};
export function play(name) { if (enabled && FX[name]) try { FX[name](); } catch (_) {} }
/** Call from a user gesture once so iOS allows audio. */
export function unlock() { if (enabled) ac(); }
