// 賽道：馬路、雜物、積水、行人、車流。全部由「種子＋比賽時間」算出來，不依賴畫面，所有裝置算出來都一樣
import { MAP, RULE, LIGHT, OBS, WET, CARS } from './config.js';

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
    let s; do s = Math.round((MAP.startMin + r() * (MAP.startMax - MAP.startMin)) * 2) / 2; while (!goodStart(s) || !goodGoal(s + MAP.race)); this.start = s; this.goal = s + MAP.race; this.end = this.goal + MAP.tail;
    this.phase = r() * LIGHT.cycle; this.roads = ROADS.filter(q => q.b > s && q.a < this.goal);
    // 每局的「個性」：雜物多寡、箱子比例、積水、行人頻率
    this.mood = { stuff: .8 + r() * .5, box: .6 + r() * 1.6, wet: .6 + r() * .9, people: .45 + r() * 1.25 };
    this.obs = []; this.puddles = []; this.peds = []; this.dropped = 0; this.flow = new Map();
    this.fill(r); this.crowd(rng(hash(this.seed, 2)));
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
        const h = this.hard(d), n = 1 + (r() < .25 + h * .5 ? 1 : 0), row = [];
        for (let k = 0; k < n; k++) {
          if (r() < .24 * this.mood.wet) { const s = .42 + r() * .28; row.push({ kind: 'puddle', round: 1, x: (r() * 2 - 1) * 2.3, d: d + (r() - .5) * .6, hx: s * (.9 + r() * .5), hd: s * (.75 + r() * .3), rot: (r() - .5) * .8, look: Math.floor(r() * 1e6) }); continue; }
          const kind = pick(r, Object.entries(OBS).filter(([, o]) => h >= o.at).map(([n, o]) => [n, o.p * (o.box ? this.mood.box : 1)])), o = OBS[kind], t = o.turn ? Math.PI / 2 : 0, half = (t ? o.l : o.w) / 2, side = o.where === 'left' ? -1 : o.where === 'right' ? 1 : r() < .5 ? -1 : 1;
          const mid = o.where === 'mid', x = mid ? (r() * 2 - 1) * (2.7 - half) : side * (2.95 - half - r() * .2), rot = t * side + (o.face ? Math.PI : 0) + (r() - .5) * (mid ? o.face ? .5 : .9 : .16);
          row.push({ kind, x, d: d + (r() - .5) * .8, hx: o.w / 2, hd: o.l / 2, h: o.h, rot, look: Math.floor(r() * 1e6) });
        }
        for (const o of row) {
          const L = o.kind === 'puddle' ? this.puddles : this.obs, R = Math.max(o.hx, o.hd); if (o.d + R > b + .4 || o.d - R < a - .4 || (o.d + R > hi && o.d - R < this.goal + 9)) continue;
          if ([...this.obs, ...this.puddles].some(q => Math.abs(q.d - o.d) < 3 && Math.hypot(q.x - o.x, q.d - o.d) < R + Math.max(q.hx, q.hd) + .08)) continue;
          L.push(o); if (!this.passable(o.d - 6, o.d + 6)) { L.pop(); this.dropped++; continue; } // 會把路堵死就不放
          if (o.kind === 'puddle' && r() < .35) { const w = { kind: 'wet_floor', x: o.x + (r() < .5 ? -1 : 1) * (o.hx + .4), d: o.d - .1, hx: WET.w / 2, hd: WET.l / 2, h: WET.h, rot: Math.PI + (r() - .5) * .5, look: 0 }; if (Math.abs(w.x) < 2.7 && ![...this.obs, ...this.puddles].some(q => gap(q, w.x, w.d) < .35)) { this.obs.push(w); if (!this.passable(w.d - 6, w.d + 6)) this.obs.pop(); } }
        }
        d += (3.7 - h * 1.35) * (.75 + r() * .6) / this.mood.stuff;
      }
    }
  }
  /** 這一段的雜物和積水中間走不走得過去（不靠跳過任何東西，留 0.42 公尺的半徑） */
  passable(a, b, r = .42) {
    const S = .16, nx = Math.floor(MAP.half * 2 / S) + 1, nd = Math.ceil((b - a) / S) + 1, near = [...this.obs, ...this.puddles].filter(o => o.d > a - 1.5 && o.d < b + 1.5), free = new Uint8Array(nx * nd), q = [];
    for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) { const x = -MAP.half + i * S, d = a + j * S; free[j * nx + i] = near.every(o => gap(o, x, d) > r) ? 1 : 0; if (!j && free[i]) { q.push(i); free[i] = 2; } }
    for (let k = 0; k < q.length; k++) { const c = q[k], i = c % nx, j = (c - i) / nx; if (j === nd - 1) return true; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = i + u, Y = j + v; if (X >= 0 && X < nx && Y >= 0 && Y < nd && free[Y * nx + X] === 1) { free[Y * nx + X] = 2; q.push(Y * nx + X); } } }
    return false;
  }
  /* ---------- 行人 ---------- */
  /** 行人從騎樓的門走出來、沿著人行道走一段、再走進另一個門，一直循環 */
  crowd(r) {
    const lo = this.start - 12, hi = Math.min(this.goal + 45, MAP.length + 10), solid = [...this.obs, ...this.puddles];
    for (const [bi, B] of BLOCKS.entries()) {
      const a = Math.max(lo, B.a + 1), b = Math.min(hi, B.b - 1), doors = SHOPS[bi].filter(d => d > a && d < b - .5); if (b - a < 12) continue; let n = (b - a) / 11 * this.mood.people * (.75 + r() * .5); n = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let k = 0, tries = 0; k < n && tries < 500; tries++) {
        const p = doors[Math.floor(r() * doors.length)], q = doors[Math.floor(r() * doors.length)]; if (Math.abs(p - q) < 7) continue;
        const x = -2.3 + r() * 4.6, pts = [[-6.9, p], [x, p], [x, q], [-6.9, q]], v = .8 + r() * .55, len = [0]; for (let i = 1; i < 4; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        const P = { i: this.peds.length, pts, len, v, wait: 1 + r() * 7 / this.mood.people, off: 0, look: Math.floor(r() * 1e6) }; P.period = len[3] / v + P.wait; P.off = r() * P.period;
        if (this.nearStart(P) || this.blocked(P, solid) || this.peds.some(o => this.meet(P, o))) continue; this.peds.push(P); k++;
      }
    }
  }
  /** 不穿過起跑線，避免一開始就被撞 */
  nearStart(p) { const a = p.pts[1][1] - this.start, b = p.pts[2][1] - this.start; return Math.abs(a) < 2.5 || Math.abs(b) < 2.5 || a * b < 0; }
  blocked(p, solid) { for (let s = 0; s < p.len[3]; s += .2) { const [x, d] = along(p, s); if (x > -3.2 && solid.some(o => Math.abs(o.d - d) < 1.6 && gap(o, x, d) < RULE.ped + .1)) return true; } return false; }
  /** 兩個行人的路線會不會撞在一起 */
  meet(a, b) {
    const lo = p => Math.min(p.pts[1][1], p.pts[2][1]) - 1, hi = p => Math.max(p.pts[1][1], p.pts[2][1]) + 1; if (hi(a) < lo(b) || hi(b) < lo(a)) return false; if (Math.abs(a.pts[1][0] - b.pts[1][0]) < .7) return true;
    for (let t = 0; t < 420; t += .3) { const p = pedPos(a, t), q = pedPos(b, t); if (p && q && Math.hypot(p.x - q.x, p.d - q.d) < .62) return true; } return false;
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
function along(p, s) { let i = 1; while (i < 3 && s > p.len[i]) i++; const k = clamp((s - p.len[i - 1]) / (p.len[i] - p.len[i - 1]), 0, 1), a = p.pts[i - 1], b = p.pts[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, i]; }
const face = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
export function pedPos(p, t) {
  const s = mod(t + p.off, p.period) * p.v; if (s >= p.len[3]) return null; const [x, d, i] = along(p, s); let h = face(p.pts[i - 1], p.pts[i]);
  // 轉彎前後身體慢慢轉
  for (const j of [1, 2]) { const q = Math.abs(s - p.len[j]); if (q < .35) { const g = i === j ? face(p.pts[j], p.pts[j + 1]) : i === j + 1 ? face(p.pts[j - 1], p.pts[j]) : h; h += Math.atan2(Math.sin(g - h), Math.cos(g - h)) * .5 * (1 - q / .35); } }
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
