// 多人比賽的同步。每個人的一跳先在自己手機上立刻發生，再送給房主；房主用同一套規則重算，裁定碰撞、跌倒、名次
// 傳的是「哪一步、往哪、蓄了多少」，不是一直傳位置，所以很省流量，別人的動作也是連續的
import { RULE as R, cleanName } from './config.js';
import { Track } from './track.js';
import { Race, World, Player, DOWN, HOP, LATE } from './rules.js';
import { Clock, STEP, newSeed } from './session.js';

const I = (a, b) => ['int', a, b], F = (a, b) => ['num', a, b];
/** 訪客可以送的訊息和範圍；其他一律擋掉 */
export const RULES = { hi: { name: ['str', 80] }, t: {}, hop: { q: I(1, 1e6), n: I(0, 1e6), p: I(-1000, 1e6), h: F(-7, 7), x: F(-4, 4), d: F(-50, 600) } };
const enc = o => new TextEncoder().encode(JSON.stringify(o)).buffer, dec = b => { try { return JSON.parse(new TextDecoder().decode(b)); } catch { return null; } };
/** 訪客的蓄力提示（只影響別人看到的動畫） */
export function input(b) { const m = dec(b); return Array.isArray(m) && m.length === 2 && Number.isInteger(m[0]) && Math.abs(m[0]) < 1e6 && Number.isFinite(m[1]) && Math.abs(m[1]) < 7 ? { p: m[0], h: m[1] } : null; }
const pack = P => ({ i: P.id, h: P.hist.slice(-4), f: P.fin, r: P.far, q: P.q, g: P.gone });

export class Party {
  /** o：{name, seed 測試用固定種子} */
  constructor(room, o = {}) {
    Object.assign(this, { room, o, multi: true, clock: new Clock(), phase: 'lobby', names: new Map(), race: null, players: new Map(), track: null, world: null, first: null, table: null, q: 0, hold: new Map(), lag: new Map(), sent: new Map(), ev: {}, best: [], round: 0, my: [-1, 0], casted: 0, stat: { fix: 0, drift: 0, adopt: 0 } });
    this.name = cleanName(o.name || ''); if (room.isHost) this.hostUp(); else this.guestUp();
    room.on('pause', () => this.clock.hold()); room.on('leave', p => { this.names.delete(p.id); if (this.host) { this.race && this.race.quit(p.id); this.sayNames(); } this.emit('list'); });
    for (const e of ['join', 'away', 'back']) room.on(e, () => this.emit('list'));
  }
  get me() { return this.room.id; } get host() { return this.room.isHost; } get N() { return this.clock.ms / STEP; } get own() { return this.players.get(this.me) || null; }
  on(t, f) { (this.ev[t] ||= []).push(f); return this; } emit(t, ...a) { for (const f of this.ev[t] || []) f(...a); }
  nameOf(id) { return this.names.get(id) || '玩家 ' + id; }

