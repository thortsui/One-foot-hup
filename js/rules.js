// 遊戲規則：跳、平衡、跌倒、碰撞、名次。固定步長（每秒 60 步），不依賴畫面，Node 也能跑
import { MAP, RULE as R, CARS, DOG } from './config.js';
import { gap, roadAt } from './track.js';

export const STAND = 0, HOP = 1, DOWN = 2;
export const sec = s => s / R.hz;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k;

/* 玩家的狀態是一小段一小段的「片段」，每段記下從第幾步(n)開始、從哪裡開始，之後的位置用算的：
 *  每段都帶著 j＝這一局跳過幾次，越多次站得越不穩；跌倒再起來也不會歸零
 *  站  {k:0, n, x, d, im 到第幾步前不會被撞倒}
 *  跳  {k:1, n, x, d, h 方向, L 距離, T 幾步, c 蓄力}
 *  每段另外可以帶 g＝最近對這個人叫的狗 {i 哪一隻, e 第幾步叫, x,d 撲向哪裡（盯住目標之後才有）}。
 *  狗的反應只看這個人自己的路線，所以每台裝置、晚到重算、重新連線都會得到一樣的結果
 *  倒  {k:2, n, x, d, y 碰到時的高度, c 原因, rx, rd 躺下和起來的位置, h 倒的方向, a 躺下時頭朝哪邊, w 撞到誰} */

/** 蓄力 0～1 對應的一跳 */
export const hopOf = c => ({ L: lerp(R.near, R.far, c), T: Math.round(lerp(R.quick, R.slow, c)) });
export const apex = T => R.g * (T / R.hz) ** 2 / 8;
/** 從按下(p)到放開(n)蓄了多少力；落地前就按著的，從落地開始算 */
export const chargeOf = (st, p, n) => clamp((n - Math.max(p, st.n)) / R.charge, 0, 1);
const wallX = x => clamp(x, -MAP.half, MAP.half);

/** 某個時間點的位置。s 可以是小數，畫面用它畫得更順 */
export function posOf(st, s, lo = -1e9, hi = 1e9) {
  if (st.k === HOP) { const u = clamp((s - st.n) / st.T, 0, 1); return { x: wallX(st.x + Math.sin(st.h) * st.L * u), d: clamp(st.d + Math.cos(st.h) * st.L * u, lo, hi), y: 4 * apex(st.T) * u * (1 - u) }; }
  if (st.k === DOWN) { const F = FLY[st.c] || 22, u = clamp((s - st.n) / F, 0, 1), e = st.c === 'car' ? u : 1 - (1 - u) * (1 - u); return { x: lerp(st.x, st.rx, e), d: lerp(st.d, st.rd, e), y: st.c === 'car' ? st.y * (1 - u) + 4 * 2.3 * u * (1 - u) : st.y * Math.max(0, 1 - u * u * 3) }; }
  return { x: st.x, d: st.d, y: 0 };
}
/** 倒下時身體移動幾步：被車撞飛得最久 */
export const FLY = { car: 62, slip: 30, tip: 26, trip: 22, ped: 24, hit: 26, dog: 24 };
/** 跳過 j 次之後，站著幾步會倒：從 2.3 秒平均降到約 1.3 秒，之後不再變短 */
export const tipOf = j => Math.round(lerp(R.tip, R.tipMin, clamp((j || 0) / R.tire, 0, 1)));
/** 歪了多少 0～1，1＝倒下 */
export const leanOf = (st, s) => st.k === STAND ? clamp((s - st.n) / tipOf(st.j), 0, 1) : 0;

export class World {
  constructor(track) { this.t = track; this.lo = track.start - 1; this.hi = track.goal + MAP.tail - .5; this.memo = new Map(); this.seen = new WeakMap(); }
  /** 同一步算過的行人和車留著重用 */
  at(s) { let m = this.memo.get(s); if (!m) { if (this.memo.size > 240) this.memo.clear(); m = { peds: null, dogs: null, cars: new Map() }; this.memo.set(s, m); } return m; }
  peds(s) { const m = this.at(s); return m.peds ||= this.t.pedsAt(sec(s)); }
  cars(r, s) { const m = this.at(s); let c = m.cars.get(r.i); if (!c) m.cars.set(r.i, c = this.t.carsAt(r, sec(s))); return c; }
  pos(st, s) { return posOf(st, s, this.lo, this.hi); }

