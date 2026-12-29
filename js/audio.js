// 音效：全部用 Web Audio 現場產生，不用下載
let C = null, out = null, noise = null, street = null; let muted = (() => { try { return localStorage.getItem('hupMute') === '1'; } catch { return false; } })();
/** 手機要在第一次觸碰時才能出聲 */
export function wake() {
  try { if (!C) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; C = new A(); out = C.createGain(); out.gain.value = muted ? 0 : .8; const k = C.createDynamicsCompressor(); out.connect(k); k.connect(C.destination); const n = C.sampleRate * 2; noise = C.createBuffer(1, n, C.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; street = C.createGain(); street.gain.value = .035; const s = C.createBufferSource(), f = C.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 260; s.connect(f); f.connect(street); street.connect(out); s.start(); } if (C.state !== 'running') C.resume().catch(() => { }); } catch { }
}
export const sleep = () => { try { C && C.suspend(); } catch { } };
export const isMuted = () => muted;
export function mute(v) { muted = v; try { localStorage.setItem('hupMute', v ? '1' : '0'); } catch { } if (out) out.gain.setTargetAtTime(v ? 0 : .8, C.currentTime, .02); }
function tone(f0, f1, t, v, type = 'sine', at = 0) { if (!C || muted) return; const o = C.createOscillator(), g = C.createGain(), n = C.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + t); g.gain.setValueAtTime(.0001, n); g.gain.linearRampToValueAtTime(v, n + .008); g.gain.exponentialRampToValueAtTime(.0001, n + t); o.connect(g); g.connect(out); o.start(n); o.stop(n + t + .03); }
function hiss(freq, t, v, q = 1, type = 'bandpass', at = 0) { if (!C || muted) return; const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(), n = C.currentTime + at; s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + t); s.connect(f); f.connect(g); g.connect(out); s.start(n, Math.random()); s.stop(n + t + .03); }
export const sfx = {
  jump(c = .5, v = 1) { tone(230 + c * 60, 520 + c * 330, .17, .2 * v, 'triangle'); hiss(1500, .09, .1 * v); },
  land(c = .5, v = 1) { tone(140, 62, .11, (.26 + c * .16) * v); hiss(700, .07, .17 * v, .8); },
  fall(v = 1) { tone(330, 85, .32, .22 * v, 'sawtooth'); tone(105, 45, .2, .4 * v, 'sine', .3); hiss(380, .16, .32 * v, .7, 'lowpass', .3); },
  slip(v = 1) { tone(480, 1250, .24, .15 * v, 'sine'); hiss(2400, .3, .2 * v, .6); tone(105, 45, .2, .4 * v, 'sine', .34); hiss(900, .3, .24 * v, .5, 'bandpass', .32); },
  crash(v = 1) { hiss(500, .28, .5 * v, .6, 'lowpass'); tone(190, 50, .26, .42 * v, 'square'); tone(420, 1250, .85, .1 * v, 'sine', .08); tone(95, 42, .22, .4 * v, 'sine', 1.02); },
  up() { tone(300, 620, .16, .13, 'triangle'); }, full() { tone(880, 880, .07, .09, 'square'); }, wobble(k) { tone(330 - k * 70, 290 - k * 70, .07, .08 + k * .1, 'square'); },
  horn(v = 1) { for (const f of [392, 494]) { tone(f, f, .17, .1 * v, 'square'); tone(f, f, .32, .1 * v, 'square', .24); } },
  count(go) { tone(go ? 1040 : 620, go ? 1040 : 620, go ? .5 : .16, .22, 'triangle'); }, walk() { tone(1500, 1500, .035, .04, 'square'); }, tap() { tone(560, 760, .06, .1, 'triangle'); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, f, i === 4 ? .7 : .2, .2, 'triangle', i * .12); tone(f / 2, f / 2, .2, .1, 'sine', i * .12); }); }, lose() { [392, 349, 294].forEach((f, i) => tone(f, f * .97, .26, .14, 'triangle', .5 + i * .2)); },
};