  /* ================= 房主 ================= */
  hostUp() {
    const { room } = this; this.names.set(1, this.name);
    room.handler = (t, d, from) => t === 'hi' ? (this.names.set(from, cleanName(d.name)), this.sayNames(), this.emit('list'), { ok: 1, ...this.full() }) : t === 't' ? { ok: 1, ms: this.clock.ms } : { no: 'bad' };
    room.on('msg', (t, d, from) => { if (t !== 'hop' || this.phase !== 'race' || !this.race) return; const r = this.race.hop(from, d); if (r === 'time') (this.stat.late ||= []).push(Math.round(this.race.n - d.n)); this.heard(from, d.n); if (r !== 'ok' && r !== 'wait' && r !== 'old' && r !== 'none') this.fix(from, r); });
    room.on('cast', (d, from) => this.hold.set(from, d)); room.on('resume', () => this.clock.go());
  }
  sayNames() { this.room.send('names', [...this.names]); }
  full() { return { ph: this.phase, seed: this.track && this.track.seed, ids: this.race && this.race.list.map(P => P.id), slots: this.race && this.race.list.map(P => P.slot), ms: this.clock.ms, ps: this.race && this.race.list.map(pack), first: this.race && this.race.first, nm: [...this.names], table: this.table, round: this.round }; }
  fix(id, why) { this.stat.fix++; (this.stat.why ||= []).push(why); const P = this.race.players.get(id); if (P) this.room.send('fix', { why, ...pack(P) }, id); }
  /** 開始一局：在線上的人都參加 */
  start() {
    const ids = [...this.room.players.values()].filter(p => p.on).map(p => p.id).sort((a, b) => a - b); this.track = new Track(this.o.seed ?? newSeed()); this.race = new Race(this.track, ids); this.world = this.race.w; this.players = this.race.players; this.first = this.table = null; this.q = 0; this.round++; this.hold.clear(); this.lag.clear(); this.sent.clear(); for (const P of this.race.list) this.sent.set(P.id, P.rev);
    this.clock = new Clock(); this.clock.set(-R.count * STEP); this.phase = 'race'; this.room.send('go', this.full()); this.emit('go');
  }
  toLobby() { this.phase = 'lobby'; this.race = null; this.players = new Map(); this.table = null; this.room.send('lobby', 0); this.emit('lobby'); }
  hostTick(N) {
    const C = this.race; let k = 0; while (C.n < N && !C.over && k++ < 240) for (const [id, why] of C.step()) if (id !== 1) this.fix(id, why); if (C.n < N && !C.over) this.clock.set(C.n * STEP);
    this.first = C.first; for (const P of C.list) if (this.sent.get(P.id) !== P.rev) { this.sent.set(P.id, P.rev); this.room.send('s', { ...pack(P), first: C.first }); }
    if (C.over && this.phase === 'race') { this.phase = 'done'; this.table = C.table(); this.room.send('over', this.table); this.emit('over'); }
  }

  /* ================= 訪客 ================= */
  guestUp() {
    const { room } = this; room.on('msg', (t, d) => { try { this.hear(t, d); } catch (e) { console.warn('房主的訊息看不懂', t, e); } });
    room.on('cast', b => { const m = dec(b); if (Array.isArray(m)) for (const [id, p, h] of m) this.hold.set(id, { p, h }); });
    room.on('resume', () => { this.clock.go(); this.best = []; this.hello(); });
  }
  /** 報上暱稱，拿回目前的狀態（剛加入、重新連上時） */
  async hello() { const r = await this.room.ask('hi', { name: this.name }); if (r.ok) this.load(r); return !!r.ok; }
  load(d) {
    this.setNames(d.nm); this.round = d.round; this.table = d.table || null; const was = this.phase, same = this.track && d.seed === this.track.seed && this.race == null && this.players.size;
    if (d.ids) { if (!same) { this.track = new Track(d.seed); this.world = new World(this.track); } this.players = new Map(d.ids.map((id, i) => [id, new Player(this.world, id, d.slots[i])])); this.first = d.first; this.clock.held == null && this.clock.set(d.ms + (this.room.rtt || 0) / 2); this.best = []; this.syncs = 0; this.hold.clear(); this.lag.clear(); for (const p of d.ps) this.take(p, true); } else this.players = new Map();
    this.phase = d.ph; if (d.ph === 'race') this.emit(was === 'race' && same ? 'back' : 'go'); else if (d.ph === 'done') this.emit('over'); else this.emit('lobby');
  }
  setNames(l) { if (!Array.isArray(l)) return; this.names = new Map(l.slice(0, 6).map(([i, n]) => [i, cleanName(n)])); this.emit('list'); }
  hear(t, d) {
    if (t === 'names') this.setNames(d); else if (t === 'go') { this.q = 0; this.load(d); } else if (t === 'lobby') { this.phase = 'lobby'; this.players = new Map(); this.table = null; this.emit('lobby'); }
    else if (t === 's') { this.first = d.first; this.take(d); } else if (t === 'fix') { this.stat.fix++; this.take(d, true); } else if (t === 'over') { this.table = d; this.phase = 'done'; for (const r of d) { const P = this.players.get(r.id); if (P) { P.fin = r.fin; P.far = r.far; } } this.emit('over'); }
  }
  /** 收到某人的狀態。自己的平常不理（自己算的更即時），只有被撞倒、被更正、對不上時才照房主的 */
  take(d, force) {
    const P = this.players.get(d.i); if (!P) return; const H = d.h, s = H[H.length - 1]; P.gone = d.g;
    if (d.i === this.me) {
      this.later = null;
      const hit = s.k === DOWN && s.c === 'hit' && !P.hist.some(o => o.k === DOWN && o.c === 'hit' && o.n === s.n), was = P.at(s.n), off = d.q === this.q && (was.k !== s.k || was.n !== s.n); if (d.f != null && d.f !== P.fin) P.fin = d.f; if (!force && !hit && P.n < s.n) { this.later = d; return; } /* 自己的時間還沒到那一步，等到了再比對 */ if (!force && !hit && !off) return; if (off && !hit && !force) this.stat.drift++; this.stat.adopt++; this.q = Math.max(this.q, d.q);
    } else this.heard(d.i, s.k === HOP ? s.n : null);
    const N = Math.floor(this.N); P.hist = H.slice(); P.n = Math.max(s.n, 0); P.fin = d.f; P.far = d.r; P.rev++; if (d.i === this.me) P.advance(Math.max(P.n, N));
  }
  async sync() { const t = performance.now(), c = this.clock, r = await this.room.ask('t', {}), rtt = performance.now() - t; if (!r.ok || c !== this.clock || c.held != null) return; this.best.push([rtt, performance.now() - r.ms - rtt / 2]); if (this.best.length > 8) this.best.shift(); const b = this.best.reduce((a, e) => e[0] < a[0] ? e : a)[1], o = b - c.base; c.base += Math.abs(o) > 200 || this.best.length < 3 ? o : o * .25; }
  guestTick(N) {
    const t = performance.now(); if (t - (this.synced || 0) > (this.syncs < 5 ? 350 : 2500) && this.room.state === 'open') { this.synced = t; this.syncs = (this.syncs || 0) + 1; this.sync(); }
    const P = this.own; if (P) { if (N - P.n > LATE * 3 && this.room.state === 'open') { if (t - (this.asked || 0) > 1500) { this.asked = t; this.hello(); } } else P.advance(N); const d = this.later; if (d && P.n >= d.h[d.h.length - 1].n) { this.later = null; this.take(d); } } for (const Q of this.players.values()) if (Q !== P && !Q.gone) Q.advance(Math.floor(this.viewTime(Q.id)));
  }

