// 音效：用 Web Audio 現場產生；街上的車聲、人聲是錄音（assets/audio），開始後才下載
let C = null, out = null, noise = null, fx = null, bus = null; let muted = (() => { try { return localStorage.getItem('hupMute') === '1'; } catch { return false; } })();
/** 手機要在第一次觸碰時才能出聲 */
export function wake() {
  try { if (!C) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; C = new A(); out = C.createGain(); out.gain.value = muted ? 0 : .8; fx = C.createGain(); fx.gain.value = FX; fx.connect(out); bus = C.createGain(); bus.connect(out); const k = C.createDynamicsCompressor(); out.connect(k); k.connect(C.destination); const n = C.sampleRate * 2; noise = C.createBuffer(1, n, C.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; } if (C.state !== 'running') C.resume().catch(() => { }); street(); } catch { }
}
/* MP3 解碼後前後會多出一小段空白，所以檔案頭尾多留 PAD 秒重複內容，只循環中間剛好 LOOP 秒 */
const PAD = .5, LOOP = { cars: 44, talk: 24 };
/* ---------- 街道環境聲：車聲和人聲兩軌，各自無縫循環 ---------- */
const BED = { cars: { url: 'assets/audio/traffic.mp3', v: .67 }, talk: { url: 'assets/audio/crowd.mp3', v: .38 } }; let bed = null, tries = 0, again = 0, nearOld = -1;
/** 第一次觸碰後才下載，整局只開一次；失敗就等下一次觸碰再試，最多三次，遊戲照常 */
function street() {
  if (bed || tries >= 3 || performance.now() < again) return; tries++; const mine = bed = {};
  Promise.all(Object.entries(BED).map(async ([k, o]) => { const r = await fetch(new URL('../' + o.url, import.meta.url)); if (!r.ok) throw new Error(r.status); const raw = await r.arrayBuffer(); return [k, await new Promise((ok, no) => C.decodeAudioData(raw, ok, no)), o]; })).then(all => {
    for (const [k, b, o] of all) { const s = C.createBufferSource(), g = C.createGain(), pad = Math.min(PAD, b.duration / 4); s.buffer = b; s.loop = true; s.loopStart = pad; s.loopEnd = pad + LOOP[k]; g.gain.value = 0; g.gain.setTargetAtTime(o.v, C.currentTime, .8); s.connect(g); g.connect(bus); s.start(0, pad); mine[k] = g; } nearOld = -1;
  }).catch(() => { bed = null; again = performance.now() + 5000; });
}
/** near：0 離馬路遠、1 在馬路上。車聲跟著變大，人聲稍微變小 */
export function ambience(near) { if (!bed || !bed.cars || Math.abs(near - nearOld) < .04) return; nearOld = near; bed.cars.gain.setTargetAtTime(BED.cars.v * (1 + near * .5), C.currentTime, .4); bed.talk.gain.setTargetAtTime(BED.talk.v * (1 - near * .25), C.currentTime, .4); }
export const sleep = () => { try { C && C.suspend(); } catch { } };
export const isMuted = () => muted;
export function mute(v) { muted = v; try { localStorage.setItem('hupMute', v ? '1' : '0'); } catch { } if (out) out.gain.setTargetAtTime(v ? 0 : .8, C.currentTime, .02); }
const FX = 1.6; /* 音效整體放大，才不會被環境聲蓋過 */
/** 音效響的時候環境聲先讓開一下，再慢慢回來 */
function duck(n, t) { bus.gain.setTargetAtTime(.4, n, .015); bus.gain.setTargetAtTime(1, n + t, .25); }
function tone(f0, f1, t, v, type = 'sine', at = 0) { if (!C || muted) return; const o = C.createOscillator(), g = C.createGain(), n = C.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + t); g.gain.setValueAtTime(.0001, n); g.gain.linearRampToValueAtTime(v, n + .008); g.gain.exponentialRampToValueAtTime(.0001, n + t); o.connect(g); g.connect(fx); if (v >= .08) duck(n, t); o.start(n); o.stop(n + t + .03); }
function hiss(freq, t, v, q = 1, type = 'bandpass', at = 0) { if (!C || muted) return; const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(), n = C.currentTime + at; s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + t); s.connect(f); f.connect(g); g.connect(fx); s.start(n, Math.random()); s.stop(n + t + .03); }
export const sfx = {
  jump(c = .5, v = 1) { tone(230 + c * 60, 520 + c * 330, .17, .2 * v, 'triangle'); hiss(1500, .09, .1 * v); },
  land(c = .5, v = 1) { tone(140, 62, .11, (.26 + c * .16) * v); hiss(700, .07, .17 * v, .8); },
  fall(v = 1) { tone(330, 85, .32, .22 * v, 'sawtooth'); tone(105, 45, .2, .4 * v, 'sine', .3); hiss(380, .16, .32 * v, .7, 'lowpass', .3); },
  slip(v = 1) { tone(480, 1250, .24, .15 * v, 'sine'); hiss(2400, .3, .2 * v, .6); tone(105, 45, .2, .4 * v, 'sine', .34); hiss(900, .3, .24 * v, .5, 'bandpass', .32); },
  bark(v = 1) { for (const [at, k] of [[0, 1], [.2, 1.12]]) { tone(560 * k, 250 * k, .12, .2 * v, 'sawtooth', at); tone(300 * k, 140 * k, .13, .26 * v, 'square', at); hiss(1250, .1, .3 * v, 1.1, 'bandpass', at); } }, // 汪、汪
  bite(v = 1) { tone(150, 95, .3, .16 * v, 'sawtooth'); hiss(900, .07, .4 * v, .9); hiss(600, .2, .2 * v, .8, 'bandpass', .1); },
  crash(v = 1) { hiss(500, .28, .5 * v, .6, 'lowpass'); tone(190, 50, .26, .42 * v, 'square'); tone(420, 1250, .85, .1 * v, 'sine', .08); tone(95, 42, .22, .4 * v, 'sine', 1.02); },
  up() { tone(300, 620, .16, .13, 'triangle'); }, full() { tone(880, 880, .07, .09, 'square'); }, wobble(k) { tone(330 - k * 70, 290 - k * 70, .07, .08 + k * .1, 'square'); },
  horn(v = 1) { for (const f of [392, 494]) { tone(f, f, .17, .1 * v, 'square'); tone(f, f, .32, .1 * v, 'square', .24); } },
  count(go) { tone(go ? 1040 : 620, go ? 1040 : 620, go ? .5 : .16, .22, 'triangle'); }, walk() { tone(1500, 1500, .035, .07, 'square'); }, tap() { tone(560, 760, .06, .1, 'triangle'); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, f, i === 4 ? .7 : .2, .2, 'triangle', i * .12); tone(f / 2, f / 2, .2, .1, 'sine', i * .12); }); }, lose() { [392, 349, 294].forEach((f, i) => tone(f, f * .97, .26, .14, 'triangle', .5 + i * .2)); },
};
export const probe = () => ({ C, out, bus, bed, tries }); // 測試用