  /** 附近可以好好站著的位置：不壓到雜物、不在積水裡、（預設）不在馬路上 */
  clear(x, d, road = false, avoid = []) {
    const ok = (a, b) => Math.abs(a) <= MAP.half && b >= this.lo && b <= this.hi && (road || !roadAt(b, .35)) && this.t.obs.every(o => Math.abs(o.d - b) > 2 || gap(o, a, b) > .33) && this.t.puddles.every(o => Math.abs(o.d - b) > 2 || gap(o, a, b) > .22) && avoid.every(o => Math.hypot(o.x - a, o.d - b) > R.pair + .25);
    x = wallX(x); d = clamp(d, this.lo, this.hi); if (ok(x, d)) return { x, d };
    for (let r = .15; r < 6; r += .15) for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 8, X = x + Math.cos(a) * r, D = d + Math.sin(a) * r; if (ok(X, D)) return { x: X, d: D }; } // 先往後找
    return { x, d };
  }
  puddleAt(x, d) { return this.t.puddles.find(o => Math.abs(o.d - d) < 1.5 && gap(o, x, d) < -.02) || null; }
  /** 腳在 (x,d)、高度 y 的時候撞到哪個雜物 */
  hitObs(x, d, y) { for (const o of this.t.obs) { if (Math.abs(o.d - d) > 1.6 || y >= o.h) continue; if (gap(o, x, d) < (o.h >= R.tall ? R.body : R.foot)) return o; } return null; }
  hitPed(x, d, y, s) { if (y > 1.5) return null; for (const p of this.peds(s)) if (Math.hypot(p.x - x, p.d - d) < R.ped + R.body) return p; return null; }
  hitCar(x, d, y, s) {
    const r = roadAt(d, 1.2); if (!r) return null; for (const c of this.cars(r, s)) { const z = CARS[c.kind]; if (y > z.h) continue; if (Math.abs(c.x - x) > z.l && Math.abs(c.d - d) > z.l) continue; if (gap({ x: c.x, d: c.d, hx: z.w / 2, hd: z.l / 2, rot: c.h }, x, d) < R.body) return { ...c, r }; } return null;
  }

  /* ---------- 柴犬 ---------- */
  dog(i, s) { const D = this.at(s).dogs ||= []; return D[i] ||= this.t.dogAt(i, sec(s)); }
  /** 到第 s 步為止，最近一次對這個人叫的是哪隻狗。同一段裡最多叫一次，算過的記起來 */
  bark(st, s) {
    const old = st.g || null; if (st.k === DOWN || !this.t.dogs.length) return old; let c = this.seen.get(st);
    if (!c || c.n !== st.n || c.x !== st.x || c.d !== st.d) this.seen.set(st, c = { n: st.n, x: st.x, d: st.d, at: Math.ceil(Math.max(st.n, st.im || 0, 1, old ? old.e + DOG.rest : 0)) - 1, g: null, near: this.t.dogs.filter(o => st.d > o.lo - 3 && st.d < o.hi + 3) });
    if (!c.near.length) return old; while (!c.g && c.at < Math.floor(s)) { const n = ++c.at, p = this.pos(st, n); if (p.d >= this.t.goal) continue; for (const o of c.near) { const q = this.dog(o.i, n); if (Math.hypot(q.x - p.x, q.d - p.d) < DOG.see) { c.g = { i: o.i, e: n }; break; } } }
    return c.g && c.g.e <= s ? c.g : old;
  }
  /** 換到下一段時要帶著走的狗：已經盯住目標就把撲向哪裡也記下來 */
  carry(st, s) { const g = this.bark(st, s); if (!g || s >= g.e + DOG.rest) return undefined; return g.x == null && s >= g.e + DOG.lock ? { ...g, ...this.aim(st, g) } : g; }
  aim(st, g) { if (g.x != null) return { x: g.x, d: g.d }; const p = this.pos(st, g.e + DOG.lock); return { x: p.x, d: p.d }; }
  /** 狗這一刻在哪裡、在做什麼：act 走 walk、叫 warn、撲 rush、咬 hold、退 back；k 進度。s 可以是小數（畫面用），st、g 沒給就是平常走路 */
  dogPos(i, s, st, g) {
    const o = Number.isInteger(s) ? this.dog(i, s) : this.t.dogAt(i, sec(s)), a = g ? s - g.e : 1e9, t1 = DOG.warn, t2 = t1 + DOG.rush, t3 = t2 + DOG.hold, t4 = t3 + DOG.back; if (a < 0 || a >= t4) return { ...o, act: 'walk', k: 0 }; if (a < t1) return { ...o, act: 'warn', k: a / t1 };
    const m = this.aim(st, g), dx = m.x - o.x, dd = m.d - o.d, l = Math.hypot(dx, dd) || 1, h = l < .05 ? o.h : Math.atan2(dx, dd), ux = Math.sin(h), ud = Math.cos(h); let go = 0; const max = Math.max(0, l - DOG.nose * .8); // 嘴巴到玩家身上就停
    while (go < max) { const n = Math.min(max, go + .06), x = o.x + ux * n, d = o.d + ud * n; if (Math.hypot(x + ux * DOG.neck - o.ox, d + ud * DOG.neck - o.od) > DOG.leash && Math.hypot(x - o.ox, d - o.od) > Math.hypot(o.x + ux * go - o.ox, o.d + ud * go - o.od) || Math.abs(x) > MAP.half + .2 || this.t.obs.some(b => Math.abs(b.d - d) < 2.2 && gap(b, x + ux * .3, d + ud * .3) < .1 && gap(b, x + ux * .3, d + ud * .3) < gap(b, o.x, o.d))) break; go = n; } // 牽繩拉到底、前面有東西擋住就停
    const act = a < t2 ? 'rush' : a < t3 ? 'hold' : 'back', k = act === 'rush' ? (a - t1) / DOG.rush : act === 'hold' ? (a - t2) / DOG.hold : (a - t3) / DOG.back, f = act === 'rush' ? k * (2 - k) : act === 'hold' ? 1 : 1 - k * k * (3 - 2 * k); return { ...o, x: o.x + ux * go * f, d: o.d + ud * go * f, h, act, k, back: o.h };
  }
  /** 這一步有沒有被咬到 */
  bitten(st, s, p) {
    if (st.k === DOWN || (st.im || 0) > s || p.y > DOG.high) return null; const g = this.bark(st, s); if (!g) return null; const a = s - g.e; if (a < DOG.warn || a >= DOG.warn + DOG.rush + DOG.hold) return null;
    const q = this.dogPos(g.i, s, st, g); return Math.hypot(q.x + Math.sin(q.h) * DOG.nose - p.x, q.d + Math.cos(q.h) * DOG.nose - p.d) < DOG.bite ? { i: g.i, h: q.h } : null;
  }
  /** 從站著的 st 在第 n 步往 h 跳出去 */
  leap(st, n, h, c) { return { k: HOP, n, x: st.x, d: st.d, h, c, ...hopOf(c), im: st.im, j: (st.j || 0) + 1, g: this.carry(st, n) }; }
  /** 躺下時頭朝哪邊：盡量照原本的方向，但身體不要穿進雜物裡 */
  lie(x, d, a) { for (let i = 0; i < 16; i++) { const g = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .4; if ([.45, .85, 1.25, 1.55].every(l => { const X = x + Math.sin(g) * l, D = d + Math.cos(g) * l; return X < MAP.half + .5 && X > -MAP.half - .5 && this.t.obs.every(o => Math.abs(o.d - D) > 2 || gap(o, X, D) > .2); })) return g; } return a; }
  /** 在第 s 步倒下 */
  fall(st, s, c, o = {}) {
    const p = this.pos(st, s), h = o.h ?? (st.h || 0), f = { k: DOWN, n: s, x: p.x, d: p.d, y: p.y, c, h, w: o.w, j: st.j || 0, g: this.carry(st, s) }; let q;
    if (c === 'car') q = this.clear(p.x + Math.sin(o.car.h) * 1.4, o.car.r.a - 1.3); // 飛回馬路前的人行道，不會連續被撞
    else { const v = { tip: [-.35, 0], slip: [Math.sin(h) * .75, Math.cos(h) * .75], trip: [-Math.sin(h) * .15, -Math.cos(h) * .15], ped: [-Math.sin(h) * .5, -Math.cos(h) * .5], hit: [Math.sin(h) * .55, Math.cos(h) * .55], dog: [Math.sin(h) * .3, Math.cos(h) * .3] }[c]; q = this.clear(p.x + v[0], p.d + v[1], !!roadAt(p.d), o.avoid); }
    f.rx = q.x; f.rd = q.d; f.a = this.lie(q.x, q.d, { tip: -Math.PI / 2, slip: h + Math.PI }[c] ?? h); return f;
  }
  /** 從第 s-1 步走到第 s 步。沒有變化就回傳同一個物件 */
  next(st, s, done) {
    if (st.k === DOWN) {
      if (s >= st.n + R.down) return { k: STAND, n: st.n + R.down, x: st.rx, d: st.rd, im: st.n + R.down + R.immune, j: st.j || 0 };
      if (st.c !== 'car' && s < st.n + R.down - 30) { const p = this.pos(st, s), c = roadAt(p.d) && this.hitCar(p.x, p.d, 0, s); if (c) return this.fall(st, s, 'car', { car: c }); } // 倒在馬路上又被車撞到：一樣飛回人行道
      return st;
    }
    const p = this.pos(st, s); if (!done) {
      const c = this.hitCar(p.x, p.d, p.y, s); if (c) return this.fall(st, s, 'car', { car: c, h: c.h });
      const q = this.hitPed(p.x, p.d, p.y, s); if (q) return this.fall(st, s, 'ped', { w: q.i, h: st.k === HOP ? st.h : Math.atan2(q.x - p.x, q.d - p.d) });
      const b = this.bitten(st, s, p); if (b) return this.fall(st, s, 'dog', { w: b.i, h: b.h });
    }
    if (st.k === HOP) {
      if (!done) { const o = this.hitObs(p.x, p.d, p.y); if (o) return this.fall(st, s, 'trip'); }
      if (s >= st.n + st.T) { const l = { k: STAND, n: st.n + st.T, x: p.x, d: p.d, im: st.im || 0, j: st.j || 0, g: this.carry(st, s) }; if (!done && this.puddleAt(p.x, p.d)) return this.fall({ ...l, h: st.h }, s, 'slip'); return l; }
      return st;
    }
    return !done && s >= st.n + tipOf(st.j) ? this.fall(st, s, 'tip', { h: 0 }) : st;
  }
}