  /* ================= 共用 ================= */
  /** 記下某人的動作晚了幾步才到，畫面就晚一點點播放他，才不會一頓一頓 */
  heard(id, n) { if (n == null) return; const l = Math.max(0, this.N - n) + 3, o = this.lag.get(id) || { want: 8, now: 8 }; o.want = Math.min(60, Math.max(6, l > o.want ? l : o.want + (l - o.want) * .15)); this.lag.set(id, o); }
  viewTime(id) { const o = id === this.me ? null : this.lag.get(id); return this.N - (o ? o.now : id === this.me ? 0 : 8); }
  tick() {
    const t = performance.now(), dt = Math.min(100, t - (this.last || t)); this.last = t; if (this.phase !== 'race') { if (this.phase === 'done') { const N = Math.floor(this.N); for (const P of this.players.values()) if (!P.gone) P.advance(Math.min(N, P.n + 30)); } return; }
    for (const o of this.lag.values()) o.now += Math.max(-dt * .006, Math.min(dt * .015, o.want - o.now)); const N = Math.floor(this.N); this.host ? this.hostTick(N) : this.guestTick(N);
    if (t - this.casted > 80) { this.casted = t; if (this.host) this.room.cast(enc([...this.hold].map(([i, o]) => [i, o.p, o.h]))); else if (this.my[0] >= 0 || this.had) { this.had = this.my[0] >= 0 || (this.had || 0) - 1 > 0 && this.had - 1; if (this.had === true) this.had = 4; this.room.cast(enc(this.my)); } }
  }
  /** 自己放開跳躍鍵 */
  hop(p, h) {
    const P = this.own; if (!P || this.phase !== 'race' || this.room.state !== 'open') return false; if (this.host) return this.race.hop(1, { q: ++this.q, n: this.race.n, p, h, own: true }) === 'ok';
    const n = P.n, S = P.st; if (!P.hop(n, p, h)) return false; this.room.send('hop', { q: ++this.q, n, p: Math.max(-1000, p), h, x: S.x, d: S.d }); return true;
  }
  /** 自己正在蓄力（p＝第幾步按下，-1＝沒按） */
  charge(p, h) { this.my = [p, +h.toFixed(3)]; if (this.host) this.hold.set(1, { p, h }); }
  chargeOf(id) { return this.hold.get(id) || null; }
  pause() { } resume() { } leave() { this.room.leave(); }
}
