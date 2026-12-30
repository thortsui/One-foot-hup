// 賽道：馬路、雜物、積水、行人、車流。全部由「種子＋比賽時間」算出來，不依賴畫面，所有裝置算出來都一樣
import { MAP, RULE, LIGHT, OBS, WET, CARS, DOG } from './config.js';

/** 可重現的亂數 */
export function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function hash(...a) { let h = 0x811c9dc5; for (const v of a) { h = Math.imul(h ^ (v | 0), 0x01000193); h = Math.imul(h ^ h >>> 13, 0x5bd1e995); h ^= h >>> 15; } return h >>> 0; }
const pick = (r, list) => { let s = 0; for (const e of list) s += e[1]; let k = r() * s; for (const e of list) if ((k -= e[1]) < 0) return e[0]; return list[list.length - 1][0]; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ================= 固定的街道 ================= */
export const ROADS = MAP.roads.map(([a, n], i) => {
  const b = a + n * MAP.lane, lanes = [];
  for (let k = 0; k < n; k++) lanes.push({ d: a + (k + .5) * MAP.lane, dir: k < n / 2 ? 1 : -1, v: (n > 2 ? 8.6 : 7.2) + (k % 2) * .5 }); // 靠右行駛：近的一半往右開
  return { i, a, b, n, lanes };
});
/** 兩條馬路之間的人行道 */
export const BLOCKS = [...ROADS, { a: MAP.length + 40 }].map((r, i) => ({ a: i ? ROADS[i - 1].b : -25, b: r.a }));
export const roadAt = (d, pad = 0) => ROADS.find(r => d > r.a - pad && d < r.b + pad) || null;
/** 左邊的店面：每間 4 公尺，緊貼著排，中央是門，行人從這裡進出。街景固定，所以門也固定 */
export const SHOPS = BLOCKS.map(B => { const b = Math.min(B.b, MAP.length + 40), n = Math.floor((b - B.a - .3) / MAP.shop), o = B.a + (b - B.a - n * MAP.shop) / 2; return Array.from({ length: n }, (_, i) => o + (i + .5) * MAP.shop); });
/** 起點、終點可不可以放在這裡：在人行道上，前後離馬路遠一點 */
export const goodStart = d => !ROADS.some(q => d > q.a - 7 && d < q.b + 3);
export const goodGoal = d => !ROADS.some(q => d > q.a - 5 && d < q.b + 3);
/** 從 s 起跑可不可以：起點、終點都在人行道上，中間完整過兩個以上的馬路 */
export const goodRun = s => goodStart(s) && goodGoal(s + MAP.race) && ROADS.filter(q => q.a > s && q.b < s + MAP.race).length >= 2;

/** 點到（可以轉向的）方塊或橢圓的距離；在裡面回傳 0 以下 */
export function gap(o, x, d) {
  let a = x - o.x, b = d - o.d; if (o.rot) { const c = Math.cos(o.rot), s = Math.sin(o.rot), t = a * c - b * s; b = a * s + b * c; a = t; }
  if (o.round) { const k = Math.hypot(a / o.hx, b / o.hd); return k < 1e-6 ? -Math.min(o.hx, o.hd) : Math.hypot(a, b) * (1 - 1 / k); }
  const p = Math.abs(a) - o.hx, q = Math.abs(b) - o.hd; return p > 0 && q > 0 ? Math.hypot(p, q) : Math.max(p, q);
}

/* ================= 每局不同的賽道 ================= */
export class Track {
  constructor(seed) {
    this.seed = seed >>> 0; const r = rng(hash(this.seed, 1));
    let s; do s = Math.round((MAP.startMin + r() * (MAP.startMax - MAP.startMin)) * 2) / 2; while (!goodRun(s)); this.start = s; this.goal = s + MAP.race; this.end = this.goal + MAP.tail;
    this.phase = r() * LIGHT.cycle; this.roads = ROADS.filter(q => q.b > s && q.a < this.goal);
    // 每局的「個性」：雜物多寡、箱子比例、積水、行人頻率
    this.mood = { stuff: .8 + r() * .5, box: .6 + r() * 1.6, wet: .6 + r() * .9, people: .7 + r() * .9 };
    this.obs = []; this.puddles = []; this.peds = []; this.dogs = []; this.dropped = 0; this.flow = new Map();
    this.fill(r); this.tidy(); for (let i = 0; i < 8 && this.dogs.length < 2; i++) { this.busy = []; this.peds = []; this.dogs = []; this.walkDogs(rng(hash(this.seed, 3, i))); } this.crowd(rng(hash(this.seed, 2))); this.tables = this.busy = null; // 先放遛狗的人，路人再避開他們
    this.obs.sort((a, b) => a.d - b.d); this.puddles.sort((a, b) => a.d - b.d);
  }
  /** 難度 0～1：看這一局跳了多遠，不是看地圖位置 */
  hard(d) { return clamp((d - this.start) / MAP.race, 0, 1); }
  slot(i) { return { x: (i - 2.5) * .95, d: this.start }; } // 6 個起跑位置
  fill(r) {
    const lo = this.start + 4.5, hi = this.goal - 2.5, far = Math.min(MAP.length + 5, this.goal + 60);
    for (const B of BLOCKS) {
      const a = Math.max(lo, B.a + 1.6), b = Math.min(far, B.b - 3.6); if (b - a < 2) continue; // 路口前留空地，等紅燈可以原地跳
      for (let d = a + r() * 1.5; d < b;) {
        if (d > hi && d < this.goal + 11) { d = this.goal + 11; continue; }
        const h = this.hard(d), n = 1 + (r() < .7 + h * .2 ? 1 : 0) + (r() < .1 + h * .45 ? 1 : 0), row = [];
        for (let k = 0; k < n; k++) {
          if (r() < .24 * this.mood.wet) { const s = .42 + r() * .28; row.push({ kind: 'puddle', round: 1, x: (r() * 2 - 1) * 2.3, d: d + (r() - .5) * .6, hx: s * (.9 + r() * .5), hd: s * (.75 + r() * .3), rot: (r() - .5) * .8, look: Math.floor(r() * 1e6) }); continue; }
          const kind = pick(r, Object.entries(OBS).filter(([, o]) => h >= o.at).map(([n, o]) => [n, o.p * (o.box ? this.mood.box : 1)])), o = OBS[kind], t = o.turn ? Math.PI / 2 : 0, half = (t ? o.l : o.w) / 2, side = o.where === 'left' ? -1 : o.where === 'right' ? 1 : r() < .5 ? -1 : 1;
          const mid = o.where === 'mid', x = mid ? (r() * 2 - 1) * (2.7 - half) : side * (2.95 - half - r() * .2), rot = t * side + (o.face ? Math.PI : 0) + (r() - .5) * (mid ? o.face ? .5 : .9 : .16);
          row.push({ kind, x, d: d + (r() - .5) * .8, hx: o.w / 2, hd: o.l / 2, h: o.h, rot, look: Math.floor(r() * 1e6) });
        }
        for (const o of row) {
          const L = o.kind === 'puddle' ? this.puddles : this.obs, R = Math.max(o.hx, o.hd); if (o.d + R > b + .4 || o.d - R < a - .4 || (o.d + R > hi && o.d - R < this.goal + 9)) continue;
          if ([...this.obs, ...this.puddles].some(q => Math.abs(q.d - o.d) < 3 && Math.hypot(q.x - o.x, q.d - o.d) < R + Math.max(q.hx, q.hd) + .08)) continue;
          L.push(o); if (!this.roomy(o.d - 6, o.d + 6)) { L.pop(); this.dropped++; continue; } // 會把路堵死、或只剩一條窄縫就不放
          if (o.kind === 'puddle' && r() < .35) { const w = { kind: 'wet_floor', x: o.x + (r() < .5 ? -1 : 1) * (o.hx + .4), d: o.d - .1, hx: WET.w / 2, hd: WET.l / 2, h: WET.h, rot: Math.PI + (r() - .5) * .5, look: 0 }; if (Math.abs(w.x) < 2.7 && ![...this.obs, ...this.puddles].some(q => gap(q, w.x, w.d) < .35)) { this.obs.push(w); if (!this.roomy(w.d - 6, w.d + 6)) this.obs.pop(); } }
        }
        d += (2.3 - h * .95) * (.75 + r() * .6) / this.mood.stuff;
      }
    }
  }
  /** 放完後從頭到尾再檢查一次，還有只剩一條窄縫的地方就拿掉最後放的東西 */
  tidy() {
    const far = Math.min(MAP.length + 5, this.goal + 60); for (const B of BLOCKS) for (let d = Math.max(this.start, B.a + .5); d + 5 < Math.min(far, B.b); d += 2.5) while (!this.roomy(d, d + 5)) {
      const L = [this.obs, this.puddles].map(A => [A, last(A, o => o.d > d - 1 && o.d < d + 6)]).find(e => e[1] >= 0); if (!L) break; L[0].splice(L[1], 1); this.dropped++;
    }
  }
  /** 這一段切成小格，每格記下離最近的雜物、積水多遠（最多算到 1 公尺） */
  field(a, b) {
    const S = .16, nx = Math.floor(MAP.half * 2 / S) + 1, nd = Math.ceil((b - a) / S) + 1, D = new Float32Array(nx * nd).fill(1);
    for (const L of [this.obs, this.puddles]) for (const o of L) {
      const R = Math.hypot(o.hx, o.hd) + 1; if (o.d < a - R || o.d > b + R) continue; const i0 = Math.max(0, Math.ceil((o.x - R + MAP.half) / S)), i1 = Math.min(nx - 1, Math.floor((o.x + R + MAP.half) / S)), j0 = Math.max(0, Math.ceil((o.d - R - a) / S)), j1 = Math.min(nd - 1, Math.floor((o.d + R - a) / S));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = gap(o, -MAP.half + i * S, a + j * S), k = j * nx + i; if (g < D[k]) D[k] = g; }
    } return { D, nx, nd, S };
  }
  /** 從這頭走到那頭，離東西至少 r 公尺。走得到就回傳經過的格子；cut＝不准走的地方 [格子, 半徑] */
  route({ D, nx, nd, S }, r, cut) {
    const from = new Int32Array(nx * nd).fill(-2), q = [], ci = cut ? cut[0] % nx : 0, cj = cut ? (cut[0] - ci) / nx : 0, ok = (i, j) => D[j * nx + i] > r && !(cut && Math.hypot(i - ci, j - cj) * S < cut[1]); for (let i = 0; i < nx; i++) if (ok(i, 0)) { from[i] = -1; q.push(i); }
    for (let k = 0; k < q.length; k++) { const c = q[k], i = c % nx, j = (c - i) / nx; if (j === nd - 1) { const P = []; for (let e = c; e >= 0; e = from[e]) P.push(e); return P; } for (const [u, v] of STEPS) { const X = i + u, Y = j + v, e = Y * nx + X; if (X >= 0 && X < nx && Y >= 0 && Y < nd && from[e] === -2 && ok(X, Y)) { from[e] = c; q.push(e); } } } return null;
  }
  /** 這一段走不走得過去（不靠跳過任何東西，留 0.42 公尺的半徑） */
  passable(a, b, r = .42) { return !!this.route(this.field(a, b), r); }
  /** 走得過去，而且不是只剩一條窄縫：有寬的路，或每一個窄的地方都另外有路可以繞 */
  roomy(a, b, r = .42, wide = .62) {
    const F = this.field(a, b); if (this.route(F, wide)) return true; const P = this.route(F, r); if (!P) return false; let m = -1; // 每一段窄的地方只看最窄的那一格
    for (const c of [...P, -1]) { if (c >= 0 && F.D[c] < wide) { if (m < 0 || F.D[c] < F.D[m]) m = c; } else if (m >= 0) { if (!this.route(F, r, [m, .5])) return false; m = -1; } } return true;
  }
  /* ---------- 行人 ---------- */
  /** 行人從騎樓的門走出來、繞過雜物沿著人行道走一段、再走進另一個門，一直循環 */
  crowd(r) {
    const lo = this.start - 12, hi = Math.min(this.goal + 45, MAP.length + 10);
    for (const [bi, B] of BLOCKS.entries()) {
      const a = Math.max(lo, B.a + 1), b = Math.min(hi, B.b - 1), doors = SHOPS[bi].filter(d => d > a && d < b - .5); if (b - a < 12 || doors.length < 3) continue; const h = this.hard((a + b) / 2), solid = { a: a - 1, F: this.field(a - 1, b + 1) }; let n = (b - a) / (7.4 - h * 2.6) * this.mood.people * (.85 + r() * .3); n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let k = 0, tries = 0; k < n && tries < 260; tries++) {
        const p = doors[Math.floor(r() * doors.length)], q = doors[Math.floor(r() * doors.length)], x = -2.3 + r() * 4.6, v = .8 + r() * .55, look = Math.floor(r() * 1e6); if (Math.abs(p - q) < 7 || this.nearStart(p, q)) continue;
        const pts = this.stroll(p, q, x, solid); if (!pts) continue; const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        // 全部的人用同樣的週期（24 或 48 秒）循環，才能一次確認「永遠不會互撞」；出門時間換幾次試試看
        const use = len[len.length - 1] / v, P = { i: this.peds.length, pts, len, v, off: 0, look, period: use < WALK / 2 - 1.5 ? WALK / 2 : WALK }; if (use > WALK - 1) continue; const t0 = r(); for (let e = 0; e < 8; e++) { P.off = (t0 + e / 8) % 1 * P.period; if (!this.busy.some(o => this.meet(P, o))) { this.busy.push(P); this.peds.push(P); k++; break; } }
      }
    }
  }
  /** 遛狗的人：每局 2～3 組，平均分在賽道上，在人行道上來回繞圈。主人也是行人（同樣會繞雜物、不和別人互撞），狗沿著同一條路走在前面 */
  walkDogs(r) {
    const n = r() < .5 ? 2 : 3, zones = [], lo = this.start + 8, hi = this.goal - 2, fields = new Map();
    for (let k = 0; k < n; k++) for (let tries = 0; tries < 160; tries++) {
      const c = tries < 80 ? lo + (hi - lo) * (k + .5) / n + (r() - .5) * (12 + tries * .5) : lo + (hi - lo) * r(), bi = BLOCKS.findIndex(B => c > B.a && c < B.b); if (bi < 0) continue; const B = BLOCKS[bi], doors = SHOPS[bi].filter(d => d > Math.max(lo, B.a + 1) && d < Math.min(hi, B.b - 1.5) && Math.abs(d - c) < 10); if (doors.length < 2) continue;
      const p = doors[Math.floor(r() * doors.length)], q = doors[Math.floor(r() * doors.length)], a = Math.min(p, q) - 2.5, b = Math.max(p, q) + 2.5; if (Math.abs(p - q) < (tries < 80 ? 7 : 3.5) || zones.some(z => a < z[1] && b > z[0])) continue; // 兩隻狗的地盤不重疊
      if (!fields.has(bi)) fields.set(bi, { a: B.a, F: this.field(B.a, Math.min(B.b, hi + 3)) }); const x = -1.9 + r() * 3.8, F = fields.get(bi), line = e => Math.round((e[0] + 2.3) / .23), go = this.stroll(p, q, x, F, {}), back = go && this.stroll(q, p, x < 0 ? x + 1.6 : x - 1.6, F, { from: line(go[go.length - 1]), to: line(go[0]) }); if (!back) continue;
      const pts = [...go, ...back.slice(1)]; const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); // 去程、回程走不同條線，頭尾相接
      const L = len[len.length - 1], period = L < 19 ? WALK / 2 : WALK, P = { i: this.peds.length, pts, len, v: L / period * (1 - 1e-9), off: 0, look: Math.floor(r() * 1e6), period, dog: this.dogs.length }, t0 = r();
      P.off = t0 * period; this.busy.push(P, { ...P, off: P.off + DOG.heel / P.v }); this.peds.push(P); // 主人和狗都不能和路人撞在一起
      this.dogs.push({ i: this.dogs.length, ped: P, black: r() < .5, lo: a, hi: b }); zones.push([a, b]); break;
    }
  }
  /** 第 i 隻狗平常走路的位置：{x,d,h,s, ox,od 主人的位置}；s 給腳步用 */
  dogAt(i, t) {
    const p = this.dogs[i].ped, o = pedPos(p, t), e = p.len[p.len.length - 1], s = o.s + DOG.heel, [x, d] = along(p, mod(s, e)), b = along(p, mod(s - .25, e)), f = along(p, mod(s + .25, e)); return { x, d, h: face(b, f), s, v: p.v, ox: o.x, od: o.d };
  }
  /** 不穿過起跑線，避免一開始就被撞 */
  nearStart(p, q) { const a = p - this.start, b = q - this.start; return Math.abs(a) < 2.5 || Math.abs(b) < 2.5 || a * b < 0; }
  /** 從 p 號門走到 q 號門的路線，盡量走在 x 這條線上，遇到雜物就繞開；沒有路回傳 null。o＝不進店、只在人行道上走（遛狗用）：{from, to} 指定頭尾在第幾條線 */
  stroll(p, q, x, solid, o) {
    const { F, a: A } = solid, N = 21, X = i => -2.3 + i * .23, free = (x0, d0, x1, d1) => { // 查格子：離東西至少 0.39 公尺（行人半徑加一點）
      const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(d1 - d0)) / .2); for (let i = 0; i <= n; i++) { const u = i / n, k = Math.round((d0 + (d1 - d0) * u - A) / F.S) * F.nx + Math.max(0, Math.round((x0 + (x1 - x0) * u + MAP.half) / F.S)); if (F.D[k] < .39) return false; } return true; };
    const n = Math.max(2, Math.round(Math.abs(q - p) / .8)), D = j => p + (q - p) * j / n, want = i => Math.abs(X(i) - x) * .35; let C = Array.from({ length: N }, (_, i) => (o ? (o.from ?? i) === i && free(X(i), p, X(i), p) : free(-3.2, p, X(i), p)) ? want(i) : 1e9), W = o ? 5 : 3; const back = [];
    for (let j = 1; j <= n; j++) { const E = new Array(N).fill(1e9), K = new Array(N).fill(-1); for (let i = 0; i < N; i++) for (let e = Math.max(0, i - W); e <= Math.min(N - 1, i + W); e++) { const c = C[e] + Math.abs(e - i) * .4 + want(i) * .5; if (C[e] < 1e8 && c < E[i] && free(X(e), D(j - 1), X(i), D(j))) { E[i] = c; K[i] = e; } } C = E; back.push(K); }
    let m = -1; for (let i = 0; i < N; i++) if (C[i] < 1e8 && (m < 0 || C[i] < C[m]) && (o ? (o.to ?? i) === i : free(-3.2, q, X(i), q))) m = i; if (m < 0) return null; const L = [[X(m), q]]; for (let j = n; j > 0; j--) { m = back[j - 1][m]; L.unshift([X(m), D(j - 1)]); }
    const T = []; L.forEach((e, i) => { const a = L[i - 1], b = L[i + 1]; if (a && b && Math.abs(a[0] + b[0] - 2 * e[0]) < 1e-6) return; T.push(e); }); return o ? T : [[-6.9, p], ...T, [-6.9, q]]; // 一直線的點不用留
  }
  /** 兩個行人會不會撞在一起：週期固定，比對一輪裡每 0.25 秒的位置就夠了 */
  meet(a, b) {
    const T = this.tables ||= new Map(), n = WALK * 4, get = p => { let t = T.get(p); if (t && t.off === p.off) return t; const x = new Float32Array(n).fill(1e3), d = new Float32Array(n), e = p.len[p.len.length - 1]; let lo = 1e9, hi = -1e9; for (const q of p.pts) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } for (let i = 0; i < n; i++) { const s = mod(i / 4 + p.off, p.period) * p.v; if (s < e) [x[i], d[i]] = along(p, s); } T.set(p, t = { off: p.off, x, d, lo: lo - 1, hi: hi + 1 }); return t; };
    const A = get(a), B = get(b); if (A.hi < B.lo || B.hi < A.lo) return false; for (let i = 0; i < n; i++) { const k = (i + 1) % n; if (A.x[i] > 900 || B.x[i] > 900) continue; const x = A.x[i] - B.x[i], d = A.d[i] - B.d[i], on = A.x[k] < 900 && B.x[k] < 900, u = on ? A.x[k] - B.x[k] - x : 0, v = on ? A.d[k] - B.d[k] - d : 0, q = u * u + v * v, w = q ? clamp(-(x * u + d * v) / q, 0, 1) : 0; if (Math.hypot(x + u * w, d + v * w) < .66) return true; } return false; // 兩個時間點中間最靠近的時候也要算
  }
  /** 這個時間在外面的行人：[{i,x,d,h}]，h 是面向（0＝往前，正＝往右） */
  pedsAt(t) { const o = []; for (const p of this.peds) { const q = pedPos(p, t); if (q) o.push(q); } return o; }

  /* ---------- 紅綠燈與車流 ---------- */
  /** 行人號誌：{walk, flash, left 還有幾秒變燈} */
  signal(t) { const c = mod(t + this.phase, LIGHT.cycle); return c < LIGHT.walk ? { walk: true, flash: c > LIGHT.walk - LIGHT.flash, left: LIGHT.walk - c } : { walk: false, flash: false, left: LIGHT.cycle - c }; }
  /** 第 k 個週期、第 r 條馬路的車（只算一次） */
  cars(r, k) {
    const key = r.i * 1e6 + k + 5e5; let L = this.flow.get(key); if (L) return L; L = []; if (this.flow.size > 200) this.flow.clear(); const T0 = k * LIGHT.cycle - this.phase, R = rng(hash(this.seed, 7, r.i, k)), h = this.hard(r.a);
    // 綠燈時偶爾有一台從大馬路右轉進來
    const turn = R() < .16 + h * .22, last = r.lanes[r.n - 1]; if (turn) L.push({ id: `${r.i}.${k}.t`, road: r.i, kind: pick(R, [['sedan', 2], ['taxi', 2], ['scooter', 3]]), turn: 1, lane: last, tc: T0 + 3.5 + R() * 7, v: 4.2 });
    r.lanes.forEach((l, j) => {
      const go = T0 + LIGHT.go + .2 + R() * .5, end = T0 + LIGHT.cycle - .4, kinds = Object.entries(CARS).filter(([, c]) => !c.wide || r.n > 2).map(([n, c]) => [n, c.p]), add = o => L.push({ id: `${r.i}.${k}.${j}.${L.length}`, road: r.i, lane: l, v: l.v, ...o }); let tc = go + .4, prev = 0;
      // 停在停止線等紅燈的第一台
      if (R() < .72 && !(turn && l === last)) { const kind = pick(R, kinds), x = MAP.half + .9 + CARS[kind].l / 2, a = kind === 'scooter' ? 4 : 3; add({ kind, stop: x, ts: T0 + 1.5 + R() * 9, go, a }); prev = CARS[kind].l; tc = go + (x + l.v * l.v / 2 / a + prev / 2) / l.v; }
      for (; ;) { const kind = pick(R, kinds), len = CARS[kind].l; tc += (prev / 2 + len / 2 + 3.5 + R() * R() * (16 - h * 6)) / l.v; if (tc + (MAP.half + 1 + len / 2) / l.v > end) break; add({ kind, tc }); prev = len; }
    }); this.flow.set(key, L); return L;
  }
  /** 這個時間、這條馬路上的車：[{id,kind,x,d,h,v}]，h 是車頭方向 */
  carsAt(r, t) { const k = Math.floor((t + this.phase) / LIGHT.cycle), o = []; for (let i = k - 1; i <= k + 1; i++) for (const c of this.cars(r, i)) { const p = carPos(c, t); if (p) o.push(p); } return o; }
}
const mod = (a, b) => (a % b + b) % b;
const last = (A, f) => { let i = A.length - 1; while (i >= 0 && !f(A[i])) i--; return i; };
const WALK = 48; // 行人的路線多久循環一次（秒）
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function along(p, s) { let i = 1; while (i < p.len.length - 1 && s > p.len[i]) i++; const k = clamp((s - p.len[i - 1]) / (p.len[i] - p.len[i - 1]), 0, 1), a = p.pts[i - 1], b = p.pts[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, i]; }
const face = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
export function pedPos(p, t) {
  const s = mod(t + p.off, p.period) * p.v, end = p.len.length - 1; if (s >= p.len[end]) return null; const [x, d, i] = along(p, s); let h = face(p.pts[i - 1], p.pts[i]);
  // 轉彎前後身體慢慢轉
  for (let j = 1; j < end; j++) { const q = Math.abs(s - p.len[j]); if (q < .35) { const g = i === j ? face(p.pts[j], p.pts[j + 1]) : i === j + 1 ? face(p.pts[j - 1], p.pts[j]) : h; h += Math.atan2(Math.sin(g - h), Math.cos(g - h)) * .5 * (1 - q / .35); } }
  return { i: p.i, x, d, h, s, v: p.v };
}
const SPAN = 58, TX = 6.6, TR = 3, ARC = Math.PI / 2 * TR;
export function carPos(c, t) {
  const l = c.lane, out = (x, d, h, v) => ({ id: c.id, kind: c.kind, x, d, h, v, turn: c.turn });
  if (c.turn) { // 沿大馬路往回開 → 右轉 → 穿過斑馬線
    const s = (t - c.tc) * c.v + TX - TR + ARC; if (s < -34 || s > SPAN + 8) return null; // s=0 開始轉
    if (s < 0) return out(TX, l.d + TR - s, Math.PI, c.v); if (s < ARC) { const a = s / TR; return out(TX - TR + TR * Math.cos(a), l.d + TR - TR * Math.sin(a), Math.PI + a, c.v); } return out(TX - TR - (s - ARC), l.d, -Math.PI / 2, c.v);
  }
  let q, v = c.v; // q＝沿車道方向的位置，0＝斑馬線中央
  if (!c.stop) q = (t - c.tc) * c.v;
  else if (t < c.ts) { const u = c.ts - t, k = c.v / 3.5; q = u < k ? -c.stop - 1.75 * u * u : -c.stop - 1.75 * k * k - c.v * (u - k); v = Math.min(c.v, 3.5 * u); }
  else if (t < c.go) { q = -c.stop; v = 0; }
  else { const u = t - c.go, k = c.v / c.a; q = u < k ? -c.stop + .5 * c.a * u * u : -c.stop + .5 * c.a * k * k + c.v * (u - k); v = Math.min(c.v, c.a * u); }
  return q < -SPAN || q > SPAN ? null : out(q * l.dir, l.d, l.dir * Math.PI / 2, v);
}