/** 一位玩家：保留最近幾段，才能回到剛才某一步重算（訪客的動作會晚一點到） */
export class Player {
  constructor(world, id, slot) { this.w = world; this.id = id; this.slot = slot; const p = world.t.slot(slot); this.hist = [{ k: STAND, n: 0, x: p.x, d: p.d, im: R.immune, j: 0 }]; this.n = 0; this.fin = null; this.far = 0; this.q = 0; this.gone = false; this.rev = 0; }
  get st() { return this.hist[this.hist.length - 1]; }
  /** 第 s 步時是哪一段 */
  at(s) { const H = this.hist; for (let i = H.length - 1; i >= 0; i--) if (H[i].n <= s) return H[i]; return H[0]; }
  pos(s) { return this.w.pos(this.at(s), s); }
  dist(s) { return clamp(this.pos(s).d - this.w.t.start, 0, MAP.race); }
  push(st) { this.hist.push(st); if (this.hist.length > 12) this.hist.shift(); this.rev++; }
  /** 走到第 s 步 */
  advance(s) {
    while (this.n < s) {
      const a = this.st, n = ++this.n, b = this.w.next(a, n, this.fin != null); if (b !== a) this.push(b);
      if (this.fin == null) { const D = this.w.pos(this.st, n).d - this.w.t.start; if (this.st.k !== DOWN) { if (D > this.far) this.far = Math.min(D, MAP.race); if (D >= MAP.race) { const E = this.w.pos(a, n - 1).d - this.w.t.start; this.fin = n - 1 + clamp((MAP.race - E) / Math.max(1e-6, D - E), 0, 1); this.far = MAP.race; } } }
    }
  }
  canHop(n) { return this.fin == null && this.st.k === STAND && n - this.st.n >= R.land && n >= 0; }
  /** 第 n 步放開跳躍鍵：p 是第幾步按下的，h 是方向。要先走到第 n 步 */
  hop(n, p, h) { if (!this.canHop(n)) return null; const s = this.st, st = this.w.leap(s, n, h, chargeOf(s, p, n)); this.push(st); return st; }
  /** 回到第 n 步 */
  rewind(n) { if (n >= this.n) return; while (this.hist.length > 1 && this.st.n > n) this.hist.pop(); this.n = n; if (this.fin != null && this.fin > n) this.fin = null; this.rev++; }
  /** 直接換成房主給的狀態 */
  adopt(st, n) { this.hist = this.hist.filter(o => o.n < st.n); this.push(st); this.n = Math.max(st.n, n ?? st.n); this.rev++; }
}

