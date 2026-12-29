// 一局比賽的時間與玩家。單人用 Solo；多人在 party.js（按下多人後才下載）。兩者給畫面用的介面相同
import { RULE } from './config.js';
import { Track } from './track.js';
import { Race } from './rules.js';

const perf = () => performance.now();
export const STEP = 1000 / RULE.hz;
/** 比賽時鐘（毫秒）。0＝開跑，倒數時是負的；可以暫停 */
export class Clock {
  constructor() { this.base = perf(); this.held = null; }
  get ms() { return (this.held ?? perf()) - this.base; }
  set(ms) { this.base = (this.held ?? perf()) - ms; }
  hold() { if (this.held == null) this.held = perf(); }
  go() { if (this.held != null) { this.base += perf() - this.held; this.held = null; } }
}
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export class Solo {
  constructor() { this.clock = new Clock(); this.me = 1; this.multi = false; this.phase = 'race'; this.names = new Map([[1, '']]); this.race = null; }
  /** 每次都換新種子 */
  start(count = RULE.count, seed = newSeed()) { this.track = new Track(seed); this.race = new Race(this.track, [1]); this.world = this.race.w; this.clock = new Clock(); this.clock.set(-count * STEP); this.q = 0; this.phase = 'race'; return this; }
  get players() { return this.race.players; }
  get own() { return this.race.players.get(1); }
  get N() { return this.clock.ms / STEP; }
  viewTime() { return this.N; }
  tick() { const N = Math.floor(this.N); let k = 0; while (this.race.n < N && k++ < 30 && this.phase === 'race') this.race.step(); if (this.race.n < N && k >= 30) this.clock.set(this.race.n * STEP); /* 卡頓太久就慢下來，不要一口氣跳過 */ const P = this.own; if (this.phase === 'race' && (P.fin != null || P.st.k === 2)) this.phase = P.fin != null ? 'win' : 'fail'; if (this.phase !== 'race') while (this.race.n < N && k++ < 60) { this.race.n++; P.advance(this.race.n); } }
  hop(p, h) { const n = this.race.n; return this.phase === 'race' && this.race.hop(1, { q: ++this.q, n, p, h, own: true }) === 'ok'; }
  charge() { } pause() { this.clock.hold(); } resume() { this.clock.go(); } leave() { }
  chargeOf() { return null; }
}