/** 兩個玩家在第 s 步有沒有撞在一起；剛起來的、倒著的、到終點的都不算 */
export function touching(a, b, s) {
  if (a.gone || b.gone || (a.fin != null && a.fin <= s) || (b.fin != null && b.fin <= s)) return null; const A = a.at(s), B = b.at(s); if (A.k === DOWN || B.k === DOWN || (A.im || 0) > s || (B.im || 0) > s) return null;
  const p = a.w.pos(A, s), q = b.w.pos(B, s); return Math.hypot(p.x - q.x, p.d - q.d) < R.pair && Math.abs(p.y - q.y) < 1.2 ? [p, q] : null;
}
/** 兩個人都倒，各往反方向 */
export function knock(a, b, s) {
  const t = touching(a, b, s); if (!t) return false; const [p, q] = t, h = Math.hypot(p.x - q.x, p.d - q.d) < .02 ? Math.PI / 2 : Math.atan2(p.x - q.x, p.d - q.d); a.rewind(s); b.rewind(s);
  const A = a.w.fall(a.st, s, 'hit', { h, w: b.id, avoid: [q] }), B = b.w.fall(b.st, s, 'hit', { h: h + Math.PI, w: a.id, avoid: [{ x: A.rx, d: A.rd }] }); a.push(A); b.push(B); return true;
}
/** 名次：先到的先排；沒到的看跳了多遠；中途離開的排最後 */
export function rank(players) { return [...players].sort((a, b) => (a.gone && a.fin == null ? 1 : 0) - (b.gone && b.fin == null ? 1 : 0) || (a.fin ?? 1e12) - (b.fin ?? 1e12) || b.far - a.far || a.id - b.id); }

/* ================= 房主的比賽 ================= */
export class Race {
  /** ids：參加的玩家編號，順序就是起跑位置 */
  constructor(track, ids) { this.w = new World(track); this.n = 0; this.players = new Map(ids.map((id, i) => [id, new Player(this.w, id, ids.length === 1 ? 2.5 : i + (6 - ids.length) / 2)])); this.wait = []; this.first = null; this.over = false; this.hits = 0; this.log = []; }
  get list() { return [...this.players.values()]; }
  /** 收到一跳。訪客的會晚到，所以回到當時重算。回傳 'ok'、'wait' 或拒絕的原因 */
  hop(id, m, own) {
    const P = this.players.get(id); if (!P || P.gone || this.over) return 'none'; if (m.q <= P.q) return 'old';
    if (m.n > this.n) { if (m.n > this.n + LATE) return 'time'; /* 房主的畫面頓一下，訪客就會超前；先排隊，走到那一步再算 */ if (this.wait.filter(o => o[0] === id).length > 4) return 'busy'; this.wait.push([id, m]); return 'wait'; } if (m.n < this.n - LATE) return 'time';
    const S = P.at(m.n), was = P.st; if (S.k !== STAND || m.n - S.n < R.land || P.fin != null || (was.k === DOWN && was.c === 'hit' && was.n > S.n)) return 'state'; // 當時不是站著，或已經被別人撞倒
    if (!own && Math.hypot(m.x - S.x, m.d - S.d) > .06) return 'place';
    const N = this.n; P.rewind(m.n); if (!P.hop(m.n, m.p, m.h)) { P.advance(N); return 'state'; } P.q = m.q; for (let s = m.n + 1; s <= N; s++) { P.advance(s); if (s > N - 30) for (const o of this.players.values()) if (o !== P && knock(P, o, s)) { this.hits++; o.advance(N); P.advance(N); s = N; break; } } return 'ok';
  }
  step() {
    const s = ++this.n, bad = []; for (const P of this.players.values()) if (!P.gone) P.advance(s);
    const L = this.list; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (knock(L[i], L[j], s)) this.hits++;
    if (this.wait.length) { const W = this.wait; this.wait = []; for (const [id, m] of W) if (m.n > s) this.wait.push([id, m]); else { const r = this.hop(id, m, m.own); if (r !== 'ok') bad.push([id, r]); } }
    for (const P of L) if (P.fin != null && (this.first == null || P.fin < this.first)) this.first = P.fin;
    const run = L.filter(P => !P.gone && P.fin == null); if (!run.length || (this.first != null && s >= this.first + R.last) || s > R.limit) this.over = true; return bad;
  }
  quit(id) { const P = this.players.get(id); if (P) { P.gone = true; P.rev++; } }
  /** 要送給大家的名次表 */
  table() { return rank(this.list).map(P => ({ id: P.id, fin: P.fin, far: P.far, gone: P.gone && P.fin == null })); }
}
/** 訪客的動作最多可以晚幾步（1.5 秒） */
export const LATE = 90;
